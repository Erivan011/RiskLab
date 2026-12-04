# RiskLab → RixLab: Especificação de Refatoração para Nível Sênior

## Visão Geral
Transformar o RiskLab (terminal de risco financeiro funcional) em **RixLab** — uma plataforma de risco de nível sênior, pronta para portfólio de carreira em dados quantitativos, com arquitetura limpa, observabilidade completa, testes de propriedade, CI/CD maduro e inteligência contínua.

---

## 1. Arquitetura Alvo (Clean Architecture + DDD)

### Domínios (Bounded Contexts)
```
src/
├── domain/
│   ├── risk/           # VaR, ES, Backtesting, GARCH, Monte Carlo
│   ├── purchases/      # Pipeline, Shapley, Suppliers, Orders
│   ├── market/         # BCB/SGS, FX, Forward curves, Volatility
│   └── hedging/        # NDF, CDI/SOFR, Hedge ratios, Carry
├── application/
│   ├── use_cases/      # Orchestration services
│   ├── ports/          # Interfaces (repositories, external APIs)
│   └── dto/            # Data Transfer Objects
├── infrastructure/
│   ├── persistence/    # DuckDB/PostgreSQL + Alembic migrations
│   ├── external/       # BCB Client, Render/Cloudflare adapters
│   ├── observability/  # OpenTelemetry, structured logging
│   └── config/         # Pydantic Settings + feature flags
├── interfaces/
│   ├── api/            # FastAPI (replaces worker/server.mjs)
│   ├── cli/            # Typer commands for pipelines
│   └── web/            # React/TypeScript (Vite + Tailwind v4)
└── shared/
    ├── kernel/         # Value objects, entities, events
    └── utils/          # Pure functions, date helpers
```

### Princípios
- **Dependency Rule**: Domain não conhece Infrastructure
- **Ports & Adapters**: Interfaces em `application/ports`, implementações em `infrastructure/`
- **Single Responsibility**: Cada módulo tem uma razão para mudar
- **Testability**: Domain 100% testável sem mocks externos

---

## 2. Python: Quantitative Engine (risklab/)

### 2.1 Pacote Instalável Moderno
```toml
# pyproject.toml
[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

[project]
name = "rixlab-risk"
version = "2.0.0"
description = "Quantitative risk engine for RixLab"
readme = "README.md"
requires-python = ">=3.11"
dependencies = [
    "numpy>=2.0",
    "pandas>=2.2",
    "scipy>=1.13",
    "arch>=6.2",           # GARCH MLE
    "statsmodels>=0.14",   # Advanced stats
    "pydantic>=2.7",
    "pydantic-settings>=2.3",
    "duckdb>=1.0",
    "alembic>=1.13",
    "great-expectations>=0.18",
    "mlflow>=2.15",
    "structlog>=24.1",
    "opentelemetry-api>=1.25",
    "opentelemetry-sdk>=1.25",
]

[project.optional-dependencies]
dev = [
    "pytest>=8.2",
    "pytest-cov>=5.0",
    "hypothesis>=6.100",        # Property-based testing
    "pytest-benchmark>=4.0",
    "ruff>=0.5",
    "mypy>=1.10",
    "pre-commit>=3.7",
]
docs = ["mkdocs-material", "mkdocstrings[python]"]

[tool.ruff]
line-length = 100
target-version = "py311"
lint.select = ["E", "F", "I", "N", "W", "UP", "B", "C4", "PTH", "T20", "PER", "RUF", "SIM", "TID", "ARG", "FLY", "NPY", "PD", "PYI", "TCH", "TRY", "ERA", "LOG", "PIE", "PT", "Q", "RET", "SLF", "SLOT", "TRV", "U", "YTT"]

[tool.mypy]
python_version = "3.11"
strict = true
warn_return_any = true
warn_unused_ignores = true
disallow_untyped_defs = true
```

### 2.2 Domain Models (risk/)
```python
# domain/risk/value_objects.py
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Literal

@dataclass(frozen=True, slots=True)
class ConfidenceLevel:
    value: float
    def __post_init__(self):
        if not 0.9 < self.value < 1.0:
            raise ValueError("Confidence must be in (0.9, 1.0)")

@dataclass(frozen=True, slots=True)
class RiskForecast:
    date: date
    model: Literal["gaussian", "cornish_fisher", "student", "historical", "ewma", "garch"]
    var: Decimal
    es: Decimal
    confidence: ConfidenceLevel
    training_end: date

@dataclass(frozen=True, slots=True)
class BacktestResult:
    model: str
    observations: int
    breaches: int
    breach_rate: float
    expected_breaches: float
    kupiec_pvalue: float
    independence_pvalue: float | None
    conditional_pvalue: float | None
    quantile_loss: float
    interpretation: str
```

