import { SourceAdapter, SourcesConfig } from '../types';
import { FetchFn } from './http';
import { OlxAdapter } from './olx.adapter';
import { TelegramWebAdapter } from './telegram-web.adapter';

export { OlxAdapter } from './olx.adapter';
export { TelegramWebAdapter } from './telegram-web.adapter';
export type { TelegramChannel } from './telegram-web.adapter';
export type { FetchFn } from './http';

/** Site adapters by the key used in `SourcesConfig.sites[].adapter`. */
const SITE_ADAPTERS: Record<string, (fetchFn?: FetchFn) => SourceAdapter> = {
  olx: (fetchFn) => new OlxAdapter(fetchFn),
};

export const SITE_ADAPTER_KEYS = Object.keys(SITE_ADAPTERS);

/**
 * Enabled site adapters (unknown keys are ignored) plus one Telegram adapter
 * when at least one channel is configured.
 */
export function buildAdapters(config: SourcesConfig, fetchFn?: FetchFn): SourceAdapter[] {
  const adapters: SourceAdapter[] = [];
  const used = new Set<string>();

  for (const site of config.sites ?? []) {
    const key = site.adapter.trim().toLowerCase();
    if (!site.enabled || used.has(key)) continue;
    const create = SITE_ADAPTERS[key];
    if (!create) continue;
    used.add(key);
    adapters.push(create(fetchFn));
  }

  const channels = (config.telegram ?? []).filter((c) => c.channel.trim());
  if (channels.length > 0) {
    adapters.push(
      new TelegramWebAdapter(
        channels.map((c) => ({ channel: c.channel, title: c.title })),
        fetchFn,
      ),
    );
  }

  return adapters;
}
