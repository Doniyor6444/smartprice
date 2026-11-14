import { readFileSync } from 'fs';
import { join } from 'path';
import { FetchFn } from './http';
import { parseChannelPage, TelegramWebAdapter } from './telegram-web.adapter';

const FIXTURES = join(__dirname, '../../../../test/fixtures/collector');
const html = readFileSync(join(FIXTURES, 'telegram-qoqon-futbolka.html'), 'utf8');
const CHANNEL = { channel: 'qoqon_ishlab_chiqarish_bozor', title: "Optim 1chi qo'l" };

const ok = (): Response => new Response(html, { status: 200, headers: { 'content-type': 'text/html' } });
const missing = (): Response => new Response('', { status: 302, headers: { location: 'https://t.me/nope' } });

describe('parseChannelPage', () => {
  const rows = parseChannelPage(html, CHANNEL);

  it('returns one listing per message of a real t.me/s page, newest first', () => {
    expect(rows).toHaveLength(9);
    expect(rows.map((r) => r.url)).toEqual([
      'https://t.me/Qoqon_ishlab_chiqarish_bozor/65338',
      'https://t.me/Qoqon_ishlab_chiqarish_bozor/64796',
      'https://t.me/Qoqon_ishlab_chiqarish_bozor/63394',
      'https://t.me/Qoqon_ishlab_chiqarish_bozor/62717',
      'https://t.me/Qoqon_ishlab_chiqarish_bozor/56644',
      'https://t.me/Qoqon_ishlab_chiqarish_bozor/56643',
      'https://t.me/Qoqon_ishlab_chiqarish_bozor/55745',
      'https://t.me/Qoqon_ishlab_chiqarish_bozor/52261',
      'https://t.me/Qoqon_ishlab_chiqarish_bozor/51660',
    ]);
  });

  it('fills source, shop, title (first line) and full text', () => {
    expect(rows[0]).toEqual({
      sourceType: 'telegram',
      sourceName: '@qoqon_ishlab_chiqarish_bozor',
      shopName: "Optim 1chi qo'l",
      title: 'Futbolka shortik',
      text: 'Futbolka shortik\nYoshi 2-4 yosh\nPachkada 6 ta\nNarxi 20 ming',
      url: 'https://t.me/Qoqon_ishlab_chiqarish_bozor/65338',
    });
    expect(rows[5]).toMatchObject({
      title: '2-3 yosh futbolka',
      text: '2-3 yosh futbolka\nJami 17 ta\nNarxi 4 mingdan',
    });
    expect(rows[8]).toMatchObject({
      title: 'Yoshi 2-4 yosh',
      text: 'Yoshi 2-4 yosh\nPachkada 10 ta\nNarxi 7 ming\nFutbolka sho’rtik',
    });
  });

  it('never sets a structured price', () => {
    expect(rows.every((r) => r.price === undefined)).toBe(true);
  });

  it('falls back to the page header when no title is configured', () => {
    const untitled = parseChannelPage(html, { channel: '@qoqon_ishlab_chiqarish_bozor', title: '' });
    expect(untitled[0].shopName).toBe("Optim 1chi qo'l 👜");
    expect(untitled[0].sourceName).toBe('@qoqon_ishlab_chiqarish_bozor');
  });

  it('trims long first lines to 120 characters and skips messages without text', () => {
    const long = 'x'.repeat(300);
    const page = `
      <div class="tgme_widget_message" data-post="shop/1">
        <div class="tgme_widget_message_text">${long}<br>Narxi 5 ming</div>
        <a class="tgme_widget_message_date" href="https://t.me/shop/1"><time></time></a>
      </div>
      <div class="tgme_widget_message" data-post="shop/2">
        <a class="tgme_widget_message_date" href="https://t.me/shop/2"><time></time></a>
      </div>
      <div class="tgme_widget_message"><div class="tgme_widget_message_text">no link</div></div>`;
    const parsed = parseChannelPage(page, { channel: 'shop', title: 'Shop' });
    expect(parsed).toHaveLength(1);
    expect(parsed[0].title).toHaveLength(120);
    expect(parsed[0].text).toBe(`${long}\nNarxi 5 ming`);
  });
});

describe('TelegramWebAdapter', () => {
  it('requests the public preview with the query and a browser User-Agent', async () => {
    const fetchFn = jest.fn<ReturnType<FetchFn>, Parameters<FetchFn>>(async () => ok());
    const adapter = new TelegramWebAdapter([CHANNEL], fetchFn);
    const rows = await adapter.search("bolalar ko'ylagi", { limit: 50 });

    expect(adapter.type).toBe('telegram');
    expect(rows).toHaveLength(9);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe("https://t.me/s/qoqon_ishlab_chiqarish_bozor?q=bolalar%20ko'ylagi");
    expect(new Headers(init?.headers).get('user-agent')).toMatch(/Mozilla\/5\.0/);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('respects limit', async () => {
    const rows = await new TelegramWebAdapter([CHANNEL], async () => ok()).search('futbolka', { limit: 4 });
    expect(rows).toHaveLength(4);
    expect(rows[0].url).toBe('https://t.me/Qoqon_ishlab_chiqarish_bozor/65338');
  });

  it('tolerates individual channel failures', async () => {
    const fetchFn: FetchFn = async (url) => {
      if (url.includes('/s/dead_channel')) return missing();
      if (url.includes('/s/broken_channel')) throw new TypeError('fetch failed');
      return ok();
    };
    const adapter = new TelegramWebAdapter(
      [{ channel: 'dead_channel', title: 'Dead' }, CHANNEL, { channel: 'broken_channel', title: 'Broken' }],
      fetchFn,
    );
    const rows = await adapter.search('futbolka', { limit: 50 });
    expect(rows).toHaveLength(9);
    expect(rows.every((r) => r.sourceName === '@qoqon_ishlab_chiqarish_bozor')).toBe(true);
  });

  it('throws only when every channel fails', async () => {
    const adapter = new TelegramWebAdapter(
      [
        { channel: 'a_channel', title: 'A' },
        { channel: 'b_channel', title: 'B' },
      ],
      async () => missing(),
    );
    await expect(adapter.search('tort', { limit: 5 })).rejects.toThrow(/all 2 channel requests failed/);
  });

  it('queries at most 5 channels at a time', async () => {
    let active = 0;
    let peak = 0;
    const fetchFn: FetchFn = async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      return new Response('<html></html>', { status: 200 });
    };
    const channels = Array.from({ length: 12 }, (_, i) => ({ channel: `channel_${i}`, title: `C${i}` }));
    const rows = await new TelegramWebAdapter(channels, fetchFn).search('tort', { limit: 10 });
    expect(rows).toEqual([]);
    expect(peak).toBe(5);
  });

  it('returns nothing without channels or query', async () => {
    const fetchFn = jest.fn<ReturnType<FetchFn>, Parameters<FetchFn>>(async () => ok());
    expect(await new TelegramWebAdapter([], fetchFn).search('tort', { limit: 5 })).toEqual([]);
    expect(await new TelegramWebAdapter([CHANNEL], fetchFn).search(' ', { limit: 5 })).toEqual([]);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
