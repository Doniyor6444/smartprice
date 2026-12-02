import { Logger } from '@nestjs/common';
import type { AppConfig } from '../../common/config';
import { jsonSchemaOf } from '../../common/zod';
import { AiError, AiProvider, AiTier, ChatParams, ExtractParams, MAX_TOOL_ROUNDS } from './types';

/**
 * Models tried in order: a model that is rate limited, overloaded, unknown to the gateway or silent is skipped
 * and the next one answers. Override with OPENROUTER_MODEL_MAIN / OPENROUTER_MODEL_FAST (comma-separated).
 */
const DEFAULT_MODELS: Record<AiTier, string[]> = {
  main: ['anthropic/claude-sonnet-5.5', 'google/gemini-3.8-flash', 'openai/gpt-6.1-terra'],
  fast: ['anthropic/claude-haiku-5.5', 'google/gemini-3.5-flash-lite', 'openai/gpt-6-luna'],
};
/** How long a model that answered "busy", "rate limited" or "not found" is skipped. */
const COOLDOWN_MS = 120_000;
/** A model that has not started answering by then is treated as busy. */
const FIRST_RESPONSE_TIMEOUT_MS = 15_000;
/** A web search runs before the model starts writing, and the answer is not streamed, so it gets longer. */
const WEB_SEARCH_TIMEOUT_MS = 40_000;
const MAX_OUTPUT_TOKENS = 16_000;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}
type ReasoningDetail = Record<string, unknown>;
type ContentPart =
  | { type: 'text'; text: string; cache_control?: { type: 'ephemeral' } }
  | { type: 'image_url'; image_url: { url: string } }
  | { type: 'file'; file: { filename: string; file_data: string } };
type Message =
  | { role: 'system' | 'user'; content: string | ContentPart[] }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[]; reasoning_details?: ReasoningDetail[] }
  | { role: 'tool'; tool_call_id: string; content: string };

interface StreamChunk {
  error?: { code?: number | string; message?: string };
  choices?: {
    finish_reason?: string | null;
    delta?: {
      content?: string | null;
      tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[];
      reasoning_details?: ReasoningDetail[];
    };
  }[];
}

interface Completion {
  error?: { code?: number | string; message?: string };
  choices?: {
    finish_reason?: string | null;
    message?: { content?: string | null; annotations?: { type?: string; url_citation?: { url?: string; title?: string } }[] };
  }[];
}

interface Round {
  text: string;
  toolCalls: ToolCall[];
  reasoning: ReasoningDetail[];
}

/** A non-2xx answer, or an error reported inside a 200 stream. */
class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * The only route to language models: OpenRouter's OpenAI-compatible chat completions API, called over plain HTTP.
 * Every model is addressed by its OpenRouter id (`vendor/model`), so switching models is an env change.
 */
export class OpenRouterProvider implements AiProvider {
  readonly name = 'openrouter';
  private readonly logger = new Logger('OpenRouter');
  private readonly coolingUntil = new Map<string, number>();
  private readonly baseUrl: string;
  /** `reasoning` is an OpenRouter extension; other OpenAI-compatible gateways may reject the field. */
  private readonly sendsReasoning: boolean;

  constructor(private readonly config: AppConfig) {
    this.baseUrl = config.OPENROUTER_BASE_URL.replace(/\/+$/, '');
    this.sendsReasoning = /(^|\.)openrouter\.ai$/.test(safeHost(this.baseUrl));
  }

  isConfigured(): boolean {
    return Boolean(this.config.OPENROUTER_API_KEY);
  }

  /** Configured models for the tier, without the ones that recently failed. */
  private models(tier: AiTier): string[] {
    const configured = (tier === 'main' ? this.config.OPENROUTER_MODEL_MAIN : this.config.OPENROUTER_MODEL_FAST)
      ?.split(',')
      .map((m) => m.trim())
      .filter(Boolean);
    const all = configured?.length ? configured : DEFAULT_MODELS[tier];
    const now = Date.now();
    return all.filter((m) => (this.coolingUntil.get(m) ?? 0) <= now);
  }

