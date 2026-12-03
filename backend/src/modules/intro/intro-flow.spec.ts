import { acknowledge, closing, EMPTY_PROFILE, merge, nextSlot, question, quickReplies, readAnywhere, readByRule, trusted, usableQuestion } from './intro-flow';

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
});
