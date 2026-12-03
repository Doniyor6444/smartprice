import type { z } from 'zod';

/** `main` = best reasoning (conversation, advice); `fast` = cheap bulk work (extraction, matching). */
export type AiTier = 'main' | 'fast';

export interface AiToolDef {
  name: string;
  description: string;
  schema: z.ZodType;
}

export interface AiChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatParams {
  tier: AiTier;
  system: string;
  /**
   * The part of the instructions that is the same on every turn. It is sent before `system` and marked
   * cacheable, so providers that support prompt caching bill and process it once, not on every round.
   */
  systemStatic?: string;
  messages: AiChatMessage[];
  tools: AiToolDef[];
  /** Called with each piece of assistant text as it is generated. */
  onText: (delta: string) => void;
  /**
   * Called when text already sent through onText turned out to precede a tool call. Such text is the
   * model thinking aloud; the real answer comes after the tool result and usually says it again,
   * so the caller should drop what it has shown. The returned text never includes discarded text.
   */
  onDiscard?: () => void;
  /** Executes a tool with already-validated input and returns the result the model should see. */
  runTool: (name: string, input: unknown) => Promise<string>;
  /**
   * Lets a turn end without a second model round. When the model wrote its reply and called tools in
   * the same response, and this returns true for every one of those calls, the reply stands as written.
   * Otherwise the text is discarded and the model is asked again with the tool results.
   */
  canFinishAfter?: (tool: string, result: string, text: string) => boolean;
  /**
   * Makes the first response of the turn a tool call. A model that answers without its thinking phase
   * is quick but tends to say "saved" without saving; having to pick a tool first makes it look at
   * what there is to record. The tool list must then include one that means "nothing to do".
   */
  toolFirst?: boolean;
  signal?: AbortSignal;
}

export interface AiAttachment {
  mediaType: string;
  data: Buffer;
}

export interface ExtractParams<T> {
  /** Stable task name, used for logs and by the scripted test provider. */
  task: string;
  tier: AiTier;
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  attachments?: AiAttachment[];
  signal?: AbortSignal;
  /** OpenRouter model id to try before the tier's own list, for a task one model is known to do faster. */
  preferModel?: string;
  /** Puts live web search results in front of the model before it answers. */
  webSearch?: { maxResults: number };
  /** Receives the pages the web search returned, so a caller can check that links in the answer are real. */
  onSources?: (sources: WebSource[]) => void;
}

/** A page returned by the web search. */
export interface WebSource {
  url: string;
  title: string;
  /** The text shown under the link, when the search was ours and we have it. */
  snippet?: string;
}

export interface AiProvider {
  readonly name: string;
  isConfigured(): boolean;
  /** How long one request to this provider may take, when it differs from the general AI timeout. */
  readonly timeoutMs?: number;
  /** Whether the provider can be reached right now, for the health check. Absent means "assume yes". */
  status?(): { ok: boolean; detail?: string };
  /** Runs one assistant turn, including any tool calls, and resolves with the full assistant text. */
  chat(params: ChatParams): Promise<string>;
  /** Returns data matching `schema`. Implementations validate before returning. */
  extract<T>(params: ExtractParams<T>): Promise<T>;
}

/** Any failure to get a usable answer from a provider (network, quota, refusal, bad output). */
export class AiError extends Error {
  constructor(
    message: string,
    readonly provider: string,
    override readonly cause?: unknown,
  ) {
    super(message);
  }
}

/** Upper bound on model→tool→model round trips in a single chat turn. */
export const MAX_TOOL_ROUNDS = 6;
