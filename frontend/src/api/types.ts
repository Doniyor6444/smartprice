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

// ---------- auth (FRONTEND_API §1) ----------
export type AccountType = 'entrepreneur' | 'legal_entity';
export type MonopolyStatus = 'none' | 'pending' | 'confirmed' | 'rejected';

export interface Organization {
  id: string;
  name: string;
  stir: string;
  region: string | null;
  activity: string | null;
  monopolyStatus: MonopolyStatus;
  isMonopolist: boolean;
  registryMatch: { name: string; market: string } | null;
}

export interface User {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  role: 'user' | 'admin';
  accountType: AccountType | null;
  onboardingRequired: boolean;
  /** True until the opening conversation is done (and the seller has no product yet). */
  introRequired?: boolean;
  businessProfile?: BusinessProfile | null;
  organization: Organization | null;
}

// ---------- opening conversation (FRONTEND_API §1a) ----------
export interface BusinessProfile {
  activity: string | null;
  role: 'producer' | 'reseller' | 'service' | null;
  mainProduct: string | null;
  monthlyVolume: number | null;
  salesChannel: string | null;
  region: string | null;
}
export interface IntroQuestion {
  slot: 'activity' | 'mainProduct' | 'role' | 'monthlyVolume' | 'salesChannel';
  text: string;
  quickReplies: string[];
}
export interface IntroView {
  completed: boolean;
  profile: BusinessProfile;
  productId: string | null;
  question: IntroQuestion | null;
  messages: { id: string; role: 'assistant' | 'user'; content: string; createdAt: string }[];
}
export type IntroEvent =
  | { event: 'token'; data: { text: string } }
  | { event: 'profile'; data: BusinessProfile }
  | { event: 'question'; data: { slot: IntroQuestion['slot']; quickReplies: string[] } }
  | { event: 'activity'; data: { kind: 'web_search' } }
  | { event: 'product'; data: { id: string; name?: string } }
  | { event: 'done'; data: { messageId: string } }
  | { event: 'error'; data: { code: string; message: string } };

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}
export interface AuthResult extends AuthTokens {
  user: User;
}

/** GET /auth/me: the user plus the texts of the start screen. */
export interface Me {
  user: User;
  greeting: string;
  examples: string[];
}

export type OnboardingInput =
  | { accountType: 'entrepreneur' }
  | { accountType: 'legal_entity'; organization: { name: string; stir: string; region?: string; activity?: string } };

export type OrganizationPatch = Partial<Pick<Organization, 'name' | 'region' | 'activity'>>;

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
  /** Activity type (one of GET /cost-templates), detected by the backend from the name. */
  costTemplate?: string | null;
}

export interface CostTemplate {
  id: string;
  name: string;
  businessType: BusinessType;
}

/** GET /products/:id/questions — progress of the mandatory questions. */
export interface Questions {
  template: CostTemplate | null;
  generatedByAi: boolean;
  answered: number;
  total: number;
  current: { key: string; name: string; question: string; hint: string | null } | null;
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
  condition?: 'new' | 'used' | null;
  details?: string | null;
  /** Original price in the listing when it was converted to the product unit. */
  listedPrice?: number | null;
}

export type ExcludeReason = 'duplicate' | 'unit' | 'used' | 'outlier' | 'cost_band';

export interface MarketBasis {
  found: number;
  counted: number;
  excluded: Record<'duplicate' | 'unit' | 'used' | 'outlier' | 'costBand', number>;
  sources: { name: string; count: number }[];
  text: string;
}

