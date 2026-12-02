import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  Command,
  Download,
  Pause,
  Play,
  SlidersHorizontal,
} from 'lucide-react';
import type { TerminalTab } from '../types';
import { signedBrl } from '../data.mjs';

interface TerminalShellProps {
  activeTab: TerminalTab;
  onSelectTab: (tab: TerminalTab) => void;
  timelineIdx: number;
  currentSliceLabel: string;
  isPlayingTimeline: boolean;
  onToggleReplay: () => void;
  onScrubTimeline: (idx: number) => void;
  hedgeRatioPct: number;
  onHedgeRatioChange: (pct: number) => void;
  fxSaved: number;
  currencyFilter: string;
  onCurrencyChange: (val: string) => void;
  countryFilter: string;
  onCountryChange: (val: string) => void;
  categoryFilter: string;
  onCategoryChange: (val: string) => void;
  crossFilteredSupplier: string;
  onClearSupplier: () => void;
  activeFilterCount: number;
  onResetAllFilters: () => void;
  currencies: string[];
  countries: string[];
  categories: string[];
  filteredOrdersCount: number;
  onExportCsv: () => void;
  onOpenCommandPalette: () => void;
  datasetMeta: {
    rows: number;
    countriesCount: number;
    currenciesCount: number;
    asOf: string;
    sha256: string;
  };
  reportAsOf: string;
  pulseKey?: string;
  children: React.ReactNode;
}

