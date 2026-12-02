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
    [0.5, null, 'kg', 0.5],
  ])('%s %s → %s = %s', (quantity, from, to, expected) => {
    expect(convert(quantity, from, to)).toBeCloseTo(expected as number, 6);
  });

  it('refuses units that do not measure the same thing', () => {
    expect(convert(250, 'g', 'litr')).toBeNull();
    expect(convert(2, 'qop', 'kg')).toBeNull();
  });
});

describe('isPlainAnswer', () => {
  it.each(['45 ming', "45 000 so'm", '1,2 mln', "yo'q", 'нет', 'bilmayman', 'ha', 'oyiga 3 mln'])('rules can read "%s"', (text) => {
    expect(isPlainAnswer(text)).toBe(true);
  });
  it.each(['250 gramm, kilosi 7500', '1,8 metr, metri 35 ming', "gaz ishlatmayman", '3 list, 450 ming', '2 kg'])('a model is needed for "%s"', (text) => {
    expect(isPlainAnswer(text)).toBe(false);
  });
});

describe('toAction', () => {
  it('multiplies quantity by price itself, converting units', () => {
    const action = toAction({ kind: 'calculation', quantity: 250, quantityUnit: 'g', price: 7500, priceUnit: 'kg' }, state());
    expect(action).toMatchObject({ type: 'add_cost', amount: 1875, item: flour });
    expect((action as { note?: string }).note).toMatch(/250 g × 7 500/);
  });

  it('takes a directly stated amount, and prefers the arithmetic when the model gives both', () => {
    expect(toAction({ kind: 'amount', amount: 45000 }, state())).toMatchObject({ type: 'add_cost', amount: 45000 });
    expect(toAction({ kind: 'calculation', amount: 99, quantity: 2, quantityUnit: 'kg', price: 7000, priceUnit: 'kg' }, state())).toMatchObject({ amount: 14000 });
  });

  it('never records an amount it cannot stand behind', () => {
    expect(toAction({ kind: 'calculation', quantity: 250, quantityUnit: 'g', price: 7500, priceUnit: 'litr' }, state())).toEqual({ type: 'none' });
    expect(toAction({ kind: 'calculation', quantity: 250, quantityUnit: 'g' }, state())).toEqual({ type: 'none' });
    expect(toAction({ kind: 'amount', amount: -5 }, state())).toEqual({ type: 'none' });
    expect(toAction({ kind: 'amount', amount: 5e13 }, state())).toEqual({ type: 'none' });
    expect(toAction({ kind: 'amount' }, state())).toEqual({ type: 'none' });
    expect(toAction({ kind: 'other', amount: 45000 }, state())).toEqual({ type: 'none' });
  });

  it('understands "no such cost" and "I do not know"', () => {
    expect(toAction({ kind: 'none' }, state())).toEqual({ type: 'skip', item: flour });
    expect(toAction({ kind: 'unknown' }, state())).toEqual({ type: 'unsure', item: flour });
  });

  it('reads the unit and the monthly volume only when that is what was asked', () => {
    expect(toAction({ kind: 'other', unit: 'Kg' }, state({ unit: null }))).toEqual({ type: 'set_unit', unit: 'kg' });
    expect(toAction({ kind: 'other', monthlyVolume: 300 }, state({ monthlyVolume: null }))).toEqual({ type: 'set_volume', monthlyVolume: 300 });
    expect(toAction({ kind: 'amount', amount: 300 }, state({ monthlyVolume: null }))).toEqual({ type: 'set_volume', monthlyVolume: 300 });
    expect(toAction({ kind: 'other', monthlyVolume: 300 }, state())).toEqual({ type: 'none' });
    expect(toAction({ kind: 'amount', amount: 45000 }, state({ pending: [] }))).toEqual({ type: 'none' });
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
