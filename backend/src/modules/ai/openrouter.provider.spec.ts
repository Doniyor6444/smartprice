import { z } from 'zod';
import { loadConfig } from '../../common/config';
import { OpenRouterProvider } from './openrouter.provider';
import { AiError, ChatParams } from './types';

type Body = { model: string; messages: Record<string, unknown>[]; [key: string]: unknown };

const config = loadConfig({
  DATABASE_URL: 'postgresql://x',
  OPENROUTER_API_KEY: 'test-key',
  OPENROUTER_MODEL_MAIN: 'vendor/first,vendor/second',
  OPENROUTER_MODEL_FAST: 'vendor/fast',
});

function sse(chunks: unknown[]): Response {
  const text = [': OPENROUTER PROCESSING', ...chunks.map((c) => `data: ${JSON.stringify(c)}`), 'data: [DONE]'].join('\n\n') + '\n\n';
  // Split mid-line so the parser has to reassemble events across network reads.
  const half = Math.floor(text.length / 2);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(text.slice(0, half)));
      controller.enqueue(new TextEncoder().encode(text.slice(half)));
      controller.close();
    },
  });
  return new Response(stream, { status: 200 });
}

const delta = (d: Record<string, unknown>, finish: string | null = null) => ({ choices: [{ delta: d, finish_reason: finish }] });
const failure = (status: number, message: string) => new Response(JSON.stringify({ error: { message, code: status } }), { status });
const completion = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] }), { status: 200 });

/** Replaces global fetch with scripted responses and records each request body. */
function mockFetch(responses: Response[]): { bodies: Body[]; headers: Headers[] } {
  const seen = { bodies: [] as Body[], headers: [] as Headers[] };
  jest.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
    seen.bodies.push(JSON.parse(String(init?.body)) as Body);
    seen.headers.push(new Headers(init?.headers));
    const next = responses.shift();
    return next ? Promise.resolve(next) : Promise.reject(new Error('unexpected request'));
  });
  return seen;
}

function chatParams(overrides: Partial<ChatParams> = {}): ChatParams {
  return {
    tier: 'main',
    system: 'be brief',
    messages: [{ role: 'user', content: 'salom' }],
    tools: [],
    onText: () => undefined,
    runTool: () => Promise.resolve('ok'),
    ...overrides,
  };
}

