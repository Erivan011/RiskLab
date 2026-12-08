import React from 'react';

type Trend = 'up' | 'down' | 'neutral';
type KpiTone = 'blue' | 'gold' | 'emerald' | 'amber' | 'danger';
type BadgeTone = 'low' | 'med' | 'high' | 'info' | 'gold';

export interface KpiCardProps {
  label: string;
  value: React.ReactNode;
  secondaryValue?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: KpiTone;
  badge?: React.ReactNode;
  badgeTone?: BadgeTone;
  benchmarkLeft?: React.ReactNode;
  benchmarkRight?: React.ReactNode;
  progressPct?: number;
  progressTone?: KpiTone;
  thresholdTickPct?: number;
  footerNote?: React.ReactNode;
  sub?: string;
  trend?: Trend;
  trendLabel?: string;
  accent?: boolean;
  'aria-label'?: string;
}

const TREND_CONFIG: Record<Trend, { icon: string; color: string }> = {
  up: { icon: '↑', color: 'var(--rl-risk-low)' },
  down: { icon: '↓', color: 'var(--rl-risk-high)' },
  neutral: { icon: '→', color: 'var(--rl-text-muted)' },
};

/**
 * Tono → tokens do design system institucional (--rl-accent-*).
 * Substitui os hex hardcoded que divergiam do sistema (gold #D4B483, blue #5B8DEF).
 */
const TONE_STYLES: Record<
  KpiTone,
  {
    borderTop: string;
    valueText: string;
    barFill: string;
    labelColor: string;
  }
> = {
  blue: {
    borderTop: 'border-t-2 border-t-[var(--rl-accent-blue)]',
    valueText: 'text-[var(--rl-accent-blue)]',
    barFill: 'bg-[var(--rl-accent-blue)]',
    labelColor: 'text-[var(--rl-text-body)]',
  },
  gold: {
    borderTop: 'border-t-2 border-t-[var(--rl-accent-gold)]',
    valueText: 'text-[var(--rl-accent-gold)]',
    barFill: 'bg-[var(--rl-accent-gold)]',
    labelColor: 'text-[var(--rl-text-body)]',
  },
  emerald: {
    borderTop: 'border-t-2 border-t-[var(--rl-accent-emerald)]',
    valueText: 'text-[var(--rl-accent-emerald)]',
    barFill: 'bg-[var(--rl-accent-emerald)]',
    labelColor: 'text-[var(--rl-text-body)]',
  },
  amber: {
    borderTop: 'border-t-2 border-t-[var(--rl-risk-med)]',
    valueText: 'text-[var(--rl-risk-med)]',
    barFill: 'bg-[var(--rl-risk-med)]',
    labelColor: 'text-[var(--rl-text-body)]',
  },
  danger: {
    borderTop: 'border-t-2 border-t-[var(--rl-accent-danger)]',
    valueText: 'text-[var(--rl-accent-danger)]',
    barFill: 'bg-[var(--rl-accent-danger)]',
    labelColor: 'text-[var(--rl-text-body)]',
  },
};

/**
 * Badge → tokens semânticos de risco (--rl-risk-*), com background/borda translúcidos
 * via color-mix para manter o vidro institucional.
 */
const BADGE_STYLES: Record<BadgeTone, string> = {
  low: 'bg-[color-mix(in_srgb,var(--rl-risk-low)_18%,transparent)] border-[color-mix(in_srgb,var(--rl-risk-low)_40%,transparent)] text-[var(--rl-risk-low)]',
  med: 'bg-[color-mix(in_srgb,var(--rl-risk-med)_18%,transparent)] border-[color-mix(in_srgb,var(--rl-risk-med)_40%,transparent)] text-[var(--rl-risk-med)]',
  high: 'bg-[color-mix(in_srgb,var(--rl-risk-high)_18%,transparent)] border-[color-mix(in_srgb,var(--rl-risk-high)_40%,transparent)] text-[var(--rl-risk-high)]',
  info: 'bg-[color-mix(in_srgb,var(--rl-accent-blue)_18%,transparent)] border-[color-mix(in_srgb,var(--rl-accent-blue)_40%,transparent)] text-[var(--rl-accent-blue)]',
  gold: 'bg-[color-mix(in_srgb,var(--rl-accent-gold)_18%,transparent)] border-[color-mix(in_srgb,var(--rl-accent-gold)_40%,transparent)] text-[var(--rl-accent-gold)]',
};

