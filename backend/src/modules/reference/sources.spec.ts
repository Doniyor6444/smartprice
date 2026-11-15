import { parseCbuRates, parseNarxStat, parseUzexQuotes, referenceKey } from './sources';

/** A page shaped like narx.stat.uz/prices: the dataset sits inside Next.js flight chunks, split mid-JSON. */
function narxStatPage(dataset: unknown): string {
  const flight = `5:["$","div",null,{"text":"{ not the dataset }"}]\n7:{"/api/coverage":{"data":{"regions":14}},"/api/dataset?format=compact":${JSON.stringify(dataset)},"after":{"x":1}}`;
  const half = Math.floor(flight.length / 2);
  const chunk = (text: string) => `<script>self.__next_f.push([1,${JSON.stringify(text)}])</script>`;
  return `<html><body><script>self.__next_f.push([0])</script>${chunk(flight.slice(0, half))}${chunk(flight.slice(half))}</body></html>`;
}

describe('reference sources', () => {
  it('reads Central Bank rates per one unit of currency', () => {
    const rows = parseCbuRates([
      { Ccy: 'USD', Nominal: '1', Rate: '12014.37', Date: '14.11.2026' },
      { Ccy: 'JPY', Nominal: '10', Rate: '790.5', Date: '14.11.2026' },
      { Ccy: 'BAD', Nominal: '1', Rate: 'n/a', Date: '14.11.2026' },
    ]);
    expect(rows).toEqual([
      { currency: 'USD', rate: 12014.37, date: '2026-11-14' },
      { currency: 'JPY', rate: 79.05, date: '2026-11-14' },
    ]);
    expect(() => parseCbuRates({ error: true })).toThrow('unexpected response');
  });

  it('reads national and regional prices from the NarxStat page', () => {
    const rows = parseNarxStat(
      narxStatPage({
        latestDate: '2026-11-11',
        products: [
          {
            productId: 174,
            productName: 'Shakar',
            unit: 'kg',
            category: 'Shakar "va" qandolat {mahsulotlari}',
            price: 12327.4,
            latestDate: '2026-11-11',
            regions: [
              { regionName: 'Andijon viloyati', price: 12100, date: '2026-11-11' },
              { regionName: 'Toshkent shahri', price: null, date: '2026-11-11' },
            ],
          },
          { productId: 1, productName: '', price: 5, latestDate: '2026-11-11', regions: [] },
        ],
      }),
    );
    expect(rows).toEqual([
      { source: 'narxstat', itemCode: '174', name: 'Shakar', category: 'Shakar "va" qandolat {mahsulotlari}', unit: 'kg', region: '', price: 12327, observedOn: '2026-11-11' },
      { source: 'narxstat', itemCode: '174', name: 'Shakar', category: 'Shakar "va" qandolat {mahsulotlari}', unit: 'kg', region: 'Andijon viloyati', price: 12100, observedOn: '2026-11-11' },
    ]);
  });

  it('fails loudly when the NarxStat page no longer carries the dataset', () => {
    expect(() => parseNarxStat('<html><body>maintenance</body></html>')).toThrow('dataset not found');
  });

  it('reads exchange quotes, folding look-alike Cyrillic letters in the search key', () => {
    const rows = parseUzexQuotes(`<table>
      <tr><th>№</th><th>Tovar nomi</th><th>Joriy narx</th><th>Narx o'zgarishi</th><th>O'zgarish, %</th><th>Boshlanish sanasi</th><th>Tugash sanasi</th></tr>
      <tr><td>1</td><td>&#x410;vtobenzin &#x410;-92</td><td class="text-nowrap">15&#xA0;896&#xA0;551,72</td><td><div><span>2&#xA0;274&#xA0;075,62</span></div></td><td>16,69%</td><td>02.11.2026</td><td>06.11.2026</td></tr>
      <tr><td>2</td><td>Avtobenzin AI-98 (litr)</td><td>25&#xA0;500,00</td><td>0,00</td><td>0,00%</td><td>02.11.2026</td><td>06.11.2026</td></tr>
      <tr><td>3</td><td>Sement</td><td>narx yo'q</td><td></td><td></td><td>02.11.2026</td><td>06.11.2026</td></tr>
    </table>`);
    expect(rows).toEqual([
      { source: 'uzex', itemCode: 'avtobenzin a 92', name: 'Аvtobenzin А-92', category: null, unit: null, region: '', price: 15896552, observedOn: '2026-11-06' },
      { source: 'uzex', itemCode: 'avtobenzin ai 98 litr', name: 'Avtobenzin AI-98 (litr)', category: null, unit: 'litr', region: '', price: 25500, observedOn: '2026-11-06' },
    ]);
  });

  it('gives a Cyrillic name and the same Cyrillic query one key', () => {
    expect(referenceKey('Арматура 12mm A400')).toBe(referenceKey('арматура 12MM а400'));
    expect(referenceKey('Цемент')).toBe('цemeht');
  });
});
