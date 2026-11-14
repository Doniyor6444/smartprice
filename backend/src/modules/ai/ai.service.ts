import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { AnthropicProvider } from './anthropic.provider';
import { FakeAiProvider } from './fake.provider';
import { GeminiProvider } from './gemini.provider';
import { AiError, AiProvider, ChatParams, ExtractParams } from './types';

type ProviderName = AppConfig['AI_PROVIDER_MAIN'];

/**
 * Single entry point to language models. Tries the main provider and, when it fails before
 * producing anything the user has seen, the fallback provider.
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly providers: AiProvider[];
  readonly fake = new FakeAiProvider();

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    const byName: Record<ProviderName, AiProvider> = {
      anthropic: new AnthropicProvider(config),
      gemini: new GeminiProvider(config),
      fake: this.fake,
    };
    const order = [config.AI_PROVIDER_MAIN, config.AI_PROVIDER_FALLBACK].filter((n): n is ProviderName => Boolean(n));
    this.providers = [...new Set(order)].map((name) => byName[name]).filter((p) => p.isConfigured());
    if (this.providers.length === 0) this.logger.warn('No AI provider is configured; AI features will use fallbacks');
    else this.logger.log(`AI providers: ${this.providers.map((p) => p.name).join(' → ')}`);
  }

  get available(): boolean {
    return this.providers.length > 0;
  }

  async chat(params: ChatParams): Promise<string> {
    let emitted = false;
    const guarded: ChatParams = {
      ...params,
      signal: params.signal ?? AbortSignal.timeout(this.config.AI_TIMEOUT_MS * 3),
      onText: (delta) => {
        emitted = true;
        params.onText(delta);
      },
      runTool: (name, input) => {
        emitted = true; // a tool may already have changed state; never replay the turn
        return params.runTool(name, input);
      },
    };
    return this.withFallback('chat', (provider) => provider.chat(guarded), () => !emitted);
  }

  async extract<T>(params: ExtractParams<T>): Promise<T> {
    const withTimeout = { ...params, signal: params.signal ?? AbortSignal.timeout(this.config.AI_TIMEOUT_MS) };
    return this.withFallback(params.task, (provider) => provider.extract(withTimeout), () => true);
  }

  private async withFallback<T>(task: string, run: (provider: AiProvider) => Promise<T>, mayRetry: () => boolean): Promise<T> {
    let lastError: AiError = new AiError('no AI provider is configured', 'none');
    for (const provider of this.providers) {
      try {
        return await run(provider);
      } catch (error) {
        lastError = error instanceof AiError ? error : new AiError(String(error), provider.name, error);
        this.logger.warn(`${provider.name} failed on ${task}: ${lastError.message}`);
        if (!mayRetry()) break;
      }
    }
    throw lastError;
  }
}
