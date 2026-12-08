import React from 'react';
import type { ComputedMetrics, QuantReport } from '../types';
import { brl, signedBrl } from '../data.mjs';
import { percentSigned } from '../utils/format';
import { Quant } from '../Quant';

interface NdfCarryViewProps {
  report: QuantReport;
  currencyFilter: string;
  cdiRatePct: number;
  sofrCupomPct: number;
  ndfNotionalOverride: number | null;
  computedMetrics: ComputedMetrics;
  onCdiRateChange: (v: number) => void;
  onSofrCupomChange: (v: number) => void;
  onNdfNotionalChange: (v: number | null) => void;
  onSelectCurrency: (c: string) => void;
}

const TENOR_LADDER = [
  { du: 21, dc: 30, label: '1M (21 DU / 30 DC)' },
  { du: 42, dc: 60, label: '2M (42 DU / 60 DC)' },
  { du: 63, dc: 90, label: '3M (63 DU / 90 DC)' },
  { du: 126, dc: 180, label: '6M (126 DU / 180 DC)' },
  { du: 252, dc: 360, label: '12M (252 DU / 360 DC)' },
];

const COVERAGE_PRESETS = [0, 50, 80, 100];

export function NdfCarryView({
  report,
  currencyFilter,
  cdiRatePct,
  sofrCupomPct,
  ndfNotionalOverride,
  computedMetrics,
  onCdiRateChange,
  onSofrCupomChange,
  onNdfNotionalChange,
  onSelectCurrency,
}: NdfCarryViewProps) {
  const showNdfPanel =
    currencyFilter === 'ALL' || Boolean(report.currencies[currencyFilter]);

  const spot = computedMetrics.spotPtax;
  const effectiveNotional = computedMetrics.effectiveNdfNotional;
  const breakevenPct = spot > 0 ? (computedMetrics.forwardPoints / spot) * 100 : 0;

  const currencyVol = report.currencies[computedMetrics.ndfCurrency]?.volatility;
  const latestAnnualGarch = currencyVol?.monthly?.at(-1)?.garch ?? null;
  const sigma63duRate =
    latestAnnualGarch != null && spot > 0
      ? spot * (1 + latestAnnualGarch * Math.sqrt(63 / 252))
      : null;

  const ladderRows = TENOR_LADDER.map((t) => {
    const fDom = Math.pow(1 + cdiRatePct / 100, t.du / 252);
    const fExt = 1 + (sofrCupomPct / 100) * (t.dc / 360);
    const fwd = fExt > 0 ? Number((spot * (fDom / fExt)).toFixed(4)) : spot;
    const pts = Number((fwd - spot).toFixed(4));
    const carryPct = spot > 0 ? (pts / spot) * 100 : 0;
    const costBrl = Math.round(effectiveNotional * pts);
    return { ...t, fwd, pts, carryPct, costBrl, isBenchmark: t.du === 63 };
  });

  // Linear visual range for Spot -> Breakeven -> +1σ 63du
  const rangeMin = Math.min(spot, computedMetrics.forwardNdfRate, sigma63duRate ?? spot);
  const rangeMax = Math.max(spot, computedMetrics.forwardNdfRate, sigma63duRate ?? spot);
  const span = Math.max(0.0001, rangeMax - rangeMin);
  const toPos = (v: number) => Math.min(100, Math.max(0, ((v - rangeMin) / span) * 100));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {showNdfPanel && (
          <div className="xl:col-span-6 rl-panel p-5 space-y-5 min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[var(--rl-text-primary)]">
                  Taxa a termo · premissas manuais
                </h2>
                <p className="text-xs text-[var(--rl-text-subtle)] mt-0.5">
                  Ilustração de paridade de juros, não cotação executável de NDF. Spot{' '}
                  {computedMetrics.ndfCurrency} de referência {report.asOf}. Prazo doméstico 63 dias úteis e externo 90 dias corridos.
                </p>
              </div>
              <span className="px-2 py-0.5 rounded bg-[var(--rl-bg-deepest)] border border-[var(--rl-border)] text-[10px] font-mono text-[var(--rl-accent-gold)] whitespace-nowrap">
                {computedMetrics.ndfCurrency}/BRL · 63 DU
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block text-xs font-mono text-[var(--rl-text-body)] space-y-1.5">
                <div className="flex justify-between">
                  <span>Taxa doméstica anual: {cdiRatePct.toFixed(2)}%</span>
                </div>
                <input
                  aria-label="Taxa doméstica anual"
                  className="w-full accent-[#D4B483] cursor-pointer"
                  type="range"
                  min="0"
                  max="25"
                  step="0.25"
                  value={cdiRatePct}
                  onChange={(e) => onCdiRateChange(Number(e.target.value))}
                />
              </label>

              <label className="block text-xs font-mono text-[var(--rl-text-body)] space-y-1.5">
                <div className="flex justify-between">
                  <span>Taxa externa anual: {sofrCupomPct.toFixed(2)}%</span>
                </div>
                <input
                  aria-label="Taxa externa anual"
                  className="w-full accent-[#5B8DEF] cursor-pointer"
                  type="range"
                  min="0"
                  max="15"
                  step="0.01"
                  value={sofrCupomPct}
                  onChange={(e) => onSofrCupomChange(Number(e.target.value))}
                />
              </label>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <label htmlFor="ndf-notional-input" className="text-[var(--rl-text-body)] font-medium">
                  Nocional NDF ({computedMetrics.ndfCurrency})
                </label>
                {ndfNotionalOverride !== null && (
                  <button
                    type="button"
                    onClick={() => onNdfNotionalChange(null)}
                    className="text-[11px] font-mono text-[var(--rl-accent-gold)] underline cursor-pointer focus-ring"
                  >
                    Restaurar exposição em aberto
                  </button>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="ndf-notional-input"
                  type="number"
                  min={0}
                  step={1000}
                  aria-label="Nocional NDF em moeda estrangeira"
                  value={computedMetrics.effectiveNdfNotional}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    onNdfNotionalChange(Number.isFinite(v) && v >= 0 ? v : 0);
                  }}
                  className="flex-1 bg-[var(--rl-bg-deepest)] border border-[var(--rl-border-light)] rounded-[6px] px-3 py-2 text-xs font-mono tabular-nums text-[var(--rl-text-primary)] focus-ring"
                />
                <div className="flex items-center gap-1.5 flex-wrap">
                  {COVERAGE_PRESETS.map((pct) => {
                    const presetVal = Math.round((computedMetrics.openNdfFcy * pct) / 100);
                    const hasExposure = computedMetrics.openNdfFcy > 0;
                    const active = hasExposure
                      ? effectiveNotional === presetVal
                      : pct === 0 && effectiveNotional === 0;
                    const disabled = !hasExposure && pct > 0;
                    return (
                      <button
                        key={pct}
                        type="button"
                        disabled={disabled}
                        onClick={() => onNdfNotionalChange(pct === 100 ? null : presetVal)}
                        className={`px-2 py-1.5 rounded-[6px] text-[10px] font-mono border tab-transition focus-ring ${
                          disabled
                            ? 'opacity-40 cursor-not-allowed bg-[var(--rl-bg-deep)] border-[var(--rl-border)] text-[var(--rl-text-muted)]'
                            : active
                            ? 'cursor-pointer bg-[var(--rl-bg-elevated)] border-[var(--rl-accent-gold)] text-[var(--rl-accent-gold)]'
                            : 'cursor-pointer bg-[var(--rl-bg-deep)] border-[var(--rl-border)] text-[var(--rl-text-subtle)] hover:text-[var(--rl-text-primary)]'
                        }`}
                      >
                        {pct}%
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="text-[11px] font-mono tabular-nums text-[var(--rl-text-muted)]">
                Exposição em aberto no recorte:{' '}
                {computedMetrics.openNdfFcy.toLocaleString('pt-BR')}{' '}
                {computedMetrics.ndfCurrency} (≈ {brl(computedMetrics.openNdfBrl)})
              </p>
            </div>

            {/* Headline 63 DU Pricing Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-[8px] bg-[var(--rl-bg-deep)] border border-[var(--rl-border)] font-mono tabular-nums">
              <div>
                <small className="text-[10px] text-[var(--rl-text-muted)] block">Spot de referência</small>
                <p className="text-sm sm:text-base text-[var(--rl-text-primary)] mt-0.5 whitespace-nowrap">
                  {computedMetrics.spotPtax.toFixed(4)}
                </p>
              </div>
              <div>
                <small className="text-[10px] text-[var(--rl-text-muted)] block">Termo ilustrativo</small>
                <p className="text-base sm:text-lg text-[var(--rl-accent-gold)] font-bold mt-0.5 whitespace-nowrap">
                  {computedMetrics.forwardNdfRate.toFixed(4)}
                </p>
              </div>
              <div>
                <small className="text-[10px] text-[var(--rl-text-muted)] block">Pontos a termo</small>
                <p className="text-sm sm:text-base text-[var(--rl-text-primary)] mt-0.5 whitespace-nowrap">
                  {computedMetrics.forwardPoints >= 0 ? '+' : ''}
                  {computedMetrics.forwardPoints.toFixed(4)}
                </p>
              </div>
              <div>
                <small className="text-[10px] text-[var(--rl-text-muted)] block">Custo de carrego (BRL)</small>
                <p className="text-sm sm:text-base text-[var(--rl-accent-gold)] font-semibold mt-0.5 whitespace-nowrap">
                  {signedBrl(computedMetrics.carryCostBrl)}
                </p>
              </div>
            </div>

            {/* Breakeven Callout & Range Indicator */}
            <div className="p-3.5 rounded-[8px] bg-[var(--rl-bg-deepest)] border border-[var(--rl-hairline)] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--rl-accent-teal)]">
                  Breakeven cambial em 63 DU
                </span>
                <span className="font-mono tabular-nums text-[11px] text-[var(--rl-text-body)]">
                  NDF protege acima de{' '}
                  <strong className="text-[var(--rl-accent-gold)]">
                    R$ {computedMetrics.forwardNdfRate.toFixed(4)}
                  </strong>{' '}
                  ({percentSigned(breakevenPct, 2)} sobre o spot atual)
                </span>
              </div>

              {sigma63duRate !== null && (
                <div className="space-y-1">
                  <div className="relative h-2 bg-[var(--rl-bg-card)] rounded-full border border-[var(--rl-border)]">
                    <span
                      aria-hidden="true"
                      className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-[#5B8DEF] border border-[var(--rl-bg-card)]"
                      style={{ left: `calc(${toPos(spot)}% - 5px)` }}
                      title={`Spot: ${spot.toFixed(4)}`}
                    />
                    <span
                      aria-hidden="true"
                      className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-[#D4B483] border border-[#0B0E14]"
                      style={{ left: `calc(${toPos(computedMetrics.forwardNdfRate)}% - 5px)` }}
                      title={`Breakeven (Termo): ${computedMetrics.forwardNdfRate.toFixed(4)}`}
                    />
                    <span
                      aria-hidden="true"
                      className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-[#F87171] border border-[#0B0E14]"
                      style={{ left: `calc(${toPos(sigma63duRate)}% - 5px)` }}
                      title={`+1σ 63du: ${sigma63duRate.toFixed(4)}`}
                    />
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 text-[10px] font-mono tabular-nums text-[var(--rl-text-muted)]">
                    <span>Spot: {spot.toFixed(4)}</span>
                    <span className="text-[var(--rl-accent-gold)]">
                      Termo: {computedMetrics.forwardNdfRate.toFixed(4)}
                    </span>
                    <span className="text-red-300">
                      +1σ 63du (GARCH): {sigma63duRate.toFixed(4)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Tenor Sensitivity Ladder */}
            <div className="space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--rl-text-subtle)]">
                Curva de Sensibilidade por Prazo (Tenor Ladder)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono tabular-nums text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--rl-border)] text-[10px] text-[var(--rl-text-muted)]">
                      <th className="py-2 pr-2">Prazo</th>
                      <th className="py-2 px-2 text-right">Termo (F)</th>
                      <th className="py-2 px-2 text-right">Pontos</th>
                      <th className="py-2 px-2 text-right">Carrego %</th>
                      <th className="py-2 pl-2 text-right">Custo (BRL)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--rl-hairline)]">
                    {ladderRows.map((row) => (
                      <tr
                        key={row.du}
                        className={row.isBenchmark ? 'bg-[var(--rl-bg-elevated)]/65' : ''}
                      >
                        <td className="py-2 pr-2 whitespace-nowrap text-[var(--rl-text-body)]">
                          {row.label}
                        </td>
                        <td className="py-2 px-2 text-right text-[var(--rl-text-primary)] whitespace-nowrap">
                          {row.fwd.toFixed(4)}
                        </td>
                        <td className="py-2 px-2 text-right text-[var(--rl-text-subtle)] whitespace-nowrap">
                          {row.pts >= 0 ? '+' : ''}
                          {row.pts.toFixed(4)}
                        </td>
                        <td className="py-2 px-2 text-right text-[var(--rl-text-subtle)] whitespace-nowrap">
                          {percentSigned(row.carryPct, 2)}
                        </td>
                        <td className="py-2 pl-2 text-right text-[var(--rl-accent-gold)] whitespace-nowrap">
                          {signedBrl(row.costBrl)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Hedge Coverage Sensitivity Matrix */}
            <div className="space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--rl-text-subtle)]">
                Matriz de Cobertura sobre Exposição Aberta ({computedMetrics.ndfCurrency})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono tabular-nums text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--rl-border)] text-[10px] text-[var(--rl-text-muted)]">
                      <th className="py-1.5 pr-2">Cobertura</th>
                      <th className="py-1.5 px-2 text-right">Protegido ({computedMetrics.ndfCurrency})</th>
                      <th className="py-1.5 px-2 text-right">Residual aberto</th>
                      <th className="py-1.5 pl-2 text-right">Carrego 63 DU</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--rl-hairline)]">
                    {COVERAGE_PRESETS.map((pct) => {
                      const hedgedFcy = Math.round((computedMetrics.openNdfFcy * pct) / 100);
                      const unhedgedFcy = Math.max(0, computedMetrics.openNdfFcy - hedgedFcy);
                      const rowCost = Math.round(hedgedFcy * computedMetrics.forwardPoints);
                      return (
                        <tr key={pct}>
                          <td className="py-1.5 pr-2 text-[var(--rl-text-body)]">{pct}%</td>
                          <td className="py-1.5 px-2 text-right text-[var(--rl-text-primary)] whitespace-nowrap">
                            {hedgedFcy.toLocaleString('pt-BR')}
                          </td>
                          <td className="py-1.5 px-2 text-right text-[var(--rl-text-subtle)] whitespace-nowrap">
                            {unhedgedFcy.toLocaleString('pt-BR')}
                          </td>
                          <td className="py-1.5 pl-2 text-right text-[var(--rl-accent-gold)] whitespace-nowrap">
                            {signedBrl(rowCost)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <p className="text-[11px] text-[var(--rl-text-muted)] leading-relaxed">
              F = spot × (1 + doméstica)^(63/252) ÷ (1 + externa × 90/360). Taxa externa não equivale automaticamente ao cupom cambial brasileiro.
            </p>
          </div>
        )}

        <div className={showNdfPanel ? 'xl:col-span-6 min-w-0' : 'xl:col-span-12 min-w-0'}>
          <Quant
            report={report}
            currency={currencyFilter}
            mode="volatility"
            onSelectCurrency={onSelectCurrency}
          />
        </div>
      </div>
    </div>
  );
}
