import { Content, FunctionDeclaration, GoogleGenAI, Part } from '@google/genai';
import type { AppConfig } from '../../common/config';
import { jsonSchemaOf } from '../../common/zod';
import { AiError, AiProvider, AiTier, ChatParams, ExtractParams, MAX_TOOL_ROUNDS } from './types';

/** Model named in the SDK's own README; override with GEMINI_MODEL_MAIN / GEMINI_MODEL_FAST. */
const DEFAULT_MODEL = 'gemini-3.8-flash';

export class GeminiProvider implements AiProvider {
  readonly name = 'gemini';
  private client?: GoogleGenAI;

  constructor(private readonly config: AppConfig) {}

  isConfigured(): boolean {
    return Boolean(this.config.GEMINI_API_KEY);
  }

  private get api(): GoogleGenAI {
    this.client ??= new GoogleGenAI({ apiKey: this.config.GEMINI_API_KEY });
    return this.client;
  }

  private model(tier: AiTier): string {
    return (tier === 'main' ? this.config.GEMINI_MODEL_MAIN : this.config.GEMINI_MODEL_FAST) ?? DEFAULT_MODEL;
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

    try {
      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        const stream = await this.api.models.generateContentStream({
          model: this.model(params.tier),
          contents,
          config: {
            systemInstruction: params.system,
            tools: functionDeclarations.length ? [{ functionDeclarations }] : undefined,
            abortSignal: params.signal,
          },
        });

        const modelParts: Part[] = [];
        for await (const chunk of stream) {
          for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
            modelParts.push(part); // kept verbatim so call metadata survives the round trip
            if (part.text && !part.thought) {
              text += part.text;
              params.onText(part.text);
            }
          }
        }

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
      const response = await this.api.models.generateContent({
        model: this.model(params.tier),
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction: params.system,
          responseMimeType: 'application/json',
          responseJsonSchema: jsonSchemaOf(params.schema),
          abortSignal: params.signal,
        },
      });
      const raw = response.text;
      if (!raw) throw new AiError('model returned no output', this.name);
      return params.schema.parse(JSON.parse(raw));
    } catch (error) {
      throw toAiError(error, this.name);
    }
  }
}

function toAiError(error: unknown, provider: string): AiError {
  if (error instanceof AiError) return error;
  return new AiError(error instanceof Error ? error.message : String(error), provider, error);
}
