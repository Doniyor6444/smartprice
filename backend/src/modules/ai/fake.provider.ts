import { AiError, AiProvider, ChatParams, ExtractParams } from './types';

export type FakeChatStep = { text: string } | { tool: string; input: unknown };
type ExtractHandler = (params: ExtractParams<unknown>) => unknown;

/**
 * Scripted provider for tests and key-less local runs. Chat turns are consumed from a queue;
 * extraction is answered by per-task handlers. With nothing scripted it fails like a real
 * provider outage, which exercises the callers' fallbacks.
 */
export class FakeAiProvider implements AiProvider {
  readonly name = 'fake';
  private readonly chatQueue: FakeChatStep[][] = [];
  private readonly extractHandlers = new Map<string, ExtractHandler>();
  readonly chatCalls: ChatParams[] = [];
  readonly extractCalls: ExtractParams<unknown>[] = [];

  isConfigured(): boolean {
    return true;
  }

  /** Scripts the next assistant turn: text pieces and tool calls, in order. */
  enqueueChat(steps: FakeChatStep[]): this {
    this.chatQueue.push(steps);
    return this;
  }

  onExtract(task: string, handler: ExtractHandler): this {
    this.extractHandlers.set(task, handler);
    return this;
  }

  reset(): void {
    this.chatQueue.length = 0;
    this.extractHandlers.clear();
    this.chatCalls.length = 0;
    this.extractCalls.length = 0;
  }

  async chat(params: ChatParams): Promise<string> {
    this.chatCalls.push(params);
    const steps = this.chatQueue.shift();
    if (!steps) throw new AiError('no AI provider is configured (set OPENROUTER_API_KEY)', this.name);

    let text = '';
    for (const step of steps) {
      if ('text' in step) {
        text += step.text;
        params.onText(step.text);
        continue;
      }
      const tool = params.tools.find((t) => t.name === step.tool);
      if (!tool) throw new AiError(`scripted call to unknown tool ${step.tool}`, this.name);
      const output = await params.runTool(step.tool, tool.schema.parse(step.input));
      if (text && !params.canFinishAfter?.(step.tool, output, text)) {
        // Like the real provider: text written before a tool call that needs a follow-up is dropped.
        text = '';
        params.onDiscard?.();
      }
    }
    return text;
  }

  async extract<T>(params: ExtractParams<T>): Promise<T> {
    this.extractCalls.push(params as ExtractParams<unknown>);
    const handler = this.extractHandlers.get(params.task);
    if (!handler) throw new AiError(`no AI provider is configured (task ${params.task})`, this.name);
    return params.schema.parse(handler(params as ExtractParams<unknown>));
  }
}
