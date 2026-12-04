/**
 * CommandPalette - Palette de comandos estilo VS Code
 * Substitui o TerminalShell.tsx legado
 */
import React, { useEffect, useRef, useState } from 'react';

export interface CommandPaletteProps {
  isOpen: boolean;
  query: string;
  selectedIdx: number;
  actions: Array<{
    label: string;
    keywords?: string | string[];
    run: () => void;
  }>;
  onQueryChange: (query: string) => void;
  onSelectIdx: (idx: number) => void;
  onClose: () => void;
  onExecute?: () => void;
}

export function CommandPalette({
  isOpen,
  query,
  selectedIdx,
  actions,
  onQueryChange,
  onSelectIdx,
  onClose,
  onExecute,
}: CommandPaletteProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [filteredActions, setFilteredActions] = useState(actions.slice(0, 10));

  // Focar input quando aberto
  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  // Filtrar actions por query
  useEffect(() => {
    if (!query.trim()) {
      setFilteredActions(actions.slice(0, 10));
      return;
    }
    
    const q = query.toLowerCase();
    const filtered = actions.filter(action => 
      action.label.toLowerCase().includes(q) ||
      (action.keywords && (Array.isArray(action.keywords) 
          ? action.keywords.some((k: string) => k.toLowerCase().includes(q))
          : action.keywords.toLowerCase().includes(q)))
    ).slice(0, 10);
    
    setFilteredActions(filtered);
    onSelectIdx(0);
  }, [query, actions]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen) return;
    
    switch (e.key) {
      case 'Escape':
        e.preventDefault();
        onClose();
        break;
      case 'ArrowDown':
        e.preventDefault();
        onSelectIdx(prev => Math.min(prev + 1, filteredActions.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        onSelectIdx(prev => Math.max(prev - 1, 0));
        break;
      case 'Enter':
        e.preventDefault();
        if (filteredActions[selectedIdx]) {
          filteredActions[selectedIdx].run();
          onExecute?.();
          onClose();
        }
        break;
    }
  };

  const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    onQueryChange(e.target.value);
  };

  if (!isOpen) return null;

  return (
    <div 
      className="rl-cmd-palette rl-absolute rl-top-full rl-left-0 rl-right-0 rl-m-auto rl-z-[100]"
      style={{
        position: 'fixed',
        top: '20%',
        left: '50%',
        transform: 'translateX(-50%)',
        width: 'min(90vw, 600px)',
        maxHeight: '60vh',
        background: 'var(--rl-bg-elevated)',
        borderRadius: 'var(--rl-radius-lg)',
        boxShadow: 'var(--rl-shadow-xl)',
        zIndex: 100,
      }}
    >
      <div className="rl-flex rl-items-center rl-p-3 rl-border-b rl-border-default">
        <svg className="w-4 h-4 rl-text-muted mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 1116.65 16.65z" />
        </svg>
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          placeholder="Digite um comando..."
          className="rl-flex-1 rl-bg-transparent rl-outline-none rl-text-primary rl-ph-2"
          style={{ fontFamily: 'var(--rl-font-mono)' }}
        />
        <span className="rl-text-sm rl-text-muted rl-mr-2">
          ⌘K
        </span>
      </div>
      
      <div className="rl-overflow-y-auto rl-max-h-60">
        {filteredActions.length === 0 ? (
          <div className="rl-p-4 rl-text-center rl-text-muted rl-text-sm">
            Nenhum comando encontrado
          </div>
        ) : (
          filteredActions.map((action, idx) => (
            <button
              key={action.label}
              onClick={() => {
                action.run();
                onExecute?.();
                onClose();
              }}
              className={`rl-w-full rl-flex rl-items-center rl-gap-3 rl-p-3 rl-text-left transition-colors ${
                idx === selectedIdx ? 'rl-bg-accent-blue-dim' : 'rl-hover:bg-default'
              }`}
            >
              <span className="rl-flex-1 rl-text-left">{action.label}</span>
              {idx === selectedIdx && (
                <span className="rl-text-xs rl-text-muted">↓</span>
              )}
            </button>
          ))
        )}
      </div>
    </div>
  );
}