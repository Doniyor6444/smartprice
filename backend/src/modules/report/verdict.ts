import type { Locale, MessageKey } from '../../common/i18n';
import { t } from '../../common/i18n';
import { Calculation, checkPrice, priceForMargin, roundToNicePrice } from '../calculation/calculation';
import type { MarketStats } from '../market/stats';
import { formatSom } from './advisor';

/**
 * The decision behind the numbers: is this product worth selling at what the market pays, and what
 * would change the answer. Everything here is arithmetic on the calculation; no model is involved.
 */

export type VerdictStatus = 'profitable' | 'thin' | 'loss';

/** Below this margin one bad month or one price rise turns the profit into a loss. */
export const THIN_MARGIN_PERCENT = 15;
const COST_CUT_PERCENT = 10;
const VOLUME_GROWTH_PERCENT = 25;

export interface Verdict {
  status: VerdictStatus;
  /** Which price was judged: the market's typical price, or the recommended one when there is no market data. */
  basis: 'market' | 'recommended';
  price: number;
  marginPercent: number;
  profitPerUnit: number;
  profitPerMonth: number | null;
  /** How many competitor offers the market price stands on; null without market data. */
  offers: number | null;
  title: string;
  text: string;
}

export interface Lever {
  kind: 'cut_cost' | 'more_volume' | 'break_even' | 'min_price';
  text: string;
  /** Extra profit per month if the lever is pulled; null when it cannot be put in one figure. */
  gainPerMonth: number | null;
}

interface Input {
  calc: Calculation;
  market: MarketStats | null;
  recommendedPrice: number;
  unit: string;
}

type Texts = Record<Locale, string>;
const pick = (texts: Texts, locale: Locale) => texts[locale];

export function judge({ calc, market, recommendedPrice }: Input, locale: Locale): Verdict {
  const basis = market ? 'market' : 'recommended';
  const price = market ? market.median : recommendedPrice;
  const check = checkPrice(calc, price);
  const status: VerdictStatus = check.profitPerUnit < 0 ? 'loss' : check.marginPercent < THIN_MARGIN_PERCENT ? 'thin' : 'profitable';
  const som = formatSom;
  const perUnit = som(Math.abs(check.profitPerUnit));
  const perMonth = check.profitPerMonth === null ? null : som(Math.abs(check.profitPerMonth));
  const at: Texts = market
    ? { uz: `Bozorning odatdagi narxi ${som(price)} so'm`, 'uz-Cyrl': `Бозорнинг одатдаги нархи ${som(price)} сўм`, ru: `Обычная цена на рынке ${som(price)} сум` }
    : { uz: `Tavsiya narx ${som(price)} so'm`, 'uz-Cyrl': `Тавсия нарх ${som(price)} сўм`, ru: `Рекомендованная цена ${som(price)} сум` };

  const titles: Record<VerdictStatus, Texts> = {
    profitable: { uz: 'Foydali', 'uz-Cyrl': 'Фойдали', ru: 'Выгодно' },
    thin: { uz: 'Chegarada', 'uz-Cyrl': 'Чегарада', ru: 'На грани' },
    loss: { uz: 'Zararli', 'uz-Cyrl': 'Зарарли', ru: 'Убыточно' },
  };
  const monthly: Texts = perMonth
    ? { uz: `, oyiga ${perMonth} so'm`, 'uz-Cyrl': `, ойига ${perMonth} сўм`, ru: `, ${perMonth} сум в месяц` }
    : { uz: '', 'uz-Cyrl': '', ru: '' };
  const bodies: Record<VerdictStatus, Texts> = {
    profitable: {
      uz: `${at.uz}. Shu narxda har bir sotuvdan ${perUnit} so'm${monthly.uz} qoladi (marja ${check.marginPercent}%).`,
      'uz-Cyrl': `${at['uz-Cyrl']}. Шу нархда ҳар бир сотувдан ${perUnit} сўм${monthly['uz-Cyrl']} қолади (маржа ${check.marginPercent}%).`,
      ru: `${at.ru}. При такой цене с каждой продажи остаётся ${perUnit} сум${monthly.ru} (маржа ${check.marginPercent}%).`,
    },
    thin: {
      uz: `${at.uz}. Shu narxda har bir sotuvdan atigi ${perUnit} so'm qoladi (marja ${check.marginPercent}%). Bitta xarajat oshsa yoki narx tushsa, zararga o'tasiz.`,
      'uz-Cyrl': `${at['uz-Cyrl']}. Шу нархда ҳар бир сотувдан атиги ${perUnit} сўм қолади (маржа ${check.marginPercent}%). Битта харажат ошса ёки нарх тушса, зарарга ўтасиз.`,
      ru: `${at.ru}. При такой цене с продажи остаётся всего ${perUnit} сум (маржа ${check.marginPercent}%). Стоит вырасти одному расходу или упасть цене, и вы уйдёте в убыток.`,
    },
    loss: {
      uz: `${at.uz}, tannarxingiz esa ${som(calc.unitCost)} so'm. Shu narxda har bir sotuvdan ${perUnit} so'm${monthly.uz} yo'qotasiz.`,
      'uz-Cyrl': `${at['uz-Cyrl']}, таннархингиз эса ${som(calc.unitCost)} сўм. Шу нархда ҳар бир сотувдан ${perUnit} сўм${monthly['uz-Cyrl']} йўқотасиз.`,
      ru: `${at.ru}, а ваша себестоимость ${som(calc.unitCost)} сум. При такой цене вы теряете ${perUnit} сум с каждой продажи${monthly.ru}.`,
    },
  };

  return {
    status,
    basis,
    price,
    marginPercent: check.marginPercent,
    profitPerUnit: check.profitPerUnit,
    profitPerMonth: check.profitPerMonth,
    offers: market ? market.count : null,
    title: pick(titles[status], locale),
    text: pick(bodies[status], locale),
  };
}

