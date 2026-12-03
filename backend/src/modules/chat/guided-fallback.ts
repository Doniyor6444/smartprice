import type { Locale } from '../../common/i18n';
import { MAX_MONEY } from '../../common/domain';
import { parsePrice } from '../collector/price-parser';
import type { CostQuestion } from '../knowledge/cost-template.service';

/**
 * Rule-based conversation used when no language model can answer (no key, outage, quota).
 * It walks the same checklist in the same order, so the product keeps working; it only
 * understands amounts, yes/no and "I don't know".
 */

export interface GuideState {
  unit: string | null;
  monthlyVolume: number | null;
  stage: string;
  unitCost: number;
  pending: CostQuestion[];
  awaitingSuggestions: number;
}

export type GuideAction =
  | { type: 'set_unit'; unit: string }
  | { type: 'set_volume'; monthlyVolume: number }
  | { type: 'add_cost'; item: CostQuestion; amount: number; note?: string; per?: 'month' }
  | { type: 'skip'; item: CostQuestion }
  | { type: 'unsure'; item: CostQuestion }
  | { type: 'start_market' }
  | { type: 'none' };

type Topic = 'unit' | 'volume' | 'suggestions' | 'cost' | 'market';

// `\b` knows only Latin letters, so the end of a Cyrillic word is checked with a lookahead.
export const NO = /^(yo'?q|yoq|йўқ|йук|нет|no|kerak emas|керак эмас|не нужно|mavjud emas)(?![\p{L}'])/iu;
export const YES = /^(ha|xa|ҳа|да|yes|ok|mayli|майли|boshla|бошла|хорошо|давай|albatta|албатта)(?![\p{L}'])/iu;
export const UNSURE = /(bilmayman|bilmadim|bilmasam|билмайман|билмадим|не знаю|не уверен|qancha bo'ladi|yordam ber|помоги|подскаж)/i;

/** What the previous question was about, derived from the state alone (the guide always asks in this order). */
export function currentTopic(state: GuideState): Topic {
  if (!state.unit) return 'unit';
  if (!state.monthlyVolume) return 'volume';
  if (state.awaitingSuggestions > 0) return 'suggestions';
  if (state.pending.length > 0) return 'cost';
  return 'market';
}

/** A period other than a month: a figure given per day, week or year is not what any question asks for. */
export const OTHER_PERIOD = /(kuniga|kunlik|bir kunda|haftasiga|haftalik|yiliga|yillik|\d\s*(oyda|kunda|yilda)|кунига|ҳафтасига|йилига|в день|за день|в сутки|в неделю|за неделю|в год|за год|ежедневно|еженедельно)/i;

/** "45.000", "1.500.000", "45,000": dots or commas that separate thousands, not decimals. */
const GROUPED = /^\d{1,3}(?:[.,]\d{3})+$/;

/** One written number as a value: "45 000", "45.000", "1,2", "7500". */
export function parseNumber(raw: string): number | null {
  const compact = raw.replace(/[   ]/g, '');
  const value = Number(GROUPED.test(compact) ? compact.replace(/[.,]/g, '') : compact.replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

/** Reads an amount such as "45 ming", "1,2 mln", "45 000", "45.000" or "45000". Null beyond what a cost may be. */
export function parseAmount(text: string): number | null {
  const bare = text.match(/\d[\d  ]*(?:[.,]\d+)*/);
  // The price parser reads "45.000" as forty-five; a number grouped in thousands is taken whole instead.
  const grouped = bare !== null && GROUPED.test(bare[0].replace(/[  ]/g, ''));
  const priced = grouped ? null : parsePrice(text);
  const value = priced && priced.currency === 'UZS' ? priced.price : bare ? parseNumber(bare[0]) : null;
  return value !== null && value > 0 && Math.round(value) <= MAX_MONEY ? Math.round(value) : null;
}

export function decide(message: string, state: GuideState): GuideAction {
  const text = message.trim().replace(/[ʻʼ’‘`]/g, "'");
  const topic = currentTopic(state);

  if (topic === 'unit') {
    const unit = text.match(/\b(dona|kg|kilogramm|litr|metr|quti|juft|xizmat|buyurtma|дона|кг|литр|метр|шт|пара|услуга|заказ)\b/i)?.[0] ?? (text.length <= 20 && !/\d/.test(text) ? text : null);
    return unit ? { type: 'set_unit', unit: unit.toLowerCase() } : { type: 'none' };
  }
  if (topic === 'volume') {
    // "kuniga 100 ta" or "100-150" is not a monthly figure; dividing the fixed costs by it would be wrong.
    if (OTHER_PERIOD.test(text) || (text.match(/\d[\d  ]*(?:[.,]\d+)*/g) ?? []).length !== 1) return { type: 'none' };
    const amount = parseAmount(text);
    return amount && amount <= 100_000_000 ? { type: 'set_volume', monthlyVolume: amount } : { type: 'none' };
  }
  if (topic === 'cost') {
    const item = state.pending[0];
    if (NO.test(text)) return { type: 'skip', item };
    const amount = parseAmount(text);
    if (amount) return { type: 'add_cost', item, amount };
    return { type: 'none' };
  }
  if (topic === 'market' && state.stage === 'ready_for_market' && YES.test(text)) return { type: 'start_market' };
  return { type: 'none' };
}

export const som = (value: number) => Math.round(value).toLocaleString('ru-RU').replace(/\u00a0|\u202f/g, ' ');

const TEXT = {
  uz: {
    saved: (name: string, amount: number) => `Rahmat, yozib oldim: ${name} — ${som(amount)} so'm.`,
    skipped: 'Tushunarli, bu xarajatni hisobga olmaymiz.',
    unit: "Mahsulotingizni qanday o'lchovda sotasiz? Masalan: dona, kg, litr.",
    volume: 'Oyiga taxminan nechta sotasiz (yoki sotishni rejalashtiryapsiz)? Faqat sonini yozing.',
    suggestions: "Taklif qilingan xarajatlardan sizga tegishlilarini belgilab, tasdiqlang. Shundan keyin davom etamiz.",
    amount: "Iltimos, summani so'mda yozing (masalan: 45 ming). Bunday xarajat bo'lmasa, \"yo'q\" deb yozing.",
    hint: (hint: string) => `${hint} Aniq bilmasangiz, taxminiy summani yozing, keyin tuzatish mumkin.`,
    ready: (cost: number) => `Barcha asosiy xarajatlar yig'ildi. 1 dona tannarxingiz: ${som(cost)} so'm. Bozor narxlarini tahlil qilaymi?`,
    started: "Bozor tahlili boshlandi. Natijalar bir necha soniyada natija sahifasida ko'rinadi.",
    offTopic: "Kechirasiz, men faqat mahsulotingiz xarajatlari va narxini hisoblashda yordam bera olaman. Keling, davom etamiz.",
    done: "Tahlil natijalari natija sahifasida. Xarajatlarni o'zgartirsangiz, hisob avtomatik yangilanadi.",
  },
  'uz-Cyrl': {
    saved: (name: string, amount: number) => `Раҳмат, ёзиб олдим: ${name} — ${som(amount)} сўм.`,
    skipped: 'Тушунарли, бу харажатни ҳисобга олмаймиз.',
    unit: 'Маҳсулотингизни қандай ўлчовда сотасиз? Масалан: дона, кг, литр.',
    volume: 'Ойига тахминан нечта сотасиз (ёки сотишни режалаштиряпсиз)? Фақат сонини ёзинг.',
    suggestions: 'Таклиф қилинган харажатлардан сизга тегишлиларини белгилаб, тасдиқланг. Шундан кейин давом этамиз.',
    amount: 'Илтимос, суммани сўмда ёзинг (масалан: 45 минг). Бундай харажат бўлмаса, «йўқ» деб ёзинг.',
    hint: (hint: string) => `${hint} Аниқ билмасангиз, тахминий суммани ёзинг, кейин тузатиш мумкин.`,
    ready: (cost: number) => `Барча асосий харажатлар йиғилди. 1 дона таннархингиз: ${som(cost)} сўм. Бозор нархларини таҳлил қилайми?`,
    started: 'Бозор таҳлили бошланди. Натижалар бир неча сонияда натижа саҳифасида кўринади.',
    offTopic: 'Кечирасиз, мен фақат маҳсулотингиз харажатлари ва нархини ҳисоблашда ёрдам бера оламан. Келинг, давом этамиз.',
    done: 'Таҳлил натижалари натижа саҳифасида. Харажатларни ўзгартирсангиз, ҳисоб автоматик янгиланади.',
  },
  ru: {
    saved: (name: string, amount: number) => `Спасибо, записал: ${name} — ${som(amount)} сум.`,
    skipped: 'Понятно, этот расход не учитываем.',
    unit: 'В каких единицах вы продаёте товар? Например: штука, кг, литр.',
    volume: 'Сколько примерно вы продаёте (или планируете продавать) в месяц? Напишите только число.',
    suggestions: 'Отметьте предложенные расходы, которые к вам относятся, и подтвердите. После этого продолжим.',
    amount: 'Пожалуйста, напишите сумму в сумах (например: 45 тыс). Если такого расхода нет, напишите «нет».',
    hint: (hint: string) => `${hint} Если точно не знаете, напишите примерную сумму — её можно будет исправить.`,
    ready: (cost: number) => `Все основные расходы собраны. Себестоимость одной единицы: ${som(cost)} сум. Проанализировать рыночные цены?`,
    started: 'Анализ рынка запущен. Результаты появятся на странице результатов через несколько секунд.',
    offTopic: 'Извините, я помогаю только с расходами и ценой вашего товара. Давайте продолжим.',
    done: 'Результаты анализа — на странице результатов. Если измените расходы, расчёт обновится автоматически.',
  },
} satisfies Record<Locale, Record<string, unknown>>;

/** First question of a conversation, in the same order the guide (and the checklist) follows. */
export function openingQuestion(state: Pick<GuideState, 'unit' | 'monthlyVolume'>, firstCostQuestion: string, locale: Locale): string {
  if (!state.unit) return TEXT[locale].unit;
  if (!state.monthlyVolume) return TEXT[locale].volume;
  return firstCostQuestion;
}

/** The assistant's reply after `action` has been applied and the state refreshed. */
export function reply(message: string, action: GuideAction, before: GuideState, after: GuideState, locale: Locale): string {
  const text = TEXT[locale];
  const parts: string[] = [];

  if (action.type === 'unsure') return text.hint(action.item.hint);
  if (action.type === 'add_cost') parts.push(action.note ? text.saved(action.item.name, action.amount).replace(/\.$/, ` (${action.note}).`) : text.saved(action.item.name, action.amount));
  else if (action.type === 'skip') parts.push(text.skipped);
  else if (action.type === 'start_market') return text.started;
  else if (action.type === 'none') {
    const topic = currentTopic(before);
    if (topic === 'cost' && UNSURE.test(message.trim())) return text.hint(before.pending[0].hint);
    if (topic === 'cost' && /\d/.test(message)) return `${text.amount} ${before.pending[0].question}`;
    if (topic === 'cost') return `${text.offTopic} ${before.pending[0].question}`;
    if (topic === 'market' && after.stage !== 'ready_for_market') return text.done;
    if (topic === 'market') return `${text.offTopic} ${text.ready(after.unitCost)}`;
  }

  parts.push(nextStep(after, locale));
  return parts.join(' ');
}

/** What the assistant asks next, given only the current state. Also closes a turn a model started but could not finish. */
export function nextStep(state: GuideState, locale: Locale): string {
  const text = TEXT[locale];
  switch (currentTopic(state)) {
    case 'unit':
      return text.unit;
    case 'volume':
      return text.volume;
    case 'suggestions':
      return text.suggestions;
    case 'cost':
      return state.pending[0].question;
    case 'market':
      return state.stage === 'ready_for_market' ? text.ready(state.unitCost) : text.done;
  }
}