### 2.3 GARCH(1,1) com MLE Real
```python
# domain/risk/garch.py
from arch import arch_model
import numpy as np
from dataclasses import dataclass

@dataclass(frozen=True, slots=True)
class GARCHResult:
    omega: float
    alpha: float
    beta: float
    log_likelihood: float
    aic: float
    bic: float
    conditional_vol: np.ndarray
    forecast_vol: float

def fit_garch_mle(returns: np.ndarray, dist: str = "normal") -> GARCHResult:
    """Fit GARCH(1,1) via Maximum Likelihood Estimation."""
    am = arch_model(returns * 100, vol="Garch", p=1, q=1, dist=dist)
    res = am.fit(update_freq=0, show_warning=False)
    return GARCHResult(
        omega=res.params["omega"],
        alpha=res.params["alpha[1]"],
        beta=res.params["beta[1]"],
        log_likelihood=res.loglikelihood,
        aic=res.aic,
        bic=res.bic,
        conditional_vol=res.conditional_volatility / 100,
        forecast_vol=float(res.forecast(horizon=1).variance.iloc[-1, 0] ** 0.5 / 100),
    )

def compare_models(returns: np.ndarray) -> dict[str, GARCHResult]:
    """Compare GARCH variants via AIC/BIC."""
    return {
        "normal": fit_garch_mle(returns, "normal"),
        "studentst": fit_garch_mle(returns, "studentst"),
        "ged": fit_garch_mle(returns, "ged"),
    }
```

### 2.4 Property-Based Tests (Hypothesis)
```python
# tests/test_risk_properties.py
from hypothesis import given, strategies as st, settings
import numpy as np
import pytest
from rixlab_risk.domain.risk import risk_forecasts, coverage_tests

@given(
    returns=st.lists(st.floats(min_value=-0.2, max_value=0.2, allow_nan=False, allow_infinity=False),
                     min_size=300, max_size=1000),
    confidence=st.floats(min_value=0.95, max_value=0.999),
)
@settings(max_examples=100, deadline=None)
def test_var_monotonicity(returns, confidence):
    """VaR should be monotonic in confidence level."""
    arr = np.array(returns)
    var_95 = risk_forecasts(pd.Series(arr), confidence=0.95).var.iloc[-1]
    var_99 = risk_forecasts(pd.Series(arr), confidence=0.99).var.iloc[-1]
    assert var_99 >= var_95  # Higher confidence = higher VaR

@given(
    breaches=st.lists(st.booleans(), min_size=50, max_size=500),
)
def test_kupiec_pvalue_range(breaches):
    """Kupiec p-value must be in [0, 1]."""
    result = coverage_tests(breaches, expected_rate=0.01)
    assert 0 <= result["kupiec_pvalue"] <= 1
```

---

## 3. Pipeline de Dados (Purchases)

### 3.1 Data Contracts (Great Expectations)
```python
# infrastructure/persistence/expectations/purchase_suite.yaml
expectation_suite_name: "purchase_pipeline_v2"
expectations:
  - expectation_type: "expect_table_columns_to_match_ordered_list"
    kwargs:
      column_list: ["id", "sku", "category", "supplier", "currency", "order_date",
                    "promised_date", "delivery_date", "due_date", "paid_date",
                    "budget_qty", "actual_qty", "budget_price", "actual_price",
                    "budget_fx", "actual_fx", "budget_brl", "actual_brl", "country",
                    "row_sha256"]
  - expectation_type: "expect_column_values_to_be_unique"
    kwargs: {column: "id"}
  - expectation_type: "expect_column_values_to_not_be_null"
    kwargs: {column: "id"}
  - expectation_type: "expect_column_values_to_be_between"
    kwargs: {column: "actual_qty", min_value: 1}
  - expectation_type: "expect_column_values_to_be_between"
    kwargs: {column: "actual_fx", min_value: 0.001}
  - expectation_type: "expect_column_pair_values_to_be_equal"
    kwargs: {column_A: "budget_brl", column_B: "actual_brl", condition_parser: "great_expectations"}
```

### 3.2 Pipeline Idempotente com Versionamento
```python
# application/use_cases/purchase_pipeline.py
from dataclasses import dataclass
from pathlib import Path
import hashlib
import json
from datetime import date, timezone

@dataclass(frozen=True, slots=True)
class PipelineRun:
    executed_at: str
    rows: int
    sha256: str
    changed_rows: int
    version: str  # semantic version of pipeline logic

class PurchasePipeline:
    def __init__(self, repo: PurchaseRepository, validator: DataValidator):
        self.repo = repo
        self.validator = validator

    def run(self, output_path: Path, db_path: Path, version: str) -> PipelineRun:
        rows = self._generate()
        payload_hash = hashlib.sha256(json.dumps(rows, sort_keys=True).encode()).hexdigest()
        
        # Idempotent upsert with row-level SHA
        changed = self.repo.upsert_rows(rows, payload_hash)
        
        # Validate data quality
        self.validator.validate(rows)
        
        run = PipelineRun(
            executed_at=datetime.now(timezone.utc).isoformat(),
            rows=len(rows),
            sha256=payload_hash,
            changed_rows=changed,
            version=version,
        )
        self.repo.record_run(run)
        self._export_artifact(rows, run, output_path)
        return run
```

