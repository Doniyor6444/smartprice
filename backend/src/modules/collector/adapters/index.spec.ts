import { readFileSync } from 'fs';
import { join } from 'path';
import { SourcesConfig } from '../types';
import { buildAdapters, OlxAdapter, TelegramWebAdapter } from './index';

describe('buildAdapters', () => {
  it('builds enabled site adapters plus one Telegram adapter', () => {
    const adapters = buildAdapters({
      sites: [
        { adapter: 'olx', enabled: true },
        { adapter: 'unknown-site', enabled: true },
      ],
      telegram: [
        { channel: 'a_channel', title: 'A' },
        { channel: 'b_channel', title: 'B', categories: ['food'] },
      ],
    });
    expect(adapters).toHaveLength(2);
    expect(adapters[0]).toBeInstanceOf(OlxAdapter);
    expect(adapters[1]).toBeInstanceOf(TelegramWebAdapter);
  });

  it('skips disabled sites and omits Telegram without channels', () => {
    expect(buildAdapters({ sites: [{ adapter: 'olx', enabled: false }], telegram: [] })).toEqual([]);
  });

  it('accepts the shipped data/sources.json', () => {
    const config = JSON.parse(
      readFileSync(join(__dirname, '../../../../data/sources.json'), 'utf8'),
    ) as SourcesConfig;
    expect(config.telegram.length).toBeGreaterThanOrEqual(10);
    expect(config.telegram.length).toBeLessThanOrEqual(20);
    expect(new Set(config.telegram.map((c) => c.channel.toLowerCase())).size).toBe(config.telegram.length);
    for (const c of config.telegram) {
      expect(c.channel).toMatch(/^[A-Za-z0-9_]{5,}$/);
      expect(c.title.trim()).not.toBe('');
    }
    const adapters = buildAdapters(config);
    expect(adapters.map((a) => a.name)).toEqual(['OLX', 'Telegram']);
  });
});
