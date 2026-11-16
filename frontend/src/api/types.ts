/** Types mirror FRONTEND_GUIDE.md §3 / FRONTEND_API.md one to one. */

/** Locale sent to the backend in Accept-Language. The backend knows uz, uz-Cyrl and ru; anything else falls back to uz. */
export type ApiLocale = 'uz' | 'uz-Cyrl' | 'ru' | 'en';
export type Stage = 'collecting_costs' | 'ready_for_market' | 'analyzing_market' | 'done';
export type BusinessType = 'production' | 'trade' | 'service' | 'contract';
export type CostCategory =
  | 'material'
  | 'packaging'
  | 'labor'
  | 'logistics'
  | 'rent'
  | 'utilities'
  | 'marketing'
  | 'equipment'
  | 'tax'
  | 'commission'
  | 'other';

export const COST_CATEGORIES: CostCategory[] = [
  'material',
  'packaging',
  'labor',
  'logistics',
  'rent',
  'utilities',
  'marketing',
  'equipment',
  'tax',
  'commission',
  'other',
];

export interface Session {
  sessionId: string;
  greeting: string;
  examples: string[];
}

export interface Rates {
  taxPercent: number;
  commissionPercent: number;
  defectPercent: number;
}

export interface Product {
  id: string;
  name: string;
  category: string | null;
  businessType: BusinessType | null;
  unit: string | null;
  monthlyVolume: number | null;
  region: string | null;
  stage: Stage;
  rates: Rates;
}

export type CostPer = 'unit' | 'batch' | 'month';

export interface Cost {
  id: string;
  name: string;
  category: CostCategory;
  type: 'variable' | 'fixed';
  amount: number;
  per: CostPer;
  batchSize: number | null;
  source: 'user' | 'ai' | 'file';
  status: 'suggested' | 'confirmed';
  hint: string | null;
}

export interface CostList {
  confirmed: Cost[];
  suggested: Cost[];
  missingCategories: CostCategory[];
}

export interface Warning {
  code: string;
  message: string;
}

export interface Calculation {
  unitCost: number;
  variablePerUnit: number;
  fixedPerUnit: number;
  fixedPerMonth: number;
  monthlyVolume: number | null;
  breakdown: { category: CostCategory; amountPerUnit: number; percent: number; label: string }[];
  rates: Rates;
  warnings: Warning[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface Job {
  id: string;
  type: 'market' | 'upload';
  status: 'queued' | 'running' | 'done' | 'failed';
  progress: number;
  step: string;
  found: number;
  error?: string;
}

export type Position = 'below_min' | 'below_average' | 'average' | 'above_average' | 'above_max';

export interface Shop {
  rank: number;
  name: string;
  price: number;
  isYou: boolean;
  title?: string | null;
  unit?: string | null;
  source?: 'telegram' | 'site';
  sourceName?: string;
  url?: string;
  collectedAt?: string;
  brand?: string | null;
  condition?: 'new' | 'used' | 'unknown' | null;
  /** Model, size, memory, colour: what distinguishes this offer. */
  details?: string | null;
  /** The price as the offer states it, when `price` was restated for the product's unit (a 50 kg sack → per kg). */
  listedPrice?: number;
}

/** The statistics committee's average retail price, for products it tracks. */
export interface OfficialPrice {
  name: string;
  price: number;
  unit: string | null;
  region: string;
  date: string;
  /** The same price for one unit of the product as the seller sells it; null when the units cannot be converted. */
  comparable: number | null;
  source: string;
  /** Ready sentence in the requested language. */
  text: string;
}

export interface ExcludedShop extends Shop {
  reason: 'duplicate' | 'unit' | 'used' | 'outlier' | 'cost_band';
  reasonText: string;
}

export interface BrandStats {
  name: string;
  min: number;
  median: number;
  average: number;
  max: number;
  count: number;
}

export interface Market {
  status: 'not_started' | 'collecting' | 'ready' | 'insufficient';
  stats: { min: number; median: number; average: number; max: number; count: number } | null;
  shops: Shop[];
  /** What the figures stand on; `text` is a ready sentence in the requested language. */
  basis?: { found: number; counted: number; sources: { name: string; count: number }[]; text: string };
  official?: OfficialPrice | null;
  brands?: BrandStats[];
  excluded?: ExcludedShop[];
  collectedFrom: string | null;
  collectedTo: string | null;
}

export interface PriceOutcome {
  price: number;
  marginPercent: number;
  profitPerUnit: number;
  profitPerMonth: number | null;
  breakEvenVolume: number | null;
  cheaperThanPercent: number | null;
}

export interface Recommendation extends PriceOutcome {
  position: Position | null;
  summary: string;
}
export interface Scenario extends PriceOutcome {
  label: string;
  isLoss: boolean;
}
export interface PriceCheck extends PriceOutcome {
  isLoss: boolean;
  position: Position | null;
  rank: number | null;
}

/** Is the product worth selling at what the market pays. Computed by the backend, never by a model. */
export interface Verdict {
  status: 'profitable' | 'thin' | 'loss';
  basis: 'market' | 'recommended';
  price: number;
  marginPercent: number;
  profitPerUnit: number;
  profitPerMonth: number | null;
  offers: number | null;
  title: string;
  text: string;
}

/** One thing that would raise the profit, with its arithmetic already written out in `text`. */
export interface Lever {
  kind: 'cut_cost' | 'more_volume' | 'break_even' | 'min_price';
  text: string;
  gainPerMonth: number | null;
}

export interface Report {
  product: Product;
  calculation: Calculation;
  market: Market;
  verdict?: Verdict | null;
  levers?: Lever[];
  recommendation: Recommendation | null;
  scenarios: Scenario[];
  warnings: Warning[];
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: { field: string; message: string }[];
}

export type ChatInput = { message: string } | { event: 'costs_confirmed' };

/** The step the assistant is on before it starts writing (which tool the server is running for it). */
export type ChatActivity = 'thinking' | 'web' | 'reference' | 'suggest' | 'calc' | 'save' | 'market';

export type ChatEvent =
  | { event: 'token'; data: { text: string } }
  /** The text shown so far in this reply was not the answer (it preceded a tool call): clear it. */
  | { event: 'reset'; data: Record<string, never> }
  | { event: 'activity'; data: { kind: ChatActivity } }
  | { event: 'cost_added'; data: { cost: Cost } }
  | { event: 'suggestions'; data: { items: Cost[] } }
  | { event: 'product_updated'; data: { product: Product } }
  | { event: 'stage'; data: { stage: Stage } }
  | { event: 'market_started'; data: { jobId: string } }
  | { event: 'done'; data: { messageId: string } }
  | { event: 'error'; data: { code: string; message: string } };

export type NewCost = Pick<Cost, 'name' | 'category' | 'type' | 'amount' | 'per'> & { batchSize?: number };
export type CostPatch = Partial<Pick<Cost, 'name' | 'category' | 'type' | 'amount' | 'per' | 'batchSize'>>;
export type ProductPatch = Partial<Pick<Product, 'unit' | 'monthlyVolume' | 'region' | 'businessType'>> & {
  rates?: Partial<Rates>;
};

/** Everything the UI needs from a backend. Implemented by the HTTP client and by the demo transport. */
export interface Backend {
  ensureSession(): Promise<Session>;
  resetSession(): void;
  createProduct(name: string): Promise<Product & { firstMessage: string }>;
  getProduct(id: string): Promise<Product>;
  updateProduct(id: string, patch: ProductPatch): Promise<Product>;
  getMessages(id: string): Promise<{ messages: ChatMessage[] }>;
  getCosts(id: string): Promise<CostList>;
  addCost(id: string, cost: NewCost): Promise<Cost>;
  confirmCosts(id: string, items: { id: string; accepted: boolean; amount?: number }[]): Promise<CostList>;
  skipCategory(id: string, category: CostCategory): Promise<CostList>;
  updateCost(costId: string, patch: CostPatch): Promise<Cost>;
  deleteCost(costId: string): Promise<void>;
  getCalculation(id: string): Promise<Calculation>;
  analyzeMarket(id: string): Promise<{ jobId: string; status: 'queued' | 'done' }>;
  getJob(jobId: string): Promise<Job>;
  getMarket(id: string): Promise<Market>;
  getReport(id: string): Promise<Report>;
  priceCheck(id: string, price: number): Promise<PriceCheck>;
  upload(id: string, file: File): Promise<{ jobId: string; status: string }>;
  /** `input` is what the user typed, or an interface event the assistant should react to (no user message is stored for it). */
  sendChat(productId: string, input: ChatInput, onEvent: (e: ChatEvent) => void, signal?: AbortSignal): Promise<void>;
}
