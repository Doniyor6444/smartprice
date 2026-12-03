import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Locale } from '../../common/i18n';
import { RedisService } from '../../common/redis.service';
import { AiService } from '../ai/ai.service';

export interface AdviceFacts {
  productName: string;
  unitCost: number;
  price: number;
  profitPerUnit: number;
  profitPerMonth: number | null;
  marginPercent: number;
  breakEvenVolume: number | null;
  market: { min: number; median: number; average: number; max: number; count: number } | null;
  cheaperThanPercent: number | null;
  costAboveMarket: boolean;
  warnings: string[];
}

const LANGUAGE: Record<Locale, string> = { uz: 'Uzbek (Latin script)', 'uz-Cyrl': 'Uzbek (Cyrillic script)', ru: 'Russian' };
const schema = z.object({ summary: z.string() });

/** The same figures give the same advice; a day is long enough for a seller who comes back to the report. */
const CACHE_TTL_SECONDS = 24 * 3600;
const CURRENCY: Record<Locale, string> = { uz: "so'm", 'uz-Cyrl': 'сўм', ru: 'сум' };

const SYSTEM = `You are a pricing advisor for small-business owners in Uzbekistan.
Write a short recommendation (2-3 sentences, plain words, no markdown) from the facts given.
Use ONLY the numbers in the facts, exactly as given; do not calculate, round or estimate anything new.
Say the recommended price, what it earns per unit and per month, and how it compares with the market. Mention the most important warning if there is one.`;

export function formatSom(value: number): string {
  return Math.round(value).toLocaleString('ru-RU').replace(/\u00a0|\u202f/g, ' ');
}

/** Always-available summary built from the computed figures. */
export function templateSummary(facts: AdviceFacts, locale: Locale): string {
  const price = formatSom(facts.price);
  const unit = formatSom(facts.profitPerUnit);
  const monthly = facts.profitPerMonth !== null ? formatSom(facts.profitPerMonth) : null;
  const market = facts.market ? formatSom(facts.market.median) : null;
  const cost = formatSom(facts.unitCost);

  const text: Record<Locale, string[]> = {
    uz: [
      market ? `Bozorda o'rtacha narx ${market} so'm.` : `Tannarxingiz ${cost} so'm.`,
      `${price} so'mdan sotsangiz, donasiga ${unit} so'm${monthly ? `, oyiga ${monthly} so'm` : ''} foyda qoladi.`,
      facts.costAboveMarket ? "Tannarxingiz bozor narxidan yuqori: xarajatlarni kamaytirish yoki mahsulotni farqlash yo'lini izlang." : '',
    ],
    'uz-Cyrl': [
      market ? `Бозорда ўртача нарх ${market} сўм.` : `Таннархингиз ${cost} сўм.`,
      `${price} сўмдан сотсангиз, донасига ${unit} сўм${monthly ? `, ойига ${monthly} сўм` : ''} фойда қолади.`,
      facts.costAboveMarket ? 'Таннархингиз бозор нархидан юқори: харажатларни камайтириш ёки маҳсулотни фарқлаш йўлини изланг.' : '',
    ],
    ru: [
      market ? `Средняя цена на рынке — ${market} сум.` : `Ваша себестоимость — ${cost} сум.`,
      `Если продавать по ${price} сум, останется ${unit} сум прибыли с единицы${monthly ? ` и ${monthly} сум в месяц` : ''}.`,
      facts.costAboveMarket ? 'Себестоимость выше рыночной цены: ищите, как снизить расходы или чем выделить товар.' : '',
    ],
  };
  return text[locale].filter(Boolean).join(' ');
}

/** Every figure of 1 000 or more in the text must be one of the computed figures. */
export function usesOnlyKnownNumbers(text: string, facts: AdviceFacts): boolean {
  const known = new Set<number>(
    [facts.unitCost, facts.price, facts.profitPerUnit, facts.profitPerMonth, facts.breakEvenVolume, ...(facts.market ? Object.values(facts.market) : [])]
      .filter((v): v is number => v !== null)
      .map((v) => Math.abs(Math.round(v))),
  );
  const numbers = text.match(/\d[\d \u00a0\u202f.,']*\d|\d/g) ?? [];
  return numbers
    .map((raw) => Number(raw.replace(/[^\d]/g, '')))
    .filter((value) => value >= 1000)
    .every((value) => known.has(value));
}

/** Writes the human-readable recommendation; falls back to the template whenever the model is slow, down, or changes a number. */
@Injectable()
export class Advisor {
  private readonly logger = new Logger(Advisor.name);
  /** Summaries being written right now, so parallel requests for the same report share one model call. */
  private readonly inFlight = new Map<string, Promise<string>>();

  constructor(
    private readonly ai: AiService,
    private readonly redis: RedisService,
  ) {}

  async summarize(facts: AdviceFacts, locale: Locale, timeoutMs = 6_000): Promise<string> {
    const fallback = templateSummary(facts, locale);
    if (!this.ai.available) return fallback;

    const cacheKey = this.redis.key('advice', createHash('sha1').update(JSON.stringify([facts, locale])).digest('hex'));
    const cached = await this.redis.getJson<string>(cacheKey);
    if (cached) return cached;

    const running = this.inFlight.get(cacheKey);
    if (running) return running;
    const task = this.write(facts, locale, timeoutMs, cacheKey, fallback).finally(() => this.inFlight.delete(cacheKey));
    this.inFlight.set(cacheKey, task);
    return task;
  }

  private async write(facts: AdviceFacts, locale: Locale, timeoutMs: number, cacheKey: string, fallback: string): Promise<string> {
    try {
      const { summary } = await this.ai.extract({
        task: 'advise',
        // Two or three sentences over given figures: the fast tier writes them well and answers sooner.
        tier: 'fast',
        system: SYSTEM,
        prompt: `Write in ${LANGUAGE[locale]}. Money is in Uzbek so'm; write the currency as "${CURRENCY[locale]}" and group thousands with a space (87 500).\nFacts:\n${JSON.stringify(facts)}`,
        schema,
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = summary.trim();
      if (!text || !usesOnlyKnownNumbers(text, facts)) {
        this.logger.warn('advisor text used a figure that was not computed; using the template');
        return fallback;
      }
      await this.redis.setJson(cacheKey, text, CACHE_TTL_SECONDS);
      return text;
    } catch {
      return fallback;
    }
  }
}
