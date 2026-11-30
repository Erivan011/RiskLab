import { useEffect, useRef, useState } from 'react';

/**
 * Debounces a rapidly-changing value.
 * Returns the stabilized value after `delayMs` ms of no changes.
 *
 * @example
 * const debouncedSearch = useDebounce(searchInput, 250);
 */
export function useDebounce<T>(value: T, delayMs = 250): T {
  const [debounced, setDebounced] = useState<T>(value);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setDebounced(value), delayMs);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [value, delayMs]);

  return debounced;
}
