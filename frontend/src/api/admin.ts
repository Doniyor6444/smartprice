/**
 * Admin panel API (ADMIN_API.md). Same server as the user app, separate token store
 * (smp.admin.tokens) so one browser can be signed in to both. Admin tokens get 403 on the user
 * endpoints and user tokens get 403 here.
 */
import { API_URL } from './index';
import { createHttpClient, query } from './httpClient';
import { createTokenStore } from './tokens';
import type { AccountType, AuthResult, Me, MonitoredProduct, MonitoringCategory, MonitoringHistory, MonitoringPage, MonitoringQuery, MonopolyStatus, Organization, PriceBasis, User } from './types';

export const adminTokens = createTokenStore('smp.admin.tokens', API_URL);
const http = createHttpClient(API_URL, adminTokens);

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminUser extends User {
  blocked: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  productCount: number;
}

export interface AdminOrganization extends Organization {
  owner: { id: string; email: string; name: string };
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
}

export interface DominantEntity {
  stir: string;
  name: string;
  market: string;
  region: string;
  source: string;
}

// ---------- regulator (ADMIN_API §5) ----------
export type AlertKind = 'sharp_rise' | 'above_official';

export interface RegProduct {
  id: string;
  name: string;
  unit: string;
  category: string;
  priceBasis: PriceBasis;
}
export interface RegSeller {
  id: string;
  name: string;
  stir: string;
  market: string;
  region: string;
}
export interface MonthAlert {
  month: string;
  kind: AlertKind;
  percent: number;
}

export interface RegSummary {
  months: string[];
  monopolists: number;
  products: number;
  alerts: number;
  alertsByMonth: { month: string; sharp_rise: number; above_official: number }[];
  /** VM 722: sums over above-tariff cases in the period (48th and 59th clauses), so'm. Signals, not verdicts. */
  unjustifiedIncome?: number;
  possibleFines?: number;
}
export interface RegAlert extends MonthAlert {
  product: RegProduct;
  seller: RegSeller;
  price: number;
  previousPrice: number | null;
  officialPrice: number | null;
  /** sharp_rise only: how much the cost moved that month and whether it explains the rise. */
  costChangePercent?: number | null;
  costJustified?: boolean | null;
  /** above_official on tariff products only. */
  unjustifiedIncome?: number | null;
  possibleFine?: number | null;
}
export interface RegMonopolistRow extends RegSeller {
  products: number;
  alerts: number;
  changePercent: number;
}
export interface RegMonopolistProduct extends RegProduct {
  prices: (number | null)[];
  official: (number | null)[];
  market: (number | null)[];
  /** Profitability per month, % (price ÷ cost − 1); null where unknown. */
  profitability?: (number | null)[];
  changePercent: number;
  alerts: MonthAlert[];
}
export interface RegMonopolist {
  monopolist: RegSeller;
  months: string[];
  products: RegMonopolistProduct[];
}
export interface RegProductCompare {
  product: RegProduct;
  months: string[];
  sellers: (RegSeller & { prices: (number | null)[]; profitability?: (number | null)[]; changePercent: number; alerts: MonthAlert[] })[];
  official: (number | null)[];
  market: ({ min: number; median: number; max: number; sellers: number } | null)[];
}

// ---------- anonymous market (ADMIN_API §6) ----------
export interface MarketMover {
  id: string;
  name: string;
  unit: string;
  category: string;
  priceBasis: PriceBasis;
  from: number;
  to: number;
  changePercent: number;
}
export interface MarketOverview {
  months: string[];
  sellers: number;
  products: number;
  /** Average markup of price over unit cost across all products in the last month, %. */
  marginPercent?: number | null;
  categories: { id: string; name: string; products: number; sellers: number; index: (number | null)[]; changePercent: number | null; marginPercent?: number | null }[];
  rising: MarketMover[];
  falling: MarketMover[];
  regions: { region: string; sellers: number }[];
  platform: { sellers: number; products: number; benchmarks: { id: string; name: string; sellers: number; medianUnitCost: number; marketMedian: number | null }[] };
}

