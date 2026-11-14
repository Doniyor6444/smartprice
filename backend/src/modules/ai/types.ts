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
  messages: AiChatMessage[];
  tools: AiToolDef[];
  /** Called with each piece of assistant text as it is generated. */
  onText: (delta: string) => void;
  /** Executes a tool with already-validated input and returns the result the model should see. */
  runTool: (name: string, input: unknown) => Promise<string>;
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
}

export interface AiProvider {
  readonly name: string;
  isConfigured(): boolean;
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