describe('OpenRouterProvider', () => {
  afterEach(() => jest.restoreAllMocks());

  it('is configured only when a key is set', () => {
    expect(new OpenRouterProvider(config).isConfigured()).toBe(true);
    expect(new OpenRouterProvider(loadConfig({ DATABASE_URL: 'postgresql://x' })).isConfigured()).toBe(false);
  });

  it('streams text and sends the key, system prompt and first model', async () => {
    const seen = mockFetch([sse([delta({ content: 'Sa' }), delta({ content: 'lom' }, 'stop')])]);
    const pieces: string[] = [];

    const text = await new OpenRouterProvider(config).chat(chatParams({ onText: (d) => pieces.push(d) }));

    expect(text).toBe('Salom');
    expect(pieces).toEqual(['Sa', 'lom']);
    expect(seen.headers[0].get('authorization')).toBe('Bearer test-key');
    expect(seen.bodies[0]).toMatchObject({ model: 'vendor/first', stream: true, reasoning: { effort: 'low' } });
    expect(seen.bodies[0].messages).toEqual([
      { role: 'system', content: 'be brief' },
      { role: 'user', content: 'salom' },
    ]);
  });

  it('runs a tool call assembled from fragments and returns the result and reasoning to the same model', async () => {
    const seen = mockFetch([
      sse([
        delta({ reasoning_details: [{ type: 'reasoning.text', index: 0, text: 'think ' }] }),
        delta({ reasoning_details: [{ type: 'reasoning.text', index: 0, text: 'more', signature: 'sig' }] }),
        delta({ tool_calls: [{ index: 0, id: 'call_1', function: { name: 'add_cost', arguments: '{"amo' } }] }),
        delta({ tool_calls: [{ index: 0, function: { arguments: 'unt":5}' } }] }, 'tool_calls'),
      ]),
      sse([delta({ content: 'Yozildi' }, 'stop')]),
    ]);
    const runTool = jest.fn().mockResolvedValue('saved');

    const text = await new OpenRouterProvider(config).chat(
      chatParams({ tools: [{ name: 'add_cost', description: 'adds a cost', schema: z.object({ amount: z.number() }) }], runTool }),
    );

    expect(text).toBe('Yozildi');
    expect(runTool).toHaveBeenCalledWith('add_cost', { amount: 5 });
    expect(seen.bodies[0].tools).toEqual([expect.objectContaining({ type: 'function', function: expect.objectContaining({ name: 'add_cost' }) })]);
    expect(seen.bodies[1].model).toBe('vendor/first');
    expect(seen.bodies[1].messages.slice(2)).toEqual([
      {
        role: 'assistant',
        content: null,
        tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'add_cost', arguments: '{"amount":5}' } }],
        reasoning_details: [{ type: 'reasoning.text', index: 0, text: 'think more', signature: 'sig' }],
      },
      { role: 'tool', tool_call_id: 'call_1', content: 'saved' },
    ]);
  });

  it('reports invalid tool input back to the model instead of running the tool', async () => {
    const seen = mockFetch([
      sse([delta({ tool_calls: [{ index: 0, id: 'c', function: { name: 'add_cost', arguments: '{"amount":"x"}' } }] }, 'tool_calls')]),
      sse([delta({ content: 'ok' }, 'stop')]),
    ]);
    const runTool = jest.fn();

    await new OpenRouterProvider(config).chat(
      chatParams({ tools: [{ name: 'add_cost', description: '', schema: z.object({ amount: z.number() }) }], runTool }),
    );

    expect(runTool).not.toHaveBeenCalled();
    expect(String(seen.bodies[1].messages.at(-1)?.content)).toContain('Invalid input');
  });

  it('moves to the next model when one is rate limited, then skips it while it cools down', async () => {
    const provider = new OpenRouterProvider(config);
    const seen = mockFetch([failure(429, 'rate limited'), sse([delta({ content: 'a' }, 'stop')]), sse([delta({ content: 'b' }, 'stop')])]);

    expect(await provider.chat(chatParams())).toBe('a');
    expect(await provider.chat(chatParams())).toBe('b');
    expect(seen.bodies.map((b) => b.model)).toEqual(['vendor/first', 'vendor/second', 'vendor/second']);
  });

  it('does not switch models after text has reached the user', async () => {
    const seen = mockFetch([sse([delta({ content: 'half' }), { error: { code: 502, message: 'upstream died' } }])]);

    await expect(new OpenRouterProvider(config).chat(chatParams())).rejects.toBeInstanceOf(AiError);
    expect(seen.bodies).toHaveLength(1);
  });

  it('stops at once on a rejected key', async () => {
    const seen = mockFetch([failure(401, 'No auth credentials found')]);

    await expect(new OpenRouterProvider(config).chat(chatParams())).rejects.toThrow('401 No auth credentials found');
    expect(seen.bodies).toHaveLength(1);
  });

  it('extracts validated JSON, tolerating a code fence, and sends attachments', async () => {
    const seen = mockFetch([completion('```json\n{"price": 12000}\n```')]);

    const result = await new OpenRouterProvider(config).extract({
      task: 'read price',
      tier: 'fast',
      system: 'sys',
      prompt: 'what is the price?',
      schema: z.object({ price: z.number() }),
      attachments: [
        { mediaType: 'image/png', data: Buffer.from('img') },
        { mediaType: 'application/pdf', data: Buffer.from('pdf') },
      ],
    });

    expect(result).toEqual({ price: 12000 });
    expect(seen.bodies[0].model).toBe('vendor/fast');
    expect(seen.bodies[0].response_format).toMatchObject({ type: 'json_schema', json_schema: { name: 'read_price', strict: false } });
    expect(seen.bodies[0].messages[1].content).toEqual([
      { type: 'image_url', image_url: { url: `data:image/png;base64,${Buffer.from('img').toString('base64')}` } },
      { type: 'file', file: { filename: 'document.pdf', file_data: `data:application/pdf;base64,${Buffer.from('pdf').toString('base64')}` } },
      { type: 'text', text: 'what is the price?' },
    ]);
  });

  it('asks the next model when the answer does not match the schema', async () => {
    const seen = mockFetch([completion('{"price": "cheap"}'), completion('{"price": 7}')]);

    const result = await new OpenRouterProvider(config).extract({ task: 't', tier: 'main', system: '', prompt: '', schema: z.object({ price: z.number() }) });

    expect(result).toEqual({ price: 7 });
    expect(seen.bodies.map((b) => b.model)).toEqual(['vendor/first', 'vendor/second']);
  });

  it('omits the OpenRouter-only reasoning field for other gateways', async () => {
    const other = loadConfig({ DATABASE_URL: 'postgresql://x', OPENROUTER_API_KEY: 'k', OPENROUTER_BASE_URL: 'https://gateway.example/v1/' });
    const seen = mockFetch([sse([delta({ content: 'x' }, 'stop')])]);
    const fetchSpy = jest.mocked(globalThis.fetch);

    await new OpenRouterProvider(other).chat(chatParams());

    expect(seen.bodies[0]).not.toHaveProperty('reasoning');
    expect(fetchSpy.mock.calls[0][0]).toBe('https://gateway.example/v1/chat/completions');
  });
});
