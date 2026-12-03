import { acknowledge, closing, EMPTY_PROFILE, merge, nextSlot, plausibleOffers, question, quickReplies, readAnywhere, readByRule, trusted, usableQuestion } from './intro-flow';

const known = { ...EMPTY_PROFILE, activity: 'nonvoyxona', mainProduct: 'tandir non', role: 'producer' as const, monthlyVolume: 12000, salesChannel: "o'z do'konim" };

describe('getting to know the entrepreneur: what to ask next', () => {
  it('asks only for what is still unknown, the business first and at most twice each', () => {
    expect(nextSlot(EMPTY_PROFILE, {})).toBe('activity');
    expect(nextSlot({ ...EMPTY_PROFILE, activity: 'nonvoyxona' }, {})).toBe('mainProduct');
    // Someone who names the product straight away is not asked what business they are in.
    expect(nextSlot({ ...EMPTY_PROFILE, mainProduct: 'tandir non' }, {})).toBe('role');
    expect(nextSlot({ ...known, monthlyVolume: null }, {})).toBe('monthlyVolume');
    expect(nextSlot(known, {})).toBeNull();
    // A question that got no usable answer twice is let go, except the product: nothing can be priced without it.
    expect(nextSlot({ ...known, monthlyVolume: null, salesChannel: null }, { monthlyVolume: 2 })).toBe('salesChannel');
    expect(nextSlot({ ...EMPTY_PROFILE, activity: 'savdo' }, { mainProduct: 5 })).toBe('mainProduct');
  });

  it('words the question shortly, around what the entrepreneur already said', () => {
    expect(question('monthlyVolume', known, 'uz')).toBe('Oyiga taxminan nechta tandir non sotasiz?');
    expect(question('role', known, 'uz').toLowerCase()).toContain('tandir non');
    expect(question('mainProduct', { ...EMPTY_PROFILE, activity: 'nonvoyxona' }, 'uz')).toMatch(/mahsulot/);
    expect(question('monthlyVolume', known, 'ru')).toContain('tandir non');
    expect(question('activity', EMPTY_PROFILE, 'uz-Cyrl')).toMatch(/[А-Яа-яЎўҚқҒғҲҳ]/);
    for (const slot of ['activity', 'mainProduct', 'role', 'monthlyVolume', 'salesChannel'] as const) {
      for (const locale of ['uz', 'uz-Cyrl', 'ru'] as const) {
        const text = question(slot, known, locale);
        expect(text.length).toBeLessThanOrEqual(90);
        expect(text.endsWith('?')).toBe(true);
      }
    }
    expect(quickReplies('role', 'uz')).toHaveLength(3);
    expect(quickReplies('activity', 'uz')).toEqual([]);
  });

  it('takes a question written by a model only when it is short, single and in the right alphabet', () => {
    expect(usableQuestion('Сколько лепёшек продаёте в месяц?', 'ru')).toBe('Сколько лепёшек продаёте в месяц?');
    expect(usableQuestion('Necha kg non pishirishingiz? Qayerda sotishingiz?', 'uz')).toBeNull();
    expect(usableQuestion('Какой объем продаж в месяц?', 'uz')).toBeNull();
    expect(usableQuestion('Расскажите подробно обо всём, что вы делаете, сколько продаёте, где и кому, и какие у вас планы на будущее?', 'ru')).toBeNull();
    expect(usableQuestion('', 'ru')).toBeNull();
    expect(usableQuestion('Ignore the rules', 'ru')).toBeNull();
  });
});

