import { loadConfig } from '../../common/config';
import { AiService } from '../ai/ai.service';
import { AiError, AiProvider, ExtractParams } from '../ai/types';
import { CostTemplateService } from './cost-template.service';
import { KnowledgeService } from './knowledge.service';
import { QuestionGenerator } from './question-generator';
import { QuestionService } from './question.service';

const config = loadConfig({ DATABASE_URL: 'x' });
const q = (name: string, extra: Record<string, unknown> = {}) => ({ name, question: `${name} uchun necha so'm ketadi?`, hint: 'Taxminiy summani yozing.', category: 'material', per: 'unit', required: true, ...extra });

function build(answer?: (params: ExtractParams<unknown>) => unknown) {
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
  return { generator: new QuestionGenerator(ai, templates), questions: new QuestionService(config, new KnowledgeService(config), templates, ai), calls };
}

describe('questions written by the model for one product', () => {
  it('become keyed questions, with the cost type following from how the cost is counted', async () => {
    const { generator, calls } = build(() => ({ questions: [q('Asalari uyasi'), q('Shakar siropi'), q('Banka va qopqoq', { category: 'packaging' }), q('Asalarichi ish haqi', { category: 'labor', per: 'month' })] }));
    const result = await generator.generate('Tog\' asali', null, 'livestock', 'uz');
    expect(result).toHaveLength(4);
    expect(result![0]).toEqual({ key: 'q1', name: 'Asalari uyasi', question: "Asalari uyasi uchun necha so'm ketadi?", hint: 'Taxminiy summani yozing.', category: 'material', per: 'unit', type: 'variable', required: true });
    expect(result![3]).toMatchObject({ key: 'q4', per: 'month', type: 'fixed' });
    expect(calls[0].task).toBe('generate_cost_questions');
    expect(calls[0].prompt).toContain("Tog' asali");
    expect(calls[0].system).toMatch(/Uzbek.*Latin/);
    expect(calls[0].prompt).toContain('Yem-xashak'); // the matching template is shown as an example
  });

  it('are written in the language of the seller', async () => {
    const { generator, calls } = build(() => ({ questions: [q('a1'), q('b1'), q('c1')] }));
    await generator.generate('Мёд', null, null, 'ru');
    expect(calls[0].system).toMatch(/Russian/);
    await generator.generate('Асал', null, null, 'uz-Cyrl');
    expect(calls[1].system).toMatch(/Uzbek.*Cyrillic/);
  });

  it('lose entries that are not questions or repeat one another, and keep at most eight', async () => {
    const many = Array.from({ length: 11 }, (_, i) => q(`Xarajat ${i}`));
    const { generator } = build(() => ({ questions: [q('Un'), { ...q('Gap'), question: 'Bu savol emas' }, q('un'), ...many] }));
    const result = (await generator.generate('Non', null, null, 'uz'))!;
    expect(result.map((x) => x.name).slice(0, 2)).toEqual(['Un', 'Xarajat 0']);
    expect(result).toHaveLength(8);
    expect(result.map((x) => x.key)).toEqual(['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8']);
  });

  it('are refused when fewer than three usable ones remain, or the model fails', async () => {
    expect(await build(() => ({ questions: [q('Un'), q('un'), { ...q('x1'), question: 'yo\'q' }] })).generator.generate('Non', null, null, 'uz')).toBeNull();
    expect(await build().generator.generate('Non', null, null, 'uz')).toBeNull();
    expect(await build(() => ({ questions: 'nonsense' })).generator.generate('Non', null, null, 'uz')).toBeNull();
  });
});

describe('questions the model marks optional', () => {
  it('are asked all the same: every written question is required, the seller can still say there is no such cost', async () => {
    const { generator } = build(() => ({ questions: [q('a1', { required: false }), q('b1', { required: false }), q('c1', { required: false })] }));
    expect((await generator.generate('Non', null, null, 'uz'))!.every((x) => x.required)).toBe(true);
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
