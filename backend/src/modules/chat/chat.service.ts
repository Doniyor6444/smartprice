import { addressesSeller } from './reply-language';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../../common/config';
import type { Product } from '@prisma/client';
import { z } from 'zod';
import { BUSINESS_TYPES, COST_CATEGORIES, costShape, percent } from '../../common/domain';
import { AppError } from '../../common/errors';
import { newId } from '../../common/ids';
import { Locale, t } from '../../common/i18n';
import { PrismaService } from '../../common/prisma.service';
import { RedisService } from '../../common/redis.service';
import { AiService } from '../ai/ai.service';
import type { AiToolDef } from '../ai/types';
import { CalculationService } from '../calculation/calculation.service';
import { WebPriceSearch } from '../collector/web-search';
import { CostService } from '../cost/cost.service';
import { QuestionService } from '../knowledge/question.service';
import { MarketService } from '../market/market.service';
import { computeStats } from '../market/stats';
import { ProductService, toProductDto } from '../product/product.service';
import { ReferenceService } from '../reference/reference.service';
import type { CostQuestion } from '../knowledge/cost-template.service';
import { isPlainAnswer, READER_SYSTEM, readingSchema, toAction } from './answer-reader';
import { currentTopic, decide, GuideAction, GuideState, nextStep, reply as guideReply, som, UNSURE } from './guided-fallback';
import { buildSystemPrompt, staticPrompt } from './prompt';

/** Things the user did in the interface that the assistant should react to, sent instead of a typed message. */
const CHAT_EVENTS = ['costs_confirmed'] as const;
export type ChatTrigger = (typeof CHAT_EVENTS)[number];

export const chatSchema = z
  .object({
    message: z.string().trim().min(1).max(2000).optional(),
    event: z.enum(CHAT_EVENTS).optional().describe('Sent instead of a message after the user confirmed the suggested costs; the assistant goes on to the next question'),
  })
  .refine((body) => Boolean(body.message) !== Boolean(body.event), { message: 'Send either message or event', path: ['message'] });

/** What the model is told when the turn was started by the interface, not by something the user typed. Never stored or shown. */
const TRIGGER_NOTES: Record<ChatTrigger, string> = {
  costs_confirmed:
    '[Note from the application, not typed by the user: the user has just ticked and confirmed the suggested costs. <state> already shows the result. Acknowledge it in a few words and ask about the next pending item. Do not suggest the same costs again.]',
};

export type ChatEvent = 'token' | 'reset' | 'activity' | 'cost_added' | 'suggestions' | 'product_updated' | 'stage' | 'market_started' | 'market_preview' | 'done' | 'error';
export type Emit = (event: ChatEvent, data: unknown) => void;

/** The state in the prompt already holds everything recorded, so only the recent exchange is replayed. */
const HISTORY_LIMIT = 16;

const detailsInput = z.object({
  businessType: z.enum(BUSINESS_TYPES).optional(),
  unit: z.string().trim().min(1).max(30).optional().describe('Unit the product is sold in, e.g. "dona", "kg", "xizmat"'),
  monthlyVolume: z.number().int().min(1).max(100_000_000).optional().describe('Units sold per month'),
  region: z.string().trim().min(1).max(60).optional(),
  taxPercent: percent.optional().describe('Tax as a percentage of the selling price'),
  commissionPercent: percent.optional().describe('Marketplace or payment commission as a percentage of the selling price'),
  defectPercent: percent.optional().describe('Share of units lost to defects, spoilage or returns'),
});
const suggestInput = z.object({ items: z.array(costShape).min(1).max(10) });
const skipInput = z.object({ category: z.enum(COST_CATEGORIES) });
const referenceInput = z.object({
  query: z.string().trim().min(2).max(60).describe('Name of the material in Uzbek Latin, one or two words, e.g. "shakar", "bug\'doy uni", "mol go\'shti", "sement", "armatura", "AI-92"'),
});
const onlineInput = z.object({
  query: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .optional()
    .describe('Product to look up, with brand and model when the user named them, e.g. "Samsung Galaxy A55 8/256". Omit to use the product name from <state>'),
});
const noInput = z.object({});
/** How long the "already checked online" mark lasts: the length of one working session. */
const CHECKED_TTL_SECONDS = 12 * 3600;
const PREVIEW_OFFERS = 12;

