import { useCallback, useMemo, useState } from 'react';
import type { DataScope } from '../types';

export interface FiltersState {
  currencyFilter: string;
  countryFilter: string;
  categoryFilter: string;
  crossFilteredSupplier: string;
}

export interface FiltersActions {
  setCurrencyFilter: (v: string) => void;
  setCountryFilter: (v: string) => void;
  setCategoryFilter: (v: string) => void;
  setCrossFilteredSupplier: (v: string) => void;
  setPair: (country: string, currency: string) => void;
  resetFilters: () => void;
  scope: DataScope;
  activeFilterCount: number;
}

/**
 * Manages cross-filter state: currency, country, category and supplier.
 * Derives the memoized `scope` object used by data-access functions and
 * the `activeFilterCount` for the UI badge.
 */
export function useFilters(
  timelineIdx: number,
  onResetExtra?: () => void,
  initialCurrency = 'ALL'
): FiltersState & FiltersActions {
  const [currencyFilter, setCurrencyFilter] = useState(initialCurrency);
  const [countryFilter, setCountryFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [crossFilteredSupplier, setCrossFilteredSupplier] = useState('ALL');

  const setPair = useCallback((country: string, currency: string) => {
    setCountryFilter(country);
    setCurrencyFilter(currency);
  }, []);

  const resetFilters = useCallback(() => {
    setCurrencyFilter('ALL');
    setCountryFilter('ALL');
    setCategoryFilter('ALL');
    setCrossFilteredSupplier('ALL');
    onResetExtra?.();
  }, [onResetExtra]);

  const scope: DataScope = useMemo(
    () => ({
      currency: currencyFilter === 'ALL' ? '' : currencyFilter,
      category: categoryFilter === 'ALL' ? '' : categoryFilter,
      supplier: crossFilteredSupplier === 'ALL' ? '' : crossFilteredSupplier,
      country: countryFilter === 'ALL' ? '' : countryFilter,
    }),
    [currencyFilter, categoryFilter, crossFilteredSupplier, countryFilter]
  );

  const activeFilterCount =
    (currencyFilter !== 'ALL' ? 1 : 0) +
    (countryFilter !== 'ALL' ? 1 : 0) +
    (categoryFilter !== 'ALL' ? 1 : 0) +
    (crossFilteredSupplier !== 'ALL' ? 1 : 0) +
    (timelineIdx !== 10 ? 1 : 0);

  return {
    currencyFilter,
    countryFilter,
    categoryFilter,
    crossFilteredSupplier,
    setCurrencyFilter,
    setCountryFilter,
    setCategoryFilter,
    setCrossFilteredSupplier,
    setPair,
    resetFilters,
    scope,
    activeFilterCount,
  };
}
