import { loadConfig } from '../../common/config';
import { AiService } from '../ai/ai.service';
import { AiError, AiProvider, ExtractParams } from '../ai/types';
import { CostTemplateService } from './cost-template.service';
import { KnowledgeService } from './knowledge.service';
import { QuestionService } from './question.service';

const config = loadConfig({ DATABASE_URL: 'x' });

function build(options: { pick?: (params: ExtractParams<unknown>) => unknown; chatMode?: string; providerName?: string } = {}) {
  const calls: ExtractParams<unknown>[] = [];
  const provider: AiProvider = {
    name: options.providerName ?? 'fake',
    isConfigured: () => true,
    chat: async () => '',
    extract: async <T>(params: ExtractParams<T>) => {
      calls.push(params as ExtractParams<unknown>);
      if (!options.pick) throw new AiError('nothing scripted', 'fake');
      return params.schema.parse(options.pick(params as ExtractParams<unknown>));
    },
  };
  const ai = new AiService(config, options.pick || options.providerName ? [provider] : []);
  const templates = new CostTemplateService(config, ai);
  const knowledge = new KnowledgeService(config);
  const questions = new QuestionService(loadConfig({ DATABASE_URL: 'x', ...(options.chatMode ? { CHAT_MODE: options.chatMode } : {}) }), knowledge, templates, ai);
  return { templates, knowledge, questions, calls };
}

const product = (overrides: Record<string, unknown> = {}) => ({ businessType: null, addressedCategories: [], costTemplate: null, answeredComponents: [], ...overrides }) as never;

describe('cost templates file', () => {
  const { templates } = build();

  it('describes every kind of business in all three languages', () => {
    const all = templates.list('uz');
    expect(all.length).toBeGreaterThanOrEqual(20);
    for (const locale of ['uz', 'uz-Cyrl', 'ru'] as const) {
      for (const { id } of all) {
        for (const component of templates.components(id, locale)) {
          expect(component.name.length).toBeGreaterThan(1);
          expect(component.question).toMatch(/\?/);
          expect(component.hint.length).toBeGreaterThan(5);
        }
      }
    }
    expect(templates.components('bakery', 'ru')[0]).toMatchObject({ key: 'flour', name: 'Мука', category: 'material', per: 'unit', required: true, referenceQuery: "bug'doy uni" });
    expect(templates.components('bakery', 'uz-Cyrl')[0].name).toBe('Ун');
  });

  it('knows nothing about an unknown template', () => {
    expect(templates.has('no_such')).toBe(false);
    expect(templates.components('no_such', 'uz')).toEqual([]);
    expect(templates.summary('no_such', 'uz')).toBeNull();
  });
});

describe('recognising the kind of business from the product name', () => {
  const { templates } = build();
  const cases: Array<[string, string | undefined, string | null]> = [
    ['Tandir non', undefined, 'bakery'],
    ['Торт Наполеон', undefined, 'bakery'],
    ['нон', undefined, 'bakery'],
    ['Tortlar buyurtmaga', undefined, 'bakery'],
    ['Sement M400', 'production', 'cement_brick'],
    ['Sement M400', 'trade', 'building_trade'],
    ['Erkaklar ko‘ylagi', 'trade', 'clothing_trade'],
    ['Erkaklar ko‘ylagi', 'production', 'sewing'],
    ['iPhone 15 Pro 256GB', undefined, 'electronics_trade'],
    ['Телефоны Samsung', undefined, 'electronics_trade'],
    ['Soch olish', undefined, 'beauty_service'],
    ['Sochiq', undefined, 'textile'],
    ['Benzin AI-92', undefined, 'fuel_retail'],
    ['Elektr energiyasi', undefined, 'electricity'],
    ['Электроэнергия', undefined, 'electricity'],
    ['Yuk tashish xizmati', undefined, 'freight'],
    ['Ichimlik suvi', undefined, 'water_supply'],
    ['Кирпичи жжёные', undefined, 'cement_brick'],
    ['Qandaydir narsa', undefined, null],
  ];
  it.each(cases)('%s (%s) → %s', (name, businessType, expected) => {
    expect(templates.match(name, businessType).id).toBe(expected);
  });

  it('says when the name alone does not decide between making and reselling', () => {
    expect(templates.match('Sement M400')).toMatchObject({ ambiguous: true });
    expect(templates.match('Tandir non')).toMatchObject({ ambiguous: false });
  });

  it('asks the model only when the rules cannot decide, and offers it just the candidates', async () => {
    const withModel = build({ pick: () => ({ id: 'building_trade' }) });
    expect(await withModel.templates.detect('Tandir non')).toBe('bakery');
    expect(withModel.calls).toHaveLength(0);
    expect(await withModel.templates.detect('Sement M400')).toBe('building_trade');
    expect(withModel.calls[0].prompt).toContain('cement_brick');
    expect(withModel.calls[0].prompt).not.toContain('bakery');
  });

  it('lets the model name a kind for a product no keyword covers, or none at all', async () => {
    expect(await build({ pick: () => ({ id: 'furniture' }) }).templates.detect('Gardirob')).toBe('furniture');
    expect(await build({ pick: () => ({ id: 'none' }) }).templates.detect('Gardirob')).toBeNull();
  });

  it('keeps the rule-based guess when the model fails or answers with something not on the list', async () => {
    expect(await build().templates.detect('Sement M400')).toBe('cement_brick');
    expect(await build({ pick: () => ({ id: 'spaceship' }) }).templates.detect('Sement M400')).toBe('cement_brick');
    expect(await build({ pick: () => ({ id: 'spaceship' }) }).templates.detect('Gardirob')).toBeNull();
  });
});