const TOOLS: AiToolDef[] = [
  { name: 'set_product_details', description: 'Save facts about the product and business once the user states them.', schema: detailsInput },
  { name: 'add_cost', description: "Record a cost the user stated, in whole so'm. Use only for amounts the user gave, never for your own estimates.", schema: costShape },
  { name: 'suggest_costs', description: 'Propose costs with estimated amounts for the user to tick and edit. Use when the user does not know an amount or is likely to have forgotten a cost. Give each item a short hint.', schema: suggestInput },
  { name: 'skip_cost_category', description: 'Mark a cost category as not applicable after the user says they have no such cost.', schema: skipInput },
  {
    name: 'lookup_reference_price',
    description:
      'Look up official benchmark prices in Uzbekistan for a raw material, ingredient, fuel or building material: weekly average retail prices from the statistics committee (basic foods and fuel, by region) and wholesale quotes from the commodity exchange. Use it before estimating such a cost in suggest_costs. It knows nothing about finished goods or competitors.',
    schema: referenceInput,
  },
  {
    name: 'check_product_online',
    description:
      'Search the internet right now for what this product sells for in Uzbekistan: online shops, marketplaces and classified ads, any product, branded ones included. Returns real offers with shop, price and link. Use it to check the product at the start of the conversation and whenever the user asks what it costs on the market.',
    schema: onlineInput,
  },
  { name: 'nothing_to_record', description: 'Call this when the user\'s message states no new fact or amount and needs no lookup: a question, a greeting, small talk, or a reply you will answer with a question.', schema: noInput },
  { name: 'get_calculation', description: 'Get the current unit cost and its breakdown, computed by the application from confirmed costs.', schema: noInput },
  { name: 'start_market_analysis', description: 'Start collecting competitor prices. Only works once every required cost is covered and the user agreed.', schema: noInput },
];

/**
 * Tools that only write down what the user said. A reply written in the same response as these needs no
 * second model round, which halves the wait on most turns. Reaching ready_for_market still gets a second
 * round, because the model must then read the calculation.
 */
/** What the interface says the assistant is doing while a tool runs, before any words arrive. */
const ACTIVITY: Record<string, string> = {
  check_product_online: 'web',
  lookup_reference_price: 'reference',
  suggest_costs: 'suggest',
  get_calculation: 'calc',
  start_market_analysis: 'market',
  set_product_details: 'save',
  add_cost: 'save',
  skip_cost_category: 'save',
};

const RECORDING_TOOLS = new Set(['set_product_details', 'add_cost', 'skip_cost_category']);

