import type { CostQuestion } from '../knowledge/cost-template.service';
import { convert, isPlainAnswer, toAction } from './answer-reader';
import type { GuideState } from './guided-fallback';

const flour: CostQuestion = { key: 'flour', category: 'material', type: 'variable', per: 'unit', required: true, hidden: false, name: 'Un', question: 'Qancha un ketadi?', hint: 'Masalan…', component: true };
const state = (overrides: Partial<GuideState> = {}): GuideState => ({ unit: 'dona', monthlyVolume: 100, stage: 'collecting_costs', unitCost: 0, pending: [flour], awaitingSuggestions: 0, ...overrides });

describe('convert', () => {
  it.each([
    [250, 'g', 'kg', 0.25],
    [250, 'gramm', 'kilosi', 0.25],
    [250, 'грамм', 'кг', 0.25],
    [1.5, 'kg', 'kg', 1.5],
    [2, 't', 'kg', 2000],
    [500, 'ml', 'litr', 0.5],
    [180, 'sm', 'metr', 1.8],
    [3, 'list', 'list', 3],
    [3, 'dona', 'шт', 3],
  ])('%s %s → %s = %s', (quantity, from, to, expected) => {
    expect(convert(quantity, from, to)).toBeCloseTo(expected as number, 6);
  });

  it('refuses units that do not measure the same thing', () => {
    expect(convert(250, 'g', 'litr')).toBeNull();
    expect(convert(2, 'qop', 'kg')).toBeNull();
    expect(convert(5000, 'sm2', 'm2')).toBeNull();
    expect(convert(2, 'm3', 'm')).toBeNull();
    expect(convert(250, 'g', null)).toBeNull();
    expect(convert(0.5, null, 'kg')).toBeNull();
    expect(convert(3, 'm2', 'M2')).toBe(3);
  });
});

describe('isPlainAnswer', () => {
  it.each(['45 ming', "45 000 so'm", '1,2 mln', "yo'q", 'нет', 'bilmayman', 'ha', 'taxminan 45 ming', '45.000', 'примерно 120 тыс сум'])('rules can read "%s"', (text) => {
    expect(isPlainAnswer(text)).toBe(true);
  });
  it.each(['250 gramm, kilosi 7500', '1,8 metr, metri 35 ming', "gaz ishlatmayman", '3 list, 450 ming', '2 kg', 'oyiga 3 mln', '3 kun', '2 ishchi', '2024 yilda oldim', 'A4 qogoz', '100$', '500 dollar', '-5000', '10%', '5-6 ming'])('a model is needed for "%s"', (text) => {
    expect(isPlainAnswer(text)).toBe(false);
  });
});

describe('toAction', () => {
  it('multiplies quantity by price itself, converting units', () => {
    const action = toAction({ kind: 'calculation', quantity: 250, quantityUnit: 'g', price: 7500, priceUnit: 'kg' }, state(), '250 gramm, kilosi 7500');
    expect(action).toMatchObject({ type: 'add_cost', amount: 1875, item: flour });
    expect((action as { note?: string }).note).toMatch(/250 g × 7 500/);
  });

  it('takes a directly stated amount, and prefers the arithmetic when the model gives both', () => {
    expect(toAction({ kind: 'amount', amount: 45000 }, state(), 'taxminan 45 ming chiqadi')).toMatchObject({ type: 'add_cost', amount: 45000 });
    expect(toAction({ kind: 'calculation', amount: 99, quantity: 2, quantityUnit: 'kg', price: 7000, priceUnit: 'kg' }, state(), '2 kg, kilosi 7000')).toMatchObject({ amount: 14000 });
  });

  it('never records an amount it cannot stand behind', () => {
    expect(toAction({ kind: 'calculation', quantity: 250, quantityUnit: 'g', price: 7500, priceUnit: 'litr' }, state(), '250 g, litri 7500')).toEqual({ type: 'none' });
    expect(toAction({ kind: 'calculation', quantity: 250, quantityUnit: 'g' }, state(), '250 g')).toEqual({ type: 'none' });
    expect(toAction({ kind: 'amount', amount: -5 }, state(), '-5')).toEqual({ type: 'none' });
    expect(toAction({ kind: 'amount', amount: 5e13 }, state(), '50000000000000')).toEqual({ type: 'none' });
    expect(toAction({ kind: 'amount' }, state(), '45 ming')).toEqual({ type: 'none' });
    expect(toAction({ kind: 'other', amount: 45000 }, state(), '45000')).toEqual({ type: 'none' });
  });

  it('understands "no such cost" and "I do not know"', () => {
    expect(toAction({ kind: 'none' }, state(), 'ishlatmayman')).toEqual({ type: 'skip', item: flour });
    expect(toAction({ kind: 'unknown' }, state(), 'bilmadim')).toEqual({ type: 'unsure', item: flour });
  });

  it('reads the unit and the monthly volume only when that is what was asked', () => {
    expect(toAction({ kind: 'other', unit: 'Kg' }, state({ unit: null }), 'kg da sotaman')).toEqual({ type: 'set_unit', unit: 'kg' });
    expect(toAction({ kind: 'other', monthlyVolume: 300 }, state({ monthlyVolume: null }), 'oyiga 300 ta')).toEqual({ type: 'set_volume', monthlyVolume: 300 });
    expect(toAction({ kind: 'amount', amount: 300 }, state({ monthlyVolume: null }), '300 atrofida')).toEqual({ type: 'set_volume', monthlyVolume: 300 });
    expect(toAction({ kind: 'other', monthlyVolume: 300 }, state(), '300')).toEqual({ type: 'none' });
    expect(toAction({ kind: 'amount', amount: 45000 }, state({ pending: [] }), '45000')).toEqual({ type: 'none' });
  });
});