/** What would raise the profit, most useful first. Each line states its own arithmetic. */
export function levers({ calc, market, recommendedPrice, unit }: Input, locale: Locale): Lever[] {
  const som = formatSom;
  const price = market ? market.median : recommendedPrice;
  const check = checkPrice(calc, price);
  const volume = calc.monthlyVolume;
  const result: Lever[] = [];

  if (check.profitPerUnit < 0) {
    const floor = roundToNicePrice(priceForMargin(calc, 0), 'up');
    result.push({
      kind: 'min_price',
      gainPerMonth: null,
      text: pick(
        {
          uz: `Zarar qilmaslik uchun narx kamida ${som(floor)} so'm bo'lishi kerak. Bozorda bunday narxda sotish qiyin bo'lsa, avval xarajatni kamaytiring.`,
          'uz-Cyrl': `Зарар қилмаслик учун нарх камида ${som(floor)} сўм бўлиши керак. Бозорда бундай нархда сотиш қийин бўлса, аввал харажатни камайтиринг.`,
          ru: `Чтобы не работать в убыток, цена должна быть не ниже ${som(floor)} сум. Если по такой цене на рынке не продать, сначала снижайте расходы.`,
        },
        locale,
      ),
    });
  }

  const biggest = calc.breakdown[0];
  if (biggest && biggest.amountPerUnit > 0) {
    const saved = Math.round((biggest.amountPerUnit * COST_CUT_PERCENT) / 100);
    const gain = volume ? saved * volume : null;
    const label = t(`CAT_${biggest.category}` as MessageKey, locale);
    const month: Texts = gain
      ? { uz: `, oyiga ${som(gain)} so'm`, 'uz-Cyrl': `, ойига ${som(gain)} сўм`, ru: `, ${som(gain)} сум в месяц` }
      : { uz: '', 'uz-Cyrl': '', ru: '' };
    if (saved > 0) {
      result.push({
        kind: 'cut_cost',
        gainPerMonth: gain,
        text: pick(
          {
            uz: `Eng katta xarajatingiz: ${label} (tannarxning ${biggest.percent}%). Uni ${COST_CUT_PERCENT}% arzonlashtirsangiz, har bir ${unit}dan ${som(saved)} so'm${month.uz} ko'proq qoladi.`,
            'uz-Cyrl': `Энг катта харажатингиз: ${label} (таннархнинг ${biggest.percent}%). Уни ${COST_CUT_PERCENT}% арзонлаштирсангиз, ҳар бир ${unit}дан ${som(saved)} сўм${month['uz-Cyrl']} кўпроқ қолади.`,
            ru: `Самый большой расход: ${label} (${biggest.percent}% себестоимости). Если снизить его на ${COST_CUT_PERCENT}%, с каждой единицы (${unit}) останется на ${som(saved)} сум больше${month.ru}.`,
          },
          locale,
        ),
      });
    }
  }

  if (volume && calc.fixedPerMonth > 0) {
    const more = Math.ceil((volume * (100 + VOLUME_GROWTH_PERCENT)) / 100);
    const newUnitCost = Math.round(calc.variablePerUnit + calc.fixedPerMonth / more);
    const gain = Math.round(price * netShare(calc) - newUnitCost) * more - (check.profitPerMonth ?? 0);
    if (newUnitCost < calc.unitCost) {
      result.push({
        kind: 'more_volume',
        gainPerMonth: gain,
        text: pick(
          {
            uz: `Oyiga ${som(volume)} emas, ${som(more)} ${unit} sotsangiz, doimiy xarajat ko'proq mahsulotga bo'linadi: tannarx ${som(calc.unitCost)} dan ${som(newUnitCost)} so'mga tushadi.`,
            'uz-Cyrl': `Ойига ${som(volume)} эмас, ${som(more)} ${unit} сотсангиз, доимий харажат кўпроқ маҳсулотга бўлинади: таннарх ${som(calc.unitCost)} дан ${som(newUnitCost)} сўмга тушади.`,
            ru: `Если продавать не ${som(volume)}, а ${som(more)} ${unit} в месяц, постоянные расходы делятся на большее количество: себестоимость снизится с ${som(calc.unitCost)} до ${som(newUnitCost)} сум.`,
          },
          locale,
        ),
      });
    }
  }

  if (check.breakEvenVolume !== null && check.breakEvenVolume > 0) {
    const n = check.breakEvenVolume;
    result.push({
      kind: 'break_even',
      gainPerMonth: null,
      text: pick(
        {
          uz: `Zararsiz ishlash uchun ${som(price)} so'm narxda oyiga kamida ${som(n)} ${unit} sotishingiz kerak.`,
          'uz-Cyrl': `Зарарсиз ишлаш учун ${som(price)} сўм нархда ойига камида ${som(n)} ${unit} сотишингиз керак.`,
          ru: `Чтобы выйти в ноль при цене ${som(price)} сум, нужно продавать не меньше ${som(n)} ${unit} в месяц.`,
        },
        locale,
      ),
    });
  }

  return result;
}

function netShare(calc: Calculation): number {
  return 1 - (calc.rates.taxPercent + calc.rates.commissionPercent) / 100;
}