/**
 * Institutional Hero KPI card.
 * Unificado no design system --rl-*: accents, semântica de risco, raios e sombras.
 * Hierarquia: label → valor grande → benchmarks → barra de progresso.
 */
export function KpiCard({
  label,
  value,
  secondaryValue,
  icon,
  tone,
  badge,
  badgeTone = 'info',
  benchmarkLeft,
  benchmarkRight,
  progressPct,
  progressTone,
  thresholdTickPct,
  footerNote,
  sub,
  trend,
  trendLabel,
  accent = false,
  'aria-label': ariaLabel,
}: KpiCardProps) {
  const resolvedTone: KpiTone = tone ?? (accent ? 'gold' : 'blue');
  const toneCfg = TONE_STYLES[resolvedTone];
  const barToneCfg = TONE_STYLES[progressTone ?? resolvedTone];
  const trendCfg = trend ? TREND_CONFIG[trend] : null;
  const clampedPct =
    typeof progressPct === 'number' && Number.isFinite(progressPct)
      ? Math.min(100, Math.max(0, progressPct))
      : null;

  return (
    <div
      role="region"
      aria-label={ariaLabel ?? label}
      className={`rl-kpi-card glass-card hover-glow p-4 flex flex-col justify-between gap-3 ${toneCfg.borderTop}`}
    >
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span
          className="text-xs font-mono uppercase tracking-widest font-semibold"
          style={{ color: toneCfg.labelColor }}
        >
          {label}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          {badge && (
            <span
              className={`px-2 py-0.5 rounded-[var(--rl-radius-pill)] border text-xs font-mono leading-none whitespace-nowrap font-semibold ${BADGE_STYLES[badgeTone]}`}
            >
              {badge}
            </span>
          )}
          {icon}
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <div
          className="text-2xl font-bold font-mono tabular-nums tracking-tight"
          style={{ color: toneCfg.valueText, lineHeight: '1.05' }}
        >
          {value}
        </div>
        {secondaryValue && (
          <span className="text-sm font-medium text-[var(--rl-text-subtle)]">
            {secondaryValue}
          </span>
        )}
      </div>

      {(benchmarkLeft || benchmarkRight || clampedPct !== null || footerNote || sub || trendCfg) && (
        <div className="flex flex-col gap-2">
          {(benchmarkLeft || benchmarkRight) && (
            <div className="flex justify-between items-center gap-2 text-xs font-mono tabular-nums">
              {benchmarkLeft && (
                <span className="truncate font-medium text-[var(--rl-text-subtle)]">
                  {benchmarkLeft}
                </span>
              )}
              {benchmarkRight && (
                <span className="text-[var(--rl-text-body)] shrink-0 font-semibold">
                  {benchmarkRight}
                </span>
              )}
            </div>
          )}

          {clampedPct !== null && (
            <div
              role="progressbar"
              aria-valuenow={clampedPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={label}
              className="relative w-full h-2 bg-[var(--rl-bg-deepest)] border border-[var(--rl-hairline)] rounded-full overflow-hidden"
            >
              <div
                className={`h-full transition-all duration-500 ease-out ${barToneCfg.barFill}`}
                style={{ width: `${clampedPct}%` }}
              />
              {typeof thresholdTickPct === 'number' && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 w-0.5 bg-[var(--rl-text-primary)]/70"
                  style={{ left: `${Math.min(100, Math.max(0, thresholdTickPct))}%` }}
                />
              )}
            </div>
          )}

          {(footerNote || sub || trendCfg) && (
            <div className="flex items-center justify-between gap-2 text-xs font-mono text-[var(--rl-text-muted)]">
              <div className="flex items-center gap-1.5 min-w-0 truncate">
                {trendCfg && (
                  <span
                    aria-label={trendLabel ?? trend}
                    style={{ color: trendCfg.color }}
                    className="font-bold text-base leading-none"
                  >
                    {trendCfg.icon}
                  </span>
                )}
                {trendLabel && <span className="truncate font-medium">{trendLabel}</span>}
                {sub && !trendLabel && <span className="truncate font-medium">{sub}</span>}
                {footerNote && !trendLabel && !sub && (
                  <span className="truncate font-medium">{footerNote}</span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}