import React, { useMemo, useState } from 'react';
import type { PurchaseOrder, OrderStatusFilter, OrderSortKey, OrderSortState } from '../types';
import { useDebounce } from './useDebounce';

export interface OrdersFilterState {
  orderSearch: string;
  orderStatusFilter: OrderStatusFilter;
  orderSort: OrderSortState;
  orderLimit: number;
  debouncedSearch: string;
}

export interface OrdersFilterActions {
  setOrderSearch: (v: string) => void;
  setOrderStatusFilter: (v: OrderStatusFilter) => void;
  toggleSort: (key: OrderSortKey) => void;
  loadMore: () => void;
  resetOrderLimit: () => void;
}

const PAGE_SIZE = 30;

const normalizeText = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function filterAndSortOrders(
  ordersList: PurchaseOrder[],
  {
    search,
    status,
    sort,
  }: {
    search: string;
    status: OrderStatusFilter;
    sort: OrderSortState;
  }
): PurchaseOrder[] {
  const q = normalizeText(search.trim());
  const filtered = ordersList.filter((po) => {
    if (status !== 'ALL' && po.status !== status) return false;
    if (!q) return true;
    const hay = normalizeText(`${po.poId} ${po.sku} ${po.supplier} ${po.category}`);
    return hay.includes(q);
  });

  const factor = sort.dir === 'asc' ? 1 : -1;
  return [...filtered].sort((a, b) => {
    const av = a[sort.key as keyof PurchaseOrder];
    const bv = b[sort.key as keyof PurchaseOrder];
    if (typeof av === 'number' && typeof bv === 'number') {
      return (av - bv) * factor;
    }
    return String(av).localeCompare(String(bv)) * factor;
  });
}

/**
 * Encapsulates order search, filtering, sorting and pagination.
 * Uses debounced search to avoid re-filtering on every keystroke.
 */
export function useOrders(filteredOrders: PurchaseOrder[], resetDeps: unknown[]) {
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<OrderStatusFilter>('ALL');
  const [orderSort, setOrderSort] = useState<OrderSortState>({
    key: 'orderDate',
    dir: 'desc',
  });
  const [orderLimit, setOrderLimit] = useState(PAGE_SIZE);

  const debouncedSearch = useDebounce(orderSearch, 200);

  // Reset pagination when any filter/sort/dep changes
  React.useEffect(() => {
    setOrderLimit(PAGE_SIZE);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...resetDeps, debouncedSearch, orderStatusFilter, orderSort]);

  const toggleSort = (key: OrderSortKey) => {
    setOrderSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'poId' || key === 'orderDate' ? 'asc' : 'desc' }
    );
  };

  const loadMore = () => setOrderLimit((l) => l + PAGE_SIZE);
  const resetOrderLimit = () => setOrderLimit(PAGE_SIZE);

  const visibleOrders = useMemo(
    () =>
      filterAndSortOrders(filteredOrders, {
        search: debouncedSearch,
        status: orderStatusFilter,
        sort: orderSort,
      }),
    [filteredOrders, debouncedSearch, orderStatusFilter, orderSort]
  );

  const orderStatusCounts = useMemo(() => {
    const counts: Record<OrderStatusFilter, number> = {
      ALL: filteredOrders.length,
      OVERDUE_PENDING: 0,
      DELIVERED_LATE: 0,
      DELIVERED_ON_TIME: 0,
      PENDING: 0,
    };
    for (const po of filteredOrders) counts[po.status] += 1;
    return counts;
  }, [filteredOrders]);

  return {
    orderSearch,
    orderStatusFilter,
    orderSort,
    orderLimit,
    debouncedSearch,
    visibleOrders,
    orderStatusCounts,
    setOrderSearch,
    setOrderStatusFilter,
    toggleSort,
    loadMore,
    resetOrderLimit,
  };
}
