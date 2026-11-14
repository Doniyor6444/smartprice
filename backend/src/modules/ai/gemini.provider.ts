import { Content, FunctionDeclaration, GoogleGenAI, Part, ThinkingLevel } from '@google/genai';
import { Logger } from '@nestjs/common';
import type { AppConfig } from '../../common/config';
import { jsonSchemaOf } from '../../common/zod';
import { AiError, AiProvider, AiTier, ChatParams, ExtractParams, MAX_TOOL_ROUNDS } from './types';

/**
 * Models tried in order. Google's shared capacity returns 503 ("high demand") or simply stalls, and the free tier
 * allows only a few requests a minute per model, so one model name is not enough for a live demo.
 * Override with GEMINI_MODEL_MAIN / GEMINI_MODEL_FAST (comma-separated, first is preferred).
 */
const DEFAULT_MODELS: Record<AiTier, string[]> = {
  main: ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite'],
  fast: ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.5-flash'],
};
/** The conversation asks one question at a time and code does the arithmetic, so long deliberation only delays the first word. */
const THINKING = { thinkingLevel: ThinkingLevel.LOW };
/** How long a model that answered "busy" or "quota exceeded" is skipped. */
const COOLDOWN_MS = 120_000;
/** A model that has not started answering by then is treated as busy. */
const FIRST_RESPONSE_TIMEOUT_MS = 7_000;

export class GeminiProvider implements AiProvider {
  readonly name = 'gemini';
  private readonly logger = new Logger('Gemini');
  private client?: GoogleGenAI;
  private readonly coolingUntil = new Map<string, number>();

  constructor(private readonly config: AppConfig) {}

  isConfigured(): boolean {
    return Boolean(this.config.GEMINI_API_KEY);
  }

  private get api(): GoogleGenAI {
    // The SDK's own retries (5 attempts with backoff) would hold a chat turn for a minute; switching model is faster.
    this.client ??= new GoogleGenAI({ apiKey: this.config.GEMINI_API_KEY, httpOptions: { retryOptions: { attempts: 1 } } });
    return this.client;
  }

  /** Configured models for the tier, the ones that recently reported being busy moved to the back. */
  private models(tier: AiTier): string[] {
    const configured = (tier === 'main' ? this.config.GEMINI_MODEL_MAIN : this.config.GEMINI_MODEL_FAST)
      ?.split(',')
      .map((m) => m.trim())
      .filter(Boolean);
    const all = configured?.length ? configured : DEFAULT_MODELS[tier];
    const now = Date.now();
    const ready = all.filter((m) => (this.coolingUntil.get(m) ?? 0) <= now);
    return [...ready, ...all.filter((m) => !ready.includes(m))];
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
  ): Promise<T> {
    let lastError: unknown;
    const models = this.models(tier);
    for (const model of prefer ? [prefer, ...models.filter((m) => m !== prefer)] : models) {
      const slow = new AbortController();
      const timer = setTimeout(() => slow.abort(new Error(`no response in ${FIRST_RESPONSE_TIMEOUT_MS} ms`)), FIRST_RESPONSE_TIMEOUT_MS);
      try {
        return await attempt(model, signal ? AbortSignal.any([signal, slow.signal]) : slow.signal, () => clearTimeout(timer));
      } catch (error) {
        lastError = slow.signal.aborted ? slow.signal.reason : error;
        this.logger.warn(`${model}: ${shortMessage(lastError)}`);
        if (signal?.aborted) break; // the caller's own deadline: no time left for another model
        if (slow.signal.aborted || isBusy(error)) this.coolingUntil.set(model, Date.now() + COOLDOWN_MS);
        if (!mayRetry()) break;
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastError;
  }

  async chat(params: ChatParams): Promise<string> {
    const functionDeclarations: FunctionDeclaration[] = params.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      parametersJsonSchema: jsonSchemaOf(tool.schema),
    }));
    const contents: Content[] = params.messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));
    let text = '';
    // A round stays on its model once that model has produced anything: replaying would repeat what the user saw.
    // Later rounds prefer the model that made the tool calls, since its call metadata is its own.
    let current: string | undefined;
    let roundProduced = false;

    const runRound = async (model: string, signal: AbortSignal, started: () => void): Promise<Part[]> => {
      const stream = await this.api.models.generateContentStream({
        model,
        contents,
        config: {
          systemInstruction: params.system,
          thinkingConfig: THINKING,
          tools: functionDeclarations.length ? [{ functionDeclarations }] : undefined,
          abortSignal: signal,
        },
      });
      const modelParts: Part[] = [];
      for await (const chunk of stream) {
        started();
        for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
          modelParts.push(part); // kept verbatim so call metadata survives the round trip
          current = model;
          roundProduced = true;
          if (part.text && !part.thought) {
            text += part.text;
            params.onText(part.text);
          }
        }
      }
      return modelParts;
    };

    try {
      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        roundProduced = false;
        const modelParts = await this.withModels(params.tier, params.signal, () => !roundProduced, runRound, current);

        const calls = modelParts.flatMap((part) => (part.functionCall ? [part.functionCall] : []));
        if (calls.length === 0) return text;

        contents.push({ role: 'model', parts: modelParts });
        const responses: Part[] = [];
        for (const call of calls) {
          const name = call.name ?? '';
          const tool = params.tools.find((t) => t.name === name);
          const parsed = tool?.schema.safeParse(call.args ?? {});
          const response =
            tool && parsed?.success
              ? { result: await params.runTool(name, parsed.data) }
              : { error: tool ? `Invalid input: ${JSON.stringify(parsed?.error?.issues)}` : `unknown tool ${name}` };
          responses.push({ functionResponse: { id: call.id, name, response } });
        }
        contents.push({ role: 'user', parts: responses });
      }
      return text;
    } catch (error) {
      throw toAiError(error, this.name);
    }
  }

  async extract<T>(params: ExtractParams<T>): Promise<T> {
    const parts: Part[] = (params.attachments ?? []).map((file) => ({
      inlineData: { mimeType: file.mediaType, data: file.data.toString('base64') },
    }));
    parts.push({ text: params.prompt });

    try {
      const response = await this.withModels(params.tier, params.signal, () => true, (model, signal) =>
        this.api.models.generateContent({
          model,
          contents: [{ role: 'user', parts }],
          config: {
            systemInstruction: params.system,
            thinkingConfig: THINKING,
            responseMimeType: 'application/json',
            responseJsonSchema: jsonSchemaOf(params.schema),
            abortSignal: signal,
          },
        }),
      );
      const raw = response.text;
      if (!raw) throw new AiError('model returned no output', this.name);
      return params.schema.parse(JSON.parse(raw));
    } catch (error) {
      throw toAiError(error, this.name);
    }
  }
}

/** Quota exhausted (429) or the model is overloaded / unavailable (5xx): another model may still answer. */
function isBusy(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  if (typeof status === 'number') return status === 429 || status >= 500;
  return /"code":\s*(429|5\d\d)/.test(error instanceof Error ? error.message : String(error));
}

function toAiError(error: unknown, provider: string): AiError {
  if (error instanceof AiError) return error;
  return new AiError(shortMessage(error), provider, error);
}

/** The API reports errors as a large JSON document; keep the status and the first sentence for the logs. */
function shortMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const code = /"code":\s*(\d+)/.exec(raw)?.[1];
  const message = /"message":\s*"([^"\\]*)/.exec(raw)?.[1];
  if (code && message) return `${code}: ${message.slice(0, 160)}`;
  return raw.replace(/\s+/g, ' ').slice(0, 200);
}
