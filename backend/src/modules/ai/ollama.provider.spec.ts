import { createServer, IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { z } from 'zod';
import { loadConfig } from '../../common/config';
import { OllamaProvider } from './ollama.provider';
import type { ChatParams } from './types';

type Handler = (body: any, request: IncomingMessage, response: ServerResponse) => void;

/** A stand-in for the Ollama server: answers /api/version and plays scripted /api/chat replies in order. */
class FakeOllama {
  readonly chatBodies: any[] = [];
  versionStatus = 200;
  versionCalls = 0;
  private readonly script: Handler[] = [];
  private server!: Server;
  url = '';

  async start(): Promise<void> {
    this.server = createServer((request, response) => {
      if (request.url === '/api/version') {
        this.versionCalls++;
        response.writeHead(this.versionStatus, { 'content-type': 'application/json' }).end('{"version":"0.12.0"}');
        return;
      }
      let raw = '';
      request.on('data', (chunk) => (raw += chunk));
      request.on('end', () => {
        const body = JSON.parse(raw);
        this.chatBodies.push(body);
        const next = this.script.shift();
        if (!next) return void response.writeHead(500).end('{"error":"no scripted reply"}');
        next(body, request, response);
      });
    });
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  stop(): Promise<void> {
    return new Promise((resolve) => this.server.close(() => resolve()));
  }

  /** One non-streamed reply whose message content is `content`. */
  json(content: string): this {
    this.script.push((_body, _request, response) => response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ message: { role: 'assistant', content }, done: true, done_reason: 'stop' })));
    return this;
  }

  /** One streamed reply made of the given message fragments. */
  stream(...messages: Array<Record<string, unknown>>): this {
    this.script.push((_body, _request, response) => {
      response.writeHead(200, { 'content-type': 'application/x-ndjson' });
      for (const message of messages) response.write(`${JSON.stringify({ message: { role: 'assistant', content: '', ...message }, done: false })}\n`);
      response.end(`${JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop' })}\n`);
    });
    return this;
  }

  raw(handler: Handler): this {
    this.script.push(handler);
    return this;
  }
}

const schema = z.object({ amount: z.number(), unit: z.string() });