  /**
   * Runs `attempt` against each model until one answers. Moves on only while `mayRetry()` holds,
   * i.e. nothing from the failed attempt has reached the user.
   */
  private async withModels<T>(
    tier: AiTier,
    signal: AbortSignal | undefined,
    mayRetry: () => boolean,
    attempt: (model: string, signal: AbortSignal, started: () => void) => Promise<T>,
    prefer?: string,
    firstResponseMs = FIRST_RESPONSE_TIMEOUT_MS,
  ): Promise<T> {
    // With every model cooling down this fails at once, so callers fall back to their rule-based path without a wait.
    let lastError: unknown = new AiError('every configured model is busy or unavailable', this.name);
    const models = this.models(tier);
    for (const model of prefer ? [prefer, ...models.filter((m) => m !== prefer)] : models) {
      const slow = new AbortController();
      const timer = setTimeout(() => slow.abort(new Error(`no response in ${firstResponseMs} ms`)), firstResponseMs);
      try {
        return await attempt(model, signal ? AbortSignal.any([signal, slow.signal]) : slow.signal, () => clearTimeout(timer));
      } catch (error) {
        lastError = slow.signal.aborted ? slow.signal.reason : error;
        this.logger.warn(`${model}: ${shortMessage(lastError)}`);
        if (signal?.aborted) break; // the caller's own deadline: no time left for another model
        if (isAccountProblem(error)) break; // a bad key or an empty balance fails the same way on every model
        if (slow.signal.aborted || isUnavailable(error)) this.coolingUntil.set(model, Date.now() + COOLDOWN_MS);
        if (!mayRetry()) break;
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastError;
  }

  private async post(body: Record<string, unknown>, signal: AbortSignal): Promise<Response> {
    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.config.OPENROUTER_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...(this.sendsReasoning ? { reasoning: { effort: 'low' } } : {}), ...body }),
      signal,
    });
    if (!response.ok) throw new ApiError(response.status, errorText(await response.text().catch(() => '')));
    return response;
  }

  async chat(params: ChatParams): Promise<string> {
    const tools = params.tools.map((tool) => ({
      type: 'function',
      function: { name: tool.name, description: tool.description, parameters: jsonSchemaOf(tool.schema) },
    }));
    const messages: Message[] = [
      params.systemStatic
        ? {
            role: 'system',
            content: [
              { type: 'text', text: params.systemStatic, cache_control: { type: 'ephemeral' } },
              { type: 'text', text: params.system },
            ],
          }
        : { role: 'system', content: params.system },
      ...params.messages.map((m): Message => ({ role: m.role, content: m.content })),
    ];
    let text = '';
    // A round stays on its model once the user has seen any of its text: replaying would repeat it.
    // Later rounds prefer the model that made the tool calls, since the reasoning it sent back is its own.
    let current: string | undefined;
    let roundShown = false;

    let firstRound = true;
    const runRound = async (model: string, signal: AbortSignal, started: () => void): Promise<Round> => {
      const response = await this.post(
        {
          model,
          messages,
          tools: tools.length ? tools : undefined,
          max_tokens: MAX_OUTPUT_TOKENS,
          stream: true,
          // Measured on the fast tier: without the thinking phase the first words arrive in ~0.7 s instead of ~2.5 s.
          ...(params.tier === 'fast' && this.sendsReasoning ? { reasoning: { enabled: false } } : {}),
          ...(params.toolFirst && firstRound && tools.length ? { tool_choice: 'required' } : {}),
        },
        signal,
      );
      const round: Round = { text: '', toolCalls: [], reasoning: [] };
      let finish: string | null | undefined;
      for await (const chunk of sseEvents(response)) {
        if (chunk.error) throw new ApiError(Number(chunk.error.code) || 502, chunk.error.message ?? 'stream error');
        started();
        const choice = chunk.choices?.[0];
        if (choice?.finish_reason) finish = choice.finish_reason;
        const delta = choice?.delta;
        if (!delta) continue;
        if (delta.content) {
          roundShown = true;
          round.text += delta.content;
          text += delta.content;
          params.onText(delta.content);
        }
        for (const piece of delta.tool_calls ?? []) {
          const call = (round.toolCalls[piece.index ?? 0] ??= { id: '', type: 'function', function: { name: '', arguments: '' } });
          if (piece.id) call.id = piece.id;
          if (piece.function?.name) call.function.name += piece.function.name;
          if (piece.function?.arguments) call.function.arguments += piece.function.arguments;
        }
        for (const detail of delta.reasoning_details ?? []) appendReasoning(round.reasoning, detail);
      }
      round.toolCalls = round.toolCalls.filter(Boolean);
      if (finish === 'length') throw new AiError('response truncated', this.name);
      if (!round.text && round.toolCalls.length === 0) throw new AiError(`model returned no output (finish reason: ${finish ?? 'unknown'})`, this.name);
      current = model;
      return round;
    };

    try {
      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        roundShown = false;
        const result = await this.withModels(params.tier, params.signal, () => !roundShown, runRound, current);
        firstRound = false;
        if (result.toolCalls.length === 0) return text;
        const discard = () => {
          if (!result.text) return;
          text = text.slice(0, text.length - result.text.length);
          params.onDiscard?.();
        };
        // A reply written alongside tools that only record things can stand; anything else is thinking aloud.
        const mayFinish = Boolean(result.text && params.canFinishAfter);
        if (!mayFinish) discard();

        messages.push({
          role: 'assistant',
          content: result.text || null,
          tool_calls: result.toolCalls,
          ...(result.reasoning.length ? { reasoning_details: result.reasoning } : {}),
        });
        let finished = mayFinish;
        for (const call of result.toolCalls) {
          const output = await this.runToolCall(params, call);
          messages.push({ role: 'tool', tool_call_id: call.id, content: output });
          if (finished && !params.canFinishAfter?.(call.function.name, output, result.text)) finished = false;
        }
        if (finished) return text;
        if (mayFinish) discard();
      }
      return text;
    } catch (error) {
      throw toAiError(error, this.name);
    }
  }

  /** What the model should see as the outcome of one tool call; bad input is reported back rather than thrown. */
  private async runToolCall(params: ChatParams, call: ToolCall): Promise<string> {
    const tool = params.tools.find((t) => t.name === call.function.name);
    if (!tool) return `Error: unknown tool ${call.function.name}`;
    let input: unknown;
    try {
      input = call.function.arguments.trim() ? JSON.parse(call.function.arguments) : {};
    } catch {
      return 'Error: tool arguments were not valid JSON';
    }
    const parsed = tool.schema.safeParse(input);
    if (!parsed.success) return `Invalid input: ${JSON.stringify(parsed.error.issues)}`;
    return params.runTool(tool.name, parsed.data);
  }

  async extract<T>(params: ExtractParams<T>): Promise<T> {
    const content: ContentPart[] = (params.attachments ?? []).map((file) => {
      const url = `data:${file.mediaType};base64,${file.data.toString('base64')}`;
      if (file.mediaType === 'application/pdf') return { type: 'file', file: { filename: 'document.pdf', file_data: url } };
      if (!IMAGE_TYPES.includes(file.mediaType)) throw new AiError(`unsupported attachment type ${file.mediaType}`, this.name);
      return { type: 'image_url', image_url: { url } };
    });
    content.push({ type: 'text', text: params.prompt });
    const messages: Message[] = [
      { role: 'system', content: params.system },
      { role: 'user', content },
    ];
    const responseFormat = {
      type: 'json_schema',
      // Not strict: strict mode rejects schemas with optional fields; the answer is validated here instead.
      json_schema: { name: params.task.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64), strict: false, schema: jsonSchemaOf(params.schema) },
    };

    try {
      // An empty or malformed answer from one model is a reason to ask the next, exactly like an outage.
      // OpenRouter's web plugin: search results (Exa index) are placed before the model, which then answers from them.
      const web = params.webSearch ? { plugins: [{ id: 'web', engine: 'exa', max_results: params.webSearch.maxResults }] } : {};
      return await this.withModels(
        params.tier,
        params.signal,
        () => true,
        async (model, signal) => {
          const response = await this.post({ model, messages, response_format: responseFormat, max_tokens: MAX_OUTPUT_TOKENS, ...web }, signal);
          const body = (await response.json()) as Completion;
          if (body.error) throw new ApiError(Number(body.error.code) || 502, body.error.message ?? 'provider error');
          const choice = body.choices?.[0];
          const raw = choice?.message?.content;
          if (!raw) throw new AiError(`model returned no output (finish reason: ${choice?.finish_reason ?? 'unknown'})`, this.name);
          const data = params.schema.parse(parseJson(raw));
          params.onSources?.(
            (choice?.message?.annotations ?? [])
              .map((a) => a.url_citation)
              .filter((c): c is { url: string; title?: string } => typeof c?.url === 'string')
              .map((c) => ({ url: c.url, title: c.title ?? '' })),
          );
          return data;
        },
        params.preferModel,
        params.webSearch ? WEB_SEARCH_TIMEOUT_MS : undefined,
      );
    } catch (error) {
      throw toAiError(error, this.name);
    }
  }
}

