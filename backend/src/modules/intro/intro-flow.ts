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

const UNKNOWN = /^(null|none|unknown|n\/a|-+|noma'?lum|номаълум|неизвестно|нет|yo'?q|йўқ)$/i;
const ROLES = ['producer', 'reseller', 'service'];

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const clean = value.trim().replace(/\s+/g, ' ');
  return clean.length >= 2 && clean.length <= 80 && !UNKNOWN.test(clean) ? clean : null;
}

/** The profile with what was just read added. Unknown stays unknown; a new value replaces an old one (a correction). */
export function merge(profile: BusinessProfile, read: Partial<Record<keyof BusinessProfile, unknown>>): BusinessProfile {
  const volume = typeof read.monthlyVolume === 'number' && Number.isFinite(read.monthlyVolume) && read.monthlyVolume >= 1 && read.monthlyVolume <= 1e9 ? Math.round(read.monthlyVolume) : null;
  return {
    activity: text(read.activity) ?? profile.activity,
    role: typeof read.role === 'string' && ROLES.includes(read.role) ? (read.role as BusinessProfile['role']) : profile.role,
    mainProduct: text(read.mainProduct) ?? profile.mainProduct,
    monthlyVolume: volume ?? profile.monthlyVolume,
    salesChannel: text(read.salesChannel) ?? profile.salesChannel,
    region: text(read.region) ?? profile.region,
  };
}

const GREETING = /^(salom|assalom|ассалом|салом|привет|здравствуй|добрый|hello|hi)\b/i;
const PRODUCER = /o'?zim|ўзим|tayyorla|тайёрла|ishlab chiq|ишлаб чиқ|pishir|пишир|tika|тика|yasay|ясай|сам|делаю|произвож|шью|пеку/i;
const RESELLER = /olib sot|олиб сот|ulgurji ol|улгуржи ол|qayta sot|перепрода|покупаю|закупаю|беру оптом/i;
const SERVICE = /xizmat|хизмат|услуг|сервис/i;

/** What a plain answer says about the slot that was asked, read without a model. Empty when it says nothing usable. */
export function readByRule(slot: Slot, message: string): Partial<BusinessProfile> {
  const answer = message.trim().replace(/\s+/g, ' ');
  if (slot === 'role') {
    if (SERVICE.test(answer)) return { role: 'service' };
    if (RESELLER.test(answer)) return { role: 'reseller' };
    if (PRODUCER.test(answer)) return { role: 'producer' };
    return {};
  }
  if (slot === 'monthlyVolume') {
    // A number that is part of a name ("A55", "M400") is not a quantity.
    const found = /(?<![\p{L}\d-])(\d+(?:[.,]\d+)?)\s*(ming|минг|тыс|k\b|mln|млн)?/iu.exec(answer.replace(/(?<=\d)\s(?=\d{3}\b)/g, ''));
    if (!found) return {};
    const scale = !found[2] ? 1 : /mln|млн/i.test(found[2]) ? 1_000_000 : 1000;
    const perDay = /kun|кун|день|дн|сутк/i.test(answer) ? 30 : /hafta|ҳафта|недел/i.test(answer) ? 4 : 1;
    const volume = Math.round(Number(found[1].replace(',', '.')) * scale * perDay);
    return volume >= 1 ? { monthlyVolume: volume } : {};
  }
  if (answer.length < 2 || answer.length > 80 || GREETING.test(answer) || UNKNOWN.test(answer)) return {};
  return { [slot]: answer };
}

const PERIOD = /oy|ой|kun|кун|hafta|ҳафта|месяц|мес\b|день|дн|недел|сутк/i;

/** A role or a monthly volume said in passing ("olib sotaman", "oyiga 30 ta"), whatever question was open. */
export function readAnywhere(message: string): Partial<BusinessProfile> {
  // A number is a volume only next to a period: "Samsung A55" and "8000 so'm" are not.
  const volume = PERIOD.test(message) && !/so'?m|сум|сўм|\$|usd/i.test(message) ? readByRule('monthlyVolume', message) : {};
  return { ...readByRule('role', message), ...volume };
}

const CHANNEL = /do'?kon|дўкон|bozor|бозор|internet|интернет|onlayn|online|онлайн|telegram|instagram|uzum|olx|magazin|магазин|рынок|рынк|ulgurji sot|улгуржи сот|yetkazib|доставк/i;

/**
 * What of a model's reading may be used. A small model re-reads the whole conversation every turn and
 * drifts: a baker becomes a "service", "about 400" becomes a place of sale. So:
 *  - it only fills what is unknown; of what is known, only the monthly volume may change, and only
 *    when this very message carries a number (a correction);
 *  - a place of sale is taken only when that was the question, or the message names one;
 *  - a region is taken only when the message contains it.
 */
export function trusted(known: BusinessProfile, read: Partial<Record<keyof BusinessProfile, unknown>>, message: string, askedFor: Slot | null = null): Partial<Record<keyof BusinessProfile, unknown>> {
  const allowed: Partial<Record<keyof BusinessProfile, unknown>> = {};
  const said = message.toLowerCase();
  for (const key of Object.keys(read) as Array<keyof BusinessProfile>) {
    const value = read[key];
    if (known[key] !== null && !(key === 'monthlyVolume' && /\d/.test(message))) continue;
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