---

## 4. Frontend: Terminal RixLab (React + TypeScript)

### 4.1 Design System Próprio (RixLab Tokens)
```css
/* frontend/src/styles/tokens.css — Complete token set */
:root {
  /* --------------------------------------------------------------------------
     Color System — Semantic tokens only, no raw hex in components
     ------------------------------------------------------------------------- */

  /* Backgrounds (luminance stacking: void → base → panel → elevated → hover → active) */
  --rl-bg-void:        #030406;   /* Deepest canvas — marketing, hero */
  --rl-bg-base:        #0a0f1a;   /* Page background — default */
  --rl-bg-panel:       #0f172a;   /* Sidebar, panels, cards */
  --rl-bg-elevated:    #151e35;   /* Elevated surfaces, dropdowns, modals */
  --rl-bg-hover:       #1e2d4d;   /* Hover state for interactive surfaces */
  --rl-bg-active:      #2a3f5f;   /* Active/pressed state */

  /* Borders — semi-transparent white on dark (Linear approach) */
  --rl-border-subtle:  rgba(255,255,255,0.04);
  --rl-border-default: rgba(255,255,255,0.08);
  --rl-border-strong:  rgba(255,255,255,0.14);
  --rl-border-focus:   var(--rl-accent-blue);
  --rl-border-error:   var(--rl-accent-danger);

  /* Text — never pure white, prevents eye strain (Linear lesson) */
  --rl-text-primary:   #f1f5f9;   /* Headlines, critical numbers */
  --rl-text-secondary: #cbd5e1;   /* Body text, descriptions */
  --rl-text-muted:     #64748b;   /* Metadata, timestamps, secondary */
  --rl-text-subtle:    #475569;   /* Placeholders, disabled, de-emphasized */
  --rl-text-inverse:   #030406;   /* Text on accent backgrounds */

  /* Brand Accent — single chromatic color (Linear discipline) */
  --rl-accent-blue:    #3b82f6;   /* Primary CTA, links, active states */
  --rl-accent-blue-glow: #60a5fa; /* Hover, focus rings */
  --rl-accent-blue-dim:  rgba(59,130,246,0.12); /* Subtle backgrounds */

  /* Semantic Status Colors (fintech trust signals) */
  --rl-accent-emerald: #10b981;   /* Success, long, positive P&L */
  --rl-accent-emerald-dim: rgba(16,185,129,0.12);
  --rl-accent-amber:   #f59e0b;   /* Warning, attention, near-breach */
  --rl-accent-amber-dim: rgba(245,158,11,0.12);
  --rl-accent-danger:  #ef4444;   /* Error, breach, short, negative P&L */
  --rl-accent-danger-dim: rgba(239,68,68,0.12);
  --rl-accent-gold:    #fbbf24;   /* Highlight, premium, carry */
  --rl-accent-gold-dim: rgba(251,191,36,0.12);

  /* Currency-specific accents (subtle, for data density) */
  --rl-currency-usd:   #10b981;
  --rl-currency-eur:   #3b82f6;
  --rl-currency-brl:   #f59e0b;
  --rl-currency-gbp:   #8b5cf6;
  --rl-currency-jpy:   #ef4444;

  /* --------------------------------------------------------------------------
     Typography — Inter Variable + JetBrains Mono
     OpenType features: cv01 (single-story a), ss03 (geometric)
     ------------------------------------------------------------------------- */

  --rl-font-ui:        'Inter Variable', 'Inter', system-ui, -apple-system,
                       'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
  --rl-font-mono:      'JetBrains Mono', ui-monospace, SFMono-Regular,
                       Menlo, Monaco, Consolas, 'Liberation Mono', monospace;

  /* Font feature settings — enabled globally on UI font */
  --rl-font-features:  'cv01', 'ss03';

  /* Type Scale — Fluid, responsive, negative tracking at display sizes */
  --rl-text-display-xl: clamp(48px, 5vw, 72px);
  --rl-text-display-lg: clamp(40px, 4vw, 64px);
  --rl-text-display:    clamp(32px, 3.5vw, 48px);
  --rl-text-h1:         clamp(28px, 2.5vw, 36px);
  --rl-text-h2:         clamp(22px, 2vw, 28px);
  --rl-text-h3:         20px;
  --rl-text-body-lg:    18px;
  --rl-text-body:       16px;
  --rl-text-body-sm:    15px;
  --rl-text-caption:    13px;
  --rl-text-micro:      11px;

  /* Weights — Three tier system (Linear) */
  --rl-weight-light:    300;
  --rl-weight-regular:  400;
  --rl-weight-medium:   510;  /* Signature emphasis weight */
  --rl-weight-semibold: 590;  /* Strong emphasis */
  /* No 700 — max is 590 */

  /* Line Heights */
  --rl-leading-tight:   1.00;
  --rl-leading-snug:    1.15;
  --rl-leading-normal:  1.50;
  --rl-leading-relaxed: 1.60;

  /* Letter Spacing — Negative at display, normal below 16px */
  --rl-tracking-tightest: -0.022em;
  --rl-tracking-tighter:  -0.022em;
  --rl-tracking-tight:    -0.022em;
  --rl-tracking-snug:     -0.022em;
  --rl-tracking-normal:   0;
  --rl-tracking-wide:     0.01em;

  /* --------------------------------------------------------------------------
     Spacing — 8px base unit with micro-adjustments (Linear scale)
     ------------------------------------------------------------------------- */
  --rl-space-1:   1px;  --rl-space-2:   2px;  --rl-space-3:   4px;
  --rl-space-4:   7px;  --rl-space-5:   8px;  --rl-space-6:   11px;
  --rl-space-7:   12px; --rl-space-8:   16px; --rl-space-9:   19px;
  --rl-space-10:  20px; --rl-space-11:  22px; --rl-space-12:  24px;
  --rl-space-13:  28px; --rl-space-14:  32px; --rl-space-15:  35px;
  --rl-space-16:  40px; --rl-space-18:  48px; --rl-space-20:  64px;
  --rl-space-24:  80px;

  /* --------------------------------------------------------------------------
     Border Radius — Linear scale
     ------------------------------------------------------------------------- */
  --rl-radius-micro:   2px;      /* Inline badges, toolbar buttons */
  --rl-radius-sm:      4px;      /* Small containers */
  --rl-radius-default: 6px;      /* Buttons, inputs, functional */
  --rl-radius-card:    8px;      /* Cards, dropdowns, popovers */
  --rl-radius-panel:   12px;     /* Panels, featured cards */
  --rl-radius-large:   22px;     /* Large panels */
  --rl-radius-pill:    9999px;   /* Chips, filter pills */
  --rl-radius-circle:  50%;      /* Icon buttons, avatars */

  /* --------------------------------------------------------------------------
     Depth & Elevation — Luminance stacking + chromatic shadows (Stripe)
     ------------------------------------------------------------------------- */
  --rl-shadow-micro:   0 1px 2px rgba(0,0,0,0.15);
  --rl-shadow-sm:      0 2px 4px rgba(0,0,0,0.2);
  --rl-shadow-card:    0 4px 12px rgba(0,0,0,0.25), 0 0 0 1px var(--rl-border-subtle);
  --rl-shadow-elevated: 0 12px 28px rgba(0,0,0,0.35), 0 0 0 1px var(--rl-border-default);
  --rl-shadow-modal:   0 24px 48px rgba(0,0,0,0.45), 0 0 0 1px var(--rl-border-strong), 0 0 0 4px rgba(59,130,246,0.15);
  --rl-shadow-focus:   0 0 0 3px var(--rl-accent-blue-dim);
  --rl-shadow-inset:   inset 0 2px 8px rgba(0,0,0,0.3);

  /* Chromatic shadows for brand elevation (Stripe inspired) */
  --rl-shadow-brand:   0 20px 40px -20px rgba(59,130,246,0.25), 0 10px 20px -10px rgba(0,0,0,0.2);
  --rl-shadow-emerald: 0 20px 40px -20px rgba(16,185,129,0.2), 0 10px 20px -10px rgba(0,0,0,0.2);
  --rl-shadow-danger:  0 20px 40px -20px rgba(239,68,68,0.2), 0 10px 20px -10px rgba(0,0,0,0.2);

  /* --------------------------------------------------------------------------
     Transitions
     ------------------------------------------------------------------------- */
  --rl-transition-fast:   80ms cubic-bezier(0.4, 0, 0.2, 1);
  --rl-transition-base:   120ms cubic-bezier(0.4, 0, 0.2, 1);
  --rl-transition-slow:   200ms cubic-bezier(0.4, 0, 0.2, 1);
  --rl-transition-spring: 300ms cubic-bezier(0.34, 1.56, 0.64, 1);

  /* --------------------------------------------------------------------------
     Z-Index Scale
     ------------------------------------------------------------------------- */
  --rl-z-base:      0;
  --rl-z-dropdown:  100;
  --rl-z-sticky:    200;
  --rl-z-overlay:   300;
  --rl-z-modal:     400;
  --rl-z-popover:   500;
  --rl-z-toast:     600;
  --rl-z-tooltip:   700;
}

/* Light Mode — Automatic via prefers-color-scheme + manual toggle */
@media (prefers-color-scheme: light) { /* ... */ }
[data-theme="light"] { /* ... */ }
```