/** Yields the JSON payload of each server-sent event; skips keep-alive comments and stops at `[DONE]`. */
async function* sseEvents(response: Response): AsyncGenerator<StreamChunk> {
  if (!response.body) throw new Error('empty response body');
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const bytes of response.body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(bytes, { stream: true });
    let newline: number;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') return;
      if (data) yield JSON.parse(data) as StreamChunk;
    }
  }
}

/**
 * Reasoning arrives in fragments that must be returned to the model as the blocks it produced, in order.
 * Fragments of the same block (same type and index) are joined; anything else starts a new block.
 */
function appendReasoning(blocks: ReasoningDetail[], piece: ReasoningDetail): void {
  const last = blocks.at(-1);
  if (!last || last.type !== piece.type || last.index !== piece.index) {
    blocks.push({ ...piece });
    return;
  }
  for (const [key, value] of Object.entries(piece)) {
    if (value == null) continue;
    const joinable = key === 'text' || key === 'summary' || key === 'data';
    last[key] = joinable && typeof value === 'string' && typeof last[key] === 'string' ? last[key] + value : value;
  }
}

/** Models without native structured output sometimes wrap the JSON in a code fence or a sentence. */
function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    const start = raw.search(/[{[]/);
    const end = Math.max(raw.lastIndexOf('}'), raw.lastIndexOf(']'));
    if (start < 0 || end <= start) throw new Error('model output is not JSON');
    return JSON.parse(raw.slice(start, end + 1));
  }
}

/** Rate limited, overloaded, timed out, or a model id the gateway does not serve: another model may still answer. */
function isUnavailable(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 408 || error.status === 429 || error.status >= 500);
}

/** Rejected key (401, 403) or no credit left (402). */
function isAccountProblem(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.status === 402 || error.status === 403);
}

function errorText(body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } | string };
    const message = typeof parsed.error === 'string' ? parsed.error : parsed.error?.message;
    if (message) return message;
  } catch {
    // not JSON: fall through to the raw text
  }
  return body.replace(/\s+/g, ' ').slice(0, 200) || 'request failed';
}

function toAiError(error: unknown, provider: string): AiError {
  if (error instanceof AiError) return error;
  return new AiError(shortMessage(error), provider, error);
}

function shortMessage(error: unknown): string {
  const raw = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').slice(0, 200);
  return error instanceof ApiError ? `${error.status} ${raw}` : raw;
}

function safeHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}
