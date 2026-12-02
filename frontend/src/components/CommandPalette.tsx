import React from 'react';
import { ChevronRight, Search } from 'lucide-react';
import type { Command } from '../types';

interface CommandPaletteProps {
  isOpen: boolean;
  query: string;
  selectedIdx: number;
  actions: Command[];
  onQueryChange: (q: string) => void;
  onSelectIdx: (updater: (prev: number) => number) => void;
  onClose: () => void;
  onExecute: (cmd: Command) => void;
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
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Comando Rápido"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 bg-black/70 backdrop-blur-xs z-50 flex items-start justify-center pt-16 sm:pt-20 px-4"
    >
      <div className="w-full max-w-lg bg-[var(--rl-bg-deep)] border border-[var(--rl-border-light)] rounded-[10px] shadow-2xl overflow-hidden animate-panel">
        <div className="p-3 border-b border-[var(--rl-border)] flex items-center gap-2">
          <Search className="w-4 h-4 text-[var(--rl-accent-gold)] shrink-0" aria-hidden="true" />
          <input
            type="text"
            autoFocus
            aria-label="Buscar comando ou filtro"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (!actions.length) return;
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                onSelectIdx((i) => (i + 1) % actions.length);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                onSelectIdx((i) => (i - 1 + actions.length) % actions.length);
              } else if (e.key === 'Enter') {
                e.preventDefault();
                const chosen = actions[selectedIdx];
                if (chosen) onExecute(chosen);
              }
            }}
            placeholder="Digite um comando, fornecedor, moeda ou país..."
            className="w-full bg-transparent text-xs font-mono text-[var(--rl-text-primary)] placeholder:text-[var(--rl-text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-mono text-[var(--rl-text-subtle)] hover:text-[var(--rl-text-primary)] px-1.5 py-0.5 rounded border border-[var(--rl-border)] cursor-pointer focus-ring"
          >
            ESC
          </button>
        </div>

        <div
          role="listbox"
          aria-label="Comandos disponíveis"
          className="max-h-72 overflow-y-auto custom-scrollbar divide-y divide-[var(--rl-hairline)]"
        >
          {actions.length === 0 ? (
            <p className="px-4 py-6 text-xs font-mono text-[var(--rl-text-subtle)]">
              Nenhum comando ou filtro encontrado para &ldquo;{query.trim()}&rdquo;.
            </p>
          ) : (
            actions.map((act, i) => {
              const selected = i === selectedIdx;
              return (
                <button
                  key={act.label}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => onExecute(act)}
                  className={`w-full text-left px-4 py-3 text-xs font-mono flex items-center justify-between gap-2 cursor-pointer tab-transition ${
                    selected
                      ? 'bg-[var(--rl-bg-elevated)] text-[var(--rl-text-primary)]'
                      : 'text-[var(--rl-text-body)] hover:bg-[var(--rl-bg-elevated)] hover:text-[var(--rl-text-primary)]'
                  }`}
                >
                  <span className="truncate">{act.label}</span>
                  <ChevronRight
                    className="w-3.5 h-3.5 text-[var(--rl-accent-gold)] shrink-0"
                    aria-hidden="true"
                  />
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
