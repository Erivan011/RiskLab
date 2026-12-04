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
import {
  CommandPalette,
  ErrorBoundary,
  KpiCard,
  OrderDrawer,
  ToastProvider,
  toast,
} from './components';
import { AppShell } from './components/layout/AppShell';
import {
  useCommandPalette,
  useFilters,
  useFocusRestore,
  useOrders,
  useTimeline,
} from './hooks';
import { OverviewView } from './views/OverviewView';
import { NdfCarryView } from './views/NdfCarryView';
import { SuppliersOrdersView } from './views/SuppliersOrdersView';
import type {
  AppProps,
  Command as TerminalCommand,
  ComputedMetrics,
  MonthlyChartPoint,
  MonthlySlice,
  OrderSortKey,
  OrderSortState,
  OrderStatusFilter,
  PurchaseOrderDetail,
  QuantReport,
  SupplierEntry,
  TerminalTab,
  WaterfallStep,
} from './types';
import { formatCompactBrl, percentSigned } from './utils/format';
import { filterAndSortOrders } from './hooks/useOrders';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  TrendingUp,
  Zap,
} from 'lucide-react';

export { formatCompactBrl, filterAndSortOrders };
export type {
  TerminalTab,
  OrderStatusFilter,
  OrderSortKey,
  OrderSortState,
  PurchaseOrderDetail,
  AppProps,
};

const ALL_CURRENCIES = [...new Set(dataset.rows.map((r) => r.currency))].sort();
const ALL_COUNTRIES = [...new Set(dataset.rows.map((r) => r.country))].sort();
const ALL_CATEGORIES = [...new Set(dataset.rows.map((r) => r.category))];

