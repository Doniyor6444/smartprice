import { SearxngSearcher } from './web-searcher';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { FakeAiProvider } from './fake.provider';
import { OllamaProvider } from './ollama.provider';
import { OpenRouterProvider } from './openrouter.provider';
import { AiError, AiProvider, ChatParams, ExtractParams } from './types';

/** Lets tests hand the service a ready list of providers. */
export const AI_PROVIDER_LIST = Symbol('AI_PROVIDER_LIST');

/**
 * The real providers named in AI_PROVIDERS, in that order, leaving out any that is not set up
 * (no server address, no key). Adding a provider means a class implementing AiProvider and a line here.
 */
export function buildProviders(config: AppConfig): AiProvider[] {
  const known: Record<AppConfig['AI_PROVIDERS'][number], () => AiProvider> = {
    ollama: () => new OllamaProvider(config, Date.now, config.WEB_SEARCH_URL ? new SearxngSearcher(config.WEB_SEARCH_URL) : null),
    openrouter: () => new OpenRouterProvider(config),
  };
  return [...new Set(config.AI_PROVIDERS)].map((name) => known[name]()).filter((provider) => provider.isConfigured());
}

/**
 * Single entry point to language models. Requests go to the first configured provider; when it fails
 * or cannot do the task (a local model cannot search the web), the next one is asked. Tests swap in
 * the scripted provider.
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly providers: AiProvider[];
  readonly fake = new FakeAiProvider();

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Optional() @Inject(AI_PROVIDER_LIST) providers?: AiProvider[],
  ) {
    this.providers = providers ?? (config.AI_PROVIDER === 'fake' ? [this.fake] : buildProviders(config));
    if (this.providers.length === 0) this.logger.warn('No AI provider is set up (OLLAMA_BASE_URL or OPENROUTER_API_KEY); AI features will use fallbacks');
    else this.logger.log(`AI providers, in order: ${this.providers.map((p) => p.name).join(', ')}`);
  }

  get available(): boolean {
    return this.providers.length > 0;
  }

  /** Name of the provider that is asked first, or null when there is none. */
  get primary(): string | null {
    return this.providers[0]?.name ?? null;
  }

  /** Each provider and whether it can be reached right now, in the order they are asked. */
  status(): Array<{ name: string; ok: boolean }> {
    return this.providers.map((provider) => ({ name: provider.name, ok: provider.status?.().ok ?? true }));
  }

  async chat(params: ChatParams): Promise<string> {
    let emitted = false;
    const guarded: ChatParams = {
      ...params,
      onText: (delta) => {
        emitted = true;
        params.onText(delta);
      },
      runTool: (name, input) => {
        emitted = true; // a tool may already have changed state; never replay the turn
        return params.runTool(name, input);
      },
    };
    // A chat turn spans several model rounds, so it gets three times one request's allowance.
    return this.withFallback('chat', params.signal, 3, (provider, signal) => provider.chat({ ...guarded, signal }), () => !emitted);
  }

  async extract<T>(params: ExtractParams<T>): Promise<T> {
    return this.withFallback(params.task, params.signal, 1, (provider, signal) => provider.extract({ ...params, signal }), () => true);
  }

  /** Every provider gets its own time allowance: a slow first provider must not leave the next one with none. */
  private async withFallback<T>(
    task: string,
    callerSignal: AbortSignal | undefined,
    rounds: number,
    run: (provider: AiProvider, signal: AbortSignal) => Promise<T>,
    mayRetry: () => boolean,
  ): Promise<T> {
    let lastError: AiError = new AiError('no AI provider is configured', 'none');
    for (const provider of this.providers) {
      const signal = callerSignal ?? AbortSignal.timeout((provider.timeoutMs ?? this.config.AI_TIMEOUT_MS) * rounds);
      try {
        return await run(provider, signal);
      } catch (error) {
        lastError = error instanceof AiError ? error : new AiError(String(error), provider.name, error);
        this.logger.warn(`${provider.name} failed on ${task}: ${lastError.message}`);
        if (!mayRetry() || callerSignal?.aborted) break;
      }
    }
    throw lastError;
  }
}
