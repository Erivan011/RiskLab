import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  CartesianGrid,
  Legend,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { selectRows, cutoff } from './data.mjs';
import { supplierPerformance } from '../../web/purchase-engine.mjs';

import { DeltaChip } from './components/DeltaChip';
import {
  brl as money,
  formatCompactBrl,
  percent,
  percentSigned,
  signedBrlExact,
} from './utils/format';

export interface GlobalExposureProps {
  data: any;
  month: number;
  scope: { currency: string; category: string; supplier: string; country: string };
  onCountry: (v: string) => void;
  onCurrency: (v: string) => void;
  onPair?: (country: string, currency: string) => void;
}

export type HeatmapDisplayMode = 'brl' | 'pct';

export interface ExposureMatrix {
  cells: Map<string, number>;
  rowTotals: Map<string, number>;
  colTotals: Map<string, number>;
  grandTotal: number;
  max: number;
}

export function computeExposureMatrix(rows: any[]): ExposureMatrix {
  const cells = new Map<string, number>();
  const rowTotals = new Map<string, number>();
  const colTotals = new Map<string, number>();
  let grandTotal = 0;
  for (const r of rows) {
    const k = `${r.country}|${r.currency}`;
    const val = Number(r.actualBrl ?? 0);
    cells.set(k, (cells.get(k) ?? 0) + val);
    rowTotals.set(r.country, (rowTotals.get(r.country) ?? 0) + val);
    colTotals.set(r.currency, (colTotals.get(r.currency) ?? 0) + val);
    grandTotal += val;
  }
  return {
    cells,
    rowTotals,
    colTotals,
    grandTotal,
    max: cells.size ? Math.max(1, ...cells.values()) : 0,
  };
}

