/**
 * Centralized TypeScript interfaces for RiskLab.
 * Replace loose `any` types with these throughout the codebase.
 */

// ─── Purchase Orders ──────────────────────────────────────────────────────────

export type OrderStatus =
  | 'OVERDUE_PENDING'
  | 'DELIVERED_LATE'
  | 'DELIVERED_ON_TIME'
  | 'PENDING';

export type OrderStatusFilter = 'ALL' | OrderStatus;

export type OrderSortKey =
  | 'poId'
  | 'orderDate'
  | 'budgetBrl'
  | 'billedBrl'
  | 'shapleyFxBrl'
  | 'delayDays';

export interface OrderSortState {
  key: OrderSortKey;
  dir: 'asc' | 'desc';
}

export interface PurchaseOrder {
  country: string;
  poId: string;
  sku: string;
  supplier: string;
  category: string;
  currency: string;
  orderDate: string;
  promisedDate: string;
  deliveryDate: string | null;
  dueDate: string;
  paidDate: string | null;
  budgetQty: number;
  actualQty: number;
  budgetPrice: number;
  actualPrice: number;
  ptaxOrderDate: number;
  ptaxInvoiceDate: number;
  budgetBrl: number;
  billedBrl: number;
  shapleyFxBrl: number;
  shapleyVolBrl: number;
  shapleyPriceBrl: number;
  shapleyMixBrl: number;
  rounding: number;
  delayDays: number;
  status: OrderStatus;
  sha256: string;
  actualBrl: number;
}

// ─── Scope / Filters ─────────────────────────────────────────────────────────

export interface DataScope {
  currency: string;
  category: string;
  supplier: string;
  country: string;
}

export const EMPTY_SCOPE: DataScope = {
  currency: '',
  category: '',
  supplier: '',
  country: '',
};

// ─── Monthly Slice ────────────────────────────────────────────────────────────

export interface AgePayable {
  bucket: string;
  value: number;
}

export interface MonthlySlice {
  label: string;
  cumBudget: number;
  cumBilled: number;
  fxEffect: number;
  volEffect: number;
  priceEffect: number;
  mixEffect: number;
  onTimePct: number;
  overdueBrl: number;
  agePayables: AgePayable[];
}

// ─── Supplier ─────────────────────────────────────────────────────────────────

export interface SupplierEntry {
  supplier: string;
  country?: string;
  currency?: string;
}

// ─── Terminal Tabs ────────────────────────────────────────────────────────────

export type TerminalTab =
  | 'global'
  | 'overview'
  | 'basel_backtest'
  | 'ndf_carry_garch'
  | 'suppliers_orders'
  | 'sql_java_parity';

// ─── Command Palette ──────────────────────────────────────────────────────────

export interface Command {
  label: string;
  keywords: string;
  run: () => void;
}

// ─── Computed Metrics ─────────────────────────────────────────────────────────

export interface ComputedMetrics {
  adjBilled: number;
  adjVariance: number;
  adjVariancePct: number;
  adjFx: number;
  fxSaved: number;
  adjOnTime: number;
  adjOverdue: number;
  ndfCurrency: string;
  openNdfFcy: number;
  openNdfBrl: number;
  effectiveNdfNotional: number;
  spotPtax: number;
  forwardNdfRate: number;
  forwardPoints: number;
  carryCostBrl: number;
  waterfallBridge: WaterfallStep[];
}

export interface WaterfallStep {
  label: string;
  value: number;
  cumulative: number;
}

// ─── Global Exposure Group ────────────────────────────────────────────────────

export interface ExposureGroup {
  name: string;
  actual: number;
  budget: number;
  delta: number;
  share: number;
  orders: number;
  onTime: number | null;
  open: number;
}

// ─── Quant Report ─────────────────────────────────────────────────────────────

export interface BacktestException {
  date: string;
  trainingEnd: string;
  lossRate: number;
  forecastRate: number;
}

export interface BacktestResult {
  observations: number;
  breaches: number;
  expectedBreaches: number;
  kupiecLR: number;
  kupiecP: number | null;
  independenceLR: number | null;
  independenceP: number | null;
  conditionalP: number | null;
  transitionCounts: number[] | null;
  exceptions: BacktestException[];
}

export interface VolatilityScore {
  rmseVariance: number;
  meanQlike: number;
}

export interface VolatilityParameters {
  alpha: number;
  beta: number;
  lambda_: number;
  longRunAnnual: number;
  halfLife: number;
}

export interface MonthlyVolatility {
  month: string;
  ewma: number;
  garch: number;
}

export interface VolatilityReport {
  parameters: VolatilityParameters;
  scores: { ewma: VolatilityScore; garch: VolatilityScore };
  monthly: MonthlyVolatility[];
}

export interface CurrencyReport {
  spot: number;
  latest: {
    gaussian: number;
    cornish_fisher: number;
    student: number;
    student_es: number;
    skew: number;
    excess_kurtosis: number;
    cf_warning: boolean;
  };
  backtests: Record<string, BacktestResult>;
  volatility: VolatilityReport;
}

export interface QuantReport {
  asOf: string;
  generatedAt: string;
  sourceSha256: string;
  window: number;
  currencies: Record<string, CurrencyReport>;
}

// ─── App Props ────────────────────────────────────────────────────────────────

export interface AppProps {
  initialTab?: TerminalTab;
  initialTimelineIdx?: number;
  initialHedgeRatioPct?: number;
  initialCommandOpen?: boolean;
  initialCommandQuery?: string;
  initialOrderPoId?: string | null;
}

// ─── Status semantics ─────────────────────────────────────────────────────────

export const STATUS_LABELS: Record<OrderStatusFilter, string> = {
  ALL: 'Todos',
  OVERDUE_PENDING: 'Pendente vencido',
  DELIVERED_LATE: 'Entregue c/ atraso',
  DELIVERED_ON_TIME: 'Pontual',
  PENDING: 'Em trânsito',
};

export const STATUS_COLOR: Record<OrderStatus, { bg: string; text: string; border: string }> = {
  OVERDUE_PENDING: {
    bg: 'rgba(239,68,68,0.12)',
    text: '#F87171',
    border: 'rgba(239,68,68,0.3)',
  },
  DELIVERED_LATE: {
    bg: 'rgba(245,158,11,0.12)',
    text: '#FBB72B',
    border: 'rgba(245,158,11,0.3)',
  },
  DELIVERED_ON_TIME: {
    bg: 'rgba(34,197,94,0.12)',
    text: '#4ADE80',
    border: 'rgba(34,197,94,0.3)',
  },
  PENDING: {
    bg: 'rgba(91,117,155,0.15)',
    text: '#93B4D4',
    border: 'rgba(91,117,155,0.35)',
  },
};
