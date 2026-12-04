/**
 * TabNavigation - Navegação por módulos usando design system tokens.css
 * Componente controlado: o estado da aba ativa vive no App.tsx.
 */
import type { TerminalTab } from '../../types';

export interface TabItem {
  id: TerminalTab;
  num: string;
  label: string;
  sub: string;
}

export const MODULE_TABS: TabItem[] = [
  {
    id: 'overview',
    num: '01',
    label: '1. Compras & Cascata Shapley',
    sub: 'Visão geral + Replay temporal',
  },
  {
    id: 'basel_backtest',
    num: '02',
    label: '2. Backtest cronológico (Kupiec)',
    sub: 'Cornish-Fisher + t-Student ES',
  },
  {
    id: 'ndf_carry_garch',
    num: '03',
    label: '3. Hedge NDF (CDI) & GARCH(1,1)',
    sub: 'Juros manuais + Volatilidade',
  },
  {
    id: 'suppliers_orders',
    num: '04',
    label: '4. Fornecedores & Raio-X PO',
    sub: 'Cross-filter + Gaveta lateral',
  },
  {
    id: 'global',
    num: '05',
    label: '5. Países & moedas',
    sub: 'Concentração + Matriz de origens',
  },
  {
    id: 'sql_java_parity',
    num: '06',
    label: '6. Pipeline & Rastreabilidade',
    sub: 'Python · SQLite · React · Java',
  },
];

interface TabNavigationProps {
  activeTab: TerminalTab;
  onSelectTab: (tab: TerminalTab) => void;
}

export function TabNavigation({ activeTab, onSelectTab }: TabNavigationProps) {
  return (
    <nav aria-label="Módulos do terminal" className="space-y-1">
      {MODULE_TABS.map((tab) => {
        const active = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            aria-current={active ? 'page' : undefined}
            onClick={() => onSelectTab(tab.id)}
            className={`relative w-full text-left px-3 py-2.5 rounded-[6px] tab-transition cursor-pointer border focus-ring ${
              active
                ? 'bg-[var(--rl-bg-elevated)] border-[#5B8DEF]/55 text-[var(--rl-text-primary)]'
                : 'bg-transparent border-transparent text-[var(--rl-text-subtle)] hover:text-[var(--rl-text-primary)] hover:bg-[var(--rl-bg-card)]'
            }`}
          >
            {active && (
              <span
                aria-hidden="true"
                className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-r bg-[var(--rl-accent-gold)]"
              />
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium leading-snug">{tab.label}</span>
              <span className="text-[9px] font-mono text-[var(--rl-text-muted)] shrink-0">
                {tab.num}
              </span>
            </div>
            <div className="text-[10px] font-mono text-[var(--rl-text-muted)] mt-0.5">
              {tab.sub}
            </div>
          </button>
        );
      })}
    </nav>
  );
}