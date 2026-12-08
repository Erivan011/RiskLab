import React from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  ReferenceLine,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from 'recharts';

import { num, pValue as p, percentPrecise as pct } from './utils/format';

export interface QuantProps {
  report: any;
  currency: string;
  mode: string;
  onSelectCurrency?: (currency: string) => void;
}

function classifyBaselZone(breaches: number): {
  label: 'Verde' | 'Amarelo' | 'Vermelho';
  pillClass: string;
  dotClass: string;
} {
  if (breaches >= 10) {
    return {
      label: 'Vermelho',
      pillClass: 'border-red-500/35 bg-red-500/12 text-red-300',
      dotClass: 'bg-red-400',
    };
  }
  if (breaches >= 5) {
    return {
      label: 'Amarelo',
      pillClass: 'border-amber-500/35 bg-amber-500/12 text-amber-300',
      dotClass: 'bg-amber-400',
    };
  }
  return {
    label: 'Verde',
    pillClass: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300',
    dotClass: 'bg-emerald-400',
  };
}

function renderHypothesisPill(val: number | null, lr?: number | null, lrLabel = 'LR') {
  const pillStatus =
    val === null
      ? 'Não estimável'
      : val >= 0.05
      ? 'Não rejeita (p≥0,05)'
      : 'Rejeita H₀ (p<0,05)';
  const styleClass =
    val === null
      ? 'border-[var(--rl-border-light)] text-[var(--rl-text-subtle)] bg-[var(--rl-bg-deepest)]'
      : val >= 0.05
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
      : 'border-red-500/30 bg-red-500/10 text-red-300';

  return (
    <div
      className="flex flex-col items-start gap-1"
      title={lr != null && Number.isFinite(Number(lr)) ? `${lrLabel} = ${Number(lr).toFixed(2)}` : undefined}
    >
      <span
        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-mono tabular-nums whitespace-nowrap ${styleClass}`}
      >
        {p(val)}
      </span>
      <span className="text-[10px] font-mono text-[var(--rl-text-muted)] whitespace-nowrap">
        {pillStatus}
      </span>
    </div>
  );
}

export function Quant({ report, currency, mode, onSelectCurrency }: QuantProps) {
  const availableCurrencies = Object.keys(report.currencies);

  if (currency !== 'ALL' && !report.currencies[currency]) {
    const isBrl = currency === 'BRL';
    return (
      <section className="rl-panel border-l-2 border-l-[var(--rl-accent-gold)] p-6 animate-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--rl-text-primary)]">
            {isBrl
              ? 'BRL · sem exposição cambial contra o real'
              : 'Histórico quantitativo indisponível · ' + currency}
          </h2>
          <span className="px-2 py-0.5 rounded bg-[var(--rl-bg-deepest)] border border-[var(--rl-border)] text-[10px] font-mono text-[var(--rl-accent-gold)]">
            {isBrl ? 'Moeda doméstica' : 'Sem série BCB'}
          </span>
        </div>
        <p className="text-sm text-[var(--rl-text-subtle)] leading-relaxed">
          {isBrl
            ? 'Pedidos em BRL têm conversão 1:1. Custos, entregas e pagamentos continuam na análise de compras; VaR cambial BRL/BRL não se aplica.'
            : 'Existem pedidos demonstrativos nesta moeda, mas não há série histórica oficial materializada suficiente para este backtest. Nenhum resultado USD é usado em seu lugar.'}
        </p>
        <p className="text-xs font-mono text-[var(--rl-accent-gold)]">
          Relatórios disponíveis: {availableCurrencies.join(', ')}. Selecione uma dessas moedas para consultar o experimento.
        </p>
        {onSelectCurrency && (
          <div className="flex flex-wrap gap-2 pt-1">
            {availableCurrencies.map((cur) => (
              <button
                key={cur}
                type="button"
                onClick={() => onSelectCurrency(cur)}
                className="px-3 py-1.5 rounded-[6px] text-xs font-mono bg-[var(--rl-bg-elevated)] hover:bg-[var(--rl-bg-hover)] border border-[#5B8DEF]/55 text-[var(--rl-text-primary)] cursor-pointer tab-transition focus-ring"
              >
                Alternar para {cur}
              </button>
            ))}
          </div>
        )}
      </section>
    );
  }

  const key = currency === 'ALL' ? 'USD' : currency;
  const c = report.currencies[key];
  const names: Record<string, string> = {
    gaussian: 'Gaussiano',
    cornish_fisher: 'Cornish–Fisher',
    student: 't-Student · df=5',
  };

  const exceptionSeries = (() => {
    const byDate = new Map<string, Record<string, unknown>>();
    for (const [modelKey, bt] of Object.entries(c.backtests as Record<string, any>)) {
      for (const ex of bt.exceptions ?? []) {
        const existing = byDate.get(ex.date) ?? {
          date: ex.date,
          lossPct: Number((ex.lossRate * 100).toFixed(4)),
        };
        existing[modelKey + 'Pct'] = Number((ex.forecastRate * 100).toFixed(4));
        byDate.set(ex.date, existing);
      }
    }
    return [...byDate.values()].sort((a, b) =>
      String(a.date).localeCompare(String(b.date))
    );
  })();

  const longRunPct = Number(c.volatility.parameters.longRunAnnual) * 100;
  const studentVar = Number(c.latest.student ?? 0);
  const studentEs = Number(c.latest.student_es ?? 0);
  const tailRatio =
    studentVar > 0 && Number.isFinite(studentEs) ? studentEs / studentVar : null;

  // Volatility regime calculation
  const volParams = c.volatility.parameters;
  const persistence = Number(volParams.alpha ?? 0) + Number(volParams.beta ?? 0);
  const latestMonthly = c.volatility.monthly?.[c.volatility.monthly.length - 1];
  const latestGarchAnnualPct = Number(latestMonthly?.garch ?? 0) * 100;
  const latestEwmaAnnualPct = Number(latestMonthly?.ewma ?? 0) * 100;
  const dailyGarchPct = latestGarchAnnualPct / Math.sqrt(252);
  const volRatio =
    longRunPct > 0 && Number.isFinite(longRunPct) ? latestGarchAnnualPct / longRunPct : 1;

  const regimeBadge =
    volRatio >= 1.5
      ? {
          label: 'Regime Elevado / Estresse',
          cls: 'border-red-500/35 bg-red-500/12 text-red-300',
        }
      : volRatio >= 1.1
      ? {
          label: 'Acima da Média',
          cls: 'border-amber-500/35 bg-amber-500/12 text-amber-300',
        }
      : {
          label: 'Regime Moderado',
          cls: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300',
        };

  const gaugeCeiling = Math.max(longRunPct * 3, latestGarchAnnualPct * 1.1, 1);
  const garchGaugePct = Math.min(100, Math.max(2, (latestGarchAnnualPct / gaugeCeiling) * 100));
  const longRunMarkerPct = Math.min(98, Math.max(2, (longRunPct / gaugeCeiling) * 100));

  const ewmaScore = c.volatility.scores.ewma;
  const garchScore = c.volatility.scores.garch;
  const betterRmse = ewmaScore.rmseVariance <= garchScore.rmseVariance ? 'EWMA' : 'GARCH(1,1)';
  const betterQlike = ewmaScore.meanQlike <= garchScore.meanQlike ? 'EWMA' : 'GARCH(1,1)';

  const firstBtObs = Object.values(c.backtests as Record<string, any>)[0]?.observations ?? report.window;

  return (
    <section className="space-y-5 animate-panel min-w-0">
      <div className="glass-card hover-glow p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--rl-text-primary)]">
              {mode === 'backtest'
                ? 'Backtest cronológico · VaR & Expected Shortfall'
                : 'Volatilidade condicional · EWMA × GARCH(1,1)'}
            </h2>
            <p className="text-xs text-[var(--rl-text-subtle)] mt-0.5">
              {key} · referência {report.asOf} · BCB/SGS · janela {report.window} retornos · confiança 99%. Experimento cambial separado dos pedidos sintéticos. Filtro de moeda disponível no cabeçalho; demais filtros e replay não alteram este relatório.
            </p>
          </div>
          <span className="px-2 py-0.5 rounded bg-[var(--rl-bg-deepest)] border border-[var(--rl-border)] text-[10px] font-mono tabular-nums text-[var(--rl-text-subtle)] whitespace-nowrap">
            1 dia · 99% · janela {report.window}
          </span>
        </div>

        {mode === 'backtest' ? (
          <>
            {/* 4 VaR / ES KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {Object.entries({ ...names, student_es: 'ES · t-Student' }).map(([k, n]) => {
                const isEs = k === 'student_es';
                const isCfWarning = k === 'cornish_fisher' && c.latest.cf_warning;
                return (
                  <div
                    key={k}
                    className={`bg-[var(--rl-bg-deep)] p-4 border rounded-[8px] space-y-1.5 ${
                      isEs
                        ? 'border-t-2 border-t-[#5B8DEF] border-[var(--rl-border)]'
                        : isCfWarning
                        ? 'border-t-2 border-t-amber-400/80 border-[var(--rl-border)]'
                        : 'border-[var(--rl-border)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <small className="text-[11px] font-mono text-[var(--rl-text-subtle)]">
                        {String(n)}
                      </small>
                      {isEs && tailRatio !== null && (
                        <span className="px-1.5 py-0.5 rounded bg-[#5B8DEF]/12 border border-[#5B8DEF]/35 text-[10px] font-mono tabular-nums text-[#93B4D4]">
                          ES / VaR {tailRatio.toFixed(2).replace('.', ',')}x
                        </span>
                      )}
                      {isCfWarning && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/12 border border-amber-500/35 text-[10px] font-mono text-amber-300">
                          Cauda pesada
                        </span>
                      )}
                    </div>
                    <div className="font-mono tabular-nums text-xl font-bold text-[var(--rl-accent-gold)]">
                      {pct(c.latest[k])}
                    </div>
                    <small className="block text-[10px] font-mono text-[var(--rl-text-muted)]">
                      {isEs
                        ? 'perda esperada além do VaR 99%'
                        : 'do nocional BRL hipotético'}
                    </small>
                  </div>
                );
              })}
            </div>

            {/* Distribution Moments Strip + Tail-Heaviness Callout */}
            <div className="space-y-2.5">
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="bg-[var(--rl-bg-deep)] p-3.5 border border-[var(--rl-border)] rounded-[8px] flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="text-[var(--rl-text-subtle)]">Assimetria (Skewness)</span>
                  <span className="text-[var(--rl-text-primary)] font-semibold">
                    {num(c.latest.skew, 2)}
                  </span>
                </div>
                <div className="bg-[var(--rl-bg-deep)] p-3.5 border border-[var(--rl-border)] rounded-[8px] flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                  <span className="text-[var(--rl-text-subtle)]">Curtose em excesso</span>
                  <div className="flex items-center gap-2">
                    <span className="text-[var(--rl-text-primary)] font-semibold">
                      {num(c.latest.excess_kurtosis, 2)}
                    </span>
                    {c.latest.cf_warning && (
                      <span className="px-2 py-0.5 rounded bg-[#D4B483]/15 border border-[#D4B483]/40 text-[#D4B483] text-[10px]">
                        Instável (CF)
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {c.latest.cf_warning && (
                <div className="px-3.5 py-2.5 rounded-[8px] bg-[var(--rl-bg-deepest)] border border-[var(--rl-hairline)] text-[11px] text-[var(--rl-text-subtle)] leading-relaxed">
                  <strong className="text-[var(--rl-accent-gold)] font-mono">Nota de cauda pesada:</strong>{' '}
                  com curtose em excesso de{' '}
                  <span className="font-mono tabular-nums text-[var(--rl-text-primary)]">
                    {num(c.latest.excess_kurtosis, 2)}
                  </span>
                  , a expansão polinomial de Cornish–Fisher ({pct(c.latest.cornish_fisher)}) diverge fortemente da normal ({pct(c.latest.gaussian)}) e pode superestimar o quantil extremo.
                </div>
              )}
            </div>

            {/* Exceptions Chart */}
            {exceptionSeries.length > 0 && (
              <div className="bg-[var(--rl-bg-deep)] border border-[var(--rl-border)] rounded-[8px] p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-[var(--rl-text-primary)]">
                    Cronologia das exceções (perda observada × VaR previsto)
                  </h3>
                  <span className="text-[11px] font-mono tabular-nums text-[var(--rl-text-subtle)]">
                    {exceptionSeries.length} datas com violação em ao menos um modelo
                  </span>
                </div>
                <div className="h-64 rl-chart-host">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={exceptionSeries}>
                      <CartesianGrid stroke="var(--rl-grid)" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="date" stroke="#94A3B8" fontSize={11} />
                      <YAxis
                        stroke="#94A3B8"
                        fontSize={11}
                        tickFormatter={(v) => `${Number(v).toFixed(1).replace('.', ',')}%`}
                      />
                      <Tooltip
                        contentStyle={{
                          background: 'var(--rl-bg-elevated)',
                          border: '1px solid var(--rl-border)',
                          borderRadius: '8px',
                          fontSize: '12px',
                          fontFamily: 'monospace',
                        }}
                        itemStyle={{ color: 'var(--rl-text-body)' }}
                        labelStyle={{ color: 'var(--rl-accent-gold)' }}
                        formatter={(v: unknown, name: unknown) => [
                          v == null ? '—' : `${Number(v).toFixed(2).replace('.', ',')}%`,
                          String(name ?? ''),
                        ]}
                      />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar
                        dataKey="lossPct"
                        name="Perda FX observada (%)"
                        fill="#D4B483"
                        radius={[3, 3, 0, 0]}
                      />
                      <Line
                        type="monotone"
                        dataKey="gaussianPct"
                        name="VaR Gaussiano (%)"
                        stroke="#5B8DEF"
                        strokeWidth={2}
                        dot={{ r: 4 }}
                        connectNulls={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="cornish_fisherPct"
                        name="VaR Cornish–Fisher (%)"
                        stroke="var(--rl-text-secondary)"
                        strokeDasharray="4 3"
                        strokeWidth={2}
                        dot={{ r: 4 }}
                        connectNulls={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="studentPct"
                        name="VaR t-Student (%)"
                        stroke="#34D399"
                        strokeWidth={2}
                        dot={{ r: 4 }}
                        connectNulls={false}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Basel Traffic-Light Legend & Institutional Audit Table */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono bg-[var(--rl-bg-deep)] border border-[var(--rl-border)] rounded-[6px] px-3 py-2">
                <span className="text-[var(--rl-text-subtle)]">
                  Semáforo Basileia ({firstBtObs} obs · ref. 250d):
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 text-emerald-300">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
                    0–4 Verde
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-amber-300">
                    <span className="w-2 h-2 rounded-full bg-amber-400" aria-hidden="true" />
                    5–9 Amarelo
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-red-300">
                    <span className="w-2 h-2 rounded-full bg-red-400" aria-hidden="true" />
                    ≥10 Vermelho
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono tabular-nums text-left border-collapse">
                  <thead>
                    <tr className="text-[11px] text-[var(--rl-text-subtle)]">
                      {[
                        'Modelo',
                        'Observações',
                        'Exceções / esperadas',
                        'Semáforo Basileia',
                        'Kupiec · p',
                        'Independência · p',
                        'Conjunta · p',
                        'Transições (00/01/10/11)',
                      ].map((t) => (
                        <th className="p-3 border-b border-[var(--rl-border)] whitespace-nowrap" key={t}>
                          {t}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(c.backtests).map(([k, b]: [string, any]) => {
                      const basel = classifyBaselZone(Number(b.breaches ?? 0));
                      return (
                        <tr key={k} className="hover:bg-[var(--rl-bg-elevated)]/40 transition">
                          <td className="p-3 border-b border-[var(--rl-border)] font-sans font-medium text-[var(--rl-text-primary)] whitespace-nowrap">
                            {names[k] ?? k}
                          </td>
                          <td className="p-3 border-b border-[var(--rl-border)] text-[var(--rl-text-body)]">
                            {b.observations}
                          </td>
                          <td className="p-3 border-b border-[var(--rl-border)] text-[var(--rl-text-primary)] whitespace-nowrap">
                            {`${b.breaches} / ${
                              Number.isFinite(Number(b.expectedBreaches))
                                ? Number(b.expectedBreaches).toFixed(2)
                                : '—'
                            }`}
                          </td>
                          <td className="p-3 border-b border-[var(--rl-border)]">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] whitespace-nowrap ${basel.pillClass}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${basel.dotClass}`}
                                aria-hidden="true"
                              />
                              {basel.label}
                            </span>
                          </td>
                          <td className="p-3 border-b border-[var(--rl-border)]">
                            {renderHypothesisPill(b.kupiecP, b.kupiecLR, 'Kupiec LR')}
                          </td>
                          <td className="p-3 border-b border-[var(--rl-border)]">
                            {renderHypothesisPill(
                              b.independenceP,
                              b.independenceLR,
                              'Independência LR'
                            )}
                          </td>
                          <td className="p-3 border-b border-[var(--rl-border)]">
                            {renderHypothesisPill(b.conditionalP)}
                          </td>
                          <td className="p-3 border-b border-[var(--rl-border)] text-[var(--rl-accent-gold)] whitespace-nowrap">
                            {Array.isArray(b.transitionCounts) ? b.transitionCounts.join(' / ') : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <p className="text-xs text-[var(--rl-text-subtle)]">
              Cada previsão usa apenas retornos anteriores. Não rejeitar uma hipótese não aprova o modelo; poucas exceções reduzem a potência dos testes.{' '}
              {c.latest.cf_warning
                ? 'Assimetria/curtose elevadas: Cornish–Fisher pode ser instável.'
                : ''}
            </p>
            <details className="text-xs">
              <summary className="cursor-pointer text-[var(--rl-accent-gold)] font-mono">
                Examinar exceções e fronteira de treino
              </summary>
              <div className="mt-3 space-y-3 font-mono tabular-nums">
                {Object.entries(c.backtests).map(([k, b]: [string, any]) => (
                  <div
                    key={k}
                    className="p-3 rounded-[6px] bg-[var(--rl-bg-deep)] border border-[var(--rl-border)] space-y-1.5"
                  >
                    <b className="font-sans text-[var(--rl-text-primary)]">{names[k] ?? k}</b>
                    {b.exceptions.map((e: any) => {
                      const excess = (Number(e.lossRate) - Number(e.forecastRate)) * 100;
                      return (
                        <p key={e.date} className="text-[11px] text-[var(--rl-text-body)]">
                          {e.date} · treino até {e.trainingEnd} · perda {pct(e.lossRate)} · VaR{' '}
                          {pct(e.forecastRate)} · excesso{' '}
                          <span className="text-red-300">
                            +{excess.toFixed(2).replace('.', ',')}%
                          </span>
                        </p>
                      );
                    })}
                  </div>
                ))}
              </div>
            </details>
          </>
        ) : (
          <>
            {/* GARCH(1,1) Regime & Persistence Card */}
            <div className="bg-[var(--rl-bg-deep)] border border-[var(--rl-border)] rounded-[8px] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-[var(--rl-text-primary)]">
                    Indicador de Regime GARCH(1,1)
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border text-[10px] font-mono whitespace-nowrap ${regimeBadge.cls}`}
                  >
                    {regimeBadge.label}
                  </span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-[var(--rl-accent-gold)]">
                  Persistência α+β = {num(persistence, 4)} · {volRatio.toFixed(2).replace('.', ',')}× longo prazo
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono tabular-nums">
                <div className="p-2.5 rounded bg-[var(--rl-bg-deepest)] border border-[var(--rl-hairline)]">
                  <span className="text-[10px] text-[var(--rl-text-muted)] block">
                    GARCH atual ({latestMonthly?.month ?? '—'})
                  </span>
                  <span className="text-sm font-bold text-[var(--rl-accent-gold)]">
                    {num(latestGarchAnnualPct, 2)}% a.a.
                  </span>
                  <span className="text-[10px] text-[var(--rl-text-subtle)] block">
                    1d σ: {num(dailyGarchPct, 2)}% a.d.
                  </span>
                </div>
                <div className="p-2.5 rounded bg-[var(--rl-bg-deepest)] border border-[var(--rl-hairline)]">
                  <span className="text-[10px] text-[var(--rl-text-muted)] block">
                    EWMA atual (λ={num(volParams.lambda_, 2)})
                  </span>
                  <span className="text-sm font-bold text-[#5B8DEF]">
                    {num(latestEwmaAnnualPct, 2)}% a.a.
                  </span>
                  <span className="text-[10px] text-[var(--rl-text-subtle)] block">
                    1d σ: {num(latestEwmaAnnualPct / Math.sqrt(252), 2)}% a.d.
                  </span>
                </div>
                <div className="p-2.5 rounded bg-[var(--rl-bg-deepest)] border border-[var(--rl-hairline)]">
                  <span className="text-[10px] text-[var(--rl-text-muted)] block">
                    Equilíbrio longo prazo (ω)
                  </span>
                  <span className="text-sm font-bold text-[var(--rl-text-primary)]">
                    {num(longRunPct, 2)}% a.a.
                  </span>
                  <span className="text-[10px] text-[var(--rl-text-subtle)] block">
                    1d σ: {num(longRunPct / Math.sqrt(252), 2)}% a.d.
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <div className="relative w-full h-2 bg-[var(--rl-bg-deepest)] border border-[var(--rl-border)] rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-500 ${
                      volRatio >= 1.5
                        ? 'bg-red-400/85'
                        : volRatio >= 1.1
                        ? 'bg-[#D4B483]'
                        : 'bg-emerald-400/85'
                    }`}
                    style={{ width: `${garchGaugePct}%` }}
                  />
                  <span
                    aria-hidden="true"
                    title={`Longo prazo ω: ${num(longRunPct, 2)}% a.a.`}
                    className="absolute top-0 bottom-0 w-0.5 bg-[var(--rl-text-primary)]"
                    style={{ left: `${longRunMarkerPct}%` }}
                  />
                </div>
                <p className="text-[11px] text-[var(--rl-text-subtle)] leading-relaxed">
                  Persistência elevada (<span className="font-mono">α+β={num(persistence, 2)}</span>) implica reversão lenta com meia-vida de{' '}
                  <span className="font-mono text-[var(--rl-text-primary)]">
                    {Number.isFinite(Number(volParams.halfLife))
                      ? `${num(Number(volParams.halfLife), 1)} dias úteis`
                      : 'Não estacionário (α+β ≥ 1)'}
                  </span>
                  . Na amostra, {betterQlike} obteve menor QLIKE e {betterRmse} obteve menor RMSE de variância.
                </p>
              </div>
            </div>

            <div className="h-72 rl-chart-host">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={c.volatility.monthly.map((x: any) => ({
                    ...x,
                    ewma: x.ewma * 100,
                    garch: x.garch * 100,
                  }))}
                >
                  <CartesianGrid stroke="var(--rl-grid)" strokeDasharray="3 3" />
                  <XAxis dataKey="month" stroke="#94A3B8" fontSize={11} />
                  <YAxis
                    stroke="#94A3B8"
                    fontSize={11}
                    tickFormatter={(v) => `${Number(v).toFixed(0)}%`}
                  />
                  <Tooltip
                    itemStyle={{ color: 'var(--rl-text-body)' }}
                    labelStyle={{ color: 'var(--rl-accent-gold)' }}
                    contentStyle={{
                      background: 'var(--rl-bg-elevated)',
                      border: '1px solid var(--rl-border)',
                      borderRadius: '8px',
                      fontSize: '12px',
                      fontFamily: 'monospace',
                    }}
                    formatter={(v: unknown, name: unknown) => [
                      `${Number(v).toFixed(2).replace('.', ',')}%`,
                      String(name ?? ''),
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <ReferenceLine
                    y={longRunPct}
                    stroke="#94A3B8"
                    strokeDasharray="4 4"
                    label={{
                      value: `Longo prazo (ω): ${num(longRunPct, 2)}%`,
                      fill: '#D4B483',
                      fontSize: 10,
                      position: 'insideTopRight',
                    }}
                  />
                  <Line
                    dataKey="ewma"
                    name={`EWMA (λ=${num(c.volatility.parameters.lambda_, 2)})`}
                    stroke="#5B8DEF"
                    strokeWidth={2}
                    animationDuration={850}
                  />
                  <Line
                    dataKey="garch"
                    name="GARCH(1,1)"
                    stroke="#D4B483"
                    strokeWidth={2.2}
                    animationDuration={850}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="grid sm:grid-cols-3 gap-3 text-xs font-mono tabular-nums">
              <div className="bg-[var(--rl-bg-deep)] border border-[var(--rl-border)] rounded-[8px] p-3.5 space-y-1.5">
                <div className="text-[var(--rl-text-subtle)] font-sans font-semibold">
                  EWMA (λ={num(c.volatility.parameters.lambda_, 2)})
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--rl-text-subtle)]">RMSE variância (×10⁴):</span>
                  <span className="text-[var(--rl-text-primary)]">
                    {num(c.volatility.scores.ewma.rmseVariance * 1e4, 3)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--rl-text-subtle)]">QLIKE médio:</span>
                  <span className="text-[var(--rl-text-primary)]">
                    {num(c.volatility.scores.ewma.meanQlike, 3)}
                  </span>
                </div>
              </div>

              <div className="bg-[var(--rl-bg-deep)] border border-[var(--rl-border)] rounded-[8px] p-3.5 space-y-1.5">
                <div className="text-[var(--rl-text-subtle)] font-sans font-semibold">GARCH(1,1)</div>
                <div className="flex justify-between">
                  <span className="text-[var(--rl-text-subtle)]">RMSE variância (×10⁴):</span>
                  <span className="text-[var(--rl-text-primary)]">
                    {num(c.volatility.scores.garch.rmseVariance * 1e4, 3)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--rl-text-subtle)]">QLIKE médio:</span>
                  <span className="text-[var(--rl-text-primary)]">
                    {num(c.volatility.scores.garch.meanQlike, 3)}
                  </span>
                </div>
              </div>

              <div className="bg-[var(--rl-bg-deep)] border border-[var(--rl-border)] rounded-[8px] p-3.5 space-y-1.5">
                <div className="text-[var(--rl-text-subtle)] font-sans font-semibold">
                  Persistência (ω / Meia-vida)
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--rl-text-subtle)]">Longo prazo (ω):</span>
                  <span className="text-[var(--rl-accent-gold)]">{num(longRunPct, 2)}% a.a.</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--rl-text-subtle)]">Meia-vida:</span>
                  <span className="text-[var(--rl-text-primary)]">
                    {Number.isFinite(Number(c.volatility.parameters.halfLife))
                      ? `${num(Number(c.volatility.parameters.halfLife), 1)} dias úteis`
                      : 'Não estacionário (α+β ≥ 1)'}
                  </span>
                </div>
              </div>
            </div>

            <p className="text-xs text-[var(--rl-text-subtle)]">
              Volatilidade anualizada prevista antes do último retorno mensal. GARCH parametrizado, sem ajuste por máxima verossimilhança. α={c.volatility.parameters.alpha}, β={c.volatility.parameters.beta}, λ={c.volatility.parameters.lambda_}.
            </p>
          </>
        )}

        <details className="text-xs text-[var(--rl-text-subtle)]">
          <summary className="cursor-pointer">Proveniência do relatório</summary>
          <p className="break-all mt-2 font-mono">
            Geração {report.generatedAt} · SHA-256 {report.sourceSha256}
          </p>
        </details>
      </div>
    </section>
  );
}
