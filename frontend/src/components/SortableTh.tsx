import React, { useId } from 'react';
import { ArrowUpDown } from 'lucide-react';
import type { OrderSortKey, OrderSortState } from '../types';

interface SortableThProps {
  sortKey: OrderSortKey;
  currentSort: OrderSortState;
  onToggle: (key: OrderSortKey) => void;
  children: React.ReactNode;
  className?: string;
}

/**
 * Table header cell with integrated sort toggle.
 * Shows directional icon and communicates state to screen readers.
 */
export function SortableTh({
  sortKey,
  currentSort,
  onToggle,
  children,
  className = '',
}: SortableThProps) {
  const id = useId();
  const isActive = currentSort.key === sortKey;
  const dir = isActive ? currentSort.dir : null;

  return (
    <th className={`p-3 border-b border-[#262B36] ${className}`}>
      <button
        id={id}
        type="button"
        aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'}
        onClick={() => onToggle(sortKey)}
        className={`flex items-center gap-1.5 cursor-pointer select-none font-mono text-xs whitespace-nowrap ${
          isActive ? 'text-[#C4A982]' : 'text-[#8B949E] hover:text-[#E5E5DC]'
        }`}
      >
        {children}
        <ArrowUpDown
          className={`w-3 h-3 flex-shrink-0 transition-opacity ${
            isActive ? 'opacity-100' : 'opacity-30'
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
