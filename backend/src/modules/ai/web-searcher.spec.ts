import { createServer, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { SearxngSearcher } from './web-searcher';

describe('SearxngSearcher', () => {
  let server: Server;
  let url: string;
  let seen: URL[];
  let reply: { status: number; body: string };

  beforeEach(async () => {
    seen = [];
    reply = { status: 200, body: '{"results":[]}' };
    server = createServer((request, response) => {
      seen.push(new URL(request.url ?? '', 'http://x'));
      response.writeHead(reply.status, { 'content-type': 'application/json' }).end(reply.body);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it('asks for JSON results and returns link, title and snippet, without repeats or non-web links', async () => {
    reply.body = JSON.stringify({
      results: [
        { url: 'https://uzum.uz/shakar', title: 'Shakar 1 kg', content: "Shakar 1 kg — 12 500 so'm" },
        { url: 'https://uzum.uz/shakar', title: 'Shakar 1 kg (again)', content: 'x' },
        { url: 'ftp://files.example/price.xls', title: 'List', content: 'x' },
        { url: 'https://olx.uz/q-shakar', title: 'Shakar', content: null },
        { url: 'https://korzinka.uz/s', title: '', content: 'y' },
      ],
    });
    const results = await new SearxngSearcher(`${url}/`).search('shakar narxi', 2);
    expect(results).toEqual([
      { url: 'https://uzum.uz/shakar', title: 'Shakar 1 kg', snippet: "Shakar 1 kg — 12 500 so'm" },
      { url: 'https://olx.uz/q-shakar', title: 'Shakar', snippet: '' },
    ]);
    expect(seen[0].pathname).toBe('/search');
    expect(seen[0].searchParams.get('q')).toBe('shakar narxi');
    expect(seen[0].searchParams.get('format')).toBe('json');
  });

  it('fails loudly when the search service does not answer properly', async () => {
    reply = { status: 429, body: 'Too Many Requests' };
    await expect(new SearxngSearcher(url).search('shakar', 5)).rejects.toThrow(/429/);
    reply = { status: 200, body: '<html>captcha</html>' };
    await expect(new SearxngSearcher(url).search('shakar', 5)).rejects.toThrow();
  });
});
