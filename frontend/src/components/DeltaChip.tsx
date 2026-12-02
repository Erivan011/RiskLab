import React from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';

interface DeltaChipProps {
  /** The delta value in BRL */
  value: number;
  /** Format function (defaults to signed BRL) */
  format?: (n: number) => string;
  /** Show inline or as a standalone chip */
  inline?: boolean;
}

const signedBrl = (n: number) => {
  const abs = Math.abs(n);
  const sign = n > 0 ? '+' : n < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}R$ ${(abs / 1_000_000).toFixed(1).replace('.', ',')}M`;
  if (abs >= 1_000) return `${sign}R$ ${Math.round(abs / 1_000)}k`;
  return `${sign}R$ ${Math.round(abs)}`;
};

/**
 * Color-coded delta chip: green for positive (savings), red for negative (overrun).
 * Includes a trend icon for quick scanning.
 */
export function DeltaChip({ value, format = signedBrl, inline = false }: DeltaChipProps) {
  const isPositive = value > 0;
  const isNeutral = value === 0 || Object.is(value, -0);

  const color = isNeutral
    ? { text: '#8B949E', bg: 'transparent', border: 'transparent' }
    : isPositive
    ? { text: '#F87171', bg: 'rgba(239,68,68,0.08)', border: 'rgba(239,68,68,0.25)' }
    : { text: '#4ADE80', bg: 'rgba(34,197,94,0.08)', border: 'rgba(34,197,94,0.25)' };

  const Icon = isNeutral ? Minus : isPositive ? TrendingUp : TrendingDown;

  if (inline) {
    return (
      <span style={{ color: color.text }} className="font-mono text-xs inline-flex items-center gap-1 whitespace-nowrap">
        <Icon className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
        {format(value)}
      </span>
    );
  }

  return (
    <span
      style={{ color: color.text, background: color.bg, borderColor: color.border }}
      className="font-mono text-[10px] inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] border leading-none whitespace-nowrap"
    >
      <Icon className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
      {format(value)}
    </span>
  );
}
