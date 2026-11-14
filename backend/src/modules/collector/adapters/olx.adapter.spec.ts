import { readFileSync } from 'fs';
import { join } from 'path';
import { FetchFn } from './http';
import { OlxAdapter } from './olx.adapter';

const FIXTURES = join(__dirname, '../../../../test/fixtures/collector');
const futbolka = readFileSync(join(FIXTURES, 'olx-offers-futbolka.json'), 'utf8');
const tort = readFileSync(join(FIXTURES, 'olx-offers-tort.json'), 'utf8');

function jsonFetch(...bodies: string[]): jest.MockedFunction<FetchFn> {
  const fn = jest.fn<ReturnType<FetchFn>, Parameters<FetchFn>>();
  for (const body of bodies) {
    fn.mockResolvedValueOnce(new Response(body, { status: 200, headers: { 'content-type': 'application/json' } }));
  }
  return fn;
}

describe('OlxAdapter', () => {
  it('parses a real offers response (query "futbolka")', async () => {
    const fetchFn = jsonFetch(futbolka);
    // the fixture was fetched with limit=10 and holds 13 rows (10 organic + 3 promoted)
    const rows = await new OlxAdapter(fetchFn).search('futbolka', { limit: 13 });

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(rows).toHaveLength(13);
    expect(rows.every((r) => r.sourceType === 'site' && r.sourceName === 'OLX')).toBe(true);
    expect(new Set(rows.map((r) => r.url)).size).toBe(13);

    expect(rows[2]).toMatchObject({
      title: 'Футболка Chrome Hearts',
      price: 59_000,
      shopName: 'kamol',
      region: 'Jizzax',
      url: 'https://www.olx.uz/d/oz/obyavlenie/futbolka-chrome-hearts-ID4s4As.html',
    });
    expect(rows[5]).toMatchObject({
      title: 'Futbolka Optom new',
      price: 45_000,
      region: 'Samarqand',
      url: 'https://www.olx.uz/d/oz/obyavlenie/futbolka-optom-new-ID41OXU.html',
    });
    expect(rows[11]).toMatchObject({
      title: 'Базовая белая футболка Uniqlo',
      price: 50_000,
      shopName: 'Рания',
      region: 'Toshkent',
      url: 'https://www.olx.uz/d/oz/obyavlenie/bazovaya-belaya-futbolka-uniqlo-ID4uRI2.html',
    });
  });

  it('leaves price undefined for offers without a price param (job / service ads)', async () => {
    const rows = await new OlxAdapter(jsonFetch(futbolka)).search('futbolka', { limit: 13 });
    expect(rows[3].title).toBe('Malakali tikuvchilarni ishga qabul qilamiz mujiskoy futbolka tikiladi');
    expect(rows[3].price).toBeUndefined();
    expect(rows[4].price).toBeUndefined();
  });

  it('puts the description into text without HTML', async () => {
    const rows = await new OlxAdapter(jsonFetch(futbolka)).search('futbolka', { limit: 13 });
    for (const row of rows) {
      expect(row.text.startsWith(row.title)).toBe(true);
      expect(row.text).not.toMatch(/<br|<p>|&nbsp;/i);
      expect(row.text.length).toBeLessThanOrEqual(2000);
    }
  });

  it("uses OLX's own so'm conversion for dollar (UYE) offers", async () => {
    const rows = await new OlxAdapter(jsonFetch(tort)).search('tort', { limit: 10 });
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      title: '3 xonali kunlik kvartira Дархан квартира посуточно',
      price: 650_000,
      shopName: 'Iskandar',
    });
    // 400 у.е. in the source, 4 811 440 сум on the site
    expect(rows[1]).toMatchObject({
      title: 'Pech dxovka pishiriq uchun dxovka pechka pich tort pishiradigan pech',
      price: 4_811_440,
      shopName: 'HICH PRO',
      url: 'https://www.olx.uz/d/obyavlenie/pech-dxovka-pishiriq-uchun-dxovka-pechka-pich-tort-pishiradigan-pech-ID4pgTc.html',
    });
  });

  it('respects limit and sends one request with a browser User-Agent and a signal', async () => {
    const fetchFn = jsonFetch(futbolka);
    const rows = await new OlxAdapter(fetchFn).search(' futbolka ', { limit: 5 });
    expect(rows).toHaveLength(5);
    expect(fetchFn).toHaveBeenCalledTimes(1);

    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('https://www.olx.uz/api/v1/offers/?query=futbolka&limit=5&offset=0');
    expect(new Headers(init?.headers).get('user-agent')).toMatch(/Mozilla\/5\.0/);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('paginates only when limit needs it and de-duplicates offers', async () => {
    const page = JSON.parse(futbolka) as { data: unknown[] };
    const first = JSON.stringify({ ...page, data: page.data.slice(0, 8) });
    const second = JSON.stringify({ ...page, data: page.data.slice(6) });
    const fetchFn = jsonFetch(first, second);

    const rows = await new OlxAdapter(fetchFn).search('futbolka', { limit: 12 });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(fetchFn.mock.calls[1][0]).toContain('offset=12');
    expect(rows).toHaveLength(12);
    expect(new Set(rows.map((r) => r.url)).size).toBe(12);
  });

  it('skips broken rows instead of throwing', async () => {
    const page = JSON.parse(futbolka) as { data: unknown[] };
    const body = JSON.stringify({
      data: [null, 42, { title: 'no url' }, { url: 'https://www.olx.uz/x', title: '' }, page.data[2]],
    });
    const rows = await new OlxAdapter(jsonFetch(body)).search('futbolka', { limit: 10 });
    expect(rows.map((r) => r.title)).toEqual(['Футболка Chrome Hearts']);
  });

  it('throws when the whole request fails', async () => {
    const http500: FetchFn = async () => new Response('oops', { status: 500 });
    await expect(new OlxAdapter(http500).search('tort', { limit: 5 })).rejects.toThrow(/HTTP 500/);

    const network: FetchFn = async () => {
      throw new TypeError('fetch failed');
    };
    await expect(new OlxAdapter(network).search('tort', { limit: 5 })).rejects.toThrow('fetch failed');

    const notJson: FetchFn = async () => new Response('<html></html>', { status: 200 });
    await expect(new OlxAdapter(notJson).search('tort', { limit: 5 })).rejects.toThrow();
  });

  it('makes no request for an empty query', async () => {
    const fetchFn = jsonFetch();
    expect(await new OlxAdapter(fetchFn).search('  ', { limit: 5 })).toEqual([]);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
