import { loadConfig } from '../../common/config';
import { AiService } from '../ai/ai.service';
import { AiError, AiProvider, ExtractParams } from '../ai/types';
import { CostTemplateService } from './cost-template.service';
import { KnowledgeService } from './knowledge.service';
import { QuestionGenerator } from './question-generator';
import { QuestionService } from './question.service';

const config = loadConfig({ DATABASE_URL: 'x' });

function build(answer?: (params: ExtractParams<unknown>) => unknown, env: Record<string, string> = { AI_QUESTION_LOCALES: 'uz,uz-Cyrl,ru' }) {
  const calls: ExtractParams<unknown>[] = [];
  const provider: AiProvider = {
    name: 'fake',
    isConfigured: () => true,
    chat: async () => '',
    extract: async <T>(params: ExtractParams<T>) => {
      calls.push(params as ExtractParams<unknown>);
      if (!answer) throw new AiError('down', 'fake');
      return params.schema.parse(answer(params as ExtractParams<unknown>));
    },
  };
  const ai = new AiService(config, [provider]);
  const templates = new CostTemplateService(config, ai);
  return { generator: new QuestionGenerator(loadConfig({ DATABASE_URL: 'x', ...env }), ai, templates), questions: new QuestionService(config, new KnowledgeService(config), templates, ai), calls };
}

describe('cost questions for one product, from items the model names', () => {
  const item = (name: string, extra: Record<string, unknown> = {}) => ({ name, category: 'material', per: 'unit', ...extra });

  it('asks the model only for short names and builds the questions itself', async () => {
    const { generator, calls } = build(() => ({ items: [item('Пчелосемьи'), item('Сахар для подкормки'), item('Стеклянные банки', { category: 'packaging' }), item('Работа пасечника', { category: 'labor', per: 'month' })] }));
    const result = (await generator.generate('Мёд горный', null, 'livestock', 'ru'))!;
    expect(result).toHaveLength(4);
    expect(result[0]).toEqual({ key: 'q1', name: 'Пчелосемьи', question: '«Пчелосемьи»: сколько сумов уходит на единицу товара?', hint: expect.stringMatching(/Разделите/), category: 'material', per: 'unit', type: 'variable', required: true });
    expect(result[3]).toMatchObject({ key: 'q4', per: 'month', type: 'fixed', question: '«Работа пасечника»: сколько сумов уходит в месяц?' });
    expect(calls[0].task).toBe('generate_cost_questions');
    expect(calls[0].prompt).toContain('Мёд горный');
    expect(calls[0].system).toMatch(/Russian/);
    expect(calls[0].prompt).toContain('Корма'); // the matching template's items are the example
  });

  it('builds the questions in the seller\'s language', async () => {
    const uz = build(() => ({ items: [item('Asalari oilasi'), item('Shakar'), item('Shisha banka')] }));
    expect((await uz.generator.generate("Tog' asali", null, null, 'uz'))![0].question).toBe("«Asalari oilasi»: bir birlik mahsulotga necha so'm ketadi?");
    expect(uz.calls[0].system).toMatch(/Uzbek.*Latin/);
    const cyr = build(() => ({ items: [item('Асалари оиласи'), item('Шакар'), item('Шиша банка', { per: 'month' })] }));
    const result = (await cyr.generator.generate('Асал', null, null, 'uz-Cyrl'))!;
    expect(result[2].question).toBe('«Шиша банка»: ойига жами неча сўм сарфлайсиз?');
    expect(cyr.calls[0].system).toMatch(/Uzbek.*Cyrillic/);
  });

  it('drops names that repeat, restate the product, or are in the wrong script, and keeps at most eight', async () => {
    const many = Array.from({ length: 11 }, (_, i) => item(`Расход номер ${i}`));
    const { generator } = build(() => ({ items: [item('Мука'), item('мука'), item('Тандырная лепёшка'), item('Bee colonies'), item('X'), ...many] }));
    const result = (await generator.generate('Тандырная лепёшка', null, null, 'ru'))!;
    expect(result.map((x) => x.name).slice(0, 2)).toEqual(['Мука', 'Расход номер 0']);
    expect(result).toHaveLength(8);
    const latin = build(() => ({ items: [item('Un'), item('Электр'), item('Gaz'), item('Qadoq')] }));
    expect((await latin.generator.generate('Non', null, null, 'uz'))!.map((x) => x.name)).toEqual(['Un', 'Gaz', 'Qadoq']);
  });

  it('gives up when fewer than three usable names remain, or the model fails', async () => {
    expect(await build(() => ({ items: [item('Мука'), item('мука'), item('Flour')] })).generator.generate('Хлеб', null, null, 'ru')).toBeNull();
    expect(await build().generator.generate('Хлеб', null, null, 'ru')).toBeNull();
    expect(await build(() => ({ items: 'nonsense' })).generator.generate('Хлеб', null, null, 'ru')).toBeNull();
  });

  it('is used only for the languages the model writes well; the others get the hand-written template', async () => {
    const { generator, calls } = build(() => ({ items: [item('Un'), item('Gaz'), item('Qadoq')] }), { AI_QUESTION_LOCALES: 'ru' });
    expect(await generator.generate('Non', null, 'bakery', 'uz')).toBeNull();
    expect(calls).toHaveLength(0);
  });
});

