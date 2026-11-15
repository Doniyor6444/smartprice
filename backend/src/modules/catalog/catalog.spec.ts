import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCatalog } from './catalog.service';

describe('parseCatalog', () => {
  it('builds search phrases and drops repeats', () => {
    expect(parseCatalog({ categories: { food: ['tort|торт', 'Tort', 'asal'], clothing: [' futbolka | футболка | майка '] } })).toEqual([
      { category: 'food', name: 'tort', searchQueries: ['tort', 'торт'] },
      { category: 'food', name: 'asal', searchQueries: ['asal', 'асал'] },
      { category: 'clothing', name: 'futbolka', searchQueries: ['futbolka', 'футболка', 'майка'] },
    ]);
  });

  it('accepts the shipped data/catalog.json', () => {
    const products = parseCatalog(JSON.parse(readFileSync(join(__dirname, '../../../data/catalog.json'), 'utf8')));
    expect(products.length).toBeGreaterThanOrEqual(150);
    for (const product of products) expect(product.searchQueries.length).toBeGreaterThanOrEqual(2);
  });
});