describe('OllamaProvider', () => {
  let ollama: FakeOllama;
  let clock: number;
  let provider: OllamaProvider;
  const make = (overrides: Record<string, string> = {}) =>
    new OllamaProvider(loadConfig({ DATABASE_URL: 'x', OLLAMA_BASE_URL: ollama.url, OLLAMA_MODEL: 'qwen3:8b', ...overrides }), () => clock);
  const extract = (extra: Record<string, unknown> = {}) => provider.extract({ task: 'answer', tier: 'fast', system: 'Read the answer.', prompt: '45 ming, dona', schema, ...extra });
  const chatParams = (extra: Partial<ChatParams> = {}): ChatParams => ({
    tier: 'main',
    system: 'state',
    systemStatic: 'rules',
    messages: [{ role: 'user', content: 'salom' }],
    tools: [{ name: 'add_cost', description: 'Record a cost', schema: z.object({ amount: z.number().int() }) }],
    onText: () => undefined,
    runTool: async () => 'ok',
    ...extra,
  });

  beforeEach(async () => {
    clock = 1_000_000;
    ollama = new FakeOllama();
    await ollama.start();
    provider = make();
  });
  afterEach(() => ollama.stop());

  it('is configured only when a server address is set', () => {
    expect(provider.isConfigured()).toBe(true);
    expect(new OllamaProvider(loadConfig({ DATABASE_URL: 'x' })).isConfigured()).toBe(false);
  });

  describe('extract', () => {
    it('asks for schema-shaped JSON with thinking off and returns the validated data', async () => {
      ollama.json('{"amount": 45000, "unit": "dona"}');
      expect(await extract()).toEqual({ amount: 45000, unit: 'dona' });
      const [body] = ollama.chatBodies;
      expect(body).toMatchObject({ model: 'qwen3:8b', stream: false, think: false, keep_alive: '30m' });
      expect(body.format).toMatchObject({ type: 'object', properties: { amount: { type: 'number' } } });
      expect(body.messages).toEqual([
        { role: 'system', content: 'Read the answer.' },
        { role: 'user', content: '45 ming, dona' },
      ]);
    });

    it('asks once more when the answer does not fit the schema, saying what was wrong', async () => {
      ollama.json('{"amount": "ko\'p"}').json('```json\n{"amount": 45000, "unit": "dona"}\n```');
      expect(await extract()).toEqual({ amount: 45000, unit: 'dona' });
      expect(ollama.chatBodies).toHaveLength(2);
      expect(ollama.chatBodies[1].messages).toHaveLength(4);
      expect(ollama.chatBodies[1].messages[2]).toEqual({ role: 'assistant', content: '{"amount": "ko\'p"}' });
    });

    it('gives up after the second unusable answer', async () => {
      ollama.json('not json').json('still not json');
      await expect(extract()).rejects.toMatchObject({ provider: 'ollama' });
      expect(ollama.chatBodies).toHaveLength(2);
    });

    it('searches the web itself and reads the results, since the model cannot', async () => {
      const asked: Array<[string, number]> = [];
      const searcher = { search: async (query: string, max: number) => (asked.push([query, max]), [{ url: 'https://uzum.uz/shakar', title: 'Shakar 1 kg', snippet: "12 500 so'm" }]) };
      provider = new OllamaProvider(loadConfig({ DATABASE_URL: 'x', OLLAMA_BASE_URL: ollama.url }), () => clock, searcher);
      ollama.json('{"amount":12500,"unit":"kg"}');
      const sources: unknown[] = [];
      const result = await extract({ prompt: 'shakar narxi Toshkent', webSearch: { maxResults: 7 }, onSources: (found: unknown[]) => sources.push(...found) });
      expect(result).toEqual({ amount: 12500, unit: 'kg' });
      expect(asked).toEqual([['shakar narxi Toshkent', 7]]);
      expect(sources).toEqual([{ url: 'https://uzum.uz/shakar', title: 'Shakar 1 kg', snippet: "12 500 so'm" }]);
      const prompt = ollama.chatBodies[0].messages[1].content;
      expect(prompt).toContain('shakar narxi Toshkent');
      expect(prompt).toContain('https://uzum.uz/shakar');
      expect(prompt).toContain("12 500 so'm");
    });

    it('reports its search results only once its own answer stands, and does not search while the model is away', async () => {
      const searcher = { calls: 0, search: async () => (searcher.calls++, [{ url: 'https://uzum.uz/s', title: 'Shakar', snippet: "12 500 so'm" }]) };
      provider = new OllamaProvider(loadConfig({ DATABASE_URL: 'x', OLLAMA_BASE_URL: ollama.url }), () => clock, searcher);
      ollama.json('not json').json('still not json');
      const sources: unknown[] = [];
      // Another provider answers next from its own search; our results must not be held against its offers.
      await expect(extract({ webSearch: { maxResults: 5 }, onSources: (found: unknown[]) => sources.push(...found) })).rejects.toMatchObject({ provider: 'ollama' });
      expect(sources).toEqual([]);

      const dead = new OllamaProvider(loadConfig({ DATABASE_URL: 'x', OLLAMA_BASE_URL: 'http://127.0.0.1:9' }), () => clock, searcher);
      searcher.calls = 0;
      await expect(dead.extract({ task: 'answer', tier: 'fast', system: 's', prompt: 'p', schema, webSearch: { maxResults: 5 } })).rejects.toMatchObject({ provider: 'ollama' });
      expect(searcher.calls).toBe(0);
    });

    it('passes a web search on when it has no search service or the search found nothing', async () => {
      await expect(extract({ webSearch: { maxResults: 5 } })).rejects.toMatchObject({ provider: 'ollama', message: expect.stringContaining('no web search') });
      provider = new OllamaProvider(loadConfig({ DATABASE_URL: 'x', OLLAMA_BASE_URL: ollama.url }), () => clock, { search: async () => [] });
      await expect(extract({ webSearch: { maxResults: 5 } })).rejects.toMatchObject({ provider: 'ollama', message: expect.stringContaining('nothing') });
      provider = new OllamaProvider(loadConfig({ DATABASE_URL: 'x', OLLAMA_BASE_URL: ollama.url }), () => clock, { search: async () => Promise.reject(new Error('search down')) });
      await expect(extract({ webSearch: { maxResults: 5 } })).rejects.toMatchObject({ provider: 'ollama', message: expect.stringContaining('search down') });
      expect(ollama.chatBodies).toHaveLength(0);
    });

    it('refuses work a local model cannot do, without calling the server', async () => {
      await expect(extract({ webSearch: { maxResults: 5 } })).rejects.toMatchObject({ provider: 'ollama' });
      await expect(extract({ attachments: [{ mediaType: 'image/png', data: Buffer.from('x') }] })).rejects.toMatchObject({ provider: 'ollama' });
      expect(ollama.chatBodies).toHaveLength(0);
      expect(ollama.versionCalls).toBe(0);
    });

    it('reports a server error', async () => {
      ollama.raw((_b, _r, response) => response.writeHead(500, { 'content-type': 'application/json' }).end('{"error":"model not found"}'));
      await expect(extract()).rejects.toThrow(/model not found/);
    });
  });

  describe('when the server is unreachable', () => {
    it('steps aside for a minute instead of making every request wait, then tries again', async () => {
      ollama.versionStatus = 503;
      await expect(extract()).rejects.toMatchObject({ provider: 'ollama' });
      expect(provider.status().ok).toBe(false);
      await expect(extract()).rejects.toThrow(/unavailable/);
      expect(ollama.versionCalls).toBe(1); // the second request did not touch the network

      clock += 61_000;
      ollama.versionStatus = 200;
      ollama.json('{"amount": 1, "unit": "kg"}');
      expect(await extract()).toEqual({ amount: 1, unit: 'kg' });
      expect(provider.status().ok).toBe(true);
    });

    it('does not check the server again while it has answered recently', async () => {
      ollama.json('{"amount": 1, "unit": "kg"}').json('{"amount": 2, "unit": "kg"}');
      await extract();
      await extract();
      expect(ollama.versionCalls).toBe(1);
    });

    it('fails fast on a closed port', async () => {
      const dead = new OllamaProvider(loadConfig({ DATABASE_URL: 'x', OLLAMA_BASE_URL: 'http://127.0.0.1:9' }), () => clock);
      const started = Date.now();
      await expect(dead.extract({ task: 't', tier: 'fast', system: 's', prompt: 'p', schema })).rejects.toMatchObject({ provider: 'ollama' });
      expect(Date.now() - started).toBeLessThan(4000);
    });
  });

  describe('a slow answer is not an unreachable server', () => {
    const slow = (ms: number, content: string) =>
      ollama.raw((_b, _r, response) => void setTimeout(() => response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ message: { content }, done: true })), ms));

    it('keeps the provider in service after the caller\'s deadline or cancellation', async () => {
      slow(300, '{"amount": 1, "unit": "kg"}');
      await expect(extract({ signal: AbortSignal.timeout(50) })).rejects.toMatchObject({ provider: 'ollama' });
      expect(provider.status().ok).toBe(true);
      ollama.json('{"amount": 2, "unit": "kg"}');
      expect(await extract()).toEqual({ amount: 2, unit: 'kg' });
    });

    it('keeps the provider in service when the retry runs out of time', async () => {
      slow(150, 'not json');
      slow(150, 'not json either');
      await expect(extract({ signal: AbortSignal.timeout(220) })).rejects.toMatchObject({ provider: 'ollama' });
      expect(provider.status().ok).toBe(true);
    });
  });

  describe('chat', () => {
    it('does not pass off a reply that was cut short as complete', async () => {
      ollama.raw((_b, _r, response) => response.writeHead(200, { 'content-type': 'application/x-ndjson' }).end('{"message":{"content":"Rahmat, yozib "},"done":false}\n'));
      await expect(provider.chat(chatParams())).rejects.toThrow(/cut short/);
    });

    it('streams the reply as it is written and returns the whole text', async () => {
      ollama.stream({ content: 'Assalomu ' }, { content: 'alaykum!' });
      const pieces: string[] = [];
      const text = await provider.chat(chatParams({ onText: (delta) => pieces.push(delta) }));
      expect(text).toBe('Assalomu alaykum!');
      expect(pieces).toEqual(['Assalomu ', 'alaykum!']);
      const [body] = ollama.chatBodies;
      expect(body).toMatchObject({ stream: true, think: false });
      expect(body.messages[0]).toEqual({ role: 'system', content: 'rules\n\nstate' });
      expect(body.tools[0]).toMatchObject({ type: 'function', function: { name: 'add_cost', parameters: { type: 'object' } } });
    });

    it('runs a tool the model calls and continues with the result', async () => {
      ollama.stream({ tool_calls: [{ function: { name: 'add_cost', arguments: { amount: 45000 } } }] }).stream({ content: 'Yozib oldim.' });
      const calls: Array<[string, unknown]> = [];
      const text = await provider.chat(chatParams({ runTool: async (name, input) => (calls.push([name, input]), 'saved') }));
      expect(text).toBe('Yozib oldim.');
      expect(calls).toEqual([['add_cost', { amount: 45000 }]]);
      const second = ollama.chatBodies[1].messages;
      expect(second.at(-2)).toMatchObject({ role: 'assistant', tool_calls: [{ function: { name: 'add_cost', arguments: { amount: 45000 } } }] });
      expect(second.at(-1)).toEqual({ role: 'tool', tool_name: 'add_cost', content: 'saved' });
    });

    it('accepts tool arguments sent as a JSON string and tells the model when arguments are wrong', async () => {
      ollama
        .stream({ tool_calls: [{ function: { name: 'add_cost', arguments: '{"amount": 7000}' } }, { function: { name: 'add_cost', arguments: { amount: 'besh' } } }, { function: { name: 'no_such_tool', arguments: {} } }] })
        .stream({ content: 'Tayyor.' });
      const calls: unknown[] = [];
      await provider.chat(chatParams({ runTool: async (_name, input) => (calls.push(input), 'saved') }));
      expect(calls).toEqual([{ amount: 7000 }]);
      const results = ollama.chatBodies[1].messages.filter((m: { role: string }) => m.role === 'tool');
      expect(results).toHaveLength(3);
      expect(results[1].content).toMatch(/invalid/i);
      expect(results[2].content).toMatch(/unknown tool/i);
    });

    it('discards text written before a tool call, unless the caller says the reply can stand', async () => {
      ollama.stream({ content: 'Hozir yozaman. ' }, { tool_calls: [{ function: { name: 'add_cost', arguments: { amount: 1 } } }] }).stream({ content: 'Yozildi.' });
      const onDiscard = jest.fn();
      expect(await provider.chat(chatParams({ onDiscard }))).toBe('Yozildi.');
      expect(onDiscard).toHaveBeenCalledTimes(1);

      ollama.stream({ content: 'Yozib oldim, davom etamiz.' }, { tool_calls: [{ function: { name: 'add_cost', arguments: { amount: 1 } } }] });
      const before = ollama.chatBodies.length;
      expect(await provider.chat(chatParams({ canFinishAfter: () => true }))).toBe('Yozib oldim, davom etamiz.');
      expect(ollama.chatBodies.length - before).toBe(1); // no second round
    });

    it('stops a model that never stops calling tools', async () => {
      for (let i = 0; i < 10; i++) ollama.stream({ tool_calls: [{ function: { name: 'add_cost', arguments: { amount: 1 } } }] });
      await expect(provider.chat(chatParams())).rejects.toMatchObject({ provider: 'ollama' });
      expect(ollama.chatBodies.length).toBeLessThanOrEqual(7);
    });

    it('reports an error that arrives inside the stream and an empty reply', async () => {
      ollama.raw((_b, _r, response) => response.writeHead(200, { 'content-type': 'application/x-ndjson' }).end('{"error":"out of memory"}\n'));
      await expect(provider.chat(chatParams())).rejects.toThrow(/out of memory/);
      ollama.stream();
      await expect(provider.chat(chatParams())).rejects.toMatchObject({ provider: 'ollama' });
    });
  });
});