describe('the question list of a product with its own questions', () => {
  const stored = [
    { key: 'q1', name: 'Asalari uyasi', question: 'Uya necha so\'m?', hint: 'h', category: 'material', per: 'unit', type: 'variable', required: true },
    { key: 'q2', name: 'Banka', question: 'Banka necha so\'m?', hint: 'h', category: 'packaging', per: 'unit', type: 'variable', required: false },
  ];
  const product = (overrides: Record<string, unknown> = {}) => ({ businessType: null, addressedCategories: [], costTemplate: 'livestock', answeredComponents: [], costQuestions: stored, ...overrides }) as never;
  const { questions } = build();

  it('asks them instead of the template, then the general questions they do not cover', () => {
    const keys = questions.pending(product(), 'uz').map((x) => x.key);
    expect(keys.slice(0, 2)).toEqual(['q1', 'q2']);
    expect(keys).not.toContain('feed'); // the livestock template is not asked on top
    expect(keys).toContain('inbound_delivery');
    expect(keys).not.toContain('raw_materials');
    expect(questions.progress(product({ answeredComponents: ['q1'] }), 'uz')).toMatchObject({ generatedByAi: true, answered: 1, template: { id: 'livestock' } });
  });

  it('does not let an optional question hide a required general one of the same category', () => {
    const optionalLogistics = [...stored, { key: 'q3', name: 'Kuryer', question: 'Kuryer necha so\'m?', hint: 'h', category: 'logistics', per: 'unit', type: 'variable', required: false }];
    const p = product({ costQuestions: optionalLogistics });
    expect(questions.pending(p, 'uz').map((x) => x.key)).toContain('inbound_delivery');
    expect(questions.missingRequired(p)).toContain('logistics');
  });

  it('names the questions of a category, so that a cost entered by hand can settle them', () => {
    expect(questions.componentKeys(product(), ['material'])).toEqual(['q1']);
    expect(questions.componentKeys(product({ costQuestions: null }), ['material'])).toEqual(['young', 'feed']);
    expect(questions.componentKeys(product({ costQuestions: null, costTemplate: null }), ['material'])).toEqual([]);
  });

  it('falls back to the template when what is stored is unusable', () => {
    expect(questions.pending(product({ costQuestions: [{ key: 'q1' }] }), 'uz')[0].key).toBe('young');
    expect(questions.pending(product({ costQuestions: null }), 'uz')[0].key).toBe('young');
    expect(questions.progress(product({ costQuestions: null }), 'uz').generatedByAi).toBe(false);
  });
});
