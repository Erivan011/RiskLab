import dataset from '../../web/purchase-research.json';
import report from '../../web/terminal-quant-report.json';
import { commandMatches } from '../../web/terminal-state.mjs';
import {
  slice,
  selectRows,
  suppliers,
  orders,
  cutoff,
  costBridge,
  brl,
  signedBrl,
  ordersToCsv,
} from './data.mjs';
import { AnimatedNumber } from './AnimatedNumber';
import { Quant } from './Quant';
import { Pipeline } from './Pipeline';
import { GlobalExposure } from './GlobalExposure';
import { ErrorBoundary, StatusBadge, DeltaChip, ToastProvider, toast } from './components';
import { useDebounce } from './hooks/useDebounce';
import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Command,
  DollarSign,
  Download,
  Pause,
  Play,
  Search,
  SlidersHorizontal,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ComposedChart,
  Line,
  Cell,
} from 'recharts';

export type TerminalTab =
  | 'global'
  | 'overview'
  | 'basel_backtest'
  | 'ndf_carry_garch'
  | 'suppliers_orders'
  | 'sql_java_parity';

export type OrderStatusFilter =
  | 'ALL'
  | 'OVERDUE_PENDING'
  | 'DELIVERED_LATE'
  | 'DELIVERED_ON_TIME'
  | 'PENDING';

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
  status: 'OVERDUE_PENDING' | 'DELIVERED_LATE' | 'DELIVERED_ON_TIME' | 'PENDING';
  sha256: string;
}

export interface AppProps {
  initialTab?: TerminalTab;
  initialTimelineIdx?: number;
  initialHedgeRatioPct?: number;
  initialCommandOpen?: boolean;
  initialCommandQuery?: string;
  initialOrderPoId?: string | null;
}

export function formatCompactBrl(value: number): string {
  const n = Object.is(value, -0) || Math.abs(value) < 0.5 ? 0 : value;
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    return `${sign}R$ ${(abs / 1_000_000).toFixed(1).replace('.', ',')}M`;
  }
  if (abs >= 1_000) {
    return `${sign}R$ ${Math.round(abs / 1_000)}k`;
  }
  return `${sign}R$ ${Math.round(abs)}`;
}

const normalizeText = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export function filterAndSortOrders(
  ordersList: PurchaseOrderDetail[],
  {
    search,
    status,
    sort,
  }: {
    search: string;
    status: OrderStatusFilter;
    sort: OrderSortState;
  }
): PurchaseOrderDetail[] {
  const q = normalizeText(search.trim());
  const filtered = ordersList.filter((po) => {
    if (status !== 'ALL' && po.status !== status) return false;
    if (!q) return true;
    const hay = normalizeText(`${po.poId} ${po.sku} ${po.supplier} ${po.category}`);
    return hay.includes(q);
  });

  const factor = sort.dir === 'asc' ? 1 : -1;
  return [...filtered].sort((a, b) => {
    const av = a[sort.key];
    const bv = b[sort.key];
    if (typeof av === 'number' && typeof bv === 'number') {
      return (av - bv) * factor;
    }
    return String(av).localeCompare(String(bv)) * factor;
  });
}

const STATUS_LABELS: Record<OrderStatusFilter, string> = {
  ALL: 'Todos',
  OVERDUE_PENDING: 'Pendente vencido',
  DELIVERED_LATE: 'Entregue c/ atraso',
  DELIVERED_ON_TIME: 'Pontual',
  PENDING: 'Em trânsito',
};

