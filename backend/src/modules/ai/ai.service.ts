import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { FakeAiProvider } from './fake.provider';
import { OpenRouterProvider } from './openrouter.provider';
import { AiError, AiProvider, ChatParams, ExtractParams } from './types';

/**
 * Single entry point to language models. All real traffic goes through OpenRouter, which
 * switches between its configured models itself; tests swap in the scripted provider.
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly providers: AiProvider[];
  readonly fake = new FakeAiProvider();

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    const provider: AiProvider = config.AI_PROVIDER === 'fake' ? this.fake : new OpenRouterProvider(config);
    this.providers = provider.isConfigured() ? [provider] : [];
    if (this.providers.length === 0) this.logger.warn('OPENROUTER_API_KEY is not set; AI features will use fallbacks');
    else this.logger.log(`AI provider: ${provider.name}`);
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
