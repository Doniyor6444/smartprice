import { Injectable } from '@nestjs/common';
import type { Product } from '@prisma/client';
import { z } from 'zod';
import { money } from '../../common/domain';
import { Locale, t } from '../../common/i18n';
import { PrismaService } from '../../common/prisma.service';
import { Calculation, checkPrice } from '../calculation/calculation';
import { CalculationService, toCalculationDto, warning, WarningDto } from '../calculation/calculation.service';
import { MarketService, MarketSnapshot } from '../market/market.service';
import { cheaperThanPercent, positionOf, rankOf } from '../market/stats';
import { toProductDto } from '../product/product.service';
import { Advisor } from './advisor';
import { recommend } from './recommendation';
import { judge, levers } from './verdict';

export const priceCheckSchema = z.object({ price: money.min(1) });

@Injectable()
export class ReportService {
  constructor(
    private readonly calculations: CalculationService,
    private readonly market: MarketService,
    private readonly advisor: Advisor,
    private readonly prisma: PrismaService,
  ) {}

  /** Instant "what if I charge this much" answer for the price slider; never calls AI. */
  async priceCheck(product: Product, price: number) {
    // The last price a seller tried is the price they are thinking of: the administrator sees it beside their cost.
    await this.prisma.product.update({ where: { id: product.id }, data: { checkedPrice: BigInt(Math.round(price)) } });
    const calc = await this.calculations.forProduct(product);
    const snapshot = await this.market.snapshot(product, calc.unitCost);
    return { ...checkPrice(calc, price), ...this.marketPosition(price, snapshot) };
  }

  async build(product: Product, locale: Locale) {
    const calc = await this.calculations.forProduct(product);
    const snapshot = await this.market.snapshot(product, calc.unitCost);
    const warnings: WarningDto[] = [];
    if (snapshot.status === 'insufficient') warnings.push(warning('MARKET_INSUFFICIENT', locale));

    const base = { product: toProductDto(product), calculation: toCalculationDto(calc, locale) };
    if (calc.unitCost === 0) {
      // Nothing to price yet: show the market, but recommend nothing.
      return { ...base, market: this.market.view(snapshot, null, locale), verdict: null, levers: [], recommendation: null, scenarios: [], warnings };
    }

    const prices = snapshot.offers.map((o) => Number(o.price));
    const marketData = snapshot.status === 'ready' && snapshot.stats ? { stats: snapshot.stats, prices } : null;
    const recommendation = recommend(calc, marketData);
    const chosen = recommendation.scenarios.find((s) => s.key === 'SCENARIO_RECOMMENDED') ?? { ...checkPrice(calc, recommendation.price), cheaperThanPercent: null };
    if (recommendation.costAboveMarket) warnings.push(warning('COST_ABOVE_MARKET', locale));

    const position = this.marketPosition(recommendation.price, snapshot);
    const summary = await this.advisor.summarize(
      {
        productName: product.name,
        unitCost: calc.unitCost,
        price: recommendation.price,
        profitPerUnit: chosen.profitPerUnit,
        profitPerMonth: chosen.profitPerMonth,
        marginPercent: chosen.marginPercent,
        breakEvenVolume: chosen.breakEvenVolume,
        market: snapshot.stats,
        cheaperThanPercent: position.cheaperThanPercent,
        costAboveMarket: recommendation.costAboveMarket,
        warnings: [...calc.warnings, ...warnings.map((w) => w.code)],
      },
      locale,
    );

    const decision = { calc, market: marketData?.stats ?? null, recommendedPrice: recommendation.price, unit: product.unit?.trim() || t('UNIT_DEFAULT', locale) };

    return {
      ...base,
      market: this.market.view(snapshot, recommendation.price, locale),
      /** Is the product worth selling at what the market pays, and what would improve it. Plain arithmetic, no model. */
      verdict: judge(decision, locale),
      levers: levers(decision, locale),
      recommendation: {
        price: recommendation.price,
        marginPercent: chosen.marginPercent,
        profitPerUnit: chosen.profitPerUnit,
        profitPerMonth: chosen.profitPerMonth,
        breakEvenVolume: chosen.breakEvenVolume,
        position: position.position,
        cheaperThanPercent: position.cheaperThanPercent,
        summary,
      },
      scenarios: recommendation.scenarios.map(({ key, ...rest }) => ({ label: t(key, locale), ...rest })),
      warnings,
    };
  }

  /** The seller's row for the market table at the currently recommended price. */
  async recommendedPrice(product: Product, calc: Calculation, snapshot: MarketSnapshot): Promise<number | null> {
    if (calc.unitCost === 0) return null;
    const prices = snapshot.offers.map((o) => Number(o.price));
    return recommend(calc, snapshot.status === 'ready' && snapshot.stats ? { stats: snapshot.stats, prices } : null).price;
  }

  private marketPosition(price: number, snapshot: MarketSnapshot) {
    if (snapshot.status !== 'ready' || !snapshot.stats) return { position: null, cheaperThanPercent: null, rank: null };
    const prices = snapshot.offers.map((o) => Number(o.price));
    return { position: positionOf(price, snapshot.stats), cheaperThanPercent: cheaperThanPercent(price, prices), rank: rankOf(price, prices) };
  }
}