export default function App({
  initialTab = 'overview',
  initialTimelineIdx = 10,
  initialHedgeRatioPct = 0,
  initialCommandOpen = false,
  initialCommandQuery = '',
  initialOrderPoId = null,
}: AppProps = {}) {
  const safeInitialTimeline = Math.min(10, Math.max(1, initialTimelineIdx));

  const [activeTab, setActiveTab] = useState<TerminalTab>(initialTab);

  // Player Temporal (Jan–Out/2026)
  const [timelineIdx, setTimelineIdx] = useState<number>(safeInitialTimeline);
  const [isPlayingTimeline, setIsPlayingTimeline] = useState<boolean>(false);
  const [orderLimit, setOrderLimit] = useState<number>(30);
  const [pulseTrigger, setPulseTrigger] = useState<number>(0);

  // Filtros Sóbrios + Cross-Filtering + Slide-Over Drawer + Command Palette (Ctrl+K)
  const [currencyFilter, setCurrencyFilter] = useState<string>('ALL');
  const [countryFilter, setCountryFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [crossFilteredSupplier, setCrossFilteredSupplier] = useState<string>('ALL');

  const [drawerOrder, setDrawerOrder] = useState<PurchaseOrderDetail | null>(() => {
    if (!initialOrderPoId) return null;
    const list = orders(dataset, safeInitialTimeline, {}) as PurchaseOrderDetail[];
    return list.find((o) => o.poId === initialOrderPoId) ?? null;
  });
  const [isCommandOpen, setIsCommandOpen] = useState<boolean>(initialCommandOpen);
  const [commandQuery, setCommandQuery] = useState<string>(initialCommandQuery);
  const [commandSelectedIdx, setCommandSelectedIdx] = useState<number>(0);

  // Mobile drawers (< 1024px)
  const [mobileModulesOpen, setMobileModulesOpen] = useState<boolean>(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState<boolean>(false);

  // Orders search / status filter / sort (Tab 4)
  const [orderSearch, setOrderSearch] = useState<string>('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<OrderStatusFilter>('ALL');
  const [orderSort, setOrderSort] = useState<OrderSortState>({
    key: 'orderDate',
    dir: 'desc',
  });

  // Simuladores Quantitativos
  const [hedgeRatioPct, setHedgeRatioPct] = useState<number>(initialHedgeRatioPct);
  const [cdiRatePct, setCdiRatePct] = useState<number>(11.25);
  const [sofrCupomPct, setSofrCupomPct] = useState<number>(4.85);
  const [ndfNotionalOverride, setNdfNotionalOverride] = useState<number | null>(null);

  // Refs para restauração de foco e acessibilidade
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const mobileModulesButtonRef = useRef<HTMLButtonElement | null>(null);

  const restoreFocus = useCallback(() => {
    const el = previousFocusRef.current;
    previousFocusRef.current = null;
    if (el && typeof el.focus === 'function') {
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => el.focus());
      } else {
        el.focus();
      }
    }
  }, []);

  const openDrawer = useCallback((po: PurchaseOrderDetail) => {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      previousFocusRef.current = document.activeElement;
    }
    setDrawerOrder(po);
  }, []);

  const closeDrawer = useCallback(() => {
    setDrawerOrder(null);
    restoreFocus();
  }, [restoreFocus]);

  const openCommandPalette = useCallback(() => {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      previousFocusRef.current = document.activeElement;
    }
    setCommandSelectedIdx(0);
    setIsCommandOpen(true);
  }, []);

  const closeCommandPalette = useCallback(() => {
    setIsCommandOpen(false);
    restoreFocus();
  }, [restoreFocus]);

  // Atalho de teclado Ctrl+K / Cmd+K e Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isCommandOpen) {
          closeCommandPalette();
        } else {
          openCommandPalette();
        }
      } else if (e.key === 'Escape') {
        if (isCommandOpen) {
          e.preventDefault();
          closeCommandPalette();
        } else if (drawerOrder) {
          e.preventDefault();
          closeDrawer();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCommandOpen, drawerOrder, openCommandPalette, closeCommandPalette, closeDrawer]);

  // Loop do Replay Temporal
  useEffect(() => {
    if (!isPlayingTimeline) return;
    const timer = setInterval(() => {
      setTimelineIdx((prev) => {
        if (prev >= 10) {
          setIsPlayingTimeline(false);
          return 10;
        }
        return prev + 1;
      });
    }, 650);
    return () => clearInterval(timer);
  }, [isPlayingTimeline]);

  const scope = useMemo(
    () => ({
      currency: currencyFilter === 'ALL' ? '' : currencyFilter,
      category: categoryFilter === 'ALL' ? '' : categoryFilter,
      supplier: crossFilteredSupplier === 'ALL' ? '' : crossFilteredSupplier,
      country: countryFilter === 'ALL' ? '' : countryFilter,
    }),
    [currencyFilter, categoryFilter, crossFilteredSupplier, countryFilter]
  );

  useEffect(() => {
    setOrderLimit(30);
  }, [timelineIdx, scope, orderSearch, orderStatusFilter, orderSort]);

  useEffect(() => {
    setNdfNotionalOverride(null);
  }, [scope, timelineIdx]);

  // Memoiza os 10 cortes mensais apenas por [scope] (evita O(N^2) durante Replay)
  const allMonthlySlices = useMemo(
    () => Array.from({ length: 10 }, (_, i) => slice(dataset, i + 1, scope)),
    [scope]
  );
  const currentSlice = allMonthlySlices[timelineIdx - 1] ?? allMonthlySlices[9];

  const filteredSuppliers = useMemo(
    () => suppliers(dataset, timelineIdx, scope),
    [timelineIdx, scope]
  );
  const filteredOrders = useMemo(
    () => orders(dataset, timelineIdx, scope) as PurchaseOrderDetail[],
    [timelineIdx, scope]
  );

  const debouncedOrderSearch = useDebounce(orderSearch, 180);

  const visibleOrders = useMemo(
    () =>
      filterAndSortOrders(filteredOrders, {
        search: debouncedOrderSearch,
        status: orderStatusFilter,
        sort: orderSort,
      }),
    [filteredOrders, debouncedOrderSearch, orderStatusFilter, orderSort]
  );

  const orderStatusCounts = useMemo(() => {
    const counts: Record<OrderStatusFilter, number> = {
      ALL: filteredOrders.length,
      OVERDUE_PENDING: 0,
      DELIVERED_LATE: 0,
      DELIVERED_ON_TIME: 0,
      PENDING: 0,
    };
    for (const po of filteredOrders) {
      counts[po.status] += 1;
    }
    return counts;
  }, [filteredOrders]);

  const monthlyChartSeries = useMemo(
    () =>
      allMonthlySlices.slice(0, timelineIdx).map((x) => {
        const fxSaved = Math.round(x.fxEffect * (hedgeRatioPct / 100) * 0.85);
        return {
          mes: x.label,
          Orcado: x.cumBudget,
          Faturado: x.cumBilled - fxSaved,
          DerivaFX: x.fxEffect - fxSaved,
        };
      }),
    [allMonthlySlices, timelineIdx, hedgeRatioPct]
  );

  // Cálculo Dinâmico (Shapley + Hedge Carry B3 + Exposição em Aberto)
  const computedMetrics = useMemo(() => {
    const fxSaved = Math.round(currentSlice.fxEffect * (hedgeRatioPct / 100) * 0.85);
    const adjFx = currentSlice.fxEffect - fxSaved;
    const adjVariance =
      adjFx + currentSlice.volEffect + currentSlice.priceEffect + currentSlice.mixEffect;
    const adjBilled = currentSlice.cumBudget + adjVariance;
    const adjVariancePct = currentSlice.cumBudget
      ? Number(((adjVariance / currentSlice.cumBudget) * 100).toFixed(1))
      : 0;
    const adjOnTime = currentSlice.onTimePct;
    const adjOverdue = currentSlice.overdueBrl;

    // Paridade Coberta de Juros B3 (63 dias úteis) — igual ao risk.py e Exposure.java
    const ndfCurrency = currencyFilter === 'ALL' ? 'USD' : currencyFilter;
    const asOfCutoff = cutoff(timelineIdx, dataset.asOf);
    const openNdfRows = selectRows(dataset, timelineIdx, {
      ...scope,
      currency: ndfCurrency,
    }).filter((r: any) => !r.paidDate || r.paidDate > asOfCutoff);
    const openNdfFcy = Math.round(
      openNdfRows.reduce((a: number, r: any) => a + r.actualQty * r.actualPrice, 0)
    );
    const openNdfBrl = Math.round(
      openNdfRows.reduce((a: number, r: any) => a + r.actualBrl, 0)
    );
    const effectiveNdfNotional = ndfNotionalOverride ?? openNdfFcy;

    const spotPtax =
      (report.currencies as Record<string, any>)[ndfCurrency]?.spot ??
      report.currencies.USD.spot;
    const fatorCdi = Math.pow(1 + cdiRatePct / 100, 63 / 252);
    const fatorCupom = 1 + (sofrCupomPct / 100) * (90 / 360);
    const forwardNdfRate = Number((spotPtax * (fatorCdi / fatorCupom)).toFixed(4));
    const forwardPoints = Number((forwardNdfRate - spotPtax).toFixed(4));
    const carryCostBrl = Math.round(effectiveNdfNotional * forwardPoints);

    const waterfallBridge = costBridge({
      budget: currentSlice.cumBudget,
      fx: adjFx,
      volume: currentSlice.volEffect,
      price: currentSlice.priceEffect,
      mix: currentSlice.mixEffect,
    });

    return {
      adjBilled,
      adjVariance,
      adjVariancePct,
      adjFx,
      fxSaved,
      adjOnTime,
      adjOverdue,
      ndfCurrency,
      openNdfFcy,
      openNdfBrl,
      effectiveNdfNotional,
      spotPtax,
      forwardNdfRate,
      forwardPoints,
      carryCostBrl,
      waterfallBridge,
    };
  }, [
    currentSlice,
    hedgeRatioPct,
    cdiRatePct,
    sofrCupomPct,
    currencyFilter,
    timelineIdx,
    scope,
    ndfNotionalOverride,
  ]);

  // Comandos dinâmicos para Command Palette (accent-insensitive via commandMatches)
  const allCommands = useMemo(() => {
    const staticCommands = [
      {
        label: 'Ir para: Compras & Cascata Shapley',
        keywords: 'overview compras shapley cascata resumo',
        run: () => setActiveTab('overview'),
      },
      {
        label: 'Ir para: Backtest cronológico (Kupiec + Christoffersen)',
        keywords: 'basel var expected shortfall cornish fisher student backtest',
        run: () => setActiveTab('basel_backtest'),
      },
      {
        label: 'Ir para: Otimizador de Hedge NDF (CDI vs. SOFR) & GARCH(1,1)',
        keywords: 'ndf hedge garch ewma volatilidade carry juros',
        run: () => setActiveTab('ndf_carry_garch'),
      },
      {
        label: 'Ir para: Fornecedores & Raio-X PO',
        keywords: 'fornecedores pedidos orders atraso wilson drawer',
        run: () => setActiveTab('suppliers_orders'),
      },
      {
        label: 'Ir para: Países & moedas',
        keywords: 'global paises moedas matriz hhi exposicao',
        run: () => setActiveTab('global'),
      },
      {
        label: 'Ir para: Pipeline & Rastreabilidade (Python · SQLite · React · Java)',
        keywords: 'pipeline paridade sql java sha256 auditoria',
        run: () => setActiveTab('sql_java_parity'),
      },
      {
        label: 'Simular neutralização de 80% do efeito FX',
        keywords: 'what-if hedge simulacao neutralizacao fx',
        run: () => {
          setHedgeRatioPct(80);
          setPulseTrigger((p) => p + 1);
        },
      },
      {
        label: 'Disparar Replay Temporal (Jan/2026 -> Out/2026)',
        keywords: 'replay animacao mensal timeline',
        run: () => {
          setTimelineIdx(1);
          setIsPlayingTimeline(true);
          setActiveTab('overview');
        },
      },
      {
        label: 'Limpar todos os filtros e simulações',
        keywords: 'reset limpar filtros',
        run: () => {
          setHedgeRatioPct(0);
          setCurrencyFilter('ALL');
          setCategoryFilter('ALL');
          setCountryFilter('ALL');
          setCrossFilteredSupplier('ALL');
          setNdfNotionalOverride(null);
          setTimelineIdx(10);
          setIsPlayingTimeline(false);
          setPulseTrigger((p) => p + 1);
        },
      },
    ];

    const supplierCommands = (dataset.suppliers as Array<string | { supplier: string }>).map(
      (entry) => {
        const sup = typeof entry === 'string' ? entry : entry.supplier;
        return {
          label: `Investigar fornecedor: ${sup}`,
          keywords: `fornecedor supplier ${sup}`,
          run: () => {
            setCrossFilteredSupplier(sup);
            setActiveTab('suppliers_orders');
          },
        };
      }
    );

    const currencyCommands = (dataset.currencies as string[]).map((cur) => ({
      label: `Filtrar moeda: ${cur}`,
      keywords: `moeda currency fx ${cur}`,
      run: () => setCurrencyFilter(cur),
    }));

    const countryCommands = (dataset.countries as string[]).map((cty) => ({
      label: `Filtrar país: ${cty}`,
      keywords: `pais origem country ${cty}`,
      run: () => setCountryFilter(cty),
    }));

    return [
      ...staticCommands,
      ...supplierCommands,
      ...currencyCommands,
      ...countryCommands,
    ];
  }, []);

  const commandActions = useMemo(
    () => commandMatches(allCommands, commandQuery),
    [allCommands, commandQuery]
  );

  useEffect(() => {
    setCommandSelectedIdx(0);
  }, [commandQuery, isCommandOpen]);

  const handleExportCsv = () => {
    if (!filteredOrders.length || typeof document === 'undefined') return;
    const csv = ordersToCsv(filteredOrders);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `risklab-pedidos-m${timelineIdx}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast(`CSV exportado (${filteredOrders.length} pedidos)`, 'success');
  };

  const toggleSort = (key: OrderSortKey) => {
    setOrderSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'poId' || key === 'orderDate' ? 'asc' : 'desc' }
    );
  };

  const resetAllFilters = () => {
    setHedgeRatioPct(0);
    setCurrencyFilter('ALL');
    setCategoryFilter('ALL');
    setCountryFilter('ALL');
    setCrossFilteredSupplier('ALL');
    setNdfNotionalOverride(null);
    setTimelineIdx(10);
    setIsPlayingTimeline(false);
    setPulseTrigger((p) => p + 1);
    toast('Filtros e simulações restaurados', 'info');
  };

  const activeFilterCount =
    (currencyFilter !== 'ALL' ? 1 : 0) +
    (countryFilter !== 'ALL' ? 1 : 0) +
    (categoryFilter !== 'ALL' ? 1 : 0) +
    (crossFilteredSupplier !== 'ALL' ? 1 : 0) +
    (timelineIdx !== 10 ? 1 : 0);

  const openPayablesTotal = currentSlice.agePayables.reduce(
    (acc: number, b: { value: number }) => acc + b.value,
    0
  );

  return (
    <div className="min-h-screen bg-[#0D0F12] text-[#FFFFFF] font-sans flex flex-col selection:bg-[#5B759B]/30 relative">
      <div className="accent-gradient w-full shrink-0" aria-hidden="true" />
      <ToastProvider />
      <style>{`
        @keyframes subtleFadeSlide {
          from { opacity: 0; transform: translateY(6px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes barGrowIn {
          from { transform: scaleX(0); transform-origin: left; }
          to { transform: scaleX(1); transform-origin: left; }
        }
        .animate-panel {
          animation: subtleFadeSlide 0.30s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .animate-wilson-bar {
          animation: barGrowIn 0.65s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        @media (prefers-reduced-motion: reduce) {
          .animate-panel,
          .animate-wilson-bar {
            animation: none !important;
          }
        }
      `}</style>

      {/* Top Monochrome Institutional Bar */}
      <div className="bg-[#12151B] border-b border-[#262B36] px-5 py-2 text-[11px] font-mono flex flex-wrap items-center justify-between gap-4 text-[#8B949E]">
        <div className="flex flex-wrap items-center gap-5">
          <a
            href="/"
            aria-label="RiskLab — Trade Research"
            className="inline-flex items-baseline whitespace-nowrap no-underline text-[#E5E5DC]"
            style={{
              fontFamily: 'Georgia, serif',
              fontSize: 27,
              letterSpacing: '-1px',
              lineHeight: 1.3,
            }}
          >
            RiskLab<span aria-hidden="true">.</span>
            <small
              style={{
                fontFamily: 'monospace',
                fontSize: 9,
                letterSpacing: '1.7px',
                marginLeft: 12,
              }}
            >
              TRADE RESEARCH
            </small>
          </a>

          <nav
            aria-label="Navegação entre aplicações"
            className="flex flex-wrap items-center gap-1.5 text-[11px]"
          >
            <a
              href="/"
              aria-current="page"
              className="px-2.5 py-1 rounded-[6px] bg-[#1E232D] border border-[#5B759B]/60 text-[#FFFFFF] font-medium"
            >
              Terminal
            </a>
            <a
              href="/editorial.html"
              className="px-2.5 py-1 rounded-[6px] hover:bg-[#161A22] hover:text-[#E5E5DC] transition-colors"
            >
              Estudo Cambial
            </a>
            <a
              href="/analytics.html"
              className="px-2.5 py-1 rounded-[6px] hover:bg-[#161A22] hover:text-[#E5E5DC] transition-colors"
            >
              Lab de Risco
            </a>
            <a
              href="/data-explorer.html"
              className="px-2.5 py-1 rounded-[6px] hover:bg-[#161A22] hover:text-[#E5E5DC] transition-colors"
            >
              Explorador de Dados
            </a>
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[#161A22] border border-[#262B36] text-[10px] font-mono text-[#E5E5DC]">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 pulse-dot" aria-hidden="true" />
            {dataset.run.rows} POs · {dataset.countries.length} países · {dataset.currencies.length} moedas
          </span>
          <button
            type="button"
            onClick={openCommandPalette}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[#161A22] hover:bg-[#1E232D] border border-[#262B36] text-[#A0A8B6] text-[11px] font-mono cursor-pointer tab-transition focus-ring"
          >
            <Command className="w-3 h-3 text-[#C4A982]" />
            <span>Comando Rápido</span>
            <kbd className="px-1 py-0.2 bg-[#0D0F12] border border-[#262B36] rounded text-[10px]">
              Ctrl+K
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => {
              if (isPlayingTimeline) setIsPlayingTimeline(false);
              else {
                setTimelineIdx(1);
                setIsPlayingTimeline(true);
              }
            }}
            className="flex items-center gap-1.5 px-3 py-1 rounded-[6px] bg-[#1E232D] hover:bg-[#262B36] border border-[#343B4A] text-[#FFFFFF] text-[11px] font-mono transition cursor-pointer"
          >
            {isPlayingTimeline ? (
              <Pause className="w-3 h-3 text-[#C4A982]" />
            ) : (
              <Play className="w-3 h-3 text-[#C4A982]" />
            )}
            {isPlayingTimeline ? `Replay (${currentSlice.label})` : '▶ Replay Jan–Out'}
          </button>
        </div>
      </div>

      {/* Main Frame */}
      <div className="flex-1 flex flex-col lg:flex-row">
        {/* Mobile Modules Toggle (< 1024px) */}
        <div className="lg:hidden bg-[#12151B] border-b border-[#262B36] px-4 py-2.5 flex items-center justify-between gap-2">
          <button
            ref={mobileModulesButtonRef}
            type="button"
            aria-expanded={mobileModulesOpen}
            aria-controls="terminal-modules"
            onClick={() => setMobileModulesOpen((prev) => !prev)}
            className="flex items-center gap-2 text-xs font-mono text-[#E5E5DC] bg-[#161A22] border border-[#262B36] px-3 py-1.5 rounded-[6px] cursor-pointer"
          >
            <span>Módulos &amp; What-If</span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-[#C4A982] transition-transform ${
                mobileModulesOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
          <span className="text-[11px] font-mono text-[#8B949E] truncate">
            {activeTab.toUpperCase()}
          </span>
        </div>

        {/* Sidebar Fixa no Estilo Sóbrio (#12151B / #161A22) */}
        <aside
          id="terminal-modules"
          className={`${
            mobileModulesOpen ? 'flex' : 'hidden'
          } lg:flex w-full lg:w-64 bg-[#12151B] border-b lg:border-b-0 lg:border-r border-[#262B36] p-4 flex-col justify-between shrink-0`}
        >
          <div className="space-y-6">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#8B949E] px-2 mb-2">
                MÓDULOS DE ENGENHARIA &amp; RISCO
              </div>
              <nav aria-label="Módulos do terminal" className="space-y-1">
                {[
                  {
                    id: 'overview',
                    label: '1. Compras & Cascata Shapley',
                    sub: 'Visão geral + Replay temporal',
                  },
                  {
                    id: 'basel_backtest',
                    label: '2. Backtest cronológico (Kupiec)',
                    sub: 'Cornish-Fisher + t-Student ES',
                  },
                  {
                    id: 'ndf_carry_garch',
                    label: '3. Hedge NDF (CDI) & GARCH(1,1)',
                    sub: 'Juros manuais + Volatilidade',
                  },
                  {
                    id: 'suppliers_orders',
                    label: '4. Fornecedores & Raio-X PO',
                    sub: 'Cross-filter + Gaveta lateral',
                  },
                  {
                    id: 'global',
                    label: '5. Países & moedas',
                    sub: 'Concentração + Matriz de origens',
                  },
                  {
                    id: 'sql_java_parity',
                    label: '6. Pipeline & Rastreabilidade',
                    sub: 'Python · SQLite · React · Java',
                  },
                ].map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => {
                        setActiveTab(tab.id as TerminalTab);
                        setPulseTrigger((p) => p + 1);
                        if (mobileModulesOpen) {
                          setMobileModulesOpen(false);
                          mobileModulesButtonRef.current?.focus();
                        }
                      }}
                      className={`w-full text-left px-3 py-2.5 rounded-[6px] transition cursor-pointer border ${
                        active
                          ? 'bg-[#1E232D] border-[#5B759B] text-[#FFFFFF]'
                          : 'bg-transparent border-transparent text-[#8B949E] hover:text-[#FFFFFF] hover:bg-[#161A22]'
                      }`}
                    >
                      <div className="text-xs font-medium">{tab.label}</div>
                      <div className="text-[10px] font-mono text-[#8B949E] mt-0.5">{tab.sub}</div>
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Simuladores Paramétricos */}
            <div className="pt-4 border-t border-[#262B36] space-y-3">
              <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#8B949E] px-1">
                PARÂMETROS WHAT-IF
              </div>

              <div className="p-3 rounded-[6px] bg-[#161A22] border border-[#262B36] space-y-1.5">
                <div className="flex justify-between text-[11px] font-mono">
                  <span className="text-[#8B949E]">Neutralização FX hipotética:</span>
                  <span className="text-[#C4A982] font-bold">{hedgeRatioPct}%</span>
                </div>
                <input
                  id="hedge-ratio-slider"
                  type="range"
                  aria-label="Neutralização FX hipotética"
                  min={0}
                  max={100}
                  step={10}
                  value={hedgeRatioPct}
                  onChange={(e) => setHedgeRatioPct(Number(e.target.value))}
                  className="w-full accent-[#5B759B] cursor-pointer"
                />
                <div className="text-[10px] text-[#8B949E]">
                  Efeito FX removido: {signedBrl(computedMetrics.fxSaved)}
                </div>
              </div>

              <p className="text-[10px] text-[#8B949E]">
                Cenário: remove proporcionalmente o efeito FX atribuído (85% de efetividade assumida), sem precificar hedge ou alterar a execução observada.
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-[#262B36] text-[11px] font-mono text-[#8B949E] space-y-1">
            <div className="text-[#FFFFFF] font-sans font-semibold uppercase tracking-wider">
              PORTFÓLIO / ERIVAN SANTOS
            </div>
            <div>Python · SQL · Java · Node.js</div>
          </div>
        </aside>

        {/* Área Analítica Principal */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Header */}
          <header className="bg-[#12151B] border-b border-[#262B36] px-6 py-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#8B949E]">
                  WORKSPACE / {activeTab.toUpperCase()} · CORTE {currentSlice.label.toUpperCase()}
                </div>
                <h1 className="text-xl font-semibold text-[#FFFFFF] tracking-tight mt-0.5">
                  Compras, causas e risco · Analytics Terminal
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {hedgeRatioPct > 0 && (
                  <button
                    type="button"
                    onClick={() => setHedgeRatioPct(0)}
                    className="px-2.5 py-1.5 rounded-[6px] text-xs font-mono bg-[#1E232D] text-[#C4A982] border border-[#5B759B] cursor-pointer"
                  >
                    Hedge What-If: {hedgeRatioPct}% (85% efet.) ✕
                  </button>
                )}
                {crossFilteredSupplier !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setCrossFilteredSupplier('ALL')}
                    className="px-2.5 py-1.5 rounded-[6px] text-xs font-mono bg-[#1E232D] text-[#C4A982] border border-[#C4A982]/40 cursor-pointer"
                  >
                    Filtro Ativo: {crossFilteredSupplier} ✕
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="px-3 py-1.5 rounded-[6px] text-xs font-mono bg-[#161A22] hover:bg-[#1E232D] text-[#A0A8B6] border border-[#262B36] transition cursor-pointer"
                >
                  Limpar filtros
                </button>
              </div>
            </div>
          </header>

          {/* Mobile Filters Toggle (< 1024px) */}
          <div className="lg:hidden bg-[#12151B] border-b border-[#262B36] px-6 py-2 flex items-center justify-between">
            <button
              type="button"
              aria-expanded={mobileFiltersOpen}
              aria-controls="terminal-filters"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
              className="flex items-center gap-2 text-xs font-mono text-[#E5E5DC] bg-[#161A22] border border-[#262B36] px-3 py-1.5 rounded-[6px] cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#C4A982]" />
              <span>
                Filtros e corte{activeFilterCount ? ` (${activeFilterCount})` : ''}
              </span>
            </button>
            <span className="text-[11px] font-mono text-[#8B949E]">{currentSlice.label}</span>
          </div>

          <div
            id="terminal-filters"
            className={`${
              mobileFiltersOpen ? 'flex' : 'hidden'
            } lg:flex bg-[#12151B] px-6 py-3 flex-wrap gap-4 items-center text-xs border-b border-[#262B36]`}
          >
            <label>
              Moeda{' '}
              <select
                aria-label="Moeda"
                className="bg-[#161A22] border border-[#343B4A] p-2 rounded"
                value={currencyFilter}
                onChange={(e) => setCurrencyFilter(e.target.value)}
              >
                <option value="ALL">Todas</option>
                {[...new Set(dataset.rows.map((r) => r.currency))].sort().map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              País de origem{' '}
              <select
                aria-label="País de origem"
                className="bg-[#161A22] border border-[#343B4A] p-2 rounded"
                value={countryFilter}
                onChange={(e) => setCountryFilter(e.target.value)}
              >
                <option value="ALL">Todos</option>
                {[...new Set(dataset.rows.map((r) => r.country))].sort().map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Categoria{' '}
              <select
                aria-label="Categoria"
                className="bg-[#161A22] border border-[#343B4A] p-2 rounded"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="ALL">Todas</option>
                {[...new Set(dataset.rows.map((r) => r.category))].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label className="flex gap-2 items-center">
              Corte mensal{' '}
              <input
                aria-label="Corte mensal"
                type="range"
                min="1"
                max="10"
                value={timelineIdx}
                onChange={(e) => {
                  setIsPlayingTimeline(false);
                  setTimelineIdx(Number(e.target.value));
                }}
                className="accent-[#C4A982]"
              />
              {currentSlice.label}
            </label>
            <a className="text-[#C4A982] underline" href="/purchase-research.json" download>
              Base JSON ↓
            </a>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredOrders.length === 0}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#343B4A] bg-[#161A22] hover:bg-[#1E232D] text-[#C4A982] disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar CSV ({filteredOrders.length})</span>
            </button>
          </div>

          {/* Main Body */}
          <main
            className="p-6 space-y-6 flex-1 animate-panel bg-[radial-gradient(ellipse_at_top_right,rgba(91,117,155,0.09),transparent_55%)]"
            key={`${activeTab}-${pulseTrigger}`}
          >
            {/* 4 HERO KPI CARDS COM BARRA DE ACENTO, ÍCONE & RATIO */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="glass-card hover-glow p-4 border-t-2 border-t-[#5B759B] flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-[#8B949E]">
                    Compras faturadas
                  </span>
                  <DollarSign className="w-3.5 h-3.5 text-[#5B759B]" aria-hidden="true" />
                </div>
                <div className="text-2xl font-bold font-mono text-[#FFFFFF] whitespace-nowrap">
                  {currentSlice.cumOrders ? (
                    <AnimatedNumber value={computedMetrics.adjBilled} format={brl} />
                  ) : (
                    'Sem dados'
                  )}
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-mono text-[#8B949E]">
                    <span>Orçamento: {brl(currentSlice.cumBudget)}</span>
                    <span className="text-[#E5E5DC]">
                      {currentSlice.cumBudget
                        ? `${Math.round((computedMetrics.adjBilled / currentSlice.cumBudget) * 100)}%`
                        : '—'}
                    </span>
                  </div>
                  <div className="w-full h-1 bg-[#0D0F12] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#5B759B]"
                      style={{
                        width: `${
                          currentSlice.cumBudget
                            ? Math.min(100, Math.round((computedMetrics.adjBilled / currentSlice.cumBudget) * 100))
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="glass-card hover-glow p-4 border-t-2 border-t-[#C4A982] flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-[#8B949E]">
                    Desvio contra orçamento
                  </span>
                  <TrendingUp className="w-3.5 h-3.5 text-[#C4A982]" aria-hidden="true" />
                </div>
                <div className="text-2xl font-bold font-mono text-[#C4A982] whitespace-nowrap">
                  {currentSlice.cumOrders ? (
                    <AnimatedNumber value={computedMetrics.adjVariance} format={signedBrl} />
                  ) : (
                    'Sem dados'
                  )}{' '}
                  <span className="text-sm font-normal text-[#A0A8B6]">
                    ({computedMetrics.adjVariancePct.toFixed(1).replace('.', ',')}%)
                  </span>
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-mono text-[#8B949E]">
                    <span>Shapley Câmbio: {signedBrl(computedMetrics.adjFx)}</span>
                    <span className="text-[#C4A982]">
                      {computedMetrics.adjVariance
                        ? `${Math.round((computedMetrics.adjFx / computedMetrics.adjVariance) * 100)}% FX`
                        : '0% FX'}
                    </span>
                  </div>
                  <div className="w-full h-1 bg-[#0D0F12] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#C4A982]"
                      style={{
                        width: `${
                          computedMetrics.adjVariance
                            ? Math.min(
                                100,
                                Math.max(0, Math.round((Math.abs(computedMetrics.adjFx) / Math.abs(computedMetrics.adjVariance)) * 100))
                              )
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="glass-card hover-glow p-4 border-t-2 border-t-emerald-500/70 flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-[#8B949E]">
                    Entrega pontual (Wilson 95%)
                  </span>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                </div>
                <div className="text-2xl font-bold font-mono text-[#FFFFFF] whitespace-nowrap">
                  {currentSlice.deliveredCount ? (
                    <AnimatedNumber
                      value={computedMetrics.adjOnTime}
                      format={(n) => `${n.toFixed(1).replace('.', ',')}%`}
                    />
                  ) : (
                    'Sem desfecho'
                  )}
                </div>
                <div className="space-y-1.5">
                  <div className="text-[11px] font-mono text-[#8B949E]">
                    {currentSlice.onTimeCount} pontuais / {currentSlice.deliveredCount} entregues ·{' '}
                    {currentSlice.cumOrders} pedidos
                  </div>
                  <div className="w-full h-1 bg-[#0D0F12] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-400/80"
                      style={{ width: `${Math.min(100, Math.max(0, computedMetrics.adjOnTime))}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="glass-card hover-glow p-4 border-t-2 border-t-amber-500/70 flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-[#8B949E]">
                    Pagamentos vencidos em aberto
                  </span>
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                </div>
                <div className="text-2xl font-bold font-mono text-[#C4A982] whitespace-nowrap">
                  {currentSlice.cumOrders ? (
                    <AnimatedNumber value={computedMetrics.adjOverdue} format={brl} />
                  ) : (
                    'Sem dados'
                  )}
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-mono text-[#8B949E]">
                    <span>Saldo sem pagamento até o corte</span>
                    <span className="text-amber-300">
                      {openPayablesTotal
                        ? `${Math.round((computedMetrics.adjOverdue / openPayablesTotal) * 100)}% venc.`
                        : '0%'}
                    </span>
                  </div>
                  <div className="w-full h-1 bg-[#0D0F12] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-400/80"
                      style={{
                        width: `${
                          openPayablesTotal
                            ? Math.min(100, Math.round((computedMetrics.adjOverdue / openPayablesTotal) * 100))
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Executive What-If Presets & Dynamic Risk Insight Bar */}
            <div className="glass-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-[#A0A8B6]">
                <Zap className="w-3.5 h-3.5 text-[#C4A982] shrink-0" aria-hidden="true" />
                <span className="font-mono text-[11px]">
                  <strong className="text-[#E5E5DC]">Diagnóstico do recorte:</strong>{' '}
                  {currentSlice.cumOrders === 0
                    ? 'Nenhum pedido ativo nos filtros selecionados.'
                    : `Principal vetor de desvio: ${
                        [
                          { n: 'Volume', v: Math.abs(currentSlice.volEffect) },
                          { n: 'Preço', v: Math.abs(currentSlice.priceEffect) },
                          { n: 'Câmbio FX', v: Math.abs(computedMetrics.adjFx) },
                        ].sort((a, b) => b.v - a.v)[0].n
                      } · Em aberto total: ${brl(openPayablesTotal)}`}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#8B949E] mr-1">
                  Hedge FX rápido:
                </span>
                {[0, 50, 80, 100].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => {
                      setHedgeRatioPct(pct);
                      setPulseTrigger((p) => p + 1);
                      toast(`Simulação Hedge FX ajustada para ${pct}%`, 'info');
                    }}
                    className={`px-2 py-1 rounded text-[11px] font-mono border cursor-pointer tab-transition ${
                      hedgeRatioPct === pct
                        ? 'bg-[#1E232D] border-[#C4A982] text-[#C4A982] font-bold'
                        : 'bg-[#12151B] border-[#262B36] text-[#8B949E] hover:text-[#FFFFFF]'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>

            <ErrorBoundary>
            {/* ABA 1: OVERVIEW (PONTE DE CASCATA SHAPLEY + EVOLUÇÃO MENSAL + AGING + CATEGORIAS) */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                {/* Executive Shapley 4-Factor Attribution Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    { label: 'Fator Câmbio (FX)', val: computedMetrics.adjFx, note: 'Impacto PTAX' },
                    { label: 'Fator Volume', val: currentSlice.volEffect, note: 'Qtd real vs. orçada' },
                    { label: 'Fator Preço', val: currentSlice.priceEffect, note: 'Tarifa unitária' },
                    { label: 'Composição & Arred.', val: currentSlice.mixEffect, note: 'Mix + resíduo' },
                  ].map((item) => {
                    const sharePct = computedMetrics.adjVariance
                      ? Math.round((item.val / computedMetrics.adjVariance) * 100)
                      : 0;
                    return (
                      <div key={item.label} className="glass-card hover-glow px-4 py-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-[#E5E5DC] font-medium">{item.label}</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#12151B] border border-[#262B36] text-[#A0A8B6]">
                            {computedMetrics.adjVariance ? `${sharePct}%` : '—'}
                          </span>
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <DeltaChip value={item.val} format={signedBrl} inline />
                          <span className="text-[10px] font-mono text-[#8B949E]">{item.note}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-[#161A22] border border-[#262B36] rounded-[8px] p-5">
                    <h2 className="text-sm font-semibold text-[#FFFFFF] mb-1">
                      Ponte de Decomposição Shapley (24 permutações · reconciliado)
                    </h2>
                    <p className="text-xs text-[#8B949E] mb-4">
                      24 permutações calculadas no recorte · volume × composição × preço × câmbio
                    </p>
                    <div className="relative h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={computedMetrics.waterfallBridge}
                          margin={{ top: 10, right: 15, left: 10, bottom: 5 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#262B36" vertical={false} />
                          <XAxis dataKey="etapa" stroke="#8B949E" fontSize={11} tickLine={false} />
                          <YAxis
                            stroke="#8B949E"
                            fontSize={11}
                            tickLine={false}
                            width={68}
                            domain={[0, 'auto']}
                            tickFormatter={formatCompactBrl}
                          />
                          <Tooltip
                            itemStyle={{ color: '#E5E5DC' }}
                            labelStyle={{ color: '#C4A982' }}
                            contentStyle={{
                              backgroundColor: '#12151B',
                              borderColor: '#262B36',
                              fontSize: '12px',
                              color: '#FFFFFF',
                              fontFamily: 'monospace',
                            }}
                            formatter={(val: unknown, _name: unknown, item: any) => {
                              const payload = item?.payload;
                              const signed = Number(payload?.signed ?? val ?? 0);
                              const formatted =
                                payload?.Tipo === 'TOTAL' ? brl(signed) : signedBrl(signed);
                              return [formatted, 'Impacto / Nível'];
                            }}
                          />
                          <Bar
                            dataKey="BaseInvisivel"
                            stackId="wf"
                            fill="transparent"
                            isAnimationActive={false}
                            tooltipType="none"
                          />
                          <Bar dataKey="Delta" stackId="wf" radius={[3, 3, 0, 0]} animationDuration={600}>
                            {computedMetrics.waterfallBridge.map((entry, idx) => (
                              <Cell
                                key={idx}
                                fill={
                                  entry.Tipo === 'TOTAL'
                                    ? '#5B759B'
                                    : entry.Tipo === 'SAND'
                                    ? '#C4A982'
                                    : entry.Tipo === 'SLATE'
                                    ? '#7A90B0'
                                    : '#4A5568'
                                }
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="bg-[#161A22] border border-[#262B36] rounded-[8px] p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <h2 className="text-sm font-semibold text-[#FFFFFF]">
                        Evolução Mensal (Orçamento × Realizado &amp; Deriva FX)
                      </h2>
                      {hedgeRatioPct > 0 && (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1E232D] border border-[#5B759B] text-[#C4A982]">
                          Cenário What-If: {hedgeRatioPct}%
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#8B949E] mb-4">
                      Clique em "▶ Replay Jan–Out" no topo para assistir à progressão acumulada mês a mês
                    </p>
                    <div className="relative h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart
                          data={monthlyChartSeries}
                          margin={{ top: 10, right: 15, left: 0, bottom: 5 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#262B36" vertical={false} />
                          <XAxis dataKey="mes" stroke="#8B949E" fontSize={11} tickLine={false} />
                          <YAxis
                            stroke="#8B949E"
                            fontSize={11}
                            tickLine={false}
                            width={68}
                            tickFormatter={formatCompactBrl}
                          />
                          <Tooltip
                            itemStyle={{ color: '#E5E5DC' }}
                            labelStyle={{ color: '#C4A982' }}
                            contentStyle={{
                              backgroundColor: '#12151B',
                              borderColor: '#262B36',
                              fontSize: '12px',
                              color: '#FFFFFF',
                              fontFamily: 'monospace',
                            }}
                            formatter={(val: unknown, name: unknown) => {
                              const label = String(name ?? '');
                              return [
                                label === 'Deriva FX (R$)'
                                  ? signedBrl(Number(val))
                                  : brl(Number(val)),
                                label,
                              ];
                            }}
                          />
                          <Legend wrapperStyle={{ fontSize: '11px', color: '#8B949E' }} />
                          <Bar
                            dataKey="Orcado"
                            name="Orçado (R$)"
                            fill="#2D3545"
                            radius={[3, 3, 0, 0]}
                          />
                          <Bar
                            dataKey="Faturado"
                            name="Faturado (R$)"
                            fill="#5B759B"
                            radius={[3, 3, 0, 0]}
                          />
                          <Line
                            type="monotone"
                            dataKey="DerivaFX"
                            name="Deriva FX (R$)"
                            stroke="#C4A982"
                            strokeWidth={2.2}
                          />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                {/* Segunda Grade: Aging de Contas a Pagar + Gastos e Desvio por Categoria */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-[#161A22] border border-[#262B36] rounded-[8px] p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-semibold text-[#FFFFFF]">
                          Aging de Contas a Pagar (em aberto no corte)
                        </h2>
                        <p className="text-xs text-[#8B949E]">
                          Pedidos sem pagamento observado até {cutoff(timelineIdx, dataset.asOf)}
                        </p>
                      </div>
                      <span className="text-xs font-mono text-[#C4A982]">
                        Total em aberto: {brl(openPayablesTotal)}
                      </span>
                    </div>

                    <div className="space-y-3">
                      {currentSlice.agePayables.map(
                        (bin: { label: string; value: number; count: number }) => {
                          const share = openPayablesTotal
                            ? (bin.value / openPayablesTotal) * 100
                            : 0;
                          const isOverdue = bin.label !== 'A vencer';
                          return (
                            <div key={bin.label} className="space-y-1 text-xs font-mono">
                              <div className="flex justify-between gap-2">
                                <span className="text-[#E5E5DC] font-sans">
                                  {bin.label}{' '}
                                  <span className="text-[#8B949E] font-mono">
                                    ({bin.count} pedidos)
                                  </span>
                                </span>
                                <span className={isOverdue ? 'text-[#C4A982]' : 'text-[#A0A8B6]'}>
                                  {brl(bin.value)}
                                </span>
                              </div>
                              <div className="w-full h-2 bg-[#0D0F12] border border-[#262B36] rounded-[3px] overflow-hidden">
                                <div
                                  className={isOverdue ? 'h-full bg-[#C4A982]' : 'h-full bg-[#5B759B]'}
                                  style={{ width: `${Math.min(100, Math.max(0, share))}%` }}
                                />
                              </div>
                            </div>
                          );
                        }
                      )}
                    </div>
                  </div>

                  <div className="bg-[#161A22] border border-[#262B36] rounded-[8px] p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-semibold text-[#FFFFFF]">
                          Gastos e Desvio por Categoria
                        </h2>
                        <p className="text-xs text-[#8B949E]">
                          Clique em uma categoria para filtrar ou alternar o recorte ativo
                        </p>
                      </div>
                      {categoryFilter !== 'ALL' && (
                        <button
                          type="button"
                          onClick={() => setCategoryFilter('ALL')}
                          className="text-[11px] font-mono text-[#C4A982] underline cursor-pointer"
                        >
                          Limpar categoria
                        </button>
                      )}
                    </div>

                    {currentSlice.categories.length === 0 ? (
                      <p className="text-xs text-[#8B949E]">Sem pedidos no recorte selecionado.</p>
                    ) : (
                      <div className="space-y-2">
                        {currentSlice.categories.map(
                          (cat: {
                            category: string;
                            orders: number;
                            budgetBrl: number;
                            actualBrl: number;
                            varianceBrl: number;
                            variancePct: number;
                            fxEffectBrl: number;
                            share: number;
                          }) => {
                            const activeCat = categoryFilter === cat.category;
                            return (
                              <button
                                key={cat.category}
                                type="button"
                                aria-pressed={activeCat}
                                onClick={() =>
                                  setCategoryFilter(activeCat ? 'ALL' : cat.category)
                                }
                                className={`w-full text-left p-3 rounded-[6px] border transition cursor-pointer ${
                                  activeCat
                                    ? 'bg-[#1E232D] border-[#C4A982]'
                                    : 'bg-[#12151B] border-[#262B36] hover:bg-[#1E232D]/60'
                                }`}
                              >
                                <div className="flex flex-wrap justify-between gap-2 text-xs">
                                  <span className="font-semibold text-[#FFFFFF]">
                                    {cat.category}{' '}
                                    <span className="font-mono font-normal text-[#8B949E]">
                                      ({cat.orders} pedidos ·{' '}
                                      {(cat.share * 100).toFixed(1).replace('.', ',')}%)
                                    </span>
                                  </span>
                                  <span className="font-mono text-[#E5E5DC]">
                                    {brl(cat.actualBrl)}
                                  </span>
                                </div>
                                <div className="flex flex-wrap justify-between gap-2 text-[11px] font-mono text-[#8B949E] mt-1">
                                  <span>Orçado: {brl(cat.budgetBrl)}</span>
                                  <span className="text-[#C4A982]">
                                    Desvio: {signedBrl(cat.varianceBrl)} (
                                    {cat.variancePct >= 0 ? '+' : ''}
                                    {cat.variancePct.toFixed(1).replace('.', ',')}%)
                                  </span>
                                </div>
                              </button>
                            );
                          }
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ABA 2: BACKTEST FORMAL DE BASILEIA III (KUPIEC POF + CHRISTOFFERSEN + CORNISH-FISHER / T-STUDENT) */}
            {activeTab === 'basel_backtest' && (
              <Quant
                report={report}
                currency={currencyFilter}
                mode="backtest"
                onSelectCurrency={(c) => setCurrencyFilter(c)}
              />
            )}

            {/* ABA 3: OTIMIZADOR DE HEDGE NDF (CDI vs. CUPOM CAMBIAL B3) & VOLATILIDADE GARCH(1,1) */}
            {activeTab === 'ndf_carry_garch' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {(currencyFilter === 'ALL' ||
                  (report.currencies as Record<string, unknown>)[currencyFilter]) && (
                  <div className="bg-[#161A22] border border-[#262B36] rounded-[8px] p-5 space-y-5">
                    <h2 className="text-sm font-semibold">Taxa a termo · premissas manuais</h2>
                    <p className="text-xs text-[#8B949E]">
                      Ilustração de paridade de juros, não cotação executável de NDF. Spot{' '}
                      {computedMetrics.ndfCurrency} de referência {report.asOf}. Prazo doméstico 63
                      dias úteis e externo 90 dias corridos.
                    </p>

                    <label className="block text-xs">
                      Taxa doméstica anual: {cdiRatePct.toFixed(2)}%
                      <input
                        aria-label="Taxa doméstica anual"
                        className="w-full accent-[#C4A982]"
                        type="range"
                        min="0"
                        max="25"
                        step="0.25"
                        value={cdiRatePct}
                        onChange={(e) => setCdiRatePct(Number(e.target.value))}
                      />
                    </label>

                    <label className="block text-xs">
                      Taxa externa anual: {sofrCupomPct.toFixed(2)}%
                      <input
                        aria-label="Taxa externa anual"
                        className="w-full accent-[#5B759B]"
                        type="range"
                        min="0"
                        max="15"
                        step="0.01"
                        value={sofrCupomPct}
                        onChange={(e) => setSofrCupomPct(Number(e.target.value))}
                      />
                    </label>

                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <label htmlFor="ndf-notional-input" className="text-[#E5E5DC]">
                          Nocional NDF ({computedMetrics.ndfCurrency})
                        </label>
                        {ndfNotionalOverride !== null && (
                          <button
                            type="button"
                            onClick={() => setNdfNotionalOverride(null)}
                            className="text-[11px] font-mono text-[#C4A982] underline cursor-pointer"
                          >
                            Restaurar exposição em aberto
                          </button>
                        )}
                      </div>
                      <input
                        id="ndf-notional-input"
                        type="number"
                        min={0}
                        step={1000}
                        aria-label="Nocional NDF em moeda estrangeira"
                        value={computedMetrics.effectiveNdfNotional}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setNdfNotionalOverride(Number.isFinite(v) && v >= 0 ? v : 0);
                        }}
                        className="w-full bg-[#12151B] border border-[#343B4A] rounded px-3 py-2 text-xs font-mono text-[#FFFFFF]"
                      />
                      <p className="text-[11px] font-mono text-[#8B949E]">
                        Exposição em aberto no recorte:{' '}
                        {computedMetrics.openNdfFcy.toLocaleString('pt-BR')}{' '}
                        {computedMetrics.ndfCurrency} (≈ {brl(computedMetrics.openNdfBrl)})
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-4 font-mono">
                      <div>
                        <small className="text-[#8B949E]">Spot de referência</small>
                        <p className="text-base">{computedMetrics.spotPtax.toFixed(4)}</p>
                      </div>
                      <div>
                        <small className="text-[#8B949E]">Termo ilustrativo</small>
                        <p className="text-[#C4A982] text-xl">
                          {computedMetrics.forwardNdfRate.toFixed(4)}
                        </p>
                      </div>
                      <div>
                        <small className="text-[#8B949E]">Pontos a termo</small>
                        <p className="text-base">
                          {computedMetrics.forwardPoints >= 0 ? '+' : ''}
                          {computedMetrics.forwardPoints.toFixed(4)}
                        </p>
                      </div>
                      <div>
                        <small className="text-[#8B949E]">Custo de carrego (BRL)</small>
                        <p className="text-[#C4A982] text-base">
                          {signedBrl(computedMetrics.carryCostBrl)}
                        </p>
                      </div>
                    </div>

                    <p className="text-xs text-[#8B949E]">
                      F = spot × (1 + doméstica)^(63/252) ÷ (1 + externa × 90/360). Taxa externa não equivale automaticamente ao cupom cambial brasileiro.
                    </p>
                  </div>
                )}
                <Quant
                  report={report}
                  currency={currencyFilter}
                  mode="volatility"
                  onSelectCurrency={(c) => setCurrencyFilter(c)}
                />
              </div>
            )}

            {/* ABA 4: FORNECEDORES (CROSS-FILTER) & PEDIDOS (BUSCA, STATUS, ORDENAÇÃO & RAIO-X) */}
            {activeTab === 'suppliers_orders' && (
              <div className="space-y-6">
                <div className="bg-[#161A22] border border-[#262B36] rounded-[8px] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div>
                      <h2 className="text-sm font-semibold text-[#FFFFFF]">
                        Desempenho dos Fornecedores (Clique em um Fornecedor para Cross-Filtering dos Pedidos)
                      </h2>
                      <p className="text-xs text-[#8B949E]">
                        Wilson 95% entre entregues · tendência acumulada dos últimos 6 cortes · pendentes excluídos da pontualidade
                      </p>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs font-mono">
                      <thead>
                        <tr className="border-b border-[#262B36] text-[#8B949E] text-[11px]">
                          <th className="py-2.5 px-2.5 font-sans">Fornecedor</th>
                          <th className="py-2.5 px-2.5 text-center">Entregues</th>
                          <th className="py-2.5 px-2.5">Pontualidade</th>
                          <th className="py-2.5 px-2.5 text-right">Atraso médio</th>
                          <th className="py-2.5 px-2.5 text-center">Pendentes vencidos</th>
                          <th className="py-2.5 px-2.5 w-60">Wilson 95%</th>
                          <th className="py-2.5 px-2.5 text-center">Tendência 6m</th>
                          <th className="py-2.5 px-2.5 text-right">Valor Exposto</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#262B36]/60">
                        {filteredSuppliers.map((s) => {
                          const isSelected = crossFilteredSupplier === s.name;
                          return (
                            <tr
                              key={s.id}
                              role="button"
                              tabIndex={0}
                              aria-pressed={isSelected}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setCrossFilteredSupplier(isSelected ? 'ALL' : s.name);
                                }
                              }}
                              onClick={() => setCrossFilteredSupplier(isSelected ? 'ALL' : s.name)}
                              className={`cursor-pointer transition ${
                                isSelected ? 'bg-[#1E232D]' : 'hover:bg-[#1E232D]/50'
                              }`}
                            >
                              <td className="py-2.5 px-2.5 font-sans">
                                <span className="font-semibold text-[#FFFFFF]">{s.name}</span>{' '}
                                <span className="text-[11px] text-[#8B949E]">({s.currency})</span>
                                <small className="block text-[#8B949E] mt-1">{s.country}</small>
                              </td>
                              <td className="py-2.5 px-2.5 text-center text-[#A0A8B6]">
                                {s.delivered}/{s.totalOrders}
                              </td>
                              <td className="py-2.5 px-2.5 font-bold text-[#FFFFFF]">
                                {s.delivered
                                  ? `${s.onTimePct.toFixed(1).replace('.', ',')}%`
                                  : 'Sem desfecho'}
                              </td>
                              <td className="py-2.5 px-2.5 text-right text-[#A0A8B6]">
                                {s.delivered ? `${s.avgDelayDays.toFixed(1).replace('.', ',')} d` : '—'}
                              </td>
                              <td
                                className={`py-2.5 px-2.5 text-center font-semibold ${
                                  s.overduePending > 0 ? 'text-[#C4A982]' : 'text-[#8B949E]'
                                }`}
                              >
                                {s.overduePending}
                              </td>
                              <td className="py-2.5 px-2.5">
                                <div className="w-full h-2 bg-[#0D0F12] border border-[#262B36] rounded-[3px] relative overflow-hidden">
                                  <div
                                    className="absolute top-0 bottom-0 bg-[#5B759B]/45 animate-wilson-bar"
                                    style={{
                                      left: `${s.wilsonLower}%`,
                                      width: `${s.wilsonUpper - s.wilsonLower}%`,
                                    }}
                                  />
                                  <div
                                    className="absolute top-0 bottom-0 w-1 bg-[#C4A982]"
                                    style={{ left: `${s.onTimePct}%` }}
                                  />
                                </div>
                              </td>
                              <td className="py-2.5 px-2.5 text-center">
                                <svg width="64" height="18" className="inline-block" aria-hidden="true">
                                  {s.sparkline.length === 1 ? (
                                    <circle
                                      cx={6}
                                      cy={16 - (s.sparkline[0] / 100) * 14}
                                      r={2.5}
                                      fill={s.onTimePct < 40 ? '#C4A982' : '#5B759B'}
                                    />
                                  ) : (
                                    <polyline
                                      fill="none"
                                      stroke={s.onTimePct < 40 ? '#C4A982' : '#5B759B'}
                                      strokeWidth="1.8"
                                      points={s.sparkline
                                        .map((v, idx) => `${idx * 11},${16 - (v / 100) * 14}`)
                                        .join(' ')}
                                    />
                                  )}
                                </svg>
                              </td>
                              <td className="py-2.5 px-2.5 text-right font-bold text-[#C4A982]">
                                {brl(s.exposedBrl)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Tabela de Pedidos com Busca, Filtro de Status, Ordenação e Gaveta Slide-Over */}
                <div className="bg-[#161A22] border border-[#262B36] rounded-[8px] p-5 space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[#FFFFFF] mb-1">
                      Pedidos e Pagamentos (Clique em qualquer linha para abrir a Gaveta Lateral de Raio-X do Pedido)
                    </h3>
                    <p className="text-xs text-[#8B949E]">
                      Inspecione o câmbio sintético de base e de faturamento e a decomposição Shapley individual
                    </p>
                  </div>

                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="relative flex-1 max-w-sm">
                      <Search className="w-3.5 h-3.5 text-[#8B949E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        aria-label="Buscar pedido por PO, SKU ou fornecedor"
                        value={orderSearch}
                        onChange={(e) => setOrderSearch(e.target.value)}
                        placeholder="Buscar por PO, SKU ou fornecedor..."
                        className="w-full bg-[#12151B] border border-[#343B4A] rounded-[6px] pl-8 pr-3 py-1.5 text-xs font-mono text-[#FFFFFF] placeholder:text-[#8B949E]"
                      />
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {(Object.keys(STATUS_LABELS) as OrderStatusFilter[]).map((st) => {
                        const active = orderStatusFilter === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setOrderStatusFilter(st)}
                            className={`px-2.5 py-1 rounded-[6px] text-[11px] font-mono border cursor-pointer transition ${
                              active
                                ? 'bg-[#1E232D] border-[#C4A982] text-[#C4A982]'
                                : 'bg-[#12151B] border-[#262B36] text-[#8B949E] hover:text-[#FFFFFF]'
                            }`}
                          >
                            {STATUS_LABELS[st]} ({orderStatusCounts[st]})
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs font-mono">
                      <thead>
                        <tr className="border-b border-[#262B36] text-[#8B949E]">
                          {(
                            [
                              { key: 'poId', label: 'PO ID', align: 'left' },
                              { key: null, label: 'Fornecedor', align: 'left' },
                              { key: 'orderDate', label: 'Data Pedido', align: 'left' },
                              { key: 'budgetBrl', label: 'Orçado', align: 'right' },
                              { key: 'billedBrl', label: 'Faturado', align: 'right' },
                              { key: 'shapleyFxBrl', label: 'Shapley FX', align: 'right' },
                              { key: 'delayDays', label: 'Atraso', align: 'right' },
                              { key: null, label: 'Status', align: 'left' },
                              { key: null, label: 'Ação', align: 'left' },
                            ] as Array<{
                              key: OrderSortKey | null;
                              label: string;
                              align: 'left' | 'right';
                            }>
                          ).map((col) => {
                            const isSorted = col.key !== null && orderSort.key === col.key;
                            const ariaSort = col.key
                              ? isSorted
                                ? orderSort.dir === 'asc'
                                  ? 'ascending'
                                  : 'descending'
                                : 'none'
                              : undefined;
                            return (
                              <th
                                key={col.label}
                                aria-sort={ariaSort}
                                className={`py-2.5 px-2.5 ${
                                  col.align === 'right' ? 'text-right' : 'text-left'
                                }`}
                              >
                                {col.key ? (
                                  <button
                                    type="button"
                                    onClick={() => toggleSort(col.key!)}
                                    className={`inline-flex items-center gap-1 cursor-pointer hover:text-[#FFFFFF] ${
                                      isSorted ? 'text-[#C4A982]' : ''
                                    }`}
                                  >
                                    <span>{col.label}</span>
                                    <ArrowUpDown className="w-3 h-3" />
                                  </button>
                                ) : (
                                  col.label
                                )}
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#262B36]/60">
                        {visibleOrders.slice(0, orderLimit).map((po) => (
                          <tr
                            key={po.poId}
                            role="button"
                            tabIndex={0}
                            aria-pressed={drawerOrder?.poId === po.poId}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                openDrawer(po);
                              }
                            }}
                            onClick={() => openDrawer(po)}
                            className="hover:bg-[#1E232D] cursor-pointer transition"
                          >
                            <td className="py-2.5 px-2.5 font-bold text-[#FFFFFF]">
                              {po.poId}
                              <small className="block text-[10px] font-normal text-[#8B949E]">
                                {po.sku}
                              </small>
                            </td>
                            <td className="py-2.5 px-2.5 font-sans text-[#A0A8B6]">
                              {po.supplier}
                            </td>
                            <td className="py-2.5 px-2.5 text-[#8B949E]">{po.orderDate}</td>
                            <td className="py-2.5 px-2.5 text-right text-[#8B949E]">
                              {brl(po.budgetBrl)}
                            </td>
                            <td className="py-2.5 px-2.5 text-right text-[#FFFFFF] font-bold">
                              {brl(po.billedBrl)}
                            </td>
                            <td className="py-2.5 px-2.5 text-right text-[#C4A982]">
                              {signedBrl(po.shapleyFxBrl)}
                            </td>
                            <td className="py-2.5 px-2.5 text-right text-[#A0A8B6]">
                              {po.delayDays} d
                            </td>
                            <td className="py-2.5 px-2.5">
                              <StatusBadge status={po.status} compact />
                            </td>
                            <td className="py-2.5 px-2.5 text-[#5B759B] underline">
                              Abrir Raio-X →
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {visibleOrders.length === 0 && (
                      <p className="py-6 text-xs text-[#8B949E]">
                        Nenhum pedido corresponde à busca ou filtro de status selecionado.
                      </p>
                    )}
                    <div className="flex gap-4 items-center text-xs mt-4 text-[#8B949E]">
                      {Math.min(orderLimit, visibleOrders.length)} de {visibleOrders.length} pedidos
                      {orderLimit < visibleOrders.length && (
                        <button
                          type="button"
                          className="border border-[#343B4A] px-3 py-2 rounded text-[#C4A982] cursor-pointer"
                          onClick={() => setOrderLimit((n) => n + 30)}
                        >
                          Carregar mais 30
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ABA 5: PAÍSES & MOEDAS */}
            {activeTab === 'global' && (
              <GlobalExposure
                data={dataset}
                month={timelineIdx}
                scope={scope}
                onCountry={setCountryFilter}
                onCurrency={setCurrencyFilter}
                onPair={(country, currency) => {
                  setCountryFilter(country);
                  setCurrencyFilter(currency);
                }}
              />
            )}

            {/* ABA 6: PIPELINE & RASTREABILIDADE */}
            {activeTab === 'sql_java_parity' && (
              <Pipeline data={dataset} residual={currentSlice.residual} />
            )}
            </ErrorBoundary>

            <p className="text-[11px] text-[#8B949E]">
              {dataset.disclosure} Corte {dataset.asOf}. Relatório BCB: {report.asOf}. Resultados materializados, sem promessa de tempo real.{' '}
              {currentSlice.cumOrders === 0
                ? 'Nenhum pedido corresponde aos filtros. Ausência de dados não significa ausência de risco.'
                : ''}
            </p>
          </main>
        </div>
      </div>

      {/* GAVETA LATERAL (SLIDE-OVER DRAWER) DE RAIO-X DO PEDIDO */}
      {drawerOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Raio-X do pedido"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDrawer();
          }}
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-40 flex justify-end"
        >
          <div className="w-full max-w-md bg-[#12151B] border-l border-[#262B36] h-full p-6 flex flex-col justify-between animate-panel overflow-y-auto">
            <div className="space-y-5">
              <div className="flex items-center justify-between pb-4 border-b border-[#262B36]">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-[#C4A982]">
                    RAIO-X DE AUDITORIA DO PEDIDO
                  </span>
                  <h3 className="text-lg font-bold font-mono text-[#FFFFFF] mt-0.5">
                    {drawerOrder.poId}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={closeDrawer}
                  className="p-1.5 rounded bg-[#161A22] hover:bg-[#1E232D] text-[#8B949E] hover:text-[#FFFFFF] cursor-pointer"
                  aria-label="Fechar detalhamento"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 font-mono text-xs">
                <div className="p-3.5 rounded-[6px] bg-[#161A22] border border-[#262B36] space-y-2">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8B949E]">Fornecedor:</span>
                    <span className="text-[#FFFFFF] font-bold text-right">
                      {drawerOrder.supplier} ({drawerOrder.currency})
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8B949E]">País de origem:</span>
                    <span>{drawerOrder.country}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8B949E]">SKU / Categoria:</span>
                    <span className="text-[#FFFFFF]">
                      {drawerOrder.sku} · {drawerOrder.category}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8B949E]">Quantidade (Orç. → Real.):</span>
                    <span className="text-[#FFFFFF]">
                      {drawerOrder.budgetQty.toLocaleString('pt-BR')} →{' '}
                      {drawerOrder.actualQty.toLocaleString('pt-BR')}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8B949E]">Preço Unitário ({drawerOrder.currency}):</span>
                    <span className="text-[#FFFFFF]">
                      {drawerOrder.budgetPrice.toFixed(2)} → {drawerOrder.actualPrice.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8B949E]">Data do Pedido:</span>
                    <span className="text-[#FFFFFF]">{drawerOrder.orderDate}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8B949E]">Promessa de Entrega:</span>
                    <span className="text-[#FFFFFF]">{drawerOrder.promisedDate}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8B949E]">Entrega Observada:</span>
                    <span className="text-[#FFFFFF]">
                      {drawerOrder.deliveryDate ?? 'Pendente no corte'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8B949E]">Vencimento:</span>
                    <span className="text-[#FFFFFF]">{drawerOrder.dueDate}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8B949E]">Pagamento Observado:</span>
                    <span className="text-[#FFFFFF]">
                      {drawerOrder.paidDate ?? 'Em aberto no corte'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8B949E]">Câmbio simulado base vs. faturado:</span>
                    <span className="text-[#C4A982]">
                      R$ {drawerOrder.ptaxOrderDate.toFixed(4)} → R${' '}
                      {drawerOrder.ptaxInvoiceDate.toFixed(4)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8B949E]">Atraso Físico:</span>
                    <span className="text-[#FFFFFF]">
                      {drawerOrder.delayDays} dias ({drawerOrder.status})
                    </span>
                  </div>
                </div>

                <div className="p-3.5 rounded-[6px] bg-[#161A22] border border-[#262B36] space-y-2">
                  <div className="text-[11px] text-[#8B949E] uppercase">
                    Decomposição Shapley Individual da Nota
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8B949E]">Orçamento Base:</span>
                    <span className="text-[#FFFFFF]">{brl(drawerOrder.budgetBrl)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8B949E]">Efeito Câmbio (FX):</span>
                    <span className="text-[#C4A982]">{signedBrl(drawerOrder.shapleyFxBrl)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8B949E]">Efeito Preço:</span>
                    <span className="text-[#A0A8B6]">{signedBrl(drawerOrder.shapleyPriceBrl)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8B949E]">Efeito Volume:</span>
                    <span className="text-[#5B759B]">{signedBrl(drawerOrder.shapleyVolBrl)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8B949E]">Efeito Composição:</span>
                    <span className="text-[#8B949E]">{signedBrl(drawerOrder.shapleyMixBrl)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8B949E]">Arredondamento:</span>
                    <span className="text-[#8B949E]">{signedBrl(drawerOrder.rounding)}</span>
                  </div>
                  <div className="pt-2 border-t border-[#262B36] flex justify-between font-bold">
                    <span className="text-[#FFFFFF]">Total Faturado:</span>
                    <span className="text-[#FFFFFF]">{brl(drawerOrder.billedBrl)}</span>
                  </div>
                </div>

                <div className="p-3 rounded-[6px] bg-[#0D0F12] border border-[#262B36] text-[11px] text-[#8B949E]">
                  SHA-256 da base: <span className="text-[#FFFFFF] break-all">{drawerOrder.sha256}</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={closeDrawer}
              className="w-full py-2 mt-4 rounded-[6px] bg-[#5B759B] hover:bg-[#6B85AB] text-[#FFFFFF] text-xs font-mono font-semibold cursor-pointer"
            >
              Fechar Raio-X
            </button>
          </div>
        </div>
      )}

      {/* COMMAND PALETTE MODAL (CTRL+K) */}
      {isCommandOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Comando Rápido"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeCommandPalette();
          }}
          className="fixed inset-0 bg-black/70 backdrop-blur-xs z-50 flex items-start justify-center pt-20 px-4"
        >
          <div className="w-full max-w-lg bg-[#12151B] border border-[#343B4A] rounded-[8px] shadow-2xl overflow-hidden animate-panel">
            <div className="p-3 border-b border-[#262B36] flex items-center gap-2">
              <Search className="w-4 h-4 text-[#C4A982]" />
              <input
                type="text"
                autoFocus
                aria-label="Buscar comando ou filtro"
                value={commandQuery}
                onChange={(e) => setCommandQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (!commandActions.length) return;
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setCommandSelectedIdx((i) => (i + 1) % commandActions.length);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setCommandSelectedIdx(
                      (i) => (i - 1 + commandActions.length) % commandActions.length
                    );
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    const chosen = commandActions[commandSelectedIdx];
                    if (chosen) {
                      chosen.run();
                      setIsCommandOpen(false);
                      setCommandQuery('');
                      restoreFocus();
                    }
                  }
                }}
                placeholder="Digite um comando, fornecedor, moeda ou país..."
                className="w-full bg-transparent text-xs font-mono text-[#FFFFFF] focus:outline-none"
              />
              <button
                type="button"
                onClick={closeCommandPalette}
                className="text-xs font-mono text-[#8B949E] hover:text-[#FFFFFF] px-1.5 cursor-pointer"
              >
                ESC
              </button>
            </div>
            <div
              role="listbox"
              aria-label="Comandos disponíveis"
              className="max-h-64 overflow-y-auto divide-y divide-[#262B36]/50"
            >
              {commandActions.length === 0 ? (
                <p className="px-4 py-6 text-xs font-mono text-[#8B949E]">
                  Nenhum comando ou filtro encontrado para &ldquo;{commandQuery.trim()}&rdquo;.
                </p>
              ) : (
                commandActions.map((act, i) => {
                  const selected = i === commandSelectedIdx;
                  return (
                    <button
                      key={act.label}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        act.run();
                        setIsCommandOpen(false);
                        setCommandQuery('');
                        restoreFocus();
                      }}
                      className={`w-full text-left px-4 py-3 text-xs font-mono flex items-center justify-between cursor-pointer ${
                        selected
                          ? 'bg-[#1E232D] text-[#FFFFFF]'
                          : 'text-[#A0A8B6] hover:bg-[#1E232D] hover:text-[#FFFFFF]'
                      }`}
                    >
                      <span>{act.label}</span>
                      <ChevronRight className="w-3.5 h-3.5 text-[#C4A982]" />
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