/** One conversational turn: the model talks and acts through tools; every state change is done and validated here. */
@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly products: ProductService,
    private readonly costs: CostService,
    private readonly calculations: CalculationService,
    private readonly questions: QuestionService,
    private readonly market: MarketService,
    private readonly reference: ReferenceService,
    private readonly web: WebPriceSearch,
    private readonly redis: RedisService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async history(productId: string) {
    const messages = await this.prisma.message.findMany({ where: { productId }, orderBy: { createdAt: 'asc' } });
    return { messages: messages.map((m) => ({ id: m.id, role: m.role, content: m.content, createdAt: m.createdAt.toISOString() })) };
  }

  async handle(product: Product, input: { message?: string; event?: ChatTrigger }, locale: Locale, emit: Emit): Promise<void> {
    const message = input.message ?? '';
    if (message) await this.prisma.message.create({ data: { id: newId('msg'), productId: product.id, role: 'user', content: message } });
    const stageBefore = product.stage;

    let text = '';
    let acted = false;
    let spoke = false;
    if (this.questions.guided) {
      // The application leads: it asks the product's questions in order and a model only reads the answers.
      if (message) text = await this.guidedTurn(product.id, message, locale, emit, true);
    } else {
      try {
      if (!this.ai.available) throw new Error('no AI provider is configured');
      text = await this.ai.chat({
        tier: this.config.CHAT_TIER,
        systemStatic: staticPrompt(locale),
        system: await this.systemPrompt(product.id, locale),
        messages: [...(await this.recentMessages(product.id)), ...(input.event ? [{ role: 'user' as const, content: TRIGGER_NOTES[input.event] }] : [])],
        tools: TOOLS,
        onText: (delta) => {
          spoke = true;
          emit('token', { text: delta });
        },
        // Words written before a tool call are not the answer: take them off the screen, the answer follows.
        onDiscard: () => {
          spoke = false;
          emit('reset', {});
        },
        runTool: (name, input) => {
          acted = true;
          return this.runTool(product.id, name, input, locale, emit);
        },
        toolFirst: this.config.CHAT_TIER === 'fast',
        // A reply written alongside a recording tool can stand, but only if it is a reply: models also
        // write themselves an English note before the call, and that must never reach the seller.
        canFinishAfter: (name, result, written) =>
          RECORDING_TOOLS.has(name) && result.startsWith('{"ok":true') && !result.includes('"stage":"ready_for_market"') && addressesSeller(written, locale),
      });
    } catch (error) {
      if (this.ai.available) this.logger.warn(`chat turn failed for ${product.id}: ${(error as Error).message}`);
      if (spoke) {
        // Part of an answer already reached the user; do not start a second, different one.
        emit('error', { code: 'AI_UNAVAILABLE', message: t('AI_UNAVAILABLE', locale) });
        return;
      }
      if (acted || !message) {
        // The model's tools already recorded what the user said but it never got to speak:
        // do not record anything twice, just ask the next question.
        text = nextStep(await this.guideState(product.id, locale), locale);
        emit('token', { text });
      } else {
        text = await this.guidedTurn(product.id, message, locale, emit);
      }
    }
    }

    if (!text.trim()) {
      // The model acted but never got to say anything: ask the next question instead of leaving the user waiting.
      text = nextStep(await this.guideState(product.id, locale), locale);
      emit('token', { text });
    }
    const reply = await this.prisma.message.create({ data: { id: newId('msg'), productId: product.id, role: 'assistant', content: text } });
    const after = await this.prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    if (after.stage !== stageBefore) emit('stage', { stage: after.stage });
    emit('done', { messageId: reply.id });
  }

  /** A turn answered by the rule-based guide instead of a model. Same checklist, same tools, same events. */
  private async guidedTurn(productId: string, message: string, locale: Locale, emit: Emit, withModel = false): Promise<string> {
    const before = await this.guideState(productId, locale);
    const topic = currentTopic(before);
    // The rules would take "250" for the amount in "250 gramm, kilosi 7500"; such answers go to the model only.
    let action: GuideAction = withModel && topic === 'cost' && !isPlainAnswer(message) ? { type: 'none' } : decide(message, before);
    if (withModel && action.type === 'none' && (topic === 'cost' || topic === 'unit' || topic === 'volume') && !UNSURE.test(message) && this.ai.available) {
      action = await this.readAnswer(message, before, topic);
    }
    switch (action.type) {
      case 'set_unit':
        await this.runTool(productId, 'set_product_details', { unit: action.unit }, locale, emit);
        break;
      case 'set_volume':
        await this.runTool(productId, 'set_product_details', { monthlyVolume: action.monthlyVolume }, locale, emit);
        break;
      case 'add_cost': {
        // The guide cannot ask a follow-up about batch size, so a batch is taken to be one month's volume.
        const batchSize = action.item.per === 'batch' ? (before.monthlyVolume ?? 1) : undefined;
        const cost = { name: action.item.name, category: action.item.category, type: action.per ? 'fixed' : action.item.type, amount: action.amount, per: action.per ?? action.item.per, batchSize, hint: action.note };
        const result = await this.runTool(productId, 'add_cost', cost, locale, emit, !action.item.component);
        // Nothing was saved (the sum was refused): say so by asking again, never "yozib oldim".
        if (!result.startsWith('{"ok":true')) action = { type: 'none' };
        else if (action.item.component) await this.products.markAnswered(productId, [action.item.key]);
        break;
      }
      case 'skip':
        // A template question is settled by its own key: declining flour must not silence the other materials.
        if (action.item.component) await this.products.markAnswered(productId, [action.item.key]);
        else await this.runTool(productId, 'skip_cost_category', { category: action.item.category }, locale, emit);
        break;
      case 'start_market':
        await this.runTool(productId, 'start_market_analysis', {}, locale, emit);
        break;
      case 'unsure':
      case 'none':
        break;
    }
    let text = guideReply(message, action, before, await this.guideState(productId, locale), locale);
    if (topic === 'cost' && (action.type === 'unsure' || (action.type === 'none' && UNSURE.test(message)))) {
      const official = await this.officialPrice(productId, before.pending[0], locale);
      if (official) text = `${official} ${text}`;
    }
    emit('token', { text });
    return text;
  }

  /** Has a model read an answer the rules could not. It only extracts; `toAction` does the arithmetic and the checks. */
  private async readAnswer(message: string, state: GuideState, topic: 'cost' | 'unit' | 'volume'): Promise<GuideAction> {
    const item = state.pending[0];
    const asked =
      topic === 'unit'
        ? 'Asked: the measure the product is sold in (unit).'
        : topic === 'volume'
          ? 'Asked: how many units are sold per month (monthlyVolume).'
          : `Asked about the cost "${item.name}" (${item.per === 'month' ? 'a sum per month' : item.per === 'batch' ? 'a sum per batch' : 'a sum per one unit of the product'}).\nQuestion: ${item.question}`;
    try {
      const reading = await this.ai.extract({ task: 'read_answer', tier: 'fast', system: READER_SYSTEM, prompt: `${asked}\nAnswer: ${message}`, schema: readingSchema });
      return toAction(reading, state, message);
    } catch (error) {
      this.logger.warn(`could not read an answer: ${(error as Error).message}`);
      return { type: 'none' };
    }
  }

  /** One line quoting the official benchmark for what a question is about, when there is one on record. */
  private async officialPrice(productId: string, item: CostQuestion, locale: Locale): Promise<string | null> {
    if (!item.referenceQuery) return null;
    const product = await this.prisma.product.findUniqueOrThrow({ where: { id: productId }, select: { region: true } });
    const [hit] = await this.reference.lookup(item.referenceQuery, product.region).catch(() => []);
    if (!hit) return null;
    const price = som(hit.price);
    if (locale === 'ru') return `По официальным данным: ${hit.name} — ${price} сум${hit.unit ? ` за ${hit.unit}` : ''} (${hit.source}, ${hit.date}).`;
    if (locale === 'uz-Cyrl') return `Расмий маълумотга кўра: ${hit.name} — ${price} сўм${hit.unit ? ` / ${hit.unit}` : ''} (${hit.source}, ${hit.date}).`;
    return `Rasmiy ma'lumotga ko'ra: ${hit.name} — ${price} so'm${hit.unit ? ` / ${hit.unit}` : ''} (${hit.source}, ${hit.date}).`;
  }

  private async guideState(productId: string, locale: Locale): Promise<GuideState> {
    const product = await this.products.refreshStage(productId);
    const [calc, costs] = await Promise.all([this.calculations.forProduct(product), this.costs.list(productId)]);
    return {
      unit: product.unit,
      monthlyVolume: product.monthlyVolume,
      stage: product.stage,
      unitCost: calc.unitCost,
      pending: this.questions.pending(product, locale).filter((item) => item.required),
      awaitingSuggestions: costs.suggested.length,
    };
  }

  private async systemPrompt(productId: string, locale: Locale): Promise<string> {
    const [product, costs] = await Promise.all([this.prisma.product.findUniqueOrThrow({ where: { id: productId } }), this.costs.list(productId)]);
    return buildSystemPrompt(
      {
        product: toProductDto(product),
        confirmed: costs.confirmed,
        suggested: costs.suggested,
        pending: this.questions.pending(product, locale),
        onlineCheck: !this.web.enabled ? 'unavailable' : (await this.redis.getJson<boolean>(this.checkedKey(productId))) ? 'done' : 'not_done',
      },
    );
  }

  private async recentMessages(productId: string) {
    const rows = await this.prisma.message.findMany({ where: { productId }, orderBy: { createdAt: 'desc' }, take: HISTORY_LIMIT });
    const messages = rows.reverse().map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
    // The API requires the conversation to open with the user; the stored greeting is already reflected in the state.
    while (messages.length && messages[0].role !== 'user') messages.shift();
    return messages.filter((m) => m.content.trim().length > 0);
  }

  /** Executes a tool call and returns what the model should know next. Failures are reported to the model, not thrown. */
  private async runTool(productId: string, name: string, input: unknown, locale: Locale, emit: Emit, settlesCategory = true): Promise<string> {
    if (ACTIVITY[name]) emit('activity', { kind: ACTIVITY[name] });
    try {
      switch (name) {
        case 'nothing_to_record':
          return '{"ok":true}';
        case 'set_product_details': {
          const { taxPercent, commissionPercent, defectPercent, ...fields } = input as z.infer<typeof detailsInput>;
          const product = await this.prisma.product.findUniqueOrThrow({ where: { id: productId } });
          const rates = { taxPercent, commissionPercent, defectPercent };
          const hasRates = Object.values(rates).some((v) => v !== undefined);
          const updated = await this.products.update(product, { ...fields, ...(hasRates ? { rates } : {}) });
          emit('product_updated', { product: toProductDto(updated) });
          return this.progressNote(productId, locale);
        }
        case 'add_cost': {
          const cost = await this.costs.addConfirmed(productId, costShape.parse(input), 'ai', settlesCategory);
          emit('cost_added', { cost });
          return this.progressNote(productId, locale);
        }
        case 'suggest_costs': {
          const items = await this.costs.addSuggested(productId, (input as z.infer<typeof suggestInput>).items, 'ai');
          if (items.length === 0) return JSON.stringify({ ok: true, shownToUser: 0, note: 'All of these are already on the user\'s list. Do not suggest them again.' });
          emit('suggestions', { items });
          return JSON.stringify({ ok: true, shownToUser: items.length, note: 'The user now sees these as checkboxes. Ask them to tick what applies and adjust the amounts.' });
        }
        case 'skip_cost_category': {
          await this.products.markAddressed(productId, [(input as z.infer<typeof skipInput>).category]);
          await this.products.refreshStage(productId);
          return this.progressNote(productId, locale);
        }
        case 'lookup_reference_price': {
          const product = await this.prisma.product.findUniqueOrThrow({ where: { id: productId } });
          const results = await this.reference.lookup((input as z.infer<typeof referenceInput>).query, product.region);
          if (results.length === 0) return JSON.stringify({ ok: true, results: [], note: 'No official figure for this. Estimate from your own knowledge and say it is an estimate.' });
          return JSON.stringify({ ok: true, results, note: "Prices are in so'm. An empty region means the whole country. These are benchmarks, not this user's own cost: use them for suggestions and mention the source." });
        }
        case 'check_product_online': {
          const product = await this.prisma.product.findUniqueOrThrow({ where: { id: productId } });
          const offers = await this.web.search((input as z.infer<typeof onlineInput>).query ?? product.name);
          await this.redis.setJson(this.checkedKey(productId), true, CHECKED_TTL_SECONDS);
          if (offers.length === 0) {
            return JSON.stringify({ ok: true, found: 0, note: 'Nothing with a price was found online for this name. Say so in one sentence, do not guess a price, and go on with the costs. The full market analysis later searches more sources.' });
          }
          const stats = computeStats(offers.map((o) => o.price as number));
          const shown = [...offers].sort((a, b) => (a.price as number) - (b.price as number)).slice(0, PREVIEW_OFFERS);
          const preview = { found: offers.length, stats, offers: shown.map((o) => ({ title: o.title, shop: o.shopName, site: o.sourceName, price: o.price, url: o.url.replace(/#offer-\d+$/, '') })) };
          emit('market_preview', preview);
          return JSON.stringify({
            ok: true,
            ...preview,
            note: "These are other sellers' current prices in so'm, found on the web just now; they may mix new and used items and different variants. Tell the user in one or two sentences what the product sells for (lowest to highest, and the typical price) and name two or three of the shops. Quote only these figures. They are selling prices, not this user's costs. Then continue with the next cost question.",
          });
        }
        case 'get_calculation': {
          const product = await this.prisma.product.findUniqueOrThrow({ where: { id: productId } });
          const calc = await this.calculations.forProduct(product);
          return JSON.stringify({ unitCost: calc.unitCost, variablePerUnit: calc.variablePerUnit, fixedPerUnit: calc.fixedPerUnit, breakdown: calc.breakdown, warnings: calc.warnings });
        }
        case 'start_market_analysis': {
          const product = await this.products.refreshStage(productId);
          if (product.stage === 'collecting_costs') return this.progressNote(productId, locale, 'Not ready: cover what is listed below first.');
          const job = await this.market.analyze(product);
          emit('market_started', { jobId: job.id });
          return JSON.stringify({ ok: true, started: true });
        }
        default:
          return JSON.stringify({ ok: false, error: `unknown tool ${name}` });
      }
    } catch (error) {
      const reason = error instanceof AppError ? error.code : (error as Error).message;
      this.logger.warn(`tool ${name} failed: ${reason}`);
      return JSON.stringify({ ok: false, error: reason });
    }
  }

  private checkedKey(productId: string): string {
    return this.redis.key('checked', productId);
  }

  /** Short status for the model after a state change: the stage and what to ask next. */
  private async progressNote(productId: string, locale: Locale, note?: string): Promise<string> {
    const product = await this.prisma.product.findUniqueOrThrow({ where: { id: productId }, include: { costs: { where: { status: 'suggested' }, select: { id: true } } } });
    const pending = this.questions.pending(product, locale);
    return JSON.stringify({
      ok: true,
      ...(note ? { note } : {}),
      stage: product.stage,
      missingDetails: [!product.unit && 'unit', !product.monthlyVolume && 'monthlyVolume'].filter(Boolean),
      suggestionsAwaitingUser: product.costs.length,
      requiredStillPending: pending.filter((i) => i.required).map((i) => ({ category: i.category, name: i.name })),
      nextToAsk: pending.slice(0, 2).map((i) => ({ category: i.category, name: i.name, required: i.required, question: i.question })),
    });
  }
}
