import type { Locale } from '../../common/i18n';

/** What the assistant learns about an entrepreneur before any product is priced. */
export interface BusinessProfile {
  /** Line of business in a few words: "nonvoyxona", "telefon savdosi". */
  activity: string | null;
  role: 'producer' | 'reseller' | 'service' | null;
  /** The product or service they want priced first. */
  mainProduct: string | null;
  /** Units sold a month. */
  monthlyVolume: number | null;
  salesChannel: string | null;
  region: string | null;
}

export const EMPTY_PROFILE: BusinessProfile = { activity: null, role: null, mainProduct: null, monthlyVolume: null, salesChannel: null, region: null };

export const SLOTS = ['activity', 'mainProduct', 'role', 'monthlyVolume', 'salesChannel'] as const;
export type Slot = (typeof SLOTS)[number];
export type Asked = Partial<Record<Slot, number>>;

/** A question that got no usable answer this many times is let go. */
const MAX_ASKS = 2;

/** The next thing to ask, or null when the entrepreneur is known well enough to start on the product. */
export function nextSlot(profile: BusinessProfile, asked: Asked): Slot | null {
  for (const slot of SLOTS) {
    if (profile[slot] !== null) continue;
    // Naming the product already says what the business is.
    if (slot === 'activity' && profile.mainProduct !== null) continue;
    // Nothing can be priced without a product, so that one is asked until answered.
    if (slot !== 'mainProduct' && (asked[slot] ?? 0) >= MAX_ASKS) continue;
    return slot;
  }
  return null;
}

type Wording = Record<Slot, (p: BusinessProfile) => string>;

const QUESTIONS: Record<Locale, Wording> = {
  uz: {
    activity: () => "Qanday biznes bilan shug'ullanasiz?",
    mainProduct: () => 'Narxini hisoblamoqchi bo\'lgan asosiy mahsulotingiz qaysi?',
    role: (p) => `${cap(p.mainProduct ?? 'Mahsulot')}ni o'zingiz tayyorlaysizmi yoki tayyorini olib sotasizmi?`,
    monthlyVolume: (p) => `Oyiga taxminan nechta ${p.mainProduct ?? 'mahsulot'} sotasiz?`,
    salesChannel: () => "Asosan qayerda sotasiz: do'kon, bozor yoki internet?",
  },
  'uz-Cyrl': {
    activity: () => 'Қандай бизнес билан шуғулланасиз?',
    mainProduct: () => 'Нархини ҳисобламоқчи бўлган асосий маҳсулотингиз қайси?',
    role: (p) => `${cap(p.mainProduct ?? 'Маҳсулот')}ни ўзингиз тайёрлайсизми ёки тайёрини олиб сотасизми?`,
    monthlyVolume: (p) => `Ойига тахминан нечта ${p.mainProduct ?? 'маҳсулот'} сотасиз?`,
    salesChannel: () => 'Асосан қаерда сотасиз: дўкон, бозор ёки интернет?',
  },
  ru: {
    activity: () => 'Каким бизнесом вы занимаетесь?',
    mainProduct: () => 'Цену какого основного товара хотите рассчитать?',
    role: (p) => `«${cap(p.mainProduct ?? 'Товар')}» — делаете сами или покупаете готовым и продаёте?`,
    monthlyVolume: (p) => `Сколько примерно «${p.mainProduct ?? 'товара'}» продаёте в месяц?`,
    salesChannel: () => 'Где в основном продаёте: магазин, рынок или интернет?',
  },
};

const QUICK: Record<Locale, Partial<Record<Slot, string[]>>> = {
  uz: { role: ["O'zim tayyorlayman", 'Olib sotaman', "Xizmat ko'rsataman"], salesChannel: ["Do'konda", 'Bozorda', 'Internetda', 'Ulgurji'] },
  'uz-Cyrl': { role: ['Ўзим тайёрлайман', 'Олиб сотаман', 'Хизмат кўрсатаман'], salesChannel: ['Дўконда', 'Бозорда', 'Интернетда', 'Улгуржи'] },
  ru: { role: ['Делаю сам', 'Перепродаю', 'Оказываю услугу'], salesChannel: ['В магазине', 'На рынке', 'В интернете', 'Оптом'] },
};

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const spaced = (value: number) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/** The question for a slot: short, and about what the entrepreneur already named. */
export function question(slot: Slot, profile: BusinessProfile, locale: Locale): string {
  const text = QUESTIONS[locale][slot](profile);
  // A long product name would make the question long: ask without it.
  return text.length <= 90 ? text : QUESTIONS[locale][slot]({ ...profile, mainProduct: null });
}