export interface OfficialPrice {
  name: string;
  price: number;
  unit: string;
  region: string;
  date: string;
  comparable: number | null;
  source: string;
  text: string;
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
  collectedFrom: string | null;
  collectedTo: string | null;
  basis?: MarketBasis | null;
  official?: OfficialPrice | null;
  brands?: BrandStats[];
  excluded?: (Shop & { reason: ExcludeReason; reasonText: string })[];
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

export interface Report {
  product: Product;
  calculation: Calculation;
  market: Market;
  recommendation: Recommendation | null;
  scenarios: Scenario[];
  warnings: Warning[];
  verdict?: Verdict | null;
  levers?: Lever[];
}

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

export interface Lever {
  kind: 'min_price' | 'cut_cost' | 'more_volume' | 'break_even';
  gainPerMonth: number | null;
  text: string;
}

/** Internet search result shown inside the chat (market_preview event). */
export interface MarketPreview {
  found: number;
  stats: { min: number; median: number; average: number; max: number; count: number } | null;
  offers: { title: string; shop: string; site: string; price: number; url: string }[];
}

export type ActivityKind = 'web' | 'reference' | 'suggest' | 'calc' | 'save' | 'market';

// ---------- market monitoring (FRONTEND_API "Bozor kuzatuvi") ----------
export type PriceBasis = 'tariff' | 'statistics' | null;

export interface MonitoringCategory {
  id: string;
  name: string;
  products: number;
}
export interface MonitoredProduct {
  id: string;
  name: string;
  unit: string;
  category: string;
  priceBasis: PriceBasis;
  /** null when fewer than 3 unnamed sellers reported this month, and always for tariff products. */
  price: { min: number; median: number; max: number; sellers: number } | null;
  officialPrice: number | null;
  changePercent: number | null;
}
export interface MonitoringPage {
  total: number;
  page: number;
  pageSize: number;
  month: string;
  products: MonitoredProduct[];
}
export interface MonitoringHistory {
  product: Omit<MonitoredProduct, 'price' | 'officialPrice' | 'changePercent'>;
  /** A month without enough sellers has null figures: the chart line breaks there, never drops to 0. */
  months: { month: string; min: number | null; median: number | null; max: number | null; average: number | null; sellers: number; officialPrice: number | null }[];
}
export interface MonitoringQuery {
  q?: string;
  category?: string;
  priceBasis?: 'tariff' | 'statistics';
  page?: number;
  pageSize?: number;
}

// ---------- comparison with the monitored market (FRONTEND_API "Solishtirish") ----------
export type ComparisonRowKey = 'BREAK_EVEN' | 'SCENARIO_CHEAP' | 'SCENARIO_RECOMMENDED' | 'SCENARIO_MARKET' | 'SCENARIO_PREMIUM' | 'OFFICIAL';
export interface ComparisonRow {
  key?: ComparisonRowKey;
  label: string;
  price: number;
  marginPercent: number;
  profitPerUnit: number;
  profitPerMonth: number | null;
  breakEvenVolume: number | null;
  isLoss: boolean;
  vsMarketPercent: number | null;
  vsOfficialPercent: number | null;
  profitabilityPercent: number | null;
}
export interface LegalSignal {
  code: 'LEGAL_DECLARATION_REQUIRED' | 'LEGAL_EXCLUDED_COSTS' | 'LEGAL_ABOVE_TARIFF' | 'LEGAL_ABOVE_AVERAGE' | 'LEGAL_BELOW_COST' | string;
  severity: 'info' | 'warning';
  clauses: string[];
  message: string;
  percent?: number;
  amountPerUnit?: number;
  unjustifiedIncomePerMonth?: number;
  possibleFinePerMonth?: number;
}
export interface LegalCheck {
  applies: boolean;
  justifiedCost: number;
  netProfitPerUnit: number;
  profitabilityPercent: number;
  signals: LegalSignal[];
}
export interface Comparison {
  product: { id: string; name: string; unit: string | null; monthlyVolume: number | null };
  benchmark: { id: string; name: string; unit: string; category: string; priceBasis: PriceBasis; source: 'auto' | 'manual' } | null;
  months: string[];
  market: ({ min: number; median: number; max: number; sellers: number } | null)[];
  official: (number | null)[];
  cost: {
    unitCost: number;
    productionCost: number;
    periodExpenses: number;
    financialExpenses: number;
    fullCost: number;
    excludedPerUnit: number;
    groups: { group: string; label: string; amountPerUnit: number; percent: number }[];
    excluded: { name: string; point: string; amountPerUnit: number }[];
  } | null;
  breakEvenPrice: number | null;
  rows: ComparisonRow[];
  curve: { price: number; profitPerUnit: number; marginPercent: number; profitPerMonth: number | null; isLoss: boolean }[];
  recommendation:
    | (Omit<ComparisonRow, 'isLoss' | 'breakEvenVolume'> & { key: ComparisonRowKey; basis: 'market' | 'cost' | 'tariff'; summary: string })
    | null;
  legal: LegalCheck | null;
  warnings: { code: string; message: string }[];
}
export type ComparisonCheck = ComparisonRow & { legal: LegalCheck | null };

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: { field: string; message: string }[];
}

