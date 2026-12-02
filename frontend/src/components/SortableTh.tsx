import React, { useId } from 'react';
import { ArrowUpDown } from 'lucide-react';
import type { OrderSortKey, OrderSortState } from '../types';

interface SortableThProps {
  sortKey: OrderSortKey;
  currentSort: OrderSortState;
  onToggle: (key: OrderSortKey) => void;
  children: React.ReactNode;
  align?: 'left' | 'right';
  className?: string;
}

/**
 * Table header cell with integrated sort toggle.
 * Places `aria-sort` on `<th>` per WAI-ARIA specification.
 */
export function SortableTh({
  sortKey,
  currentSort,
  onToggle,
  children,
  align = 'left',
  className = '',
}: SortableThProps) {
  const id = useId();
  const isActive = currentSort.key === sortKey;
  const dir = isActive ? currentSort.dir : null;
  const ariaSort =
    dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none';

  return (
    <th
      aria-sort={ariaSort}
      className={`py-2.5 px-2.5 border-b border-[var(--rl-border)] ${
        align === 'right' ? 'text-right' : 'text-left'
      } ${className}`}
    >
      <button
        id={id}
        type="button"
        onClick={() => onToggle(sortKey)}
        className={`inline-flex items-center gap-1.5 cursor-pointer select-none font-mono text-xs whitespace-nowrap focus-ring rounded px-0.5 ${
          align === 'right' ? 'justify-end' : 'justify-start'
        } ${
          isActive
            ? 'text-[var(--rl-accent-gold)]'
            : 'text-[var(--rl-text-subtle)] hover:text-[var(--rl-text-primary)]'
        }`}
      >
        <span>{children}</span>
        <ArrowUpDown
          className={`w-3 h-3 flex-shrink-0 transition-opacity ${
            isActive ? 'opacity-100' : 'opacity-40'
          }`}
          aria-hidden="true"
        />
        {isActive && (
          <span className="sr-only">
            {dir === 'asc' ? '(crescente)' : '(decrescente)'}
          </span>
        )}
      </button>
    </th>
  );
}