describe('the rule-based guide in Cyrillic', () => {
  it('understands a Russian or Cyrillic Uzbek "no" and "yes"', () => {
    const { decide } = jest.requireActual('./guided-fallback') as typeof import('./guided-fallback');
    expect(decide('нет', state())).toEqual({ type: 'skip', item: flour });
    expect(decide('йўқ', state())).toEqual({ type: 'skip', item: flour });
    expect(decide('нетто 500', state())).toMatchObject({ type: 'add_cost', amount: 500 });
    expect(decide('да', state({ pending: [], stage: 'ready_for_market' }))).toEqual({ type: 'start_market' });
  });
});

describe('numbers the model reports are checked against what the seller wrote', () => {
  it('refuses an amount, quantity or price that is not in the message', () => {
    expect(toAction({ kind: 'amount', amount: 777777 }, state(), 'bozorda un narxi qancha ekan?')).toEqual({ type: 'none' });
    expect(toAction({ kind: 'amount', amount: 54000 }, state(), '45 ming')).toEqual({ type: 'none' });
    expect(toAction({ kind: 'calculation', quantity: 250, quantityUnit: 'g', price: 75000, priceUnit: 'kg' }, state(), '250 gramm, kilosi 7500')).toEqual({ type: 'none' });
    expect(toAction({ kind: 'calculation', quantity: 1.5, quantityUnit: 'm', price: 35000, priceUnit: 'm' }, state(), 'bir yarim metr, metri 35 ming')).toEqual({ type: 'none' });
  });

  it('accepts the usual ways of writing a number', () => {
    expect(toAction({ kind: 'amount', amount: 1_200_000 }, state(), 'jami 1,2 mln')).toMatchObject({ amount: 1_200_000 });
    expect(toAction({ kind: 'amount', amount: 45000 }, state(), '45 000 atrofida')).toMatchObject({ amount: 45000 });
    expect(toAction({ kind: 'amount', amount: 1_500_000 }, state(), '1.500.000 сум')).toMatchObject({ amount: 1_500_000 });
    expect(toAction({ kind: 'calculation', quantity: 1.8, quantityUnit: 'm', price: 35000, priceUnit: 'm' }, state(), '1,8 metr, metri 35 тыс')).toMatchObject({ amount: 63000 });
  });

  it('multiplies only when the model calls it a calculation', () => {
    expect(toAction({ kind: 'amount', amount: 45000, quantity: 45, quantityUnit: 'ming', price: 45000 }, state(), '45 ming')).toMatchObject({ type: 'add_cost', amount: 45000 });
  });

  it('never takes a percentage or a foreign currency for so\'m', () => {
    expect(toAction({ kind: 'amount', amount: 10 }, state(), '10%')).toEqual({ type: 'none' });
    expect(toAction({ kind: 'amount', amount: 10 }, state(), '10 foiz')).toEqual({ type: 'none' });
    expect(toAction({ kind: 'amount', amount: 100 }, state(), '100$')).toEqual({ type: 'none' });
    expect(toAction({ kind: 'amount', amount: 500 }, state(), '500 долларов')).toEqual({ type: 'none' });
  });

  it('keeps a monthly sum monthly when the question was per unit, and refuses other periods', () => {
    expect(toAction({ kind: 'amount', amount: 3_000_000 }, state(), 'oyiga 3 mln')).toMatchObject({ type: 'add_cost', amount: 3_000_000, per: 'month' });
    expect(toAction({ kind: 'amount', amount: 3_000_000 }, state(), 'в месяц 3 млн')).toMatchObject({ per: 'month' });
    expect(toAction({ kind: 'amount', amount: 50_000 }, state(), 'kuniga 50 ming')).toEqual({ type: 'none' });
    expect(toAction({ kind: 'amount', amount: 12_000_000 }, state(), 'yiliga 12 mln')).toEqual({ type: 'none' });
    expect(toAction({ kind: 'amount', amount: 200_000 }, state(), 'в неделю 200 тыс')).toEqual({ type: 'none' });
    expect(toAction({ kind: 'other', monthlyVolume: 100 }, state({ monthlyVolume: null }), 'kuniga 100 ta')).toEqual({ type: 'none' });
  });
});

describe('the rules', () => {
  const { decide, parseAmount } = jest.requireActual('./guided-fallback') as typeof import('./guided-fallback');

  it.each([
    ['45.000', 45_000],
    ['45,000', 45_000],
    ['1.500.000', 1_500_000],
    ['1,500,000', 1_500_000],
    ['1,2 mln', 1_200_000],
    ['45 000', 45_000],
    ['7500', 7500],
  ])('read %s as %s', (text, expected) => {
    expect(parseAmount(text)).toBe(expected);
  });

  it('refuse sums beyond what the cost sheet can hold', () => {
    expect(parseAmount('5000000000000')).toBeNull();
    expect(parseAmount('99999999999999999999999')).toBeNull();
  });

  it('do not take a daily, weekly or ranged figure for the monthly volume', () => {
    const asking = state({ monthlyVolume: null });
    expect(decide('kuniga 100 ta', asking)).toEqual({ type: 'none' });
    expect(decide('haftasiga 50 ta', asking)).toEqual({ type: 'none' });
    expect(decide('12 oyda 1200', asking)).toEqual({ type: 'none' });
    expect(decide('100-150', asking)).toEqual({ type: 'none' });
    expect(decide('3.000', asking)).toEqual({ type: 'set_volume', monthlyVolume: 3000 });
    expect(decide('oyiga 60 ta', asking)).toEqual({ type: 'set_volume', monthlyVolume: 60 });
  });

  it('do not mistake a word that starts like "no" for a refusal', () => {
    expect(decide("no'xat 5000", state())).toMatchObject({ type: 'add_cost', amount: 5000 });
  });
});