/** Ready answers the client may show as buttons under the question. */
export function quickReplies(slot: Slot, locale: Locale): string[] {
  return QUICK[locale][slot] ?? [];
}

const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}]/gu, '');

/**
 * A question a model wrote, if it can be shown: one short question in the alphabet of the seller's
 * language. Anything else (two questions, a paragraph, another language) is refused and ours is asked.
 */
export function usableQuestion(text: string | null | undefined, locale: Locale): string | null {
  const question = (text ?? '').trim().replace(/\s+/g, ' ');
  if (question.length < 8 || question.length > 90 || !question.endsWith('?') || question.split('?').length !== 2) return null;
  const all = letters(question);
  const cyrillic = all.replace(/[^Ѐ-ӿ]/g, '').length;
  const fits = locale === 'uz' ? cyrillic === 0 : cyrillic >= all.length * 0.7;
  return fits ? question : null;
}

const UNKNOWN = /^(null|none|unknown|n\/a|-+|noma'?lum|номаълум|неизвестно|нет|yo'?q|йўқ|bilmayman|bilmadim|bilmaym[ai]z|aniq emas|билмайман|билмадим|аниқ эмас|не ?знаю|хз|не уверен[а]?)[.!]*$/i;
/** Typographic apostrophes are written every which way in Uzbek: o‘zim, o’zim, oʻzim, o`zim. */
const plain = (value: string) => value.trim().replace(/[‘’ʻʼ`´]/g, "'").replace(/\s+/g, ' ');
const ROLES = ['producer', 'reseller', 'service'];
/** The same limits a product has, so that what is learned here can always become one. */
const MAX_VOLUME = 100_000_000;

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const clean = plain(value);
  return clean.length >= 2 && clean.length <= 80 && !UNKNOWN.test(clean) ? clean : null;
}

/** The profile with what was just read added. Unknown stays unknown; a new value replaces an old one (a correction). */
export function merge(profile: BusinessProfile, read: Partial<Record<keyof BusinessProfile, unknown>>): BusinessProfile {
  const volume = typeof read.monthlyVolume === 'number' && Number.isFinite(read.monthlyVolume) && read.monthlyVolume >= 1 && read.monthlyVolume <= MAX_VOLUME ? Math.round(read.monthlyVolume) : null;
  return {
    activity: text(read.activity) ?? profile.activity,
    role: typeof read.role === 'string' && ROLES.includes(read.role) ? (read.role as BusinessProfile['role']) : profile.role,
    mainProduct: text(read.mainProduct) ?? profile.mainProduct,
    monthlyVolume: volume ?? profile.monthlyVolume,
    salesChannel: text(read.salesChannel) ?? profile.salesChannel,
    region: (text(read.region)?.length ?? 99) <= 60 ? text(read.region) : profile.region,
  };
}

const GREETING = /^(as+alomu?\s+alaykum|assalom\p{L}*|salom\p{L}*|ассалому?\s+алайкум|ассалом\p{L}*|салом\p{L}*|привет\p{L}*|здравствуй\p{L}*|добрый\s+\p{L}+|hello|hi)(?!\p{L})[\s,.!]*/iu;
const W = String.raw`(?<![\p{L}'])`;
const PRODUCER = new RegExp(`${W}(tayyorla[yg]\\p{L}*|тайёрла[йг]\\p{L}*|ishlab chiq\\p{L}*|ишлаб чиқ\\p{L}*|pishir\\p{L}*|пишир\\p{L}*|tika(man|miz)|тика(ман|миз)|yasay\\p{L}*|ясай\\p{L}*|делаю|делаем|произвож\\p{L}*|производим|шью|шь[её]м|пеку|печ[её]м|готовлю|готовим)(?!\\p{L})`, 'iu');
const RESELLER = new RegExp(`${W}(olib sot\\p{L}*|олиб сот\\p{L}*|qayta sot\\p{L}*|қайта сот\\p{L}*|перепрода\\p{L}*|беру оптом)(?!\\p{L})`, 'iu');
const SERVICE = new RegExp(`${W}(xizmat ko'rsat\\p{L}*|хизмат кўрсат\\p{L}*|оказыва\\p{L}+ услуг\\p{L}*)(?!\\p{L})`, 'iu');

/** A number that is a quantity: not part of a name ("A55", "M400"), with an optional "thousand" or "million". */
const NUMBER = /(?<![\p{L}\d-])(\d+(?:[.,]\d+)?)\s*(ming|минг|тыс|k(?!\p{L})|mln|млн)?/giu;
/** What follows a number that counts something else: days, years, hours, kinds, per cent. */
const NOT_UNITS = /^\s*(kun|кун|дн|день|дня|yil|йил|год|лет|soat|соат|час|xil|хил|вид|%|foiz|фоиз|процент)/iu;
const MONEY = /^\s*(so'?m|сум|сўм|\$|usd|доллар|dollar)/iu;
const PERIODS: Array<[RegExp, number]> = [
  [/(?<!\p{L})(oyiga|oyda|bir oyda|ойига|ойда|в месяц|за месяц|ежемесячно)(?!\p{L})/giu, 1],
  [/(?<!\p{L})(haftasiga|haftada|ҳафтасига|ҳафтада|в неделю|за неделю)(?!\p{L})/giu, 4],
  [/(?<!\p{L})(kuniga|kunda|har kuni|кунига|кунда|ҳар куни|в день|за день|ежедневно|в сутки)(?!\p{L})/giu, 30],
];

interface Quantity { value: number; start: number; end: number; money: boolean }

function quantities(answer: string): Quantity[] {
  const found: Quantity[] = [];
  for (const match of answer.matchAll(NUMBER)) {
    const after = answer.slice(match.index + match[0].length);
    if (NOT_UNITS.test(after)) continue;
    const scale = !match[2] ? 1 : /mln|млн/i.test(match[2]) ? 1_000_000 : 1000;
    found.push({ value: Number(match[1].replace(',', '.')) * scale, start: match.index, end: match.index + match[0].length, money: MONEY.test(after) });
  }
  return found;
}

/**
 * The monthly volume a message states. A number next to "a month", "a week" or "a day" is taken (the
 * month first: "600 a month, 20 a day" is 600); with `bare`, a lone number counts too.
 */
function monthlyVolume(message: string, bare: boolean): number | null {
  // "12 000", "12,000" and "12.000" are twelve thousand, not twelve.
  const answer = message.replace(/(?<!\d)(\d{1,3})((?:[ .,]\d{3})+)(?!\d)/g, (_, head: string, rest: string) => head + rest.replace(/\D/g, ''));
  const numbers = quantities(answer).filter((n) => !n.money);
  for (const [period, times] of PERIODS) {
    for (const match of answer.matchAll(period)) {
      const end = match.index + match[0].length;
      const gap = (n: Quantity) => (n.start >= end ? n.start - end : match.index - n.end);
      const near = numbers.filter((n) => (n.start >= end || n.end <= match.index) && gap(n) <= 12).sort((a, b) => gap(a) - gap(b))[0];
      if (near) return Math.round(near.value * times);
    }
  }
  return bare && numbers.length ? Math.round(numbers[0].value) : null;
}

/** What a plain answer says about the slot that was asked, read without a model. Empty when it says nothing usable. */
export function readByRule(slot: Slot, message: string): Partial<BusinessProfile> {
  const answer = plain(message);
  if (slot === 'role') {
    // Someone who names two roles ("I bake, and also resell") is asked rather than guessed.
    const roles = ([['producer', PRODUCER], ['reseller', RESELLER], ['service', SERVICE]] as const).filter(([, pattern]) => pattern.test(answer));
    return roles.length === 1 ? { role: roles[0][0] } : {};
  }
  if (slot === 'monthlyVolume') {
    const volume = monthlyVolume(answer, true);
    return volume !== null && volume >= 1 && volume <= MAX_VOLUME ? { monthlyVolume: volume } : {};
  }
  const said = answer.replace(GREETING, '').trim();
  if (said.length < 2 || said.length > 80 || UNKNOWN.test(said) || said.endsWith('?')) return {};
  return { [slot]: said };
}

/** A role or a monthly volume said in passing ("olib sotaman", "oyiga 30 ta"), whatever question was open. */
export function readAnywhere(message: string): Partial<BusinessProfile> {
  // In passing a number is a volume only next to a period: "Samsung A55" and "8000 so'm" are not.
  const volume = monthlyVolume(plain(message), false);
  return { ...readByRule('role', message), ...(volume !== null && volume >= 1 && volume <= MAX_VOLUME ? { monthlyVolume: volume } : {}) };
}

const CHANNEL = /do'?kon|дўкон|bozor|бозор|internet|интернет|onlayn|online|онлайн|telegram|instagram|uzum|olx|magazin|магазин|рынок|рынк|ulgurji sot|улгуржи сот|yetkazib|доставк/i;

/**
 * What of a model's reading may be used. A small model re-reads the whole conversation every turn and
 * drifts: a baker becomes a "service", "about 400" becomes a place of sale. So:
 *  - it only fills what is unknown; of what is known, only the monthly volume may change, and only
 *    to a figure this very message states (a correction);
 *  - a place of sale is taken only when that was the question, or the message names one;
 *  - a region is taken only when the message contains it.
 */
export function trusted(known: BusinessProfile, read: Partial<Record<keyof BusinessProfile, unknown>>, message: string, askedFor: Slot | null = null): Partial<Record<keyof BusinessProfile, unknown>> {
  const allowed: Partial<Record<keyof BusinessProfile, unknown>> = {};
  const said = message.toLowerCase();
  for (const key of Object.keys(read) as Array<keyof BusinessProfile>) {
    const value = read[key];
    if (known[key] !== null && !(key === 'monthlyVolume' && value === monthlyVolume(plain(message), true))) continue;
    if (key === 'salesChannel' && askedFor !== 'salesChannel' && !CHANNEL.test(message)) continue;
    if (key === 'region' && !(typeof value === 'string' && value.trim().length >= 3 && said.includes(value.trim().toLowerCase().slice(0, 5)))) continue;
    allowed[key] = value;
  }
  return allowed;
}

const HEARD: Record<Locale, (volume: string) => string> = {
  uz: (v) => `Oyiga taxminan ${v} ta deb oldim.`,
  'uz-Cyrl': (v) => `Ойига тахминан ${v} та деб олдим.`,
  ru: (v) => `Записал: примерно ${v} в месяц.`,
};

/** A word back after an answer. Only the worked-out monthly volume is repeated, so that a wrong reading is caught. */
export function acknowledge(before: BusinessProfile, after: BusinessProfile, locale: Locale): string {
  return after.monthlyVolume !== null && after.monthlyVolume !== before.monthlyVolume ? HEARD[locale](spaced(after.monthlyVolume)) : '';
}

const ROLE_WORD: Record<Locale, Record<NonNullable<BusinessProfile['role']>, string>> = {
  uz: { producer: "o'zingiz tayyorlaysiz", reseller: 'olib sotasiz', service: "xizmat ko'rsatasiz" },
  'uz-Cyrl': { producer: 'ўзингиз тайёрлайсиз', reseller: 'олиб сотасиз', service: 'хизмат кўрсатасиз' },
  ru: { producer: 'делаете сами', reseller: 'перепродаёте', service: 'оказываете услугу' },
};

/** One sentence saying who the entrepreneur is, as understood. */
export function closing(profile: BusinessProfile, locale: Locale): string {
  const volume = profile.monthlyVolume !== null ? spaced(profile.monthlyVolume) : null;
  const role = profile.role ? ROLE_WORD[locale][profile.role] : null;
  const parts: Record<Locale, Array<string | null>> = {
    uz: [profile.activity, profile.mainProduct && `asosiy mahsulot — ${profile.mainProduct}`, role, volume && `oyiga taxminan ${volume} ta`, profile.salesChannel && `sotuv: ${profile.salesChannel}`],
    'uz-Cyrl': [profile.activity, profile.mainProduct && `асосий маҳсулот — ${profile.mainProduct}`, role, volume && `ойига тахминан ${volume} та`, profile.salesChannel && `сотув: ${profile.salesChannel}`],
    ru: [profile.activity, profile.mainProduct && `основной товар — ${profile.mainProduct}`, role, volume && `примерно ${volume} в месяц`, profile.salesChannel && `продажи: ${profile.salesChannel}`],
  };
  const lead = { uz: 'Tushundim', 'uz-Cyrl': 'Тушундим', ru: 'Понял' }[locale];
  return `${lead}: ${parts[locale].filter(Boolean).join(', ')}.`;
}

/**
 * The web offers that can be shown as "what this sells for". A search by name finds other things too
 * ("tandir non" finds tandoor ovens at a million so'm), and a wrong price is worse than none. Next to a
 * monitored price only offers within a third to three times of it are kept; without one, only offers
 * that agree with each other (within half to twice their median). Fewer than two left is nothing.
 */
export function plausibleOffers(prices: number[], reference: number | null): number[] {
  const sorted = prices.filter((price) => Number.isFinite(price) && price > 0).sort((a, b) => a - b);
  if (sorted.length < 2) return [];
  const middle = sorted[Math.floor((sorted.length - 1) / 2)];
  const [low, high] = reference ? [reference / 3, reference * 3] : [middle / 2, middle * 2];
  const kept = sorted.filter((price) => price >= low && price <= high);
  // Without a reference the offers must mostly agree: a scattered handful is not a market price.
  if (!reference && kept.length < Math.max(3, Math.ceil(sorted.length * 0.6))) return [];
  return kept.length >= 2 ? kept : [];
}
