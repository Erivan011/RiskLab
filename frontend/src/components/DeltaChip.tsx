import React from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { signedCompactBrl } from '../utils/format';

interface DeltaChipProps {
  /** The delta value in BRL */
  value: number;
  /** Format function (defaults to signed compact BRL) */
  format?: (n: number) => string;
  /** Show inline or as a standalone chip */
  inline?: boolean;
}

/**
 * Color-coded delta chip: emerald for negative (savings), coral for positive (cost overrun).
 * Uses centralized signedCompactBrl and prevents +- / -+ sign glitches.
 */
export function DeltaChip({ value, format = signedCompactBrl, inline = false }: DeltaChipProps) {
  const safeValue = !Number.isFinite(value) || Object.is(value, -0) ? 0 : value;
  const isNeutral = safeValue === 0 || Math.abs(safeValue) < 0.005;
  const isPositive = !isNeutral && safeValue > 0;

  const formatted = format(isNeutral ? 0 : safeValue)
    .replace(/\+-/g, '-')
    .replace(/-\+/g, '-');

  const color = isNeutral
    ? { text: '#94A3B8', bg: 'transparent', border: 'transparent' }
    : isPositive
    ? {
        text: '#F87171',
        bg: 'rgba(248, 113, 113, 0.10)',
        border: 'rgba(248, 113, 113, 0.28)',
      }
    : {
        text: '#34D399',
        bg: 'rgba(52, 211, 153, 0.10)',
        border: 'rgba(52, 211, 153, 0.28)',
      };

  const Icon = isNeutral ? Minus : isPositive ? TrendingUp : TrendingDown;

  if (inline) {
    return (
      <span
        style={{ color: color.text }}
        className="font-mono tabular-nums text-xs inline-flex items-center gap-1 whitespace-nowrap"
      >
        <Icon className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
        {formatted}
      </span>
    );
  }

  return (
    <span
      style={{ color: color.text, background: color.bg, borderColor: color.border }}
      className="font-mono tabular-nums text-[10px] inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] border leading-none whitespace-nowrap"
    >
      <Icon className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
      {formatted}
    </span>
  );
}