const MODULES: Array<{ id: TerminalTab; num: string; label: string; sub: string }> = [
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

export function TerminalShell({
  activeTab,
  onSelectTab,
  timelineIdx,
  currentSliceLabel,
  isPlayingTimeline,
  onToggleReplay,
  onScrubTimeline,
  hedgeRatioPct,
  onHedgeRatioChange,
  fxSaved,
  currencyFilter,
  onCurrencyChange,
  countryFilter,
  onCountryChange,
  categoryFilter,
  onCategoryChange,
  crossFilteredSupplier,
  onClearSupplier,
  activeFilterCount,
  onResetAllFilters,
  currencies,
  countries,
  categories,
  filteredOrdersCount,
  onExportCsv,
  onOpenCommandPalette,
  datasetMeta,
  reportAsOf,
  children,
}: TerminalShellProps) {
  const [mobileModulesOpen, setMobileModulesOpen] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const mobileModulesButtonRef = useRef<HTMLButtonElement | null>(null);

  return (
    <div className="min-h-screen bg-[var(--rl-bg-deepest)] text-[var(--rl-text-primary)] font-sans flex flex-col selection:bg-[#5B8DEF]/30 relative">
      <div className="accent-gradient w-full shrink-0" aria-hidden="true" />

      {/* Top Institutional Utility Bar */}
      <div className="bg-[var(--rl-bg-deep)] border-b border-[var(--rl-hairline)] px-4 sm:px-5 py-2 text-[11px] font-mono flex flex-wrap items-center justify-between gap-3 text-[var(--rl-text-subtle)]">
        <div className="flex flex-wrap items-center gap-3 sm:gap-5 min-w-0 max-w-full">
          <a
            href="/"
            aria-label="RiskLab — Trade Research"
            className="rl-wordmark inline-flex items-baseline whitespace-nowrap no-underline"
          >
            RiskLab<span aria-hidden="true">.</span>
            <small>TRADE RESEARCH</small>
          </a>

          <nav
            aria-label="Navegação entre aplicações"
            className="rl-topbar-nav overflow-x-auto no-scrollbar max-w-full py-0.5 text-[11px]"
          >
            <a
              href="/"
              aria-current="page"
              className="px-2.5 py-1 rounded-[6px] bg-[var(--rl-bg-elevated)] border border-[#5B8DEF]/60 text-[var(--rl-text-primary)] font-medium whitespace-nowrap focus-ring"
            >
              Terminal
            </a>
            <a
              href="/editorial.html"
              className="px-2.5 py-1 rounded-[6px] hover:bg-[var(--rl-bg-card)] hover:text-[var(--rl-text-primary)] transition-colors whitespace-nowrap focus-ring"
            >
              Estudo Cambial
            </a>
            <a
              href="/analytics.html"
              className="px-2.5 py-1 rounded-[6px] hover:bg-[var(--rl-bg-card)] hover:text-[var(--rl-text-primary)] transition-colors whitespace-nowrap focus-ring"
            >
              Lab de Risco
            </a>
            <a
              href="/data-explorer.html"
              className="px-2.5 py-1 rounded-[6px] hover:bg-[var(--rl-bg-card)] hover:text-[var(--rl-text-primary)] transition-colors whitespace-nowrap focus-ring"
            >
              Explorador de Dados
            </a>
          </nav>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[var(--rl-bg-card)] border border-[var(--rl-hairline)] text-[10px] font-mono tabular-nums text-[var(--rl-text-body)]">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 pulse-dot" aria-hidden="true" />
            {datasetMeta.rows} POs · {datasetMeta.countriesCount} países · {datasetMeta.currenciesCount} moedas · Corte {datasetMeta.asOf}
            <span className="text-[var(--rl-text-muted)]">#{datasetMeta.sha256.slice(0, 7)}</span>
          </span>

          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[var(--rl-bg-card)] hover:bg-[var(--rl-bg-elevated)] border border-[var(--rl-border)] text-[var(--rl-text-body)] text-[11px] font-mono cursor-pointer tab-transition focus-ring"
          >
            <Command className="w-3 h-3 text-[var(--rl-accent-gold)]" aria-hidden="true" />
            <span className="hidden sm:inline">Comando Rápido</span>
            <kbd className="px-1 py-0.2 bg-[var(--rl-bg-deepest)] border border-[var(--rl-border)] rounded text-[10px] text-[var(--rl-text-subtle)]">
              Ctrl+K
            </kbd>
          </button>

          <button
            type="button"
            onClick={onToggleReplay}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-[6px] border text-[11px] font-mono tab-transition cursor-pointer focus-ring ${
              isPlayingTimeline
                ? 'bg-[var(--rl-bg-elevated)] border-[var(--rl-accent-gold)] text-[var(--rl-accent-gold)]'
                : 'bg-[var(--rl-bg-elevated)] hover:bg-[var(--rl-bg-hover)] border-[var(--rl-border-light)] text-[var(--rl-text-primary)]'
            }`}
          >
            {isPlayingTimeline ? (
              <Pause className="w-3 h-3 text-[var(--rl-accent-gold)]" aria-hidden="true" />
            ) : (
              <Play className="w-3 h-3 text-[var(--rl-accent-gold)]" aria-hidden="true" />
            )}
            <span>{isPlayingTimeline ? `Replay (${currentSliceLabel})` : '▶ Replay Jan–Out'}</span>
          </button>
        </div>
      </div>

      {/* Main Frame */}
      <div className="flex-1 flex flex-col lg:flex-row min-w-0">
        {/* Mobile Modules Toggle (< 1024px) */}
        <div className="lg:hidden bg-[var(--rl-bg-deep)] border-b border-[var(--rl-hairline)] px-4 py-2.5 flex items-center justify-between gap-2">
          <button
            ref={mobileModulesButtonRef}
            type="button"
            aria-expanded={mobileModulesOpen}
            aria-controls="terminal-modules"
            onClick={() => setMobileModulesOpen((prev) => !prev)}
            className="flex items-center gap-2 text-xs font-mono text-[var(--rl-text-body)] bg-[var(--rl-bg-card)] border border-[var(--rl-border)] px-3 py-1.5 rounded-[6px] cursor-pointer focus-ring"
          >
            <span>Módulos &amp; What-If</span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-[var(--rl-accent-gold)] transition-transform ${
                mobileModulesOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
          <span className="text-[11px] font-mono text-[var(--rl-text-subtle)] truncate">
            {activeTab.toUpperCase()}
          </span>
        </div>

        {/* Institutional Sidebar (#terminal-modules) */}
        <aside
          id="terminal-modules"
          className={`${
            mobileModulesOpen ? 'flex' : 'hidden'
          } lg:flex w-full lg:w-68 bg-[var(--rl-bg-deep)] border-b lg:border-b-0 lg:border-r border-[var(--rl-hairline)] p-4 flex-col justify-between shrink-0`}
        >
          <div className="space-y-6">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--rl-text-muted)] px-2 mb-2.5">
                MÓDULOS DE ENGENHARIA &amp; RISCO
              </div>
              <nav aria-label="Módulos do terminal" className="space-y-1">
                {MODULES.map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => {
                        onSelectTab(tab.id);
                        if (mobileModulesOpen) {
                          setMobileModulesOpen(false);
                          mobileModulesButtonRef.current?.focus();
                        }
                      }}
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
            </div>

            {/* Simuladores Paramétricos */}
            <div className="pt-4 border-t border-[var(--rl-hairline)] space-y-3">
              <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--rl-text-muted)] px-1">
                PARÂMETROS WHAT-IF
              </div>

              <div className="p-3 rounded-[8px] bg-[var(--rl-bg-card)] border border-[var(--rl-border)] space-y-2">
                <div className="flex justify-between text-[11px] font-mono">
                  <span className="text-[var(--rl-text-subtle)]">Neutralização FX hipotética:</span>
                  <span className="text-[var(--rl-accent-gold)] font-bold tabular-nums">
                    {hedgeRatioPct}%
                  </span>
                </div>
                <input
                  id="hedge-ratio-slider"
                  type="range"
                  aria-label="Neutralização FX hipotética"
                  min={0}
                  max={100}
                  step={10}
                  value={hedgeRatioPct}
                  onChange={(e) => onHedgeRatioChange(Number(e.target.value))}
                  className="w-full accent-[#5B8DEF] cursor-pointer"
                />
                <div className="flex justify-between text-[9px] font-mono text-[var(--rl-text-muted)]">
                  {[0, 50, 80, 100].map((tick) => (
                    <button
                      key={tick}
                      type="button"
                      onClick={() => onHedgeRatioChange(tick)}
                      className={`cursor-pointer hover:text-[var(--rl-accent-gold)] ${
                        hedgeRatioPct === tick ? 'text-[var(--rl-accent-gold)] font-semibold' : ''
                      }`}
                    >
                      {tick}%
                    </button>
                  ))}
                </div>
                <div className="text-[10px] font-mono tabular-nums text-[var(--rl-text-subtle)] pt-0.5">
                  Efeito FX removido: {signedBrl(fxSaved)}
                </div>
              </div>

              <p className="text-[10px] leading-relaxed text-[var(--rl-text-muted)]">
                Cenário: remove proporcionalmente o efeito FX atribuído (85% de efetividade assumida), sem precificar hedge ou alterar a execução observada.
              </p>
            </div>
          </div>

          <div className="pt-4 mt-6 border-t border-[var(--rl-hairline)] text-[11px] font-mono text-[var(--rl-text-muted)] space-y-1">
            <div className="text-[var(--rl-text-primary)] font-sans font-semibold uppercase tracking-wider">
              PORTFÓLIO / ERIVAN SANTOS
            </div>
            <div>Python · SQLite · React · Java</div>
          </div>
        </aside>

        {/* Main Analytical Workspace */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Workspace Header */}
          <header className="bg-[var(--rl-bg-deep)] border-b border-[var(--rl-hairline)] px-4 sm:px-6 py-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--rl-text-subtle)] truncate">
                  WORKSPACE / {activeTab.toUpperCase()} · CORTE {currentSliceLabel.toUpperCase()} · BCB {reportAsOf}
                </div>
                <h1 className="text-lg sm:text-xl font-semibold text-[var(--rl-text-primary)] tracking-tight mt-0.5">
                  Compras, causas e risco · Analytics Terminal
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {hedgeRatioPct > 0 && (
                  <button
                    type="button"
                    onClick={() => onHedgeRatioChange(0)}
                    className="px-2.5 py-1.5 rounded-[6px] text-xs font-mono bg-[var(--rl-bg-elevated)] text-[var(--rl-accent-gold)] border border-[#5B8DEF]/60 cursor-pointer focus-ring"
                  >
                    Hedge What-If: {hedgeRatioPct}% (85% efet.) ✕
                  </button>
                )}
                {currencyFilter !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => onCurrencyChange('ALL')}
                    className="px-2.5 py-1.5 rounded-[6px] text-xs font-mono bg-[var(--rl-bg-elevated)] text-[var(--rl-text-body)] border border-[var(--rl-border-light)] cursor-pointer focus-ring"
                  >
                    Moeda: {currencyFilter} ✕
                  </button>
                )}
                {countryFilter !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => onCountryChange('ALL')}
                    className="px-2.5 py-1.5 rounded-[6px] text-xs font-mono bg-[var(--rl-bg-elevated)] text-[var(--rl-text-body)] border border-[var(--rl-border-light)] cursor-pointer focus-ring"
                  >
                    País: {countryFilter} ✕
                  </button>
                )}
                {categoryFilter !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => onCategoryChange('ALL')}
                    className="px-2.5 py-1.5 rounded-[6px] text-xs font-mono bg-[var(--rl-bg-elevated)] text-[var(--rl-text-body)] border border-[var(--rl-border-light)] cursor-pointer focus-ring"
                  >
                    Categoria: {categoryFilter} ✕
                  </button>
                )}
                {crossFilteredSupplier !== 'ALL' && (
                  <button
                    type="button"
                    onClick={onClearSupplier}
                    className="px-2.5 py-1.5 rounded-[6px] text-xs font-mono bg-[var(--rl-bg-elevated)] text-[var(--rl-accent-gold)] border border-[var(--rl-accent-gold)]/40 cursor-pointer focus-ring"
                  >
                    Filtro Ativo: {crossFilteredSupplier} ✕
                  </button>
                )}
                {timelineIdx !== 10 && (
                  <button
                    type="button"
                    onClick={() => onScrubTimeline(10)}
                    className="px-2.5 py-1.5 rounded-[6px] text-xs font-mono bg-[var(--rl-bg-elevated)] text-[var(--rl-text-body)] border border-[var(--rl-border-light)] cursor-pointer focus-ring"
                  >
                    Corte: {currentSliceLabel} ✕
                  </button>
                )}
                <button
                  type="button"
                  onClick={onResetAllFilters}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] text-xs font-mono bg-[var(--rl-bg-card)] hover:bg-[var(--rl-bg-elevated)] text-[var(--rl-text-subtle)] hover:text-[var(--rl-text-primary)] border border-[var(--rl-border)] tab-transition cursor-pointer focus-ring"
                >
                  <span>Limpar filtros</span>
                  {activeFilterCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded bg-[var(--rl-bg-elevated)] text-[10px] text-[var(--rl-accent-gold)]">
                      {activeFilterCount}
                    </span>
                  )}
                </button>
              </div>
            </div>
          </header>

          {/* Mobile Filters Toggle (< 1024px) */}
          <div className="lg:hidden bg-[var(--rl-bg-deep)] border-b border-[var(--rl-hairline)] px-4 sm:px-6 py-2 flex items-center justify-between">
            <button
              type="button"
              aria-expanded={mobileFiltersOpen}
              aria-controls="terminal-filters"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
              className="flex items-center gap-2 text-xs font-mono text-[var(--rl-text-body)] bg-[var(--rl-bg-card)] border border-[var(--rl-border)] px-3 py-1.5 rounded-[6px] cursor-pointer focus-ring"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--rl-accent-gold)]" />
              <span>
                Filtros e corte{activeFilterCount ? ` (${activeFilterCount})` : ''}
              </span>
            </button>
            <span className="text-[11px] font-mono text-[var(--rl-text-subtle)]">
              {currentSliceLabel}
            </span>
          </div>

          {/* Filter Ribbon (#terminal-filters) */}
          <div
            id="terminal-filters"
            className={`${
              mobileFiltersOpen ? 'grid' : 'hidden'
            } lg:flex bg-[var(--rl-bg-deep)] px-4 sm:px-6 py-3 grid-cols-1 sm:grid-cols-2 flex-wrap gap-3 sm:gap-4 items-center text-xs border-b border-[var(--rl-hairline)]`}
          >
            <label className="flex items-center gap-2 text-[var(--rl-text-subtle)]">
              <span>Moeda</span>
              <select
                aria-label="Moeda"
                className="bg-[var(--rl-bg-card)] border border-[var(--rl-border-light)] text-[var(--rl-text-primary)] px-2.5 py-1.5 rounded-[6px] font-mono text-xs focus-ring"
                value={currencyFilter}
                onChange={(e) => onCurrencyChange(e.target.value)}
              >
                <option value="ALL">Todas</option>
                {currencies.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-2 text-[var(--rl-text-subtle)]">
              <span>País de origem</span>
              <select
                aria-label="País de origem"
                className="bg-[var(--rl-bg-card)] border border-[var(--rl-border-light)] text-[var(--rl-text-primary)] px-2.5 py-1.5 rounded-[6px] font-mono text-xs focus-ring"
                value={countryFilter}
                onChange={(e) => onCountryChange(e.target.value)}
              >
                <option value="ALL">Todos</option>
                {countries.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-2 text-[var(--rl-text-subtle)]">
              <span>Categoria</span>
              <select
                aria-label="Categoria"
                className="bg-[var(--rl-bg-card)] border border-[var(--rl-border-light)] text-[var(--rl-text-primary)] px-2.5 py-1.5 rounded-[6px] font-mono text-xs focus-ring"
                value={categoryFilter}
                onChange={(e) => onCategoryChange(e.target.value)}
              >
                <option value="ALL">Todas</option>
                {categories.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>

            <label className="flex gap-2 items-center text-[var(--rl-text-subtle)]">
              <span className="whitespace-nowrap">Corte mensal</span>
              <input
                aria-label="Corte mensal"
                type="range"
                min="1"
                max="10"
                value={timelineIdx}
                onChange={(e) => onScrubTimeline(Number(e.target.value))}
                className="accent-[#D4B483] cursor-pointer"
              />
              <span className="px-2 py-0.5 rounded bg-[var(--rl-bg-card)] border border-[var(--rl-border)] font-mono tabular-nums text-[11px] text-[var(--rl-text-body)] whitespace-nowrap">
                {currentSliceLabel} ({timelineIdx}/10)
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-3 lg:ml-auto">
              <a
                className="text-[var(--rl-accent-gold)] hover:text-[#E7CFA6] underline font-mono text-xs focus-ring"
                href="/purchase-research.json"
                download
              >
                Base JSON ↓
              </a>
              <button
                type="button"
                onClick={onExportCsv}
                disabled={filteredOrdersCount === 0}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] border border-[var(--rl-border-light)] bg-[var(--rl-bg-card)] hover:bg-[var(--rl-bg-elevated)] text-[var(--rl-accent-gold)] font-mono tabular-nums disabled:opacity-40 cursor-pointer tab-transition focus-ring"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Exportar CSV ({filteredOrdersCount})</span>
              </button>
            </div>
          </div>

          {/* Main Body */}
          <main
            className="p-4 sm:p-6 space-y-6 flex-1 min-w-0 animate-panel bg-[radial-gradient(ellipse_at_top_right,rgba(91,141,239,0.08),transparent_55%)]"
            key={activeTab}
          >
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
