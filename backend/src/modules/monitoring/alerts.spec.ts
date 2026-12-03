import { detectAlerts, SHARP_RISE, ABOVE_OFFICIAL } from './alerts';

describe('alerts on a seller\'s monthly prices', () => {
  const months = ['2026-09', '2026-10', '2026-11', '2026-12'];

  it('finds a month where the price rose by fifteen percent or more', () => {
    expect(detectAlerts(months, [100, 110, 127, 127], [null, null, null, null])).toEqual([{ month: '2026-11', kind: 'sharp_rise', percent: 15.5 }]);
    expect(detectAlerts(months, [100, 114, 130, 149], [null, null, null, null])).toEqual([]);
    expect(SHARP_RISE).toBe(0.15);
  });

  it('finds months where the price is more than five percent above the official one', () => {
    expect(detectAlerts(months, [1000, 1000, 1090, 1050], [1000, 1000, 1000, 1000])).toEqual([{ month: '2026-11', kind: 'above_official', percent: 9 }]);
    expect(ABOVE_OFFICIAL).toBe(0.05);
  });

  it('reports both kinds for the same month and ignores months with no price or no official price', () => {
    expect(detectAlerts(months, [1000, 1300, 1300, 1300], [null, 1000, null, 1300])).toEqual([
      { month: '2026-10', kind: 'sharp_rise', percent: 30 },
      { month: '2026-10', kind: 'above_official', percent: 30 },
    ]);
    expect(detectAlerts(months, [null, 1300, null, null], [null, null, null, null])).toEqual([]);
  });

  it('measures a rise against the last month that had a price when a month is missing', () => {
    expect(detectAlerts(months, [100, null, 130, 130], [null, null, null, null])).toEqual([{ month: '2026-11', kind: 'sharp_rise', percent: 30 }]);
    expect(detectAlerts(months, [1000, 1000, null, 2000], [null, null, null, null])).toEqual([{ month: '2026-12', kind: 'sharp_rise', percent: 100 }]);
  });

  it('does not treat a fall or the first month as a rise', () => {
    expect(detectAlerts(months, [200, 100, 100, 100], [null, null, null, null])).toEqual([]);
  });
});