### 4.1.1 UI/UX Decisions & Rationale

| Decisão | Justificativa | Referência |
|---------|---------------|------------|
| **Dark-mode native** | Reduz fadiga ocular em sessões longas de análise; padrão em ferramentas quant (Bloomberg, Linear, Vercel) | Linear, Stripe |
| **Luminance stacking (6 níveis)** | Hierarquia visual clara sem depender de cor; profundidade percebida via brilho | Linear |
| **Single chromatic accent (blue)** | Disciplina visual; evita "natal" de cores; azul = ação/brand, semânticas = risco | Linear, Stripe |
| **Semantic colors only for risk signals** | Emerald=ganho/longo, Amber=atenção/near-breach, Danger=breach/prejuízo, Gold=carry/premium | Fintech conventions |
| **No pure white text (#f1f5f9)** | Previne halos e strain em fundo escuro; melhor legibilidade prolongada | Linear |
| **Inter Variable + cv01/ss03** | Single-story 'a' melhora leitura em tamanhos pequenos; ss03 geométrico para números | Stripe, Vercel |
| **JetBrains Mono + tabular-nums** | Alinhamento vertical de colunas numéricas; essencial para tabelas de risco | Quant UX |
| **Fluid type scale (clamp)** | Responsivo sem breakpoints; escala contínua mobile→desktop | Modern CSS |
| **Negative tracking at display sizes** | Aperto óptico em tamanhos grandes; equilíbrio visual | Typography best practice |
| **Three-weight system (300/400/510/590)** | Sem 700; peso 510 como "signature emphasis" distinto do 500 padrão | Linear |
| **8px base spacing + micro-steps** | Ritmo visual consistente; micro-ajustes (7, 11, 19px) para densidade de dados | Linear |
| **Border radius scale (micro→pill→circle)** | Linguagem de forma consistente; pill para chips/filtros, circle para icon buttons | Systematic design |
| **Chromatic shadows (brand/emerald/danger)** | Elevação com identidade; sombra azul em modais/primary, verde/vermelha em feedback | Stripe |
| **Ghost buttons as default** | Ações secundárias não competem com primárias; Linear pattern | Linear |
| **Focus-visible only + 3px brand ring** | Acessível (WCAG 2.4.7); não polui UI para usuários de mouse | a11y best practice |
| **Command Palette (⌘K) as primary nav** | Power-user first; descoberta progressiva; extensível via registry | Linear, Superhuman, VS Code |
| **Zustand persistence: preferences only** | Não persistir derived state (timeline, filters derivados); evita hidratação stale | React state best practice |
| **PWA: CacheFirst artifacts, NetworkFirst API** | Dados históricos imutáveis → cache agressivo; API mutável → freshness | Workbox patterns |
| **Tabular numerals everywhere** | Alinhamento de decimais em KPIs, tabelas, deltas; evita "dança" de números | Quant UX |
| **Status dots with glow** | Sinal de confiança fintech; percepção imediata de estado (breach/ok/warning) | Bloomberg, TradingView |
| **Micro copy: caption/micro (11-13px) uppercase + tracking-wide** | Metadados legíveis sem competir com dados; hierarquia tipográfica clara | Stripe |

### 4.2 State Management (Zustand + Persistence)
```typescript
// frontend/src/stores/useRiskLabStore.ts
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

interface RiskLabState {
  // Timeline
  timelineIdx: number;
  isPlaying: boolean;
  scrubTo: (idx: number) => void;
  toggleReplay: () => void;
  
  // Filters (cross-filtering)
  currencyFilter: string;
  countryFilter: string;
  categoryFilter: string;
  crossFilteredSupplier: string;
  setCurrencyFilter: (c: string) => void;
  // ...
  
  // Hedge Simulation
  hedgeRatioPct: number;
  cdiRatePct: number;
  sofrCupomPct: number;
  setHedgeRatioPct: (p: number) => void;
  
  // Command Palette
  commandOpen: boolean;
  commandQuery: string;
  openCommandPalette: () => void;
  closeCommandPalette: () => void;
  
  // Persistence: only user preferences, not derived state
}

export const useRiskLabStore = create<RiskLabState>()(
  persist(
    (set, get) => ({
      timelineIdx: 10,
      isPlaying: false,
      scrubTo: (idx) => set({ timelineIdx: Math.max(1, Math.min(10, idx)) }),
      toggleReplay: () => set({ isPlaying: !get().isPlaying }),
      
      currencyFilter: 'ALL',
      countryFilter: 'ALL',
      categoryFilter: 'ALL',
      crossFilteredSupplier: 'ALL',
      setCurrencyFilter: (c) => set({ currencyFilter: c }),
      // ...
      
      hedgeRatioPct: 0,
      cdiRatePct: 11.25,
      sofrCupomPct: 4.85,
      setHedgeRatioPct: (p) => set({ hedgeRatioPct: Math.max(0, Math.min(100, p)) }),
      
      commandOpen: false,
      commandQuery: '',
      openCommandPalette: () => set({ commandOpen: true }),
      closeCommandPalette: () => set({ commandOpen: false, commandQuery: '' }),
    }),
    {
      name: 'risklab-preferences',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        hedgeRatioPct: state.hedgeRatioPct,
        cdiRatePct: state.cdiRatePct,
        sofrCupomPct: state.sofrCupomPct,
        currencyFilter: state.currencyFilter,
        countryFilter: state.countryFilter,
        categoryFilter: state.categoryFilter,
      }),
    }
  )
);
```

### 4.3 Command Palette Extensível
```typescript
// frontend/src/commands/registry.ts
type CommandAction = () => void;

interface Command {
  id: string;
  label: string;
  keywords: string[];
  run: CommandAction;
  category: 'navigation' | 'simulation' | 'analysis' | 'export' | 'custom';
}

class CommandRegistry {
  private commands: Map<string, Command> = new Map();
  
  register(command: Command) {
    this.commands.set(command.id, command);
  }
  
  unregister(id: string) {
    this.commands.delete(id);
  }
  
  getAll(): Command[] {
    return Array.from(this.commands.values());
  }
  
  search(query: string): Command[] {
    const q = query.toLowerCase();
    return this.getAll().filter(cmd => 
      cmd.label.toLowerCase().includes(q) ||
      cmd.keywords.some(k => k.toLowerCase().includes(q))
    );
  }
}

export const commandRegistry = new CommandRegistry();

// Built-in commands registration
commandRegistry.register({
  id: 'nav.overview',
  label: 'Ir para: Compras & Cascata Shapley',
  keywords: 'overview compras shapley cascata resumo',
  run: () => useRiskLabStore.getState().setActiveTab('overview'),
  category: 'navigation',
});
```

### 4.4 PWA + Offline-First
```typescript
// frontend/src/sw.ts (Workbox)
import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching';
import { registerRoute, NavigationRoute } from 'workbox-routing';
import { NetworkFirst, CacheFirst, StaleWhileRevalidate } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Artifacts (JSON data) - Cache First, expire in 30 days
registerRoute(
  ({ url }) => url.pathname.endsWith('.json'),
  new CacheFirst({
    cacheName: 'risklab-artifacts',
    plugins: [
      new ExpirationPlugin({ maxEntries: 50, maxAgeSeconds: 30 * 24 * 60 * 60 }),
    ],
  })
);

// API calls - Network First, fallback to cache
registerRoute(
  ({ url }) => url.pathname.startsWith('/api/'),
  new NetworkFirst({
    cacheName: 'risklab-api',
    plugins: [new ExpirationPlugin({ maxEntries: 100, maxAgeSeconds: 5 * 60 })],
  })
);

// Navigation - Stale While Revalidate
registerRoute(
  ({ request }) => request.mode === 'navigate',
  new StaleWhileRevalidate({ cacheName: 'risklab-pages' })
);
```

---

## 5. Infraestrutura & Observabilidade

### 5.1 CI/CD GitHub Actions
```yaml
# .github/workflows/ci.yml
name: CI/CD
on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]
  schedule:
    - cron: '0 2 * * *'  # Daily backtest run

env:
  PYTHON_VERSION: '3.12'
  NODE_VERSION: '22'

jobs:
  lint-and-typecheck:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v3
      - run: uv sync --all-extras
      - run: uv run ruff check .
      - run: uv run mypy .
      - uses: actions/setup-node@v4
        with: { node-version: ${{ env.NODE_VERSION }} }
      - run: npm ci
      - run: npm run lint
      - run: npx tsc --noEmit

  test-python:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        python-version: ['3.11', '3.12', '3.13']
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v3
        with: { python-version: ${{ matrix.python-version }} }
      - run: uv sync --all-extras
      - run: uv run pytest --cov=rixlab_risk --cov-report=xml
      - uses: codecov/codecov-action@v4

  test-javascript:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        node-version: ['20', '22', '24']
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: ${{ matrix.node-version }} }
      - run: npm ci
      - run: npm test
      - run: npx playwright test

  security:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v3
      - run: uv run bandit -r src/
      - uses: actions/setup-node@v4
      - run: npm audit --audit-level=high
      - uses: github/codeql-action/init@v3
      - uses: github/codeql-action/analyze@v3

  build-and-deploy-preview:
    needs: [lint-and-typecheck, test-python, test-javascript, security]
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm run build
      - uses: cloudflare/wrangler-action@v3
        with: { apiToken: ${{ secrets.CF_API_TOKEN }} }
        env: { ENVIRONMENT: preview }

  deploy-production:
    needs: [lint-and-typecheck, test-python, test-javascript, security]
    if: github.ref == 'refs/heads/main' && github.event_name == 'push'
    runs-on: ubuntu-latest
    environment: production
    steps:
      - uses: actions/checkout@v4
      - run: npm run build
      - uses: cloudflare/wrangler-action@v3
        with: { apiToken: ${{ secrets.CF_API_TOKEN }} }
        env: { ENVIRONMENT: production }
      - name: Deploy Python to Render
        run: |
          curl -X POST ${{ secrets.RENDER_DEPLOY_HOOK }}

  daily-backtest:
    if: github.event_name == 'schedule'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v3
      - run: uv sync --all-extras
      - run: uv run python -m rixlab_risk.cli backtest --alert-on-failure
        env:
          SLACK_WEBHOOK: ${{ secrets.SLACK_WEBHOOK }}
          TELEGRAM_BOT_TOKEN: ${{ secrets.TELEGRAM_BOT_TOKEN }}
```

### 5.2 OpenTelemetry Instrumentation
```python
# infrastructure/observability/tracing.py
from opentelemetry import trace
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor
from opentelemetry.instrumentation.sqlalchemy import SQLAlchemyInstrumentor
import structlog

def setup_telemetry(service_name: str = "risklab") -> None:
    provider = TracerProvider()
    provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
    trace.set_tracer_provider(provider)
    
    # Auto-instrumentation
    FastAPIInstrumentor.instrument()
    HTTPXClientInstrumentor.instrument()
    SQLAlchemyInstrumentor.instrument()
    
    # Structured logging
    structlog.configure(
        processors=[
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso"),
            structlog.processors.JSONRenderer(),
        ],
        wrapper_class=structlog.make_filtering_bound_logger(20),  # INFO
    )

# Usage in domain code
tracer = trace.get_tracer(__name__)

@tracer.start_as_current_span("garch_fit")
def fit_garch_mle(returns: np.ndarray) -> GARCHResult:
    with tracer.start_as_current_span("mle_optimization") as span:
        span.set_attribute("returns.length", len(returns))
        # ... fitting logic
        span.set_attribute("aic", result.aic)
        return result
```

---

## 6. Inteligência Contínua ("Smarter Every Second")

### 6.1 Model Registry (MLflow)
```python
# application/use_cases/model_registry.py
import mlflow
from mlflow.tracking import MlflowClient

class RiskModelRegistry:
    def __init__(self, tracking_uri: str = "sqlite:///mlflow.db"):
        mlflow.set_tracking_uri(tracking_uri)
        self.client = MlflowClient()
    
    def register_garch(self, result: GARCHResult, returns_hash: str, metrics: dict) -> str:
        with mlflow.start_run() as run:
            mlflow.log_params({
                "omega": result.omega,
                "alpha": result.alpha,
                "beta": result.beta,
                "dist": "normal",
            })
            mlflow.log_metrics({
                "log_likelihood": result.log_likelihood,
                "aic": result.aic,
                "bic": result.bic,
                **metrics,
            })
            mlflow.set_tag("returns_hash", returns_hash)
            mlflow.set_tag("model_type", "GARCH(1,1)")
            
            model_uri = f"runs:/{run.info.run_id}/model"
            mv = mlflow.register_model(model_uri, "RiskLab-GARCH")
            return mv.version
    
    def get_best_model(self, metric: str = "aic") -> GARCHResult | None:
        versions = self.client.search_model_versions("name='RiskLab-GARCH'")
        best = min(versions, key=lambda v: float(v.tags.get(metric, float('inf'))))
        run = self.client.get_run(best.run_id)
        return GARCHResult(
            omega=run.data.params["omega"],
            alpha=run.data.params["alpha"],
            beta=run.data.params["beta"],
            log_likelihood=run.data.metrics["log_likelihood"],
            aic=run.data.metrics["aic"],
            bic=run.data.metrics["bic"],
            conditional_vol=np.array([]),
            forecast_vol=0.0,
        )
```

### 6.2 Automated Backtest Alerting
```python
# application/use_cases/backtest_scheduler.py
import asyncio
from datetime import date
import httpx

class BacktestScheduler:
    def __init__(self, registry: RiskModelRegistry, notifier: AlertNotifier):
        self.registry = registry
        self.notifier = notifier
    
    async def run_daily_backtest(self) -> None:
        """Fetch latest BCB data, run backtest, alert if model degrades."""
        # 1. Fetch fresh BCB data
        market_data = await self._fetch_bcb_snapshot()
        
        # 2. Run walk-forward backtest
        results = run_walkforward_backtest(market_data)
        
        # 3. Check Kupiec p-values
        alerts = []
        for currency, models in results.items():
            for model_name, result in models.items():
                if result.kupiec_pvalue < 0.05:
                    alerts.append(
                        f"🚨 **Model Alert**: {currency} {model_name} "
                        f"Kupiec p-value = {result.kupiec_pvalue:.4f} < 0.05\n"
                        f"Breaches: {result.breaches}/{result.observations} "
                        f"(expected: {result.expected_breaches:.1f})"
                    )
        
        # 4. Alert if needed
        if alerts:
            await self.notifier.send("\n\n".join(alerts))
        
        # 5. Register new model if improved
        best_garch = self._select_best_garch(results)
        if best_garch:
            self.registry.register_garch(best_garch, market_data.hash, 
                                        {"kupiec_pvalue": best_garch.kupiec_pvalue})
```

---

## 7. Documentação & Portfolio

### 7.1 ADR Template
```markdown
# docs/adr/0001-clean-architecture-ddd.md
# ADR 0001: Clean Architecture + DDD for RiskLab

## Status
Accepted

## Context
The current codebase mixes domain logic, infrastructure, and UI concerns.
Need a structure that supports:
- Independent testability of quantitative models
- Swappable infrastructure (DB, API, hosting)
- Clear ownership boundaries for team scaling

## Decision
Adopt Clean Architecture with Domain-Driven Design:
- `domain/` — pure Python, zero external dependencies
- `application/` — use cases, ports (interfaces), DTOs
- `infrastructure/` — adapters for DB, external APIs, observability
- `interfaces/` — FastAPI, CLI, React frontend

## Consequences
+ Domain logic 100% unit-testable without mocks
+ Infrastructure swaps (SQLite→DuckDB→PostgreSQL) don't touch domain
+ Clear migration path for future team growth
- Initial refactoring effort
- More files/abstractions for simple operations
```

### 7.2 Technical Deep Dive (Quarto → GitHub Pages)
```yaml
# docs/_quarto.yml
project:
  type: website
  output-dir: ../web/docs
website:
  title: "RixLab — Technical Deep Dive"
  navbar:
    left:
      - href: index.qmd
        text: Overview
      - href: architecture.qmd
        text: Architecture
      - href: quant-engine.qmd
        text: Quant Engine
      - href: pipeline.qmd
        text: Data Pipeline
      - href: frontend.qmd
        text: Frontend
      - href: adrs/index.qmd
        text: ADRs
  sidebar:
    style: "docked"
format:
  html:
    theme: 
      light: [cosmo, custom.scss]
      dark: [darkly, custom.scss]
    toc: true
    code-fold: true
    code-tools: true
```

---

## 8. Critérios de Aceitação (Definition of Done)

| Critério | Métrica | Ferramenta |
|----------|---------|------------|
| **Cobertura de testes** | ≥ 95% domain, ≥ 80% overall | pytest-cov, codecov |
| **Type safety** | 100% mypy strict, 0 any | mypy --strict |
| **Lint** | 0 ruff errors, 0 warnings | ruff check |
| **Security** | 0 high/critical vulns | bandit, npm audit, codeql |
| **Performance** | Backtest < 2s, Build < 3min | pytest-benchmark, CI timing |
| **Observability** | 100% traces sampled, structured logs | OTel, structlog |
| **Documentation** | All public APIs documented, ADRs for all decisions | mkdocs, pydoc |
| **Accessibility** | WCAG AA, keyboard nav, screen reader | axe-core, manual test |
| **PWA** | Lighthouse PWA score ≥ 90 | Lighthouse CI |

---

## 9. Roadmap de Entrega

| Sprint | Foco | Entregáveis |
|--------|------|-------------|
| **1** | Spec + ADRs + Project Setup | SPEC.md, ADRs 0001-0005, pyproject.toml, CI skeleton |
| **2** | Domain Risk Engine | VaR/ES, GARCH MLE, Property tests, Backtest walk-forward |
| **3** | Purchases Pipeline | Great Expectations, DuckDB, Alembic, Idempotent runs |
| **4** | Frontend Core | Design System, Zustand store, Command Registry, PWA |
| **5** | Frontend Views | Overview, Quant, NDF, Suppliers, Global, Pipeline tabs |
| **6** | Infrastructure | FastAPI, OTel, MLflow, GitHub Actions full CI/CD |
| **7** | Intelligence | Model Registry, Daily Backtest, Alerting, Feedback Loop |
| **8** | Polish & Portfolio | Docs site, Demo video, Case study, README executive |

---

## 10. Referências de Senioridade (Benchmark)

| Projeto | O que estudar |
|---------|---------------|
| **QuantLib** | C++ core, Python bindings, extensibilidade |
| **OpenRisk** | Risk model governance, model validation |
| **risk-engine (fintech)** | Real-time VaR, regulatory reporting |
| **Evidence.dev** | Data apps, SQL-first, bi-directional |
| **Streamlit/Plotly Dash** | Reactive UI patterns for data |
| **Linear/Vercel/Stripe** | Design systems, DX, API design |

---

*Documento vivo — atualizado a cada ADR e sprint review.*