export default function App({
  initialTab = 'overview',
  initialTimelineIdx = 10,
  initialHedgeRatioPct = 0,
  initialCurrencyFilter = 'ALL',
  initialCommandOpen = false,
  initialCommandQuery = '',
  initialOrderPoId = null,
}: AppProps = {}) {
  const safeInitialTimeline = Math.min(10, Math.max(1, initialTimelineIdx));
  const [activeTab, setActiveTab] = useState<TerminalTab>(initialTab);

  // Hooks: Timeline, Cross-Filters, Drawer Focus
  const {
    timelineIdx,
    isPlayingTimeline,
    scrubTo,
    startReplay,
    toggleReplay,
  } = useTimeline(safeInitialTimeline);

  const [ndfNotionalOverride, setNdfNotionalOverride] = useState<number | null>(null);
  const [hedgeRatioPct, setHedgeRatioPct] = useState<number>(initialHedgeRatioPct);
  const [cdiRatePct, setCdiRatePct] = useState<number>(11.25);
  const [sofrCupomPct, setSofrCupomPct] = useState<number>(4.85);

  const {
    currencyFilter,
    countryFilter,
    categoryFilter,
    crossFilteredSupplier,
    setCurrencyFilter,
    setCountryFilter,
    setCategoryFilter,
    setCrossFilteredSupplier,
    setPair,
    resetFilters,
    scope,
    activeFilterCount,
  } = useFilters(timelineIdx, undefined, initialCurrencyFilter);

  const { saveFocus: saveDrawerFocus, restoreFocus: restoreDrawerFocus } = useFocusRestore();

  const [drawerOrder, setDrawerOrder] = useState<PurchaseOrderDetail | null>(() => {
    if (!initialOrderPoId) return null;
    const list = orders(dataset, safeInitialTimeline, {}) as PurchaseOrderDetail[];
    return list.find((o) => o.poId === initialOrderPoId) ?? null;
  });

  const openDrawer = useCallback(
    (po: PurchaseOrderDetail) => {
      saveDrawerFocus();
      setDrawerOrder(po);
    },
    [saveDrawerFocus]
  );

  const closeDrawer = useCallback(() => {
    setDrawerOrder(null);
    restoreDrawerFocus();
  }, [restoreDrawerFocus]);

  const {
    isOpen: isCommandOpen,
    query: commandQuery,
    selectedIdx: commandSelectedIdx,
    setQuery: setCommandQuery,
    setSelectedIdx: setCommandSelectedIdx,
    open: openCommandPalette,
    close: closeCommandPalette,
  } = useCommandPalette({
    initialOpen: initialCommandOpen,
    initialQuery: initialCommandQuery,
    onEscapeFallback: () => {
      if (drawerOrder) closeDrawer();
    },
  });

  useEffect(() => {
    setNdfNotionalOverride(null);
  }, [scope, timelineIdx]);

  // 10 monthly cuts memoized by [scope]
  const allMonthlySlices = useMemo(
    () => Array.from({ length: 10 }, (_, i) => slice(dataset, i + 1, scope) as MonthlySlice),
    [scope]
  );
  const currentSlice = allMonthlySlices[timelineIdx - 1] ?? allMonthlySlices[9];

  const filteredSuppliers = useMemo(
    () => suppliers(dataset, timelineIdx, scope) as SupplierEntry[],
    [timelineIdx, scope]
  );
  const filteredOrders = useMemo(
    () => orders(dataset, timelineIdx, scope) as PurchaseOrderDetail[],
    [timelineIdx, scope]
  );

  const {
    orderSearch,
    orderStatusFilter,
    orderSort,
    orderLimit,
    visibleOrders,
    orderStatusCounts,
    setOrderSearch,
    setOrderStatusFilter,
    toggleSort,
    loadMore,
  } = useOrders(filteredOrders, [timelineIdx, scope]);

  const monthlyChartSeries = useMemo<MonthlyChartPoint[]>(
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

  const computedMetrics = useMemo<ComputedMetrics>(() => {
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

    // Covered Interest Parity B3 (63 DU / 90 DC)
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
    }) as WaterfallStep[];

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

  const resetAllFilters = useCallback(() => {
    setHedgeRatioPct(0);
    resetFilters();
    setNdfNotionalOverride(null);
    scrubTo(10);
    toast('Filtros e simulações restaurados', 'info');
  }, [resetFilters, scrubTo]);

  const allCommands = useMemo<TerminalCommand[]>(() => {
    const staticCommands: TerminalCommand[] = [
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
        },
      },
      {
        label: 'Disparar Replay Temporal (Jan/2026 -> Out/2026)',
        keywords: 'replay animacao mensal timeline',
        run: () => {
          startReplay();
          setActiveTab('overview');
        },
      },
      {
        label: 'Limpar todos os filtros e simulações',
        keywords: 'reset limpar filtros',
        run: resetAllFilters,
      },
    ];

    const supplierCommands: TerminalCommand[] = (
      dataset.suppliers as Array<string | { supplier: string }>
    ).map((entry) => {
      const sup = typeof entry === 'string' ? entry : entry.supplier;
      return {
        label: `Investigar fornecedor: ${sup}`,
        keywords: `fornecedor supplier ${sup}`,
        run: () => {
          setCrossFilteredSupplier(sup);
          setActiveTab('suppliers_orders');
        },
      };
    });

    const currencyCommands: TerminalCommand[] = (dataset.currencies as string[]).map((cur) => ({
      label: `Filtrar moeda: ${cur}`,
      keywords: `moeda currency fx ${cur}`,
      run: () => setCurrencyFilter(cur),
    }));

    const countryCommands: TerminalCommand[] = (dataset.countries as string[]).map((cty) => ({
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
  }, [startReplay, resetAllFilters, setCrossFilteredSupplier, setCurrencyFilter, setCountryFilter]);

  const commandActions = useMemo(
    () => commandMatches(allCommands, commandQuery) as TerminalCommand[],
    [allCommands, commandQuery]
  );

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

  const openPayablesTotal = currentSlice.agePayables.reduce((acc, b) => acc + b.value, 0);
  const budgetRatioPct = currentSlice.cumBudget
    ? Math.round((computedMetrics.adjBilled / currentSlice.cumBudget) * 100)
    : 0;
  const overdueRatioPct = openPayablesTotal
    ? Math.round((computedMetrics.adjOverdue / openPayablesTotal) * 100)
    : 0;
  const fxShareOfVariancePct = computedMetrics.adjVariance
    ? Math.round((computedMetrics.adjFx / computedMetrics.adjVariance) * 100)
    : 0;

  const slaBadge =
    currentSlice.deliveredCount === 0
      ? { text: 'Sem desfecho', tone: 'info' as const }
      : computedMetrics.adjOnTime >= 85
      ? { text: 'SLA ≥ 85%', tone: 'low' as const }
      : computedMetrics.adjOnTime >= 70
      ? { text: 'Atenção 70–84%', tone: 'med' as const }
      : { text: 'Crítico < 70%', tone: 'high' as const };

  return (
    <>
      <ToastProvider />

      <AppShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        timelineIdx={timelineIdx}
        currentSliceLabel={currentSlice.label}
        isPlayingTimeline={isPlayingTimeline}
        onToggleReplay={toggleReplay}
        onScrubTimeline={scrubTo}
        hedgeRatioPct={hedgeRatioPct}
        onHedgeRatioChange={setHedgeRatioPct}
        fxSaved={computedMetrics.fxSaved}
        currencyFilter={currencyFilter}
        onCurrencyChange={setCurrencyFilter}
        countryFilter={countryFilter}
        onCountryChange={setCountryFilter}
        categoryFilter={categoryFilter}
        onCategoryChange={setCategoryFilter}
        crossFilteredSupplier={crossFilteredSupplier}
        onClearSupplier={() => setCrossFilteredSupplier('ALL')}
        activeFilterCount={activeFilterCount}
        onResetAllFilters={resetAllFilters}
        currencies={ALL_CURRENCIES}
        countries={ALL_COUNTRIES}
        categories={ALL_CATEGORIES}
        filteredOrdersCount={filteredOrders.length}
        onExportCsv={handleExportCsv}
        onOpenCommandPalette={openCommandPalette}
        datasetMeta={{
          rows: dataset.run.rows,
          countriesCount: dataset.countries.length,
          currenciesCount: dataset.currencies.length,
          asOf: dataset.asOf,
          sha256: dataset.run.sha256,
        }}
        reportAsOf={report.asOf}
      >
        {/* 4 Executive Hero KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <KpiCard
            label="Compras faturadas"
            tone={budgetRatioPct > 110 ? 'danger' : budgetRatioPct > 100 ? 'amber' : 'blue'}
            icon={<DollarSign className="w-3.5 h-3.5 text-[#5B8DEF]" aria-hidden="true" />}
            badge={currentSlice.cumBudget ? `${budgetRatioPct}% orç.` : undefined}
            badgeTone={budgetRatioPct > 110 ? 'high' : budgetRatioPct > 100 ? 'med' : 'info'}
            value={
              currentSlice.cumOrders ? (
                <AnimatedNumber value={computedMetrics.adjBilled} format={brl} />
              ) : (
                'Sem dados'
              )
            }
            benchmarkLeft={`Orçamento: ${brl(currentSlice.cumBudget)}`}
            benchmarkRight={`${currentSlice.cumOrders} POs`}
            progressPct={budgetRatioPct}
            progressTone={budgetRatioPct > 110 ? 'danger' : budgetRatioPct > 100 ? 'amber' : 'blue'}
          />

          <KpiCard
            label="Desvio contra orçamento"
            tone="gold"
            icon={<TrendingUp className="w-3.5 h-3.5 text-[#D4B483]" aria-hidden="true" />}
            badge={
              hedgeRatioPct > 0
                ? Math.abs(computedMetrics.fxSaved) < 0.005
                  ? `${brl(0)} mitig.`
                  : `${signedBrl(-computedMetrics.fxSaved)} mitig.`
                : percentSigned(computedMetrics.adjVariancePct, 1)
            }
            badgeTone={
              hedgeRatioPct > 0
                ? 'gold'
                : computedMetrics.adjVariance <= 0
                ? 'low'
                : 'med'
            }
            value={
              currentSlice.cumOrders ? (
                <AnimatedNumber value={computedMetrics.adjVariance} format={signedBrl} />
              ) : (
                'Sem dados'
              )
            }
            secondaryValue={
              hedgeRatioPct > 0
                ? `(${percentSigned(computedMetrics.adjVariancePct, 1)})`
                : undefined
            }
            benchmarkLeft={`Shapley Câmbio: ${signedBrl(computedMetrics.adjFx)}`}
            benchmarkRight={`${fxShareOfVariancePct}% FX`}
            progressPct={
              computedMetrics.adjVariance
                ? Math.round(
                    (Math.abs(computedMetrics.adjFx) / Math.abs(computedMetrics.adjVariance)) * 100
                  )
                : 0
            }
            progressTone="gold"
          />

          <KpiCard
            label="Entrega pontual (Wilson 95%)"
            tone="emerald"
            icon={<CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />}
            badge={slaBadge.text}
            badgeTone={slaBadge.tone}
            value={
              currentSlice.deliveredCount ? (
                <AnimatedNumber
                  value={computedMetrics.adjOnTime}
                  format={(n) => `${n.toFixed(1).replace('.', ',')}%`}
                />
              ) : (
                'Sem desfecho'
              )
            }
            benchmarkLeft={`${currentSlice.onTimeCount} pontuais / ${currentSlice.deliveredCount} entregues`}
            benchmarkRight={`${currentSlice.cumOrders} POs`}
            progressPct={computedMetrics.adjOnTime}
            progressTone={
              computedMetrics.adjOnTime >= 85
                ? 'emerald'
                : computedMetrics.adjOnTime >= 70
                ? 'amber'
                : 'danger'
            }
            thresholdTickPct={85}
          />

          <KpiCard
            label="Pagamentos vencidos em aberto"
            tone={overdueRatioPct > 25 ? 'danger' : 'amber'}
            icon={<AlertTriangle className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />}
            badge={`${overdueRatioPct}% venc.`}
            badgeTone={overdueRatioPct > 25 ? 'high' : 'med'}
            value={
              currentSlice.cumOrders ? (
                <AnimatedNumber value={computedMetrics.adjOverdue} format={brl} />
              ) : (
                'Sem dados'
              )
            }
            benchmarkLeft={`Em aberto total: ${brl(openPayablesTotal)}`}
            benchmarkRight="Saldo até corte"
            progressPct={overdueRatioPct}
            progressTone={overdueRatioPct > 25 ? 'danger' : 'amber'}
          />
        </div>

        {/* Executive What-If & Diagnostic Ribbon */}
        <div className="glass-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-[var(--rl-text-body)] min-w-0">
            <Zap className="w-3.5 h-3.5 text-[var(--rl-accent-gold)] shrink-0" aria-hidden="true" />
            <span className="font-mono tabular-nums text-[11px]">
              <strong className="text-[var(--rl-text-primary)]">Diagnóstico do recorte:</strong>{' '}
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
            <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--rl-text-muted)] mr-1">
              Hedge FX rápido:
            </span>
            {[0, 50, 80, 100].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => {
                  setHedgeRatioPct(pct);
                  toast(`Simulação Hedge FX ajustada para ${pct}%`, 'info');
                }}
                className={`px-2 py-1 rounded text-[11px] font-mono tabular-nums border cursor-pointer tab-transition focus-ring ${
                  hedgeRatioPct === pct
                    ? 'bg-[var(--rl-bg-elevated)] border-[var(--rl-accent-gold)] text-[var(--rl-accent-gold)] font-bold'
                    : 'bg-[var(--rl-bg-deep)] border-[var(--rl-border)] text-[var(--rl-text-subtle)] hover:text-[var(--rl-text-primary)]'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>

        <ErrorBoundary>
          {activeTab === 'overview' && (
            <OverviewView
              currentSlice={currentSlice}
              computedMetrics={computedMetrics}
              monthlyChartSeries={monthlyChartSeries}
              hedgeRatioPct={hedgeRatioPct}
              openPayablesTotal={openPayablesTotal}
              cutoffDate={cutoff(timelineIdx, dataset.asOf)}
              categoryFilter={categoryFilter}
              onSelectCategory={setCategoryFilter}
            />
          )}

          {activeTab === 'basel_backtest' && (
            <Quant
              report={report}
              currency={currencyFilter}
              mode="backtest"
              onSelectCurrency={setCurrencyFilter}
            />
          )}

          {activeTab === 'ndf_carry_garch' && (
            <NdfCarryView
              report={report as QuantReport}
              currencyFilter={currencyFilter}
              cdiRatePct={cdiRatePct}
              sofrCupomPct={sofrCupomPct}
              ndfNotionalOverride={ndfNotionalOverride}
              computedMetrics={computedMetrics}
              onCdiRateChange={setCdiRatePct}
              onSofrCupomChange={setSofrCupomPct}
              onNdfNotionalChange={setNdfNotionalOverride}
              onSelectCurrency={setCurrencyFilter}
            />
          )}

          {activeTab === 'suppliers_orders' && (
            <SuppliersOrdersView
              suppliers={filteredSuppliers}
              crossFilteredSupplier={crossFilteredSupplier}
              onToggleSupplier={setCrossFilteredSupplier}
              orderSearch={orderSearch}
              onOrderSearchChange={setOrderSearch}
              orderStatusFilter={orderStatusFilter}
              onOrderStatusChange={setOrderStatusFilter}
              orderStatusCounts={orderStatusCounts}
              orderSort={orderSort}
              onToggleSort={toggleSort}
              visibleOrders={visibleOrders}
              orderLimit={orderLimit}
              onLoadMore={loadMore}
              drawerOrderPoId={drawerOrder?.poId ?? null}
              onOpenDrawer={openDrawer}
              cutoffDate={cutoff(timelineIdx, dataset.asOf)}
            />
          )}

          {activeTab === 'global' && (
            <GlobalExposure
              data={dataset}
              month={timelineIdx}
              scope={scope}
              onCountry={setCountryFilter}
              onCurrency={setCurrencyFilter}
              onPair={setPair}
            />
          )}

          {activeTab === 'sql_java_parity' && (
            <Pipeline data={dataset} residual={currentSlice.residual} />
          )}
        </ErrorBoundary>

        <p className="text-[11px] text-[var(--rl-text-muted)]">
          {dataset.disclosure} Corte {dataset.asOf}. Relatório BCB: {report.asOf}. Resultados materializados, sem promessa de tempo real.{' '}
          {currentSlice.cumOrders === 0
            ? 'Nenhum pedido corresponde aos filtros. Ausência de dados não significa ausência de risco.'
            : ''}
        </p>
      </AppShell>

      <OrderDrawer
        order={drawerOrder}
        onClose={closeDrawer}
        cutoffDate={cutoff(timelineIdx, dataset.asOf)}
      />

      <CommandPalette
        isOpen={isCommandOpen}
        query={commandQuery}
        selectedIdx={commandSelectedIdx}
        actions={commandActions}
        onQueryChange={setCommandQuery}
        onSelectIdx={setCommandSelectedIdx}
        onClose={() => closeCommandPalette(false)}
        onExecute={(cmd) => {
          cmd.run();
          closeCommandPalette(true);
        }}
      />
    </>
  );
}
