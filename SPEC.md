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

### 4.1 Design System Próprio
```css
/* frontend/src/styles/tokens.css */
:root {
  /* Semantic Colors */
  --rl-bg-deep: #0a0f1a;
  --rl-bg-base: #0f172a;
  --rl-bg-elevated: #151e35;
  --rl-border: #1e2d4d;
  --rl-border-strong: #2a3f5f;
  
  --rl-text-primary: #f1f5f9;
  --rl-text-secondary: #cbd5e1;
  --rl-text-muted: #64748b;
  --rl-text-subtle: #475569;
  
  --rl-accent-blue: #3b82f6;
  --rl-accent-blue-glow: #60a5fa;
  --rl-accent-gold: #fbbf24;
  --rl-accent-gold-glow: #fcd34d;
  --rl-accent-emerald: #10b981;
  --rl-accent-danger: #ef4444;
  --rl-accent-amber: #f59e0b;
  
  /* Focus & Interaction */
  --rl-focus-ring: 0 0 0 2px var(--rl-accent-blue);
  --rl-transition: 120ms cubic-bezier(0.4, 0, 0.2, 1);
  
  /* Typography */
  --rl-font-mono: "JetBrains Mono", "Fira Code", monospace;
  --rl-font-ui: "Inter", system-ui, sans-serif;
}

/* Light mode (auto via prefers-color-scheme) */
@media (prefers-color-scheme: light) {
  :root {
    --rl-bg-deep: #f8fafc;
    --rl-bg-base: #ffffff;
    --rl-bg-elevated: #f1f5f9;
    --rl-border: #e2e8f0;
    --rl-border-strong: #cbd5e1;
    --rl-text-primary: #0f172a;
    --rl-text-secondary: #334155;
    --rl-text-muted: #94a3b8;
    --rl-text-subtle: #cbd5e1;
  }
}
```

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