export type ChatEvent =
  | { event: 'token'; data: { text: string } }
  | { event: 'cost_added'; data: { cost: Cost } }
  | { event: 'suggestions'; data: { items: Cost[] } }
  | { event: 'product_updated'; data: { product: Product } }
  | { event: 'stage'; data: { stage: Stage } }
  | { event: 'market_started'; data: { jobId: string } }
  | { event: 'reset'; data: Record<string, never> }
  | { event: 'activity'; data: { kind: ActivityKind } }
  | { event: 'market_preview'; data: MarketPreview }
  | { event: 'done'; data: { messageId: string } }
  | { event: 'error'; data: { code: string; message: string } };

export type NewCost = Pick<Cost, 'name' | 'category' | 'type' | 'amount' | 'per'> & { batchSize?: number };
export type CostPatch = Partial<Pick<Cost, 'name' | 'category' | 'type' | 'amount' | 'per' | 'batchSize'>>;
export type ProductPatch = Partial<Pick<Product, 'unit' | 'monthlyVolume' | 'region' | 'businessType' | 'costTemplate'>> & {
  rates?: Partial<Rates>;
};

/** Everything the UI needs from a backend. Implemented by the HTTP client and by the demo transport. */
/** What the user sends to the chat: a text, or the "costs confirmed" signal (FRONTEND_API §3). */
export type ChatInputBody = { message: string } | { event: 'costs_confirmed' };

export interface Backend {
  // auth
  signInWithGoogle(idToken: string): Promise<AuthResult>;
  devLogin(email: string, key: string): Promise<AuthResult>;
  getMe(): Promise<Me>;
  getIntro(): Promise<IntroView>;
  restartIntro(): Promise<IntroView>;
  sendIntro(message: string, onEvent: (e: IntroEvent) => void, signal?: AbortSignal): Promise<void>;
  onboard(input: OnboardingInput): Promise<{ user: User }>;
  updateOrganization(patch: OrganizationPatch): Promise<Organization>;
  logout(): Promise<void>;
  // products
  listProducts(): Promise<{ products: (Product & { updatedAt?: string; createdAt?: string })[] }>;
  getCostTemplates(): Promise<{ templates: CostTemplate[] }>;
  getQuestions(id: string): Promise<Questions>;
  // monitoring
  getMonitoringCategories(): Promise<{ categories: MonitoringCategory[] }>;
  getMonitoringProducts(query: MonitoringQuery): Promise<MonitoringPage>;
  getMonitoringProduct(id: string, months: number): Promise<MonitoringHistory>;
  // comparison
  getComparison(id: string, months: number): Promise<Comparison>;
  checkComparison(id: string, price: number): Promise<ComparisonCheck>;
  /** `null` = compare with nothing; DELETE (`resetBenchmark`) goes back to the automatic match. */
  setBenchmark(id: string, monitoredProductId: string | null): Promise<Comparison>;
  resetBenchmark(id: string): Promise<Comparison>;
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
  sendChat(productId: string, body: ChatInputBody, onEvent: (e: ChatEvent) => void, signal?: AbortSignal): Promise<void>;
}
