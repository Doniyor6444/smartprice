import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { AppConfig } from '../../common/config';
import { jsonSchemaOf } from '../../common/zod';
import { AiError, AiProvider, AiTier, ChatParams, ExtractParams, MAX_TOOL_ROUNDS } from './types';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const;
type ImageType = (typeof IMAGE_TYPES)[number];

export class AnthropicProvider implements AiProvider {
  readonly name = 'anthropic';
  private client?: Anthropic;

  constructor(private readonly config: AppConfig) {}

  isConfigured(): boolean {
    return Boolean(this.config.ANTHROPIC_API_KEY);
  }

  private get api(): Anthropic {
    this.client ??= new Anthropic({ apiKey: this.config.ANTHROPIC_API_KEY, timeout: this.config.AI_TIMEOUT_MS * 2 });
    return this.client;
  }

  private model(tier: AiTier): string {
    return tier === 'main' ? this.config.ANTHROPIC_MODEL_MAIN : this.config.ANTHROPIC_MODEL_FAST;
  }

  async chat(params: ChatParams): Promise<string> {
    const tools: Anthropic.Tool[] = params.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      input_schema: jsonSchemaOf(tool.schema) as Anthropic.Tool.InputSchema,
      eager_input_streaming: true,
    }));
    const messages: Anthropic.MessageParam[] = params.messages.map((m) => ({ role: m.role, content: m.content }));
    let text = '';
    let jsonRetries = 0;

    try {
      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        const stream = this.api.messages.stream(
          {
            model: this.model(params.tier),
            max_tokens: 16_000,
            // Short conversational turns: low effort keeps time-to-first-word small.
            output_config: { effort: 'low' },
            system: params.system,
            tools,
            messages,
          },
          { signal: params.signal },
        );
        let roundText = '';
        stream.on('text', (delta) => {
          roundText += delta;
          params.onText(delta);
        });

        let message: Anthropic.Message;
        try {
          message = await stream.finalMessage();
          jsonRetries = 0;
        } catch (error) {
          // With eager input streaming a tool input may fail to parse; re-issue that turn.
          if (error instanceof Anthropic.APIError || roundText || jsonRetries++ >= 2) throw error;
          continue;
        }
        text += roundText;

        if (message.stop_reason === 'refusal') throw new AiError('model declined the request', this.name);
        if (message.stop_reason === 'max_tokens') throw new AiError('response truncated', this.name);
        if (message.stop_reason === 'pause_turn') {
          messages.push({ role: 'assistant', content: message.content });
          continue;
        }

        const toolUses = message.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
        if (toolUses.length === 0) return text;

        messages.push({ role: 'assistant', content: message.content });
        const results: Anthropic.ToolResultBlockParam[] = [];
        for (const use of toolUses) {
          const tool = params.tools.find((t) => t.name === use.name);
          const parsed = tool?.schema.safeParse(use.input);
          if (!tool || !parsed?.success) {
            const reason = tool ? JSON.stringify(parsed?.error?.issues) : `unknown tool ${use.name}`;
            results.push({ type: 'tool_result', tool_use_id: use.id, is_error: true, content: `Invalid input: ${reason}` });
            continue;
          }
          results.push({ type: 'tool_result', tool_use_id: use.id, content: await params.runTool(use.name, parsed.data) });
        }
        messages.push({ role: 'user', content: results });
      }
      return text;
    } catch (error) {
      throw toAiError(error, this.name);
    }
  }

  async extract<T>(params: ExtractParams<T>): Promise<T> {
    const content: Anthropic.ContentBlockParam[] = (params.attachments ?? []).map((file) => {
      const data = file.data.toString('base64');
      if (file.mediaType === 'application/pdf') {
        return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } };
      }
      if (!IMAGE_TYPES.includes(file.mediaType as ImageType)) {
        throw new AiError(`unsupported attachment type ${file.mediaType}`, this.name);
      }
      return { type: 'image', source: { type: 'base64', media_type: file.mediaType as ImageType, data } };
    });
    content.push({ type: 'text', text: params.prompt });

    try {
      const response = await this.api.messages.parse(
        {
          model: this.model(params.tier),
          max_tokens: 16_000,
          output_config: { effort: 'low', format: zodOutputFormat(params.schema) },
          system: params.system,
          messages: [{ role: 'user', content }],
        },
        { signal: params.signal },
      );
      if (response.stop_reason === 'refusal') throw new AiError('model declined the request', this.name);
      if (response.parsed_output == null) throw new AiError('model returned no parsable output', this.name);
      return params.schema.parse(response.parsed_output);
    } catch (error) {
      throw toAiError(error, this.name);
    }
  }
}

function toAiError(error: unknown, provider: string): AiError {
  if (error instanceof AiError) return error;
  if (error instanceof Anthropic.RateLimitError) return new AiError('rate limited', provider, error);
  if (error instanceof Anthropic.AuthenticationError) return new AiError('invalid API key', provider, error);
  if (error instanceof Anthropic.APIError) return new AiError(`API error ${error.status ?? ''}: ${error.message}`, provider, error);
  return new AiError(error instanceof Error ? error.message : String(error), provider, error);
}