/** Average unit cost of a product over its sellers, and the markup of their average price over it (admin only). */
export interface ProductCost {
  average: number;
  sellers: number;
  marginPercent: number;
}
export interface AdminCatalogProduct extends MonitoredProduct {
  cost: ProductCost | null;
  /** What the platform's own sellers entered for this product: how many, and the middle of their costs and prices. */
  platform?: { sellers: number; unitCost: number | null; price: number | null } | null;
}
/** One product a seller of the platform entered (ADMIN_API §8). A monopolist is named, an ordinary seller is not. */
export interface PlatformEntry {
  id: string;
  name: string;
  createdAt: string;
  benchmark: { id: string; name: string; unit: string; category: string } | null;
  seller: { kind: 'monopolist' | 'entrepreneur'; name: string | null; stir: string | null; monopolyStatus: string | null };
  region: string | null;
  monthlyVolume: number | null;
  unitCost: number | null;
  price: number | null;
  marginPercent: number | null;
  marketMedian: number | null;
  officialPrice: number | null;
}
export interface AdminCatalogPage extends Omit<MonitoringPage, 'products'> {
  products: AdminCatalogProduct[];
}
export interface AdminProductHistory extends Omit<MonitoringHistory, 'months'> {
  months: (MonitoringHistory['months'][number] & { averageCost: number | null; marginPercent: number | null })[];
}

export const adminApi = {
  async login(email: string, password: string): Promise<AuthResult> {
    const result = await http.open<AuthResult>('POST', '/admin/auth/login', { email, password });
    adminTokens.save(result);
    return result;
  },
  me: () => http.request<Me>('GET', '/auth/me'),
  async logout() {
    const refreshToken = adminTokens.get()?.refreshToken;
    adminTokens.clear();
    if (refreshToken) await http.open('POST', '/auth/logout', { refreshToken }).catch(() => undefined);
  },

  users: (q: { role?: 'user' | 'admin'; accountType?: AccountType; q?: string; page?: number; pageSize?: number }) =>
    http.request<Paged<AdminUser>>('GET', `/admin/users${query(q)}`),
  setBlocked: (id: string, blocked: boolean) => http.request<AdminUser>('PATCH', `/admin/users/${id}`, { blocked }),

  organizations: (q: { monopolyStatus?: MonopolyStatus; q?: string; page?: number; pageSize?: number }) =>
    http.request<Paged<AdminOrganization>>('GET', `/admin/organizations${query(q)}`),
  decide: (id: string, decision: 'confirm' | 'reject', note?: string) =>
    http.request<AdminOrganization>('POST', `/admin/organizations/${id}/monopoly`, { decision, ...(note ? { note } : {}) }),

  dominantEntities: () => http.request<{ items: DominantEntity[] }>('GET', '/admin/dominant-entities'),

  summary: (months: number) => http.request<RegSummary>('GET', `/admin/regulator/summary${query({ months })}`),
  alerts: (months: number, kind?: AlertKind) => http.request<{ months: string[]; alerts: RegAlert[] }>('GET', `/admin/regulator/alerts${query({ months, kind })}`),
  monopolists: (months: number) => http.request<{ months: string[]; monopolists: RegMonopolistRow[] }>('GET', `/admin/regulator/monopolists${query({ months })}`),
  monopolist: (id: string, months: number) => http.request<RegMonopolist>('GET', `/admin/regulator/monopolists/${encodeURIComponent(id)}${query({ months })}`),
  marketOverview: (months: number) => http.request<MarketOverview>('GET', `/admin/market/overview${query({ months })}`),
  /** The monitored catalogue by category (ADMIN_API §7); the admin token is accepted on these too. */
  categories: () => http.request<{ categories: MonitoringCategory[] }>('GET', '/admin/market/categories').then((r) => r.categories),
  /** What the platform's own sellers entered, product by product. */
  entries: () => http.request<{ entries: PlatformEntry[] }>('GET', '/admin/market/entries').then((r) => r.entries),
  catalogProducts: (q: MonitoringQuery) => http.request<AdminCatalogPage>('GET', `/admin/market/products${query({ ...q })}`),
  /** Anonymous month-by-month view of one product; the admin token is accepted here too. */
  monitoringProduct: (id: string, months: number) => http.request<AdminProductHistory>('GET', `/admin/market/products/${encodeURIComponent(id)}${query({ months })}`),
  product: (id: string, months: number) => http.request<RegProductCompare>('GET', `/admin/regulator/products/${encodeURIComponent(id)}${query({ months })}`),
};
