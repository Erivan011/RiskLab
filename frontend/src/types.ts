/**
 * Centralized TypeScript interfaces for RiskLab.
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

export interface PurchaseOrderDetail {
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
  actualBrl?: number;
}

export type PurchaseOrder = PurchaseOrderDetail;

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

// ─── Monthly Slice & Category Breakdown ───────────────────────────────────────

export interface AgePayable {
  label: string;
  value: number;
  count: number;
}

export interface CategoryBreakdown {
  category: string;
  orders: number;
  budgetBrl: number;
  actualBrl: number;
  varianceBrl: number;
  variancePct: number;
  fxEffectBrl: number;
  share: number;
}

export interface MonthlySlice {
  monthIdx: number;
  label: string;
  cumOrders: number;
  deliveredCount: number;
  onTimeCount: number;
  cumBudget: number;
  cumBilled: number;
  cumVariance: number;
  fxEffect: number;
  volEffect: number;
  priceEffect: number;
  mixEffect: number;
  roundingBrl: number;
  pureMixEffect: number;
  onTimePct: number;
  overdueBrl: number;
  agePayables: AgePayable[];
  categories: CategoryBreakdown[];
  ptaxUsd: number;
  residual: number;
}

export interface MonthlyChartPoint {
  mes: string;
  Orcado: number;
  Faturado: number;
  DerivaFX: number;
}

// ─── Supplier ─────────────────────────────────────────────────────────────────

export interface SupplierEntry {
  id: string;
  name: string;
  country: string;
  currency: string;
  category: string;
  delivered: number;
  totalOrders: number;
  onTimePct: number;
  wilsonLower: number;
  wilsonUpper: number;
  avgDelayDays: number;
  overduePending: number;
  exposedBrl: number;
  billedBrl: number;
  budgetBrl: number;
  fxDriftBrl: number;
  sparkline: number[];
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

// ─── Computed Metrics & Cost Bridge ───────────────────────────────────────────

export interface WaterfallStep {
  etapa: string;
  BaseInvisivel: number;
  Delta: number;
  signed: number;
  Tipo: 'TOTAL' | 'SAND' | 'SLATE' | 'MUTED' | string;
}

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
  initial?: number;
  omega?: number;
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
  confidence?: number;
  dfStudent?: number;
  evaluationStart?: string;
  currencies: Record<string, CurrencyReport>;
}

// ─── App Props ────────────────────────────────────────────────────────────────

export interface AppProps {
  initialTab?: TerminalTab;
  initialTimelineIdx?: number;
  initialHedgeRatioPct?: number;
  initialCurrencyFilter?: string;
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
    bg: 'rgba(248, 113, 113, 0.12)',
    text: '#F87171',
    border: 'rgba(248, 113, 113, 0.30)',
  },
  DELIVERED_LATE: {
    bg: 'rgba(251, 191, 36, 0.12)',
    text: '#FBBF24',
    border: 'rgba(251, 191, 36, 0.30)',
  },
  DELIVERED_ON_TIME: {
    bg: 'rgba(52, 211, 153, 0.12)',
    text: '#34D399',
    border: 'rgba(52, 211, 153, 0.30)',
  },
  PENDING: {
    bg: 'rgba(91, 141, 239, 0.14)',
    text: '#93B4D4',
    border: 'rgba(91, 141, 239, 0.32)',
  },
};