describe('the questions asked about a product', () => {
  const { questions, knowledge } = build();

  it('are the general checklist when the product has no template', () => {
    const p = product({ businessType: 'trade', addressedCategories: ['material'] });
    expect(questions.pending(p, 'uz').map((q) => q.key)).toEqual(knowledge.pending('trade', ['material'], 'uz').map((q) => q.key));
    expect(questions.missingRequired(p)).toEqual(knowledge.missingRequiredCategories('trade', ['material']));
  });

  it('start with the template, then the general ones the template does not cover', () => {
    const keys = questions.pending(product({ costTemplate: 'bakery' }), 'uz').map((q) => q.key);
    expect(keys.slice(0, 5)).toEqual(['flour', 'ingredients', 'oven_energy', 'packaging', 'labor']);
    expect(keys).toContain('inbound_delivery'); // logistics is not in the bakery template, so the general question stays
    expect(keys).toContain('taxes');
    expect(keys).not.toContain('raw_materials'); // the template already asks about materials
    expect(keys).not.toContain('utilities');
  });

  it('use the template\'s kind of business for the general part unless the seller chose one', () => {
    expect(questions.pending(product({ costTemplate: 'clothing_trade' }), 'uz').map((q) => q.key)).toContain('rent_storage');
    expect(questions.pending(product({ costTemplate: 'clothing_trade', businessType: 'production' }), 'uz').map((q) => q.key)).not.toContain('rent_storage');
  });

  it('drop a template question once it is answered, and a general one once its category is dealt with', () => {
    const p = product({ costTemplate: 'bakery', answeredComponents: ['flour', 'labor'], addressedCategories: ['logistics', 'material'] });
    const keys = questions.pending(p, 'uz').map((q) => q.key);
    expect(keys.slice(0, 3)).toEqual(['ingredients', 'oven_energy', 'packaging']);
    expect(keys).not.toContain('inbound_delivery');
  });

  it('name what still blocks the market analysis', () => {
    const fresh = product({ costTemplate: 'bakery' });
    expect(questions.missingRequired(fresh)).toEqual(expect.arrayContaining(['flour', 'ingredients', 'logistics', 'tax']));
    const done = product({ costTemplate: 'bakery', answeredComponents: ['flour', 'ingredients', 'oven_energy', 'packaging', 'labor'], addressedCategories: ['logistics', 'tax', 'other'] });
    expect(questions.missingRequired(done)).toEqual([]);
  });

  it('fall back to the general checklist when the stored template no longer exists', () => {
    const p = product({ costTemplate: 'removed_template', businessType: 'trade' });
    expect(questions.pending(p, 'uz').map((q) => q.key)).toEqual(knowledge.pending('trade', [], 'uz').map((q) => q.key));
  });

  it('report progress over the required questions', () => {
    const p = product({ costTemplate: 'bakery', answeredComponents: ['flour'] });
    const progress = questions.progress(p, 'ru');
    expect(progress.template).toEqual({ id: 'bakery', name: 'Хлеб и кондитерские изделия', businessType: 'production' });
    expect(progress.total).toBe(8); // 5 bakery questions + delivery, taxes, spoilage
    expect(progress.answered).toBe(1);
    expect(progress.current).toMatchObject({ key: 'ingredients' });
  });
});

describe('which conversation style is used', () => {
  it('is guided when a local model answers first, free otherwise, unless set explicitly', () => {
    expect(build({ providerName: 'ollama' }).questions.guided).toBe(true);
    expect(build({ providerName: 'openrouter' }).questions.guided).toBe(false);
    expect(build().questions.guided).toBe(false);
    expect(build({ providerName: 'openrouter', chatMode: 'guided' }).questions.guided).toBe(true);
    expect(build({ providerName: 'ollama', chatMode: 'free' }).questions.guided).toBe(false);
  });
});

