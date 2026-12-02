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
  up: { icon: '↑', color: '#34D399' },
  down: { icon: '↓', color: '#F87171' },
  neutral: { icon: '→', color: '#94A3B8' },
};

const TONE_STYLES: Record<
  KpiTone,
  { borderTop: string; valueText: string; barFill: string }
> = {
  blue: {
    borderTop: 'border-t-2 border-t-[#5B8DEF]',
    valueText: 'text-[#F8FAFC]',
    barFill: 'bg-[#5B8DEF]',
  },
  gold: {
    borderTop: 'border-t-2 border-t-[#D4B483]',
    valueText: 'text-[#D4B483]',
    barFill: 'bg-[#D4B483]',
  },
  emerald: {
    borderTop: 'border-t-2 border-t-emerald-400/80',
    valueText: 'text-[#F8FAFC]',
    barFill: 'bg-emerald-400/85',
  },
  amber: {
    borderTop: 'border-t-2 border-t-amber-400/80',
    valueText: 'text-[#D4B483]',
    barFill: 'bg-amber-400/85',
  },
  danger: {
    borderTop: 'border-t-2 border-t-red-400/80',
    valueText: 'text-red-300',
    barFill: 'bg-red-400/85',
  },
};

const BADGE_STYLES: Record<BadgeTone, string> = {
  low: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300',
  med: 'bg-amber-500/10 border-amber-500/30 text-amber-300',
  high: 'bg-red-500/10 border-red-500/30 text-red-300',
  info: 'bg-[#5B8DEF]/10 border-[#5B8DEF]/30 text-[#93B4D4]',
  gold: 'bg-[#D4B483]/12 border-[#D4B483]/35 text-[#D4B483]',
};

/**
 * Institutional Hero KPI card supporting semantic accent bars, icon slots,
 * threshold badges, benchmark comparisons, and utilization/progress tracks.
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
      className={`rl-kpi-card glass-card hover-glow p-4 flex flex-col justify-between gap-2.5 ${toneCfg.borderTop}`}
    >
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--rl-text-subtle)] truncate">
          {label}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {badge && (
            <span
              className={`px-1.5 py-0.5 rounded-[4px] border text-[10px] font-mono leading-none whitespace-nowrap ${BADGE_STYLES[badgeTone]}`}
            >
              {badge}
            </span>
          )}
          {icon}
        </div>
      </div>

      <div
        className={`text-xl sm:text-2xl font-bold font-mono tabular-nums tracking-tight whitespace-nowrap ${toneCfg.valueText}`}
      >
        {value}
        {secondaryValue && (
          <span className="text-sm font-normal text-[var(--rl-text-subtle)] ml-1.5">
            {secondaryValue}
          </span>
        )}
      </div>

      {(benchmarkLeft || benchmarkRight || clampedPct !== null || footerNote || sub || trendCfg) && (
        <div className="space-y-1.5">
          {(benchmarkLeft || benchmarkRight) && (
            <div className="flex justify-between items-center gap-2 text-[11px] font-mono tabular-nums text-[var(--rl-text-subtle)]">
              <span className="truncate">{benchmarkLeft}</span>
              {benchmarkRight && (
                <span className="text-[var(--rl-text-body)] shrink-0">{benchmarkRight}</span>
              )}
            </div>
          )}

          {clampedPct !== null && (
            <div className="relative w-full h-1.5 bg-[var(--rl-bg-deepest)] border border-[var(--rl-hairline)] rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${barToneCfg.barFill}`}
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
            <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[var(--rl-text-muted)]">
              <div className="flex items-center gap-1.5 min-w-0 truncate">
                {trendCfg && (
                  <span
                    aria-label={trendLabel ?? trend}
                    style={{ color: trendCfg.color }}
                    className="font-bold leading-none"
                  >
                    {trendCfg.icon}
                  </span>
                )}
                {trendLabel && <span className="truncate">{trendLabel}</span>}
                {sub && !trendLabel && <span className="truncate">{sub}</span>}
                {footerNote && !trendLabel && !sub && (
                  <span className="truncate">{footerNote}</span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
