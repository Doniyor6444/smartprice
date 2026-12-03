import { z } from 'zod';
import { loadConfig } from '../../common/config';
import { AiService, buildProviders } from './ai.service';
import { AiError, AiProvider, ChatParams, ExtractParams } from './types';

const config = loadConfig({ DATABASE_URL: 'x', AI_TIMEOUT_MS: '1000' });
const schema = z.object({ ok: z.boolean() });
const extractParams: ExtractParams<{ ok: boolean }> = { task: 't', tier: 'fast', system: 's', prompt: 'p', schema };

function provider(name: string, behaviour: { extract?: (params: ExtractParams<unknown>) => Promise<unknown>; chat?: (params: ChatParams) => Promise<string>; ok?: boolean; timeoutMs?: number }): AiProvider & { calls: number } {
  const self = {
    name,
    calls: 0,
    timeoutMs: behaviour.timeoutMs,
    isConfigured: () => true,
    status: () => ({ ok: behaviour.ok ?? true }),
    chat: async (params: ChatParams) => {
      self.calls++;
      return behaviour.chat ? behaviour.chat(params) : 'hello';
    },
    extract: async <T>(params: ExtractParams<T>) => {
      self.calls++;
      return (behaviour.extract ? await behaviour.extract(params as ExtractParams<unknown>) : { ok: true }) as T;
    },
  };
  return self;
}

describe('AiService with several providers', () => {
  it('asks the next provider when the first one fails', async () => {
    const local = provider('ollama', { extract: async () => Promise.reject(new AiError('down', 'ollama')) });
    const hosted = provider('openrouter', { extract: async () => ({ ok: true }) });
    const ai = new AiService(config, [local, hosted]);
    expect(await ai.extract(extractParams)).toEqual({ ok: true });
    expect([local.calls, hosted.calls]).toEqual([1, 1]);
  });

  it('does not bother the second provider when the first answers', async () => {
    const local = provider('ollama', {});
    const hosted = provider('openrouter', {});
    await new AiService(config, [local, hosted]).extract(extractParams);
    expect(hosted.calls).toBe(0);
  });

  it('gives each provider its own time allowance, so a slow first one does not use up the second one\'s', async () => {
    const waitForAbort = (params: ExtractParams<unknown>) =>
      new Promise((_resolve, reject) => params.signal?.addEventListener('abort', () => reject(new AiError('timed out', 'ollama'))));
    const local = provider('ollama', { timeoutMs: 50, extract: waitForAbort });
    let secondSignalAborted: boolean | undefined;
    const hosted = provider('openrouter', {
      extract: async (params) => {
        secondSignalAborted = params.signal?.aborted;
        return { ok: true };
      },
    });
    expect(await new AiService(config, [local, hosted]).extract(extractParams)).toEqual({ ok: true });
    expect(secondSignalAborted).toBe(false);
  });

  it('does not replay a chat turn on another provider once the user has seen text or a tool has run', async () => {
    const local = provider('ollama', {
      chat: async (params) => {
        params.onText('Assalomu');
        throw new AiError('connection lost', 'ollama');
      },
    });
    const hosted = provider('openrouter', {});
    const ai = new AiService(config, [local, hosted]);
    await expect(ai.chat({ tier: 'main', system: '', messages: [], tools: [], onText: () => undefined, runTool: async () => '' })).rejects.toMatchObject({ provider: 'ollama' });
    expect(hosted.calls).toBe(0);
  });

  it('moves a chat turn to the next provider when the first fails before saying anything', async () => {
    const local = provider('ollama', { chat: async () => Promise.reject(new AiError('down', 'ollama')) });
    const hosted = provider('openrouter', { chat: async () => 'salom' });
    const ai = new AiService(config, [local, hosted]);
    expect(await ai.chat({ tier: 'main', system: '', messages: [], tools: [], onText: () => undefined, runTool: async () => '' })).toBe('salom');
  });

  it('reports each provider for the health check and which one answers first', () => {
    const ai = new AiService(config, [provider('ollama', { ok: false }), provider('openrouter', {})]);
    expect(ai.available).toBe(true);
    expect(ai.primary).toBe('ollama');
    expect(ai.status()).toEqual([
      { name: 'ollama', ok: false },
      { name: 'openrouter', ok: true },
    ]);
    expect(new AiService(config, []).available).toBe(false);
  });
});

describe('buildProviders', () => {
  const names = (env: Record<string, string>) => buildProviders(loadConfig({ DATABASE_URL: 'x', ...env })).map((p) => p.name);

  it('keeps the configured order and leaves out providers that are not set up', () => {
    expect(names({ AI_PROVIDERS: 'ollama,openrouter', OLLAMA_BASE_URL: 'http://127.0.0.1:11434', OPENROUTER_API_KEY: 'k' })).toEqual(['ollama', 'openrouter']);
    expect(names({ AI_PROVIDERS: 'openrouter, ollama', OLLAMA_BASE_URL: 'http://127.0.0.1:11434', OPENROUTER_API_KEY: 'k' })).toEqual(['openrouter', 'ollama']);
    expect(names({ AI_PROVIDERS: 'ollama,openrouter', OPENROUTER_API_KEY: 'k' })).toEqual(['openrouter']);
    expect(names({ AI_PROVIDERS: 'ollama,openrouter', OLLAMA_BASE_URL: 'http://127.0.0.1:11434' })).toEqual(['ollama']);
  });

  it('defaults to OpenRouter alone, as before', () => {
    expect(names({ OPENROUTER_API_KEY: 'k', OLLAMA_BASE_URL: 'http://127.0.0.1:11434' })).toEqual(['openrouter']);
    expect(names({})).toEqual([]);
  });

  it('rejects an unknown provider name', () => {
    expect(() => loadConfig({ DATABASE_URL: 'x', AI_PROVIDERS: 'ollama,chatgpt' })).toThrow(/AI_PROVIDERS/);
  });
});
