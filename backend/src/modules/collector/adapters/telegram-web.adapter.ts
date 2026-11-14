import * as cheerio from 'cheerio';
import { RawListing, SearchOptions, SourceAdapter } from '../types';
import { cleanText, defaultFetch, FetchFn, httpGet } from './http';

export interface TelegramChannel {
  /** Public username, with or without the leading @. */
  channel: string;
  title: string;
}

const MAX_CONCURRENCY = 5;
const TITLE_LENGTH = 120;

/**
 * Public Telegram channels through the public web preview (https://t.me/s/<channel>?q=<query>).
 * No API keys; private channels and channels with the preview disabled simply yield nothing.
 */
export class TelegramWebAdapter implements SourceAdapter {
  readonly name = 'Telegram';
  readonly type = 'telegram' as const;
  private readonly channels: TelegramChannel[];

  constructor(
    channels: TelegramChannel[],
    private readonly fetchFn: FetchFn = defaultFetch,
  ) {
    this.channels = channels
      .map((c) => ({ channel: c.channel.trim().replace(/^@/, ''), title: c.title }))
      .filter((c) => /^[A-Za-z0-9_]+$/.test(c.channel));
  }

  async search(query: string, options: SearchOptions): Promise<RawListing[]> {
    const limit = Math.max(0, Math.floor(options.limit));
    const q = query.trim();
    if (!q || limit === 0 || this.channels.length === 0) return [];

    const perChannel: RawListing[][] = new Array(this.channels.length).fill(null).map(() => []);
    let failures = 0;
    let lastError: unknown;
    let next = 0;

    const worker = async (): Promise<void> => {
      while (next < this.channels.length) {
        const i = next++;
        try {
          perChannel[i] = await this.searchChannel(this.channels[i], q, options.signal);
        } catch (err) {
          failures++;
          lastError = err;
        }
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(MAX_CONCURRENCY, this.channels.length) }, () => worker()),
    );

    // Individual channels may fail; only a total outage is an error.
    if (failures === this.channels.length) {
      throw new Error(`Telegram: all ${failures} channel requests failed`, { cause: lastError });
    }

    // Round-robin across channels so one busy channel cannot crowd out the rest.
    const listings: RawListing[] = [];
    const seen = new Set<string>();
    for (let rank = 0; listings.length < limit; rank++) {
      let any = false;
      for (const rows of perChannel) {
        const row = rows[rank];
        if (!row) continue;
        any = true;
        if (listings.length < limit && !seen.has(row.url)) {
          seen.add(row.url);
          listings.push(row);
        }
      }
      if (!any) break;
    }
    return listings;
  }

  private async searchChannel(
    channel: TelegramChannel,
    query: string,
    signal?: AbortSignal,
  ): Promise<RawListing[]> {
    const url = `https://t.me/s/${channel.channel}?q=${encodeURIComponent(query)}`;
    // A missing / private channel answers with a redirect, which httpGet reports as an error.
    const res = await httpGet(this.fetchFn, url, 'text/html', signal);
    return parseChannelPage(await res.text(), channel);
  }
}

/** Parses a t.me/s/<channel> page. Newest messages first. Exported for tests. */
export function parseChannelPage(html: string, channel: TelegramChannel): RawListing[] {
  const $ = cheerio.load(html);
  const username = channel.channel.replace(/^@/, '');
  const pageTitle = cleanText($('.tgme_channel_info_header_title').first().text());
  const shopName = channel.title.trim() || pageTitle || `@${username}`;
  const listings: RawListing[] = [];

  $('.tgme_widget_message').each((_, el) => {
    try {
      const message = $(el);
      const textEl = message.find('.tgme_widget_message_text').first();
      if (textEl.length === 0) return; // photo / video without a caption
      textEl.find('br').replaceWith('\n');
      const text = cleanText(textEl.text());
      if (!text) return;

      let url = message.find('a.tgme_widget_message_date').attr('href') ?? '';
      if (!url) {
        const post = message.attr('data-post');
        if (post) url = `https://t.me/${post}`;
      }
      if (!/^https:\/\/t\.me\/[^/]+\/\d+/.test(url)) return;

      const firstLine = text.split('\n')[0];
      listings.push({
        sourceType: 'telegram',
        sourceName: `@${username}`,
        shopName,
        title: firstLine.slice(0, TITLE_LENGTH).trim(),
        text,
        url,
      });
    } catch {
      // bad message block — skip it
    }
  });

  return listings.reverse();
}
