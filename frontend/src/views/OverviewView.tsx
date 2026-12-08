import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ComputedMetrics, MonthlyChartPoint, MonthlySlice } from '../types';
import { brl, signedBrl } from '../data.mjs';
import { formatCompactBrl, percentSigned } from '../utils/format';
import { DeltaChip } from '../components/DeltaChip';

interface OverviewViewProps {
  currentSlice: MonthlySlice;
  computedMetrics: ComputedMetrics;
  monthlyChartSeries: MonthlyChartPoint[];
  hedgeRatioPct: number;
  openPayablesTotal: number;
  cutoffDate: string;
  categoryFilter: string;
  onSelectCategory: (cat: string) => void;
}

const AGING_COLORS = ['#5B8DEF', '#F59E0B', '#FBBF24', '#F87171'];

export function OverviewView({
  currentSlice,
  computedMetrics,
  monthlyChartSeries,
  hedgeRatioPct,
  openPayablesTotal,
  cutoffDate,
  categoryFilter,
  onSelectCategory,
}: OverviewViewProps) {
  const factors = [
    {
      label: 'Fator Câmbio (FX)',
      val: computedMetrics.adjFx,
      note:
        hedgeRatioPct > 0
          ? `Impacto PTAX · hedge ${hedgeRatioPct}% aplicado`
          : 'Impacto PTAX',
    },
    {
      label: 'Fator Volume',
      val: currentSlice.volEffect,
      note: 'Qtd real vs. orçada',
    },
    {
      label: 'Fator Preço',
      val: currentSlice.priceEffect,
      note: 'Tarifa unitária',
    },
    {
      label: 'Composição & Arred.',
      val: currentSlice.mixEffect,
      note: `Mix (${signedBrl(currentSlice.pureMixEffect)}) + resíduo (${signedBrl(
        currentSlice.roundingBrl
      )})`,
    },
  ];

  const maxAbsFactor = Math.max(
    1,
    ...factors.map((f) => Math.abs(f.val))
  );

  const maxCategoryAmount = Math.max(
    1,
    ...currentSlice.categories.map((c) => Math.max(c.actualBrl, c.budgetBrl))
  );

  const residualClean = Math.abs(currentSlice.residual) < 0.01;

  return (
    <div className="space-y-6">
      {/* Row 1: Shapley 4-Factor Attribution Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {factors.map((item) => {
          const sharePct = computedMetrics.adjVariance
            ? Math.round((item.val / computedMetrics.adjVariance) * 100)
            : 0;
          const relWidth = Math.min(
            100,
            Math.max(item.val === 0 ? 0 : 4, Math.round((Math.abs(item.val) / maxAbsFactor) * 100))
          );
          const barColor =
            Math.abs(item.val) < 0.005
              ? 'bg-[var(--rl-text-muted)]'
              : item.val > 0
              ? 'bg-[#D4B483]'
              : 'bg-emerald-400';

          return (
            <div
              key={item.label}
              className="glass-card hover-glow px-4 py-3.5 space-y-2.5 min-w-0"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--rl-text-body)] font-medium truncate">
                  {item.label}
                </span>
                <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-[var(--rl-bg-deepest)] border border-[var(--rl-border)] text-[var(--rl-text-subtle)] shrink-0">
                  {computedMetrics.adjVariance ? `${sharePct >= 0 ? '+' : ''}${sharePct}%` : '—'}
                </span>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <DeltaChip value={item.val} format={signedBrl} inline className="text-[15px]" />
                </div>
                <div className="w-full h-1 bg-[var(--rl-bg-deepest)] rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-500 ${barColor}`}
                    style={{ width: `${relWidth}%` }}
                  />
                </div>
                <span className="text-[10px] font-mono tabular-nums text-[var(--rl-text-muted)] truncate">
                  {item.note}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Row 2: Primary Charts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Shapley Waterfall Bridge */}
        <div className="xl:col-span-6 rl-panel p-5 min-w-0 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--rl-text-primary)]">
                Ponte de Decomposição Shapley (24 permutações · reconciliado)
              </h2>
              <p className="text-xs text-[var(--rl-text-subtle)] mt-0.5">
                24 permutações calculadas no recorte · volume × composição × preço × câmbio
              </p>
            </div>
            <span
              className={`px-2 py-0.5 rounded-[4px] border text-[10px] font-mono tabular-nums whitespace-nowrap ${
                residualClean
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
              }`}
            >
              Residual: {brl(currentSlice.residual)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono text-[var(--rl-text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-xs bg-[#5B8DEF]" aria-hidden="true" />
              Orçamento / Realizado
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-xs bg-[#D4B483]" aria-hidden="true" />
              Impacto + (alta)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-xs bg-[#34D399]" aria-hidden="true" />
              Impacto − (economia)
            </span>
          </div>

          <div className="relative h-60 sm:h-72 rl-chart-host">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={computedMetrics.waterfallBridge}
                margin={{ top: 10, right: 12, left: 4, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--rl-grid)" vertical={false} />
                <XAxis
                  dataKey="etapa"
                  stroke="#94A3B8"
                  fontSize={11}
                  tickLine={false}
                />
                <YAxis
                  stroke="#94A3B8"
                  fontSize={11}
                  tickLine={false}
                  width={60}
                  domain={[0, 'auto']}
                  tickFormatter={formatCompactBrl}
                />
                <ReferenceLine
                  y={currentSlice.cumBudget}
                  stroke="#64748B"
                  strokeDasharray="4 4"
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.06)' }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload.find((p) => p.dataKey === 'Delta')?.payload ?? payload[0]?.payload;
                    if (!row) return null;
                    const signed = Number(row.signed ?? 0);
                    const cumLevel =
                      row.Tipo === 'TOTAL'
                        ? Number(row.Delta ?? 0)
                        : signed >= 0
                        ? Number(row.BaseInvisivel ?? 0) + Number(row.Delta ?? 0)
                        : Number(row.BaseInvisivel ?? 0);
                    return (
                      <div className="chart-tooltip space-y-1">
                        <div className="ct-title">{String(label ?? row.etapa)}</div>
                        <div className="flex justify-between gap-4 ct-value">
                          <span className="ct-label">
                            {row.Tipo === 'TOTAL' ? 'Nível total:' : 'Impacto na etapa:'}
                          </span>
                          <span>{row.Tipo === 'TOTAL' ? brl(signed) : signedBrl(signed)}</span>
                        </div>
                        <div className="flex justify-between gap-4 ct-label text-[11px]">
                          <span>Acumulado após etapa:</span>
                          <span className="ct-value">{brl(cumLevel)}</span>
                        </div>
                      </div>
                    );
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
                  {computedMetrics.waterfallBridge.map((entry, idx) => {
                    const fill =
                      entry.Tipo === 'TOTAL'
                        ? '#5B8DEF'
                        : entry.signed < 0
                        ? '#34D399'
                        : '#D4B483';
                    return <Cell key={idx} fill={fill} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right: Monthly Trajectory */}
        <div className="xl:col-span-6 rl-panel p-5 min-w-0 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--rl-text-primary)]">
                Evolução Mensal (Orçamento × Realizado & Deriva FX)
              </h2>
              <p className="text-xs text-[var(--rl-text-subtle)] mt-0.5">
                Clique em &ldquo;▶ Replay Jan–Out&rdquo; no topo para assistir à progressão acumulada mês a mês
              </p>
            </div>
            {hedgeRatioPct > 0 && (
              <span className="text-[10px] font-mono tabular-nums px-2 py-0.5 rounded bg-[var(--rl-bg-elevated)] border border-[#5B8DEF]/60 text-[var(--rl-accent-gold)] whitespace-nowrap">
                Cenário What-If: {hedgeRatioPct}%
              </span>
            )}
          </div>

          <div className="relative h-60 sm:h-72 rl-chart-host pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={monthlyChartSeries}
                margin={{ top: 10, right: 12, left: 0, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--rl-grid)" vertical={false} />
                <XAxis dataKey="mes" stroke="#94A3B8" fontSize={11} tickLine={false} />
                <YAxis
                  stroke="#94A3B8"
                  fontSize={11}
                  tickLine={false}
                  width={60}
                  tickFormatter={formatCompactBrl}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.06)' }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0]?.payload as MonthlyChartPoint | undefined;
                    if (!row) return null;
                    const totalDelta = row.Faturado - row.Orcado;
                    return (
                      <div className="chart-tooltip space-y-1">
                        <div className="ct-title">{String(label ?? row.mes)}</div>
                        <div className="flex justify-between gap-4">
                          <span className="ct-label">Orçado (R$):</span>
                          <span className="ct-value">{brl(row.Orcado)}</span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="ct-label">Faturado (R$):</span>
                          <span className="ct-value text-[var(--rl-accent-blue)]">{brl(row.Faturado)}</span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="ct-label">Deriva FX (R$):</span>
                          <span className="ct-value text-[var(--rl-accent-amber)]">{signedBrl(row.DerivaFX)}</span>
                        </div>
                        <div className="pt-1 border-t border-[var(--rl-hairline)] flex justify-between gap-4 text-[11px]">
                          <span className="ct-label">Desvio total:</span>
                          <span className={totalDelta <= 0 ? 'ct-value text-[var(--rl-risk-low)]' : 'ct-value text-[var(--rl-risk-high)]'}>
                            {signedBrl(totalDelta)}
                          </span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px', color: '#94A3B8' }} />
                <Bar
                  dataKey="Orcado"
                  name="Orçado (R$)"
                  fill="var(--rl-plot-base)"
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  dataKey="Faturado"
                  name="Faturado (R$)"
                  fill="#5B8DEF"
                  radius={[3, 3, 0, 0]}
                />
                <Line
                  type="monotone"
                  dataKey="DerivaFX"
                  name="Deriva FX (R$)"
                  stroke="#F59E0B"
                  strokeWidth={2.2}
                  dot={{ r: 2.5, fill: '#F59E0B' }}
                  activeDot={{ r: 4.5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Row 3: Payables Aging & Category Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Aging de Contas a Pagar */}
        <div className="xl:col-span-5 rl-panel p-5 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--rl-text-primary)]">
                Aging de Contas a Pagar (em aberto no corte)
              </h2>
              <p className="text-xs text-[var(--rl-text-subtle)] mt-0.5">
                Pedidos sem pagamento observado até {cutoffDate}
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-[var(--rl-accent-gold)]">
              Total em aberto: {brl(openPayablesTotal)}
            </span>
          </div>

          {/* Stacked Horizontal Summary Strip */}
          <div className="space-y-2">
            <div
              className="w-full h-2.5 bg-[var(--rl-bg-deepest)] border border-[var(--rl-border)] rounded-full overflow-hidden flex"
              aria-label="Distribuição percentual do aging em aberto"
            >
              {currentSlice.agePayables.map((bin, idx) => {
                const pct = openPayablesTotal
                  ? (bin.value / openPayablesTotal) * 100
                  : 0;
                if (pct <= 0) return null;
                return (
                  <div
                    key={bin.label}
                    title={`${bin.label}: ${brl(bin.value)} (${pct.toFixed(1).replace('.', ',')}%)`}
                    style={{
                      width: `${pct}%`,
                      backgroundColor: AGING_COLORS[idx % AGING_COLORS.length],
                    }}
                    className="h-full transition-all duration-500"
                  />
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono text-[var(--rl-text-muted)]">
              {currentSlice.agePayables.map((bin, idx) => (
                <span key={bin.label} className="inline-flex items-center gap-1">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: AGING_COLORS[idx % AGING_COLORS.length] }}
                    aria-hidden="true"
                  />
                  {bin.label}
                </span>
              ))}
            </div>
          </div>

          {/* 4 Bin Detail Rows */}
          <div className="space-y-3 pt-1">
            {currentSlice.agePayables.map((bin, idx) => {
              const share = openPayablesTotal
                ? (bin.value / openPayablesTotal) * 100
                : 0;
              const isOverdue = bin.label !== 'A vencer';
              const barColor = AGING_COLORS[idx % AGING_COLORS.length];
              return (
                <div key={bin.label} className="space-y-1.5 text-xs font-mono tabular-nums">
                  <div className="flex justify-between items-center gap-2">
                    <span className="inline-flex items-center gap-2 text-[var(--rl-text-body)] font-sans min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: barColor }}
                        aria-hidden="true"
                      />
                      <span>{bin.label}</span>
                      <span className="text-[var(--rl-text-muted)] font-mono text-[11px]">
                        ({bin.count} pedidos)
                      </span>
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-1.5 py-0.5 rounded bg-[var(--rl-bg-deepest)] border border-[var(--rl-hairline)] text-[10px] text-[var(--rl-text-subtle)]">
                        {share.toFixed(1).replace('.', ',')}%
                      </span>
                      <span
                        className={
                          isOverdue
                            ? 'text-[var(--rl-accent-gold)] font-semibold'
                            : 'text-[var(--rl-text-body)]'
                        }
                      >
                        {brl(bin.value)}
                      </span>
                    </div>
                  </div>
                  <div className="w-full h-1.5 bg-[var(--rl-bg-deepest)] border border-[var(--rl-hairline)] rounded-[3px] overflow-hidden">
                    <div
                      className="h-full transition-all duration-500"
                      style={{
                        width: `${Math.min(100, Math.max(0, share))}%`,
                        backgroundColor: barColor,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Gastos e Desvio por Categoria */}
        <div className="xl:col-span-7 rl-panel p-5 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--rl-text-primary)]">
                Gastos e Desvio por Categoria
              </h2>
              <p className="text-xs text-[var(--rl-text-subtle)] mt-0.5">
                Clique em uma categoria para filtrar ou alternar o recorte ativo
              </p>
            </div>
            {categoryFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => onSelectCategory('ALL')}
                className="text-[11px] font-mono text-[var(--rl-accent-gold)] underline cursor-pointer focus:ring-2 focus:ring-[var(--rl-accent-gold)] focus:ring-offset-2 rounded px-1 py-0.5"
              >
                Limpar categoria
              </button>
            )}
          </div>

          {currentSlice.categories.length === 0 ? (
            <p className="text-xs text-[var(--rl-text-subtle)]">
              Sem pedidos no recorte selecionado.
            </p>
          ) : (
            <div className="space-y-2.5">
              {currentSlice.categories.map((cat) => {
                const activeCat = categoryFilter === cat.category;
                const budgetBarPct = Math.min(
                  100,
                  Math.max(2, Math.round((cat.budgetBrl / maxCategoryAmount) * 100))
                );
                const actualBarPct = Math.min(
                  100,
                  Math.max(2, Math.round((cat.actualBrl / maxCategoryAmount) * 100))
                );
                const isOverrun = cat.varianceBrl > 0;

                return (
                  <button
                    key={cat.category}
                    type="button"
                    aria-pressed={activeCat}
                    onClick={() => onSelectCategory(activeCat ? 'ALL' : cat.category)}
                    className={`w-full text-left p-3.5 rounded-[8px] border transition-all duration-200 cursor-pointer focus:ring-2 focus:ring-[var(--rl-accent-gold)] focus:ring-offset-2 focus:outline-none space-y-2 ${
                      activeCat
                        ? 'bg-[var(--rl-bg-elevated)] border-[var(--rl-accent-gold)]'
                        : 'bg-[var(--rl-bg-deep)] border-[var(--rl-border)] hover:bg-[var(--rl-bg-elevated)]/70 hover:border-[var(--rl-border-light)]'
                    }`}
                  >
                    <div className="flex flex-wrap justify-between items-center gap-2 text-xs">
                      <span className="font-semibold text-[var(--rl-text-primary)]">
                        {cat.category}{' '}
                        <span className="font-mono font-normal text-[var(--rl-text-subtle)]">
                          ({cat.orders} pedidos ·{' '}
                          {(cat.share * 100).toFixed(1).replace('.', ',')}% do gasto)
                        </span>
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-[var(--rl-text-primary)]">
                        {brl(cat.actualBrl)}
                      </span>
                    </div>

                    {/* Dual Budget vs. Actual Comparison Bars */}
                    <div className="space-y-1">
                      <div className="w-full h-1.5 bg-[var(--rl-bg-deepest)] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[var(--rl-plot-base)]"
                          style={{ width: `${budgetBarPct}%` }}
                        />
                      </div>
                      <div className="w-full h-1.5 bg-[var(--rl-bg-deepest)] rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-500 ${
                            isOverrun ? 'bg-[#5B8DEF]' : 'bg-emerald-400'
                          }`}
                          style={{ width: `${actualBarPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap justify-between gap-2 text-[11px] font-mono tabular-nums text-[var(--rl-text-muted)]">
                      <span>
                        Orçado: {brl(cat.budgetBrl)} · FX: {signedBrl(cat.fxEffectBrl)}
                      </span>
                      <span className={isOverrun ? 'text-[var(--rl-accent-gold)]' : 'text-emerald-300'}>
                        Desvio: {signedBrl(cat.varianceBrl)} ({percentSigned(cat.variancePct, 1)})
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}