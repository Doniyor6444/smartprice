import { comparablePrice, parseUnit } from './units';

describe('parseUnit', () => {
  it('reads plain units in Latin and Cyrillic', () => {
    expect(parseUnit('kg')).toEqual({ dimension: 'weight', quantity: 1, name: 'kg' });
    expect(parseUnit('кг')).toEqual({ dimension: 'weight', quantity: 1, name: 'kg' });
    expect(parseUnit('dona')).toEqual({ dimension: 'count', quantity: 1, name: 'dona' });
    expect(parseUnit('шт')).toEqual({ dimension: 'count', quantity: 1, name: 'dona' });
    expect(parseUnit('litr')).toEqual({ dimension: 'volume', quantity: 1, name: 'litr' });
    expect(parseUnit('kv.m')).toEqual({ dimension: 'area', quantity: 1, name: 'm2' });
    expect(parseUnit('m²')).toEqual({ dimension: 'area', quantity: 1, name: 'm2' });
    expect(parseUnit('пог. м')).toMatchObject({ dimension: 'length' });
  });

  it('reads an amount in front of the unit and converts to the base unit', () => {
    expect(parseUnit('50kg')).toEqual({ dimension: 'weight', quantity: 50, name: 'kg' });
    expect(parseUnit('950 g')).toEqual({ dimension: 'weight', quantity: 0.95, name: 'kg' });
    expect(parseUnit('tonna')).toEqual({ dimension: 'weight', quantity: 1000, name: 'kg' });
    expect(parseUnit('200ml')).toEqual({ dimension: 'volume', quantity: 0.2, name: 'litr' });
    expect(parseUnit('5 litr')).toEqual({ dimension: 'volume', quantity: 5, name: 'litr' });
    expect(parseUnit('10 dona')).toEqual({ dimension: 'count', quantity: 10, name: 'dona' });
    expect(parseUnit('0,5 kg')).toEqual({ dimension: 'weight', quantity: 0.5, name: 'kg' });
  });

  it('prefers the measurable unit over the kind of pack', () => {
    expect(parseUnit('50 kg qop')).toEqual({ dimension: 'weight', quantity: 50, name: 'kg' });
    expect(parseUnit('qop')).toEqual({ dimension: 'pack', quantity: 1, name: 'qop' });
    expect(parseUnit('komplekt')).toEqual({ dimension: 'pack', quantity: 1, name: 'komplekt' });
  });

  it('returns null for nothing it knows', () => {
    expect(parseUnit(null)).toBeNull();
    expect(parseUnit('')).toBeNull();
    expect(parseUnit('unknown')).toBeNull();
    expect(parseUnit('90x200')).toBeNull();
  });
});

describe('comparablePrice', () => {
  it('restates a pack price for the unit the product is sold in', () => {
    // A 50 kg sack of cement for 36 000 against a product sold by the kilogram.
    expect(comparablePrice(36_000, '50 kg', 'kg')).toEqual({ kind: 'converted', price: 720 });
    // …and a per-kilogram price against a product sold by the 50 kg sack.
    expect(comparablePrice(720, 'kg', '50 kg qop')).toEqual({ kind: 'converted', price: 36_000 });
    expect(comparablePrice(12_837, '10 dona', 'dona')).toEqual({ kind: 'converted', price: 1284 });
    expect(comparablePrice(650_000, 'tonna', 'kg')).toEqual({ kind: 'converted', price: 650 });
  });

  it('keeps the price when the units are the same', () => {
    expect(comparablePrice(15_000, 'кг', 'kg')).toEqual({ kind: 'same', price: 15_000 });
    expect(comparablePrice(90_000, 'пара', 'dona')).toEqual({ kind: 'same', price: 90_000 });
  });

  it('takes the price as it stands when a unit is unknown', () => {
    expect(comparablePrice(15_000, null, 'kg')).toEqual({ kind: 'assumed', price: 15_000 });
    expect(comparablePrice(15_000, 'kg', null)).toEqual({ kind: 'assumed', price: 15_000 });
  });

  it('reports units that measure different things', () => {
    expect(comparablePrice(80_000, 'kg', 'dona').kind).toBe('mismatch');
    expect(comparablePrice(240_000, 'komplekt', 'dona').kind).toBe('mismatch');
    expect(comparablePrice(20_000, 'litr', 'kg').kind).toBe('mismatch');
  });

  it('lets a piece or a pack of unstated size stand for a product sold by measure', () => {
    // "dona" or "qop" on an offer for a product sold by the 50 kg sack is most likely that sack.
    expect(comparablePrice(39_000, 'dona', '50 kg qop')).toEqual({ kind: 'assumed', price: 39_000 });
    expect(comparablePrice(36_000, 'qop', '50 kg')).toEqual({ kind: 'assumed', price: 36_000 });
    expect(comparablePrice(50_000, 'qop', 'komplekt')).toEqual({ kind: 'assumed', price: 50_000 });
  });
});
