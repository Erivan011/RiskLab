import React from 'react';

type Trend = 'up' | 'down' | 'neutral';

interface KpiCardProps {
  label: string;
  value: React.ReactNode;
  sub?: string;
  trend?: Trend;
  trendLabel?: string;
  accent?: boolean;
  'aria-label'?: string;
}

const TREND_CONFIG: Record<Trend, { icon: string; color: string }> = {
  up: { icon: '↑', color: '#4ADE80' },
  down: { icon: '↓', color: '#F87171' },
  neutral: { icon: '→', color: '#8B949E' },
};

/**
 * Senior-grade KPI card with optional trend indicator.
 * Replaces inline ad-hoc metric divs across the terminal.
 *
 * @example
 * <KpiCard
 *   label="Faturamento acumulado"
 *   value={brl(adjBilled)}
 *   trend="up"
 *   trendLabel="+3,2% vs mês anterior"
 * />
 */
export function KpiCard({
  label,
  value,
  sub,
  trend,
  trendLabel,
  accent = false,
  'aria-label': ariaLabel,
}: KpiCardProps) {
  const trendCfg = trend ? TREND_CONFIG[trend] : null;

  return (
    <div
      role="region"
      aria-label={ariaLabel ?? label}
      className={`bg-[#12151B] border rounded-lg p-4 flex flex-col gap-1 ${
        accent ? 'border-[#5B759B]/50' : 'border-[#262B36]'
      }`}
    >
      <span className="text-[11px] text-[#8B949E] font-mono uppercase tracking-wide leading-none">
        {label}
      </span>

      <span
        className={`font-mono text-xl leading-tight mt-1 ${
          accent ? 'text-[#C4A982]' : 'text-[#E5E5DC]'
        }`}
      >
        {value}
      </span>

      {(sub || trendCfg) && (
        <div className="flex items-center gap-2 mt-0.5">
          {trendCfg && (
            <span
              aria-label={trendLabel ?? trend}
              style={{ color: trendCfg.color }}
              className="text-xs font-mono font-bold leading-none"
            >
              {trendCfg.icon}
            </span>
          )}
          {trendLabel && (
            <span className="text-[11px] text-[#8B949E]">{trendLabel}</span>
          )}
          {sub && !trendLabel && (
            <span className="text-[11px] text-[#8B949E]">{sub}</span>
          )}
        </div>
      )}
    </div>
  );
}
