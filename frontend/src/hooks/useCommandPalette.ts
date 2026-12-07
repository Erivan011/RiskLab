import { useCallback, useEffect, useRef, useState } from 'react';

export interface UseCommandPaletteOptions {
  initialOpen?: boolean;
  initialQuery?: string;
  onEscapeFallback?: () => void;
}

/**
 * Manages focus-trap aware open/close for dialogs and drawers.
 * Saves the previously-focused element and restores it on close.
 */
export function useFocusRestore() {
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const saveFocus = useCallback(() => {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      previousFocusRef.current = document.activeElement;
    }
  }, []);

  const restoreFocus = useCallback(() => {
    const el = previousFocusRef.current;
    previousFocusRef.current = null;
    if (el && typeof el.focus === 'function') {
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => el.focus());
      } else {
        el.focus();
      }
    }
  }, []);

  return { saveFocus, restoreFocus };
}

/**
 * Manages the Command Palette (Ctrl+K / Cmd+K / Escape).
 */
export function useCommandPalette(options: UseCommandPaletteOptions = {}) {
  const {
    initialOpen = false,
    initialQuery = '',
    onEscapeFallback,
  } = options;

  const [isOpen, setIsOpen] = useState(initialOpen);
  const [query, setQuery] = useState(initialQuery);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const { saveFocus, restoreFocus } = useFocusRestore();

  const open = useCallback(() => {
    saveFocus();
    setSelectedIdx(0);
    setIsOpen(true);
  }, [saveFocus]);

  const close = useCallback(
    (clearQuery = false) => {
      setIsOpen(false);
      if (clearQuery) setQuery('');
      restoreFocus();
    },
    [restoreFocus]
  );

  // Reset selection on query / open change
  useEffect(() => {
    setSelectedIdx(0);
  }, [query, isOpen]);

  // Ctrl+K / Cmd+K and Escape (only in browser)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isOpen) close();
        else open();
      } else if (e.key === 'Escape') {
        if (isOpen) {
          e.preventDefault();
          close();
        } else if (onEscapeFallback) {
          onEscapeFallback();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, open, close, onEscapeFallback]);

  return { isOpen, query, selectedIdx, setQuery, setSelectedIdx, open, close, toggle: () => { if (isOpen) close(); else open(); } };
}