export function formatHeatmapValue(
  value: number,
  grandTotal: number,
  mode: HeatmapDisplayMode
): string {
  if (mode === 'pct') {
    if (!Number.isFinite(grandTotal) || grandTotal <= 0) return '0,0%';
    return `${((value / grandTotal) * 100).toFixed(1).replace('.', ',')}%`;
  }
  return (value / 1000).toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

export function GlobalExposure({
  data,
  month,
  scope,
  onCountry,
  onCurrency,
  onPair,
}: GlobalExposureProps) {
  const [dimension, setDimension] = useState<'country' | 'currency'>('country');
  const [heatmapMode, setHeatmapMode] = useState<HeatmapDisplayMode>('brl');
  const rows = useMemo(() => selectRows(data, month, scope), [data, month, scope]);
  const asOf = cutoff(month, data.asOf);
  const total = rows.reduce((a: number, r: any) => a + r.actualBrl, 0);

  const groups = useMemo(() => {
    const grouped = new Map<string, any[]>();
    for (const r of rows as any[]) {
      const k = String(r[dimension]);
      const list = grouped.get(k);
      if (list) list.push(r);
      else grouped.set(k, [r]);
    }
    return [...grouped.entries()]
      .map(([name, items]) => {
        const actual = items.reduce((a: number, r: any) => a + r.actualBrl, 0);
        const budget = items.reduce((a: number, r: any) => a + r.budgetBrl, 0);
        const delivery = supplierPerformance(items, asOf);
        const delivered = delivery.reduce((a: number, x: any) => a + x.delivered, 0);
        const ontime = delivery.reduce((a: number, x: any) => a + x.onTime, 0);
        const open = items
          .filter((r: any) => !r.paidDate || r.paidDate > asOf)
          .reduce((a: number, r: any) => a + r.actualBrl, 0);
        return {
          name,
          actual,
          budget,
          delta: actual - budget,
          share: total ? actual / total : 0,
          orders: items.length,
          onTime: delivered ? ontime / delivered : null,
          open,
        };
      })
      .sort((a, b) => b.actual - a.actual);
  }, [rows, dimension, asOf, total]);

  const currencies = [...new Set(rows.map((r: any) => String(r.currency)))].sort();
  const countries = [...new Set(rows.map((r: any) => String(r.country)))].sort();

  const { cells, rowTotals, colTotals, grandTotal, max } = useMemo(
    () => computeExposureMatrix(rows as any[]),
    [rows]
  );

  const toggleCountry = (name: string) => onCountry(scope.country === name ? 'ALL' : name);
  const toggleCurrency = (name: string) => onCurrency(scope.currency === name ? 'ALL' : name);
  const toggleCell = (country: string, currency: string) => {
    const active = scope.country === country && scope.currency === currency;
    const nextCountry = active ? 'ALL' : country;
    const nextCurrency = active ? 'ALL' : currency;
    if (onPair) {
      onPair(nextCountry, nextCurrency);
    } else {
      onCountry(nextCountry);
      onCurrency(nextCurrency);
    }
  };

  const hasGeoOrFxFilter = Boolean(scope.country || scope.currency);
  const hhiValue = groups.length
    ? Math.round(groups.reduce((a, g) => a + g.share * g.share, 0) * 10000)
    : null;
  const hhiBadge =
    hhiValue === null
      ? null
      : hhiValue < 1500
      ? {
          label: 'Baixa concentração',
          cls: 'text-[var(--rl-risk-low)] bg-[var(--rl-risk-low-bg)] border-[var(--rl-risk-low-bd)]',
        }
      : hhiValue <= 2500
      ? {
          label: 'Moderada',
          cls: 'text-[var(--rl-risk-med)] bg-[var(--rl-risk-med-bg)] border-[var(--rl-risk-med-bd)]',
        }
      : {
          label: 'Alta concentração',
          cls: 'text-[var(--rl-risk-high)] bg-[var(--rl-risk-high-bg)] border-[var(--rl-risk-high-bd)]',
        };

  const legendStops = [0, 0.25, 0.5, 0.75, 1];
  const peakLegendLabel =
    max > 0
      ? heatmapMode === 'pct' && grandTotal > 0
        ? formatHeatmapValue(max, grandTotal, 'pct')
        : money(max)
      : heatmapMode === 'pct'
      ? '0,0%'
      : 'R$ 0';

  return (
    <section className="space-y-5 animate-panel">
      <div className="glass-card hover-glow p-4 sm:p-5">
        <div className="flex flex-wrap justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--rl-text-primary)]">
              De onde compramos, em que moeda pagamos
            </h2>
            <p className="text-xs text-[var(--rl-text-subtle)] mt-1.5">
              País é a origem do fornecedor; moeda é a unidade contratada no pedido. Uma não determina a outra.
            </p>
          </div>
          <div className="flex gap-2 shrink-0" role="group" aria-label="Dimensão da exposição">
            {[
              ['country', 'Países'],
              ['currency', 'Moedas'],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={dimension === key}
                onClick={() => setDimension(key as 'country' | 'currency')}
                className={`text-xs font-mono rounded-[6px] border px-3 py-2 cursor-pointer tab-transition focus-ring ${
                  dimension === key
                    ? 'border-[var(--rl-accent-gold)] bg-[var(--rl-bg-elevated)] text-[var(--rl-accent-gold)] font-semibold'
                    : 'border-[var(--rl-border-light)] bg-[var(--rl-bg-deep)] text-[var(--rl-text-subtle)] hover:text-[var(--rl-text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-4 my-5 text-xs">
          <div className="rounded-[8px] bg-[var(--rl-bg-deepest)]/65 border border-[var(--rl-hairline)] p-3">
            <span className="text-[var(--rl-text-subtle)]">Variedade no recorte</span>
            <p className="font-mono tabular-nums text-lg sm:text-xl mt-1 text-[var(--rl-text-primary)]">
              {countries.length} países / {currencies.length} moedas
            </p>
          </div>
          <div className="rounded-[8px] bg-[var(--rl-bg-deepest)]/65 border border-[var(--rl-hairline)] p-3">
            <span className="text-[var(--rl-text-subtle)]">Maior participação no faturamento</span>
            <p className="font-mono tabular-nums text-lg sm:text-xl mt-1 text-[var(--rl-text-primary)] truncate">
              {groups[0] ? `${groups[0].name} · ${percent(groups[0].share)}` : 'Sem dados'}
            </p>
          </div>
          <div className="rounded-[8px] bg-[var(--rl-bg-deepest)]/65 border border-[var(--rl-hairline)] p-3">
            <span className="text-[var(--rl-text-subtle)]">
              Concentração HHI · {dimension === 'country' ? 'países' : 'moedas'}
            </span>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <p className="font-mono tabular-nums text-lg sm:text-xl text-[var(--rl-text-primary)]">
                {hhiValue !== null ? hhiValue.toLocaleString('pt-BR') : '—'}
              </p>
              {hhiBadge && (
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${hhiBadge.cls}`}>
                  {hhiBadge.label}
                </span>
              )}
            </div>
          </div>
        </div>

        {groups.length ? (
          <div className="h-72 sm:h-80 rl-chart-host">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                layout="vertical"
                data={groups.slice(0, 10)}
                margin={{ top: 8, right: 14, left: 0, bottom: 4 }}
                barGap={2}
                barCategoryGap="22%"
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#232A3B" horizontal={false} />
                <XAxis
                  type="number"
                  stroke="#94A3B8"
                  fontSize={10}
                  tickLine={false}
                  tickFormatter={formatCompactBrl}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={96}
                  stroke="#94A3B8"
                  fontSize={11}
                  tickLine={false}
                />
                <Legend wrapperStyle={{ fontSize: '11px', color: '#94A3B8' }} />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.06)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0]?.payload;
                    if (!row) return null;
                    const deltaPct = row.budget > 0 ? (row.delta / row.budget) * 100 : 0;
                    return (
                      <div className="rounded-lg bg-[#10141D] border border-[#334155] px-3 py-2 shadow-xl font-mono text-xs tabular-nums space-y-1">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-[#D4B483] font-semibold">{row.name}</span>
                          <span className="text-[#94A3B8] text-[10px]">{row.orders} pedidos</span>
                        </div>
                        <div className="flex justify-between gap-4 text-[#94A3B8]">
                          <span>Orçado:</span>
                          <span className="text-[#E2E8F0]">{money(row.budget)}</span>
                        </div>
                        <div className="flex justify-between gap-4 text-[#94A3B8]">
                          <span>Realizado:</span>
                          <span className="text-[#5B8DEF] font-semibold">{money(row.actual)}</span>
                        </div>
                        <div className="flex justify-between gap-4 text-[#94A3B8]">
                          <span>Desvio:</span>
                          <span className={row.delta > 0 ? 'text-[#D4B483]' : 'text-[#34D399]'}>
                            {signedBrlExact(row.delta)} ({percentSigned(deltaPct, 1)})
                          </span>
                        </div>
                        <div className="flex justify-between gap-4 text-[#94A3B8] text-[11px] pt-0.5 border-t border-[#232A3B]">
                          <span>Participação:</span>
                          <span className="text-[#F8FAFC]">{percent(row.share)}</span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey="budget"
                  name="Orçamento (R$)"
                  fill="#334155"
                  radius={[0, 3, 3, 0]}
                  animationDuration={600}
                />
                <Bar
                  dataKey="actual"
                  name="Realizado (R$)"
                  fill="#5B8DEF"
                  radius={[0, 3, 3, 0]}
                  animationDuration={650}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="py-8 text-[var(--rl-text-subtle)] text-sm">
            Nenhum pedido corresponde a esta combinação de filtros. Limpe os filtros para ampliar o recorte.
          </p>
        )}

        <p className="text-[11px] text-[var(--rl-text-subtle)] mt-4">
          Gráfico: orçamento vs. realizado das dez maiores participações, em BRL. HHI = soma dos quadrados das participações × 10.000; descreve concentração de faturamento, não uma classificação regulatória de risco.
        </p>
      </div>

      <div className="rl-panel p-4 sm:p-5">
        <h3 className="text-sm font-semibold text-[var(--rl-text-primary)] mb-4">
          Comparação reconciliada · {dimension === 'country' ? 'países' : 'moedas'}
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap tabular-nums">
            <thead className="text-[var(--rl-text-subtle)]">
              <tr>
                {[
                  dimension === 'country' ? 'Origem / filtrar' : 'Moeda / filtrar',
                  'Pedidos',
                  'Faturamento BRL',
                  'Participação',
                  'Desvio BRL',
                  'Em aberto BRL',
                  'Pontualidade',
                ].map((t) => (
                  <th key={t} className="p-3 border-b border-[var(--rl-border)]">
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => {
                const isActive = (dimension === 'country' ? scope.country : scope.currency) === g.name;
                return (
                  <tr
                    key={g.name}
                    className={`border-b border-[var(--rl-border)] transition ${
                      isActive
                        ? 'bg-[var(--rl-bg-elevated)]'
                        : 'hover:bg-[var(--rl-bg-elevated)]/60'
                    }`}
                  >
                    <td className="p-3">
                      <button
                        type="button"
                        aria-pressed={isActive}
                        className="text-[var(--rl-accent-gold)] underline cursor-pointer focus-ring rounded px-0.5"
                        onClick={() =>
                          dimension === 'country' ? toggleCountry(g.name) : toggleCurrency(g.name)
                        }
                      >
                        {g.name}
                        {isActive ? ' (ativo)' : ''}
                      </button>
                    </td>
                    <td className="p-3 font-mono text-[var(--rl-text-body)]">{g.orders}</td>
                    <td className="p-3 font-mono text-[var(--rl-text-primary)]">{money(g.actual)}</td>
                    <td className="p-3 font-mono text-[var(--rl-text-body)]">{percent(g.share)}</td>
                    <td className="p-3 font-mono">
                      <DeltaChip value={g.delta} format={money} />
                    </td>
                    <td className="p-3 font-mono text-[var(--rl-text-body)]">{money(g.open)}</td>
                    <td className="p-3 font-mono text-[var(--rl-text-body)]">
                      {g.onTime === null ? 'Sem desfecho' : percent(g.onTime)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-[var(--rl-text-subtle)] mt-4">
          Desvio = faturamento − orçamento de cada grupo, aditivo ao desvio total. Em aberto inclui vencidos e a vencer, sem pagamento observado no corte. Pontualidade considera apenas entregas observadas.
        </p>
      </div>

      <div className="rl-panel p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[var(--rl-text-primary)]">
              Matriz de faturamento · país × moeda
            </h3>
            <p className="text-xs text-[var(--rl-text-subtle)] mt-1">
              Intensidade relativa ao maior valor de uma célula.{' '}
              {heatmapMode === 'pct'
                ? 'Participação percentual exata sobre o total do recorte.'
                : 'Valores em milhares de BRL;'}{' '}
              “—” significa ausência de operações. Clique em uma célula, país ou moeda para filtrar.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              role="group"
              aria-label="Unidade da matriz"
              className="inline-flex rounded-[6px] border border-[var(--rl-border-light)] bg-[var(--rl-bg-deepest)] p-0.5"
            >
              <button
                type="button"
                aria-pressed={heatmapMode === 'brl'}
                onClick={() => setHeatmapMode('brl')}
                className={`px-2.5 py-1 rounded-[4px] text-[11px] font-mono cursor-pointer tab-transition focus-ring ${
                  heatmapMode === 'brl'
                    ? 'bg-[var(--rl-bg-elevated)] text-[var(--rl-accent-gold)] font-semibold'
                    : 'text-[var(--rl-text-subtle)] hover:text-[var(--rl-text-primary)]'
                }`}
              >
                R$ (mil)
              </button>
              <button
                type="button"
                aria-pressed={heatmapMode === 'pct'}
                onClick={() => setHeatmapMode('pct')}
                className={`px-2.5 py-1 rounded-[4px] text-[11px] font-mono cursor-pointer tab-transition focus-ring ${
                  heatmapMode === 'pct'
                    ? 'bg-[var(--rl-bg-elevated)] text-[var(--rl-accent-gold)] font-semibold'
                    : 'text-[var(--rl-text-subtle)] hover:text-[var(--rl-text-primary)]'
                }`}
              >
                Part. (%)
              </button>
            </div>

            {hasGeoOrFxFilter && (
              <button
                type="button"
                onClick={() => {
                  if (onPair) {
                    onPair('ALL', 'ALL');
                  } else {
                    onCountry('ALL');
                    onCurrency('ALL');
                  }
                }}
                className="px-2.5 py-1.5 rounded-[6px] text-xs font-mono bg-[var(--rl-bg-elevated)] border border-[var(--rl-accent-gold)]/40 text-[var(--rl-accent-gold)] cursor-pointer focus-ring tab-transition"
              >
                Limpar filtro ({scope.country || 'Todos'} × {scope.currency || 'Todas'}) ✕
              </button>
            )}
          </div>
        </div>

        {/* Calibrated Color Intensity Legend */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-[6px] bg-[var(--rl-bg-deepest)] border border-[var(--rl-hairline)] text-[10px] font-mono tabular-nums text-[var(--rl-text-subtle)]"
          aria-label="Legenda de intensidade da matriz"
        >
          <span>Escala calibrada (intensidade por célula):</span>
          <div className="flex items-center gap-2">
            <span>{heatmapMode === 'pct' ? '0,0%' : 'R$ 0'}</span>
            <div className="flex items-center gap-1" aria-hidden="true">
              {legendStops.map((ratio) => (
                <span
                  key={ratio}
                  className="w-5 h-2.5 rounded-[2px] border border-[var(--rl-border)]"
                  style={{
                    backgroundColor:
                      ratio === 0
                        ? 'var(--rl-bg-deepest)'
                        : `rgba(91, 141, 239, ${0.1 + 0.62 * ratio})`,
                  }}
                />
              ))}
            </div>
            <span className="text-[var(--rl-text-primary)]">Pico: {peakLegendLabel}</span>
          </div>
        </div>

        <div className="overflow-x-auto mt-3">
          <table className="w-full text-[11px] text-left tabular-nums">
            <thead>
              <tr className="text-[var(--rl-text-subtle)]">
                <th className="p-2">Origem</th>
                {currencies.map((c) => {
                  const activeCur = scope.currency === c;
                  return (
                    <th key={c} className="p-2 font-mono text-right">
                      <button
                        type="button"
                        aria-pressed={activeCur}
                        onClick={() => toggleCurrency(c)}
                        className={`underline-offset-2 cursor-pointer focus-ring rounded px-0.5 ${
                          activeCur
                            ? 'text-[var(--rl-accent-gold)] underline font-bold'
                            : 'hover:text-[var(--rl-accent-gold)]'
                        }`}
                      >
                        {c}
                      </button>
                    </th>
                  );
                })}
                <th className="p-2 text-right font-mono text-[var(--rl-accent-gold)]">Total</th>
              </tr>
            </thead>
            <tbody>
              {countries.map((country) => {
                const activeCountry = scope.country === country;
                const rTotal = rowTotals.get(country) ?? 0;
                return (
                  <tr key={country}>
                    <th className="p-2 font-normal whitespace-nowrap text-[var(--rl-text-body)]">
                      <button
                        type="button"
                        aria-pressed={activeCountry}
                        onClick={() => toggleCountry(country)}
                        className={`text-left underline-offset-2 cursor-pointer focus-ring rounded px-0.5 ${
                          activeCountry
                            ? 'text-[var(--rl-accent-gold)] underline font-semibold'
                            : 'hover:text-[var(--rl-accent-gold)]'
                        }`}
                      >
                        {country}
                      </button>
                    </th>
                    {currencies.map((c) => {
                      const value = cells.get(country + '|' + c);
                      const cellActive = scope.country === country && scope.currency === c;
                      const shareTitle =
                        value && grandTotal > 0 ? `${money(value)} · ${percent(value / grandTotal)}` : 'Sem operações';
                      return (
                        <td
                          key={c}
                          title={shareTitle}
                          className={`p-0 font-mono text-right border ${
                            cellActive
                              ? 'border-[var(--rl-accent-gold)]'
                              : 'border-[var(--rl-border)]'
                          }`}
                          style={{
                            backgroundColor: value && max > 0
                              ? `rgba(91, 141, 239, ${0.1 + (0.62 * value) / max})`
                              : undefined,
                          }}
                        >
                          {value ? (
                            <button
                              type="button"
                              aria-pressed={cellActive}
                              aria-label={`Filtrar ${country} em ${c}: ${money(value)}`}
                              onClick={() => toggleCell(country, c)}
                              className="w-full h-full text-right font-mono text-[var(--rl-text-primary)] p-2 cursor-pointer focus-ring"
                            >
                              {formatHeatmapValue(value, grandTotal, heatmapMode)}
                            </button>
                          ) : (
                            <span className="block p-2 text-right text-[var(--rl-text-muted)]/60">
                              —
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td
                      className="p-2 font-mono text-right border border-[var(--rl-border)] text-[var(--rl-accent-gold)] font-semibold"
                      title={grandTotal > 0 ? `${money(rTotal)} · ${percent(rTotal / grandTotal)}` : money(rTotal)}
                    >
                      {formatHeatmapValue(rTotal, grandTotal, heatmapMode)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[var(--rl-border-light)] bg-[var(--rl-bg-deep)]">
                <th className="p-2 font-mono text-[var(--rl-accent-gold)]">Total</th>
                {currencies.map((c) => {
                  const cTotal = colTotals.get(c) ?? 0;
                  return (
                    <td
                      key={c}
                      className="p-2 font-mono text-right border border-[var(--rl-border)] text-[var(--rl-accent-gold)] font-semibold"
                      title={grandTotal > 0 ? `${money(cTotal)} · ${percent(cTotal / grandTotal)}` : money(cTotal)}
                    >
                      {formatHeatmapValue(cTotal, grandTotal, heatmapMode)}
                    </td>
                  );
                })}
                <td
                  className="p-2 font-mono text-right border border-[var(--rl-border)] text-[var(--rl-text-primary)] font-bold"
                  title={grandTotal > 0 ? `${money(grandTotal)} · 100%` : money(grandTotal)}
                >
                  {formatHeatmapValue(grandTotal, grandTotal, heatmapMode)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </section>
  );
}
