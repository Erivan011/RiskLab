import React from 'react';
import type { OrderStatus } from '../types';
import { STATUS_COLOR, STATUS_LABELS } from '../types';

interface StatusBadgeProps {
  status: OrderStatus;
  compact?: boolean;
}

/**
 * Color-coded semantic badge for purchase order status.
 * Uses design-token colors from types.ts so they stay in sync.
 */
export function StatusBadge({ status, compact = false }: StatusBadgeProps) {
  const { bg, text, border } = STATUS_COLOR[status];
  const label = STATUS_LABELS[status];

  return (
    <span
      aria-label={label}
      style={{ background: bg, color: text, borderColor: border }}
      className={`inline-flex items-center font-mono border rounded-[4px] leading-none whitespace-nowrap ${
        compact ? 'text-[9px] px-1.5 py-0.5' : 'text-[10px] px-2 py-1'
      }`}
    >
      <span
        aria-hidden="true"
        className="w-1.5 h-1.5 rounded-full mr-1.5 flex-shrink-0"
        style={{ background: text }}
      />
      {label}
    </span>
  );
}
