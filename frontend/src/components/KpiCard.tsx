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
  up: { icon: '↑', color: '#10B981' },
  down: { icon: '↓', color: '#EF4444' },
  neutral: { icon: '→', color: '#9CA3AF' },
};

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
    borderTop: 'border-t-2 border-t-[#3B82F6]',
    valueText: 'text-[#E0F2FE]',
    barFill: 'bg-[#3B82F6]',
    labelColor: 'text-[#93C5FD]',
  },
  gold: {
    borderTop: 'border-t-2 border-t-[#F59E0B]',
    valueText: 'text-[#FEF3C7]',
    barFill: 'bg-[#F59E0B]',
    labelColor: 'text-[#FDE68A]',
  },
  emerald: {
    borderTop: 'border-t-2 border-t-[#10B981]',
    valueText: 'text-[#ECFDF5]',
    barFill: 'bg-[#10B981]',
    labelColor: 'text-[#A7F3D0]',
  },
  amber: {
    borderTop: 'border-t-2 border-t-[#F59E0B]',
    valueText: 'text-[#FEF3C7]',
    barFill: 'bg-[#F59E0B]',
    labelColor: 'text-[#FDE68A]',
  },
  danger: {
    borderTop: 'border-t-2 border-t-[#EF4444]',
    valueText: 'text-[#FEE2E2]',
    barFill: 'bg-[#EF4444]',
    labelColor: 'text-[#FECACA]',
  },
};

const BADGE_STYLES: Record<BadgeTone, string> = {
  low: 'bg-emerald-500/20 border-emerald-500/30 text-emerald-300',
  med: 'bg-amber-500/20 border-amber-500/30 text-amber-300',
  high: 'bg-red-500/20 border-red-500/30 text-red-300',
  info: 'bg-[#3B82F6]/20 border-[#3B82F6]/30 text-[#93C5FD]',
  gold: 'bg-[#F59E0B]/20 border-[#F59E0B]/30 text-[#FDE68A]',
};

/**
 * Institutional Hero KPI card supporting semantic accent bars, icon slots,
 * threshold badges, benchmark comparisons, and utilization/progress tracks.
 * Enhanced for better readability and visual hierarchy.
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
        <span className="text-[11px] font-mono uppercase tracking-wider font-medium" style={{ color: toneCfg.labelColor }}>
          {label}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {badge && (
            <span
              className={`px-1.5 py-0.5 rounded-[6px] border text-[10px] font-mono leading-none whitespace-nowrap font-medium ${BADGE_STYLES[badgeTone]}`}
            >
              {badge}
            </span>
          )}
          {icon}
        </div>
      </div>

      <div
        className={`text-2xl sm:text-2.5xl font-bold font-mono tabular-nums tracking-tight whitespace-nowrap ${toneCfg.valueText}`}
        style={{ lineHeight: '1.1' }}
      >
        {value}
        {secondaryValue && (
          <span className="text-base font-normal text-[var(--rl-text-subtle)] ml-2 block font-medium">
            {secondaryValue}
          </span>
        )}
      </div>

      {(benchmarkLeft || benchmarkRight || clampedPct !== null || footerNote || sub || trendCfg) && (
        <div className="space-y-1.5">
          {(benchmarkLeft || benchmarkRight) && (
            <div className="flex justify-between items-center gap-2 text-[11px] font-mono tabular-nums text-[var(--rl-text-subtle)]">
              <span className="truncate font-medium">{benchmarkLeft}</span>
              {benchmarkRight && (
                <span className="text-[var(--rl-text-body)] shrink-0 font-medium">{benchmarkRight}</span>
              )}
            </div>
          )}

          {clampedPct !== null && (
            <div className="relative w-full h-2 bg-[var(--rl-bg-deepest)] border border-[var(--rl-hairline)] rounded-full overflow-hidden">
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
            <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[var(--rl-text-muted)]">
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