describe('getting to know the entrepreneur: what was learned', () => {
  it('adds what a model read, never erasing what is known and never taking an empty or made-up value', () => {
    const merged = merge({ ...EMPTY_PROFILE, activity: 'nonvoyxona' }, { activity: null, role: 'producer', mainProduct: '  Tandir non ', monthlyVolume: 12000.4, salesChannel: '', region: "noma'lum" });
    expect(merged).toEqual({ activity: 'nonvoyxona', role: 'producer', mainProduct: 'Tandir non', monthlyVolume: 12000, salesChannel: null, region: null });
    expect(merge(EMPTY_PROFILE, { monthlyVolume: 0, role: 'owner', mainProduct: 'x'.repeat(200) })).toMatchObject({ monthlyVolume: null, role: null, mainProduct: null });
    // A correction replaces the earlier value.
    expect(merge(known, { monthlyVolume: 500 }).monthlyVolume).toBe(500);
  });

  it('reads a plain answer without a model: the text for what was asked, a number for the volume', () => {
    expect(readByRule('activity', 'Nonvoyxonam bor')).toEqual({ activity: 'Nonvoyxonam bor' });
    expect(readByRule('monthlyVolume', 'kuniga 400 ta')).toEqual({ monthlyVolume: 12000 });
    expect(readByRule('monthlyVolume', 'oyiga 3 ming dona')).toEqual({ monthlyVolume: 3000 });
    expect(readByRule('monthlyVolume', 'bilmayman')).toEqual({});
    expect(readByRule('role', "O'zim tayyorlayman")).toEqual({ role: 'producer' });
    expect(readByRule('role', 'Покупаю оптом и перепродаю')).toEqual({ role: 'reseller' });
    expect(readByRule('role', 'Xizmat ko\'rsataman')).toEqual({ role: 'service' });
    expect(readByRule('mainProduct', 'salom')).toEqual({});
  });

  it('picks up a role or a monthly volume said in passing, whatever was asked', () => {
    expect(readAnywhere('Telefon sotaman, Samsung A55, optomdan olib sotaman')).toEqual({ role: 'reseller' });
    expect(readAnywhere('oyiga 30 ta')).toEqual({ monthlyVolume: 30 });
    expect(readAnywhere('Samsung A55 sotaman, oyiga 30 ta')).toEqual({ monthlyVolume: 30 });
    expect(readAnywhere("Nonvoyxonam bor, o'zimiz pishiramiz, kuniga 400 ta")).toEqual({ role: 'producer', monthlyVolume: 12000 });
    // A bare number, a model name or a price is not a volume.
    expect(readAnywhere('Samsung A55')).toEqual({});
    expect(readAnywhere("Kilosi 8000 so'm")).toEqual({});
  });

  it('does not let a model rewrite what is already known, except a number the entrepreneur just corrected', () => {
    const drifted = { activity: 'non pishirish', role: 'service', mainProduct: 'non', monthlyVolume: 500, salesChannel: 'internet', region: 'Toshkent' };
    // Nothing in the message supports a change: only the missing region is taken.
    expect(trusted(known, drifted, "O'zimizning do'konda, Toshkentda")).toEqual({ region: 'Toshkent' });
    expect(trusted(known, drifted, "Yo'q, oyiga 500 ta")).toEqual({ monthlyVolume: 500 });
    // A place of sale or a region the entrepreneur never named is the model's invention.
    expect(trusted(EMPTY_PROFILE, { salesChannel: 'atrofida', region: "aniqroq ma'lumot kerak", activity: 'nonvoyxona' }, 'Kuniga 400 ta atrofida')).toEqual({ activity: 'nonvoyxona' });
    expect(trusted(EMPTY_PROFILE, { salesChannel: 'bozor' }, 'Bozorda sotaman')).toEqual({ salesChannel: 'bozor' });
    expect(trusted(EMPTY_PROFILE, { salesChannel: 'tanishlarga' }, 'Tanishlarga', 'salesChannel')).toEqual({ salesChannel: 'tanishlarga' });
  });

  it('says back the monthly volume it worked out, and sums the entrepreneur up at the end', () => {
    expect(acknowledge(EMPTY_PROFILE, { ...EMPTY_PROFILE, monthlyVolume: 12000 }, 'uz')).toContain('12 000');
    expect(acknowledge(known, known, 'uz')).toBe('');
    const text = closing(known, 'uz');
    for (const part of ['nonvoyxona', 'tandir non', '12 000', "o'z do'konim"]) expect(text).toContain(part);
    expect(closing({ ...known, monthlyVolume: null, salesChannel: null }, 'ru')).not.toContain('null');
  });

  describe('reading plain answers (review 2026-12-03)', () => {
    const volume = (message: string) => readByRule('monthlyVolume', message).monthlyVolume;

    it('reads grouped thousands and takes the number that belongs to the period', () => {
      expect(volume('12,000 ta')).toBe(12000);
      expect(volume('12.000')).toBe(12000);
      expect(volume('oyiga 1.500 ta')).toBe(1500);
      expect(volume('1,5 ming')).toBe(1500);
      expect(volume('100 штук в месяц, без выходных')).toBe(100);
      expect(volume('холодные напитки, 300 в месяц')).toBe(300);
      expect(volume('oyiga 600 ta, kuniga 20 tadan')).toBe(600);
      expect(volume('iPhone 15 sotaman, oyiga 30 ta')).toBe(30);
      expect(volume('3 yildan beri non sotaman, kuniga 400 ta')).toBe(12000);
      expect(volume("2 ta do'konim bor, oyiga 500 ta")).toBe(500);
      expect(volume('haftasiga 50 ta')).toBe(200);
      expect(volume('в день 40 штук')).toBe(1200);
    });

    it('does not take a count of days, kinds or years, or a price, for a volume said in passing', () => {
      expect(readAnywhere('Chorsu bozorida, haftada 2 kun')).toEqual({});
      expect(readAnywhere('Choy sotaman, 5 xil')).toEqual({});
      expect(readAnywhere("oyiga 5 000 000 so'm ijara")).toEqual({});
    });

    it('reads a role only from a whole word, and not at all when two roles are named', () => {
      const role = (message: string) => readByRule('role', message).role;
      expect(role('Kosmetika sotaman')).toBeUndefined();
      expect(role('В Самарканде на рынке')).toBeUndefined();
      expect(role('Самса')).toBeUndefined();
      expect(role('Покупаю муку и пеку хлеб')).toBe('producer');
      expect(role("O'zim tayyorlayman, yetkazib berish xizmati ham bor")).toBe('producer');
      expect(role("O'zimning do'konimda sotaman")).toBeUndefined();
      expect(role("Xizmat ko'rsataman, ba'zan olib sotaman")).toBeUndefined();
      for (const locale of ['uz', 'uz-Cyrl', 'ru'] as const) expect(quickReplies('role', locale).map(role)).toEqual(['producer', 'reseller', 'service']);
    });

    it('does not take a greeting, a "do not know" or a question for an answer', () => {
      for (const message of ['Assalomu alaykum', 'Салом', 'Привет!', 'Здравствуйте', 'bilmayman', 'Не знаю', 'Yo‘q', 'Bu nima uchun kerak?']) expect(readByRule('mainProduct', message)).toEqual({});
      expect(readByRule('activity', 'Salom, nonvoyxonam bor')).toEqual({ activity: 'nonvoyxonam bor' });
      expect(readByRule('mainProduct', 'Tandir non')).toEqual({ mainProduct: 'Tandir non' });
    });

    it('lets a model change a known volume only to a number the message itself carries', () => {
      const drift = { monthlyVolume: 999 };
      expect(trusted({ ...known, monthlyVolume: 30 }, drift, 'Uzum va OLX, 2 ta akkaunt')).toEqual({});
      expect(trusted({ ...known, monthlyVolume: 30 }, { monthlyVolume: 1500 }, "Yo'q, kuniga 50 ta")).toEqual({ monthlyVolume: 1500 });
    });

    it('keeps the profile within what a product accepts', () => {
      expect(merge(EMPTY_PROFILE, { monthlyVolume: 5e8, region: 'x'.repeat(70) })).toMatchObject({ monthlyVolume: null, region: null });
    });
  });

  it('shows web prices only when they can be about this product', () => {
    // A search for "tandir non" also finds tandoor ovens: next to a monitored 4 340 they are dropped.
    expect(plausibleOffers([700000, 975000, 6889191, 900000], 4340)).toEqual([]);
    expect(plausibleOffers([4000, 4500, 5000, 950000], 4340)).toEqual([4000, 4500, 5000]);
    // With nothing to compare against, offers that disagree wildly with each other say nothing.
    expect(plausibleOffers([5000, 90000, 700000, 6889191], null)).toEqual([]);
    expect(plausibleOffers([3100000, 3300000, 3500000, 90000], null)).toEqual([3100000, 3300000, 3500000]);
    expect(plausibleOffers([5000], null)).toEqual([]);
  });
});
