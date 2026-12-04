# RixLab — Executive Portfolio Summary

**Senior Quantitative Engineer / Risk Tech Lead Portfolio Project**

---

## One-Liner

Production-grade risk platform: **VaR/ES backtesting, GARCH(1,1) MLE, Shapley cost attribution, Clean Architecture, custom Design System** — built end-to-end as a senior portfolio piece demonstrating quant rigor, software architecture, and product craft.

---

## Quant Engine (The "Why It Matters")

| Capability | Implementation | Senior Signal |
|------------|----------------|---------------|
| **VaR/ES Models** | Gaussian, Cornish-Fisher, Student-t (df=5), Historical, EWMA, GARCH(1,1) | Model breadth beyond textbook Gaussian |
| **GARCH(1,1) MLE** | `arch` library — real maximum likelihood estimation with ω, α, β, log-likelihood, AIC/BIC model comparison (Normal vs Student-t vs GED) | Not parametrized — *fitted* |
| **Walk-Forward Backtest** | 252-day rolling window, daily re-fit, Kupiec (unconditional coverage) + Christoffersen (independence + conditional coverage) p-values | Regulatory-grade validation |
| **Property-Based Tests** | Hypothesis: VaR monotonicity in confidence, Kupiec p-value ∈ [0,1], ES coherence | Tests *properties*, not examples |
| **Shapley Decomposition** | 4 factors (volume, mix, price, FX), 24 permutations, recalculated per filter slice | Game theory applied to cost variance |

**Stack**: Python 3.11+, NumPy 2.0, pandas 2.2, SciPy 1.13, `arch` 6.2, `statsmodels` 0.14, Pydantic 2, DuckDB, Great Expectations, MLflow.

---

## Architecture (Clean Architecture + DDD)

```
src/
├── domain/
│   ├── risk/           # VaR, ES, Backtesting, GARCH, Monte Carlo (ZERO deps)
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
│   └── web/            # React/TypeScript (Vite + Design System)
└── shared/
    ├── kernel/         # Value objects, entities, events
    └── utils/          # Pure functions, date helpers
```

**Principles enforced**:
- Domain has **zero external dependencies** — 100% unit-testable without mocks
- Ports in `application/ports`, adapters in `infrastructure/`
- Single responsibility per module
- Dependency Rule: inner layers never import outer

---

## Design System (RixLab Tokens — Not Tailwind, Not MUI)

**Built from scratch** — 600+ lines of semantic CSS custom properties + primitive components.

| Decision | Rationale |
|----------|-----------|
| **Dark-mode native** (6-level luminance stack) | Quant analysts work long sessions; Bloomberg/Linear standard |
| **Single chromatic accent** (blue) + **semantic colors only for risk** | Emerald=gain, Amber=warning, Danger=breach, Gold=carry — no "Christmas tree" UI |
| **Inter Variable + cv01/ss03** + **JetBrains Mono + tabular-nums** | Single-story 'a' for readability; mono alignment for P&L tables |
| **Fluid type scale** (`clamp()`) + **negative tracking** at display | Responsive without breakpoints; optical balance at large sizes |
| **Three-weight system** (300/400/510/590) — no 700 | 510 as "signature emphasis" distinct from standard 500 |
| **Ghost buttons default** (Linear pattern) | Primary actions earn their weight |
| **Command Palette (⌘K)** as primary navigation | Power-user first; extensible registry |
| **PWA: CacheFirst artifacts, NetworkFirst API** | Immutable historical data → aggressive cache; mutable API → freshness |
| **WCAG AA, focus-visible only, reduced-motion ready** | Accessibility as default, not afterthought |

**Components**: Buttons (5 variants), Cards, Inputs, Badges+Status Dots, KPI Cards, Tables, Drawer, Command Palette, Tooltips, Toasts — all `rl-*` classes, zero runtime CSS-in-JS.

---

## Frontend (React 18 + TypeScript + Vite + Zustand)

- **Zustand store** with `partialize` — persists only user preferences (hedge ratios, filters), never derived state
- **Cross-filtering** by currency/country/category/supplier with URL sync
- **Monthly replay** with play/pause/scrub (10 periods)
- **Shapley waterfall** recalculated client-side per filter slice (24 permutations × 4 factors)
- **113 JS tests** passing: reconciliation, filters, temporal censorship, empty slices

---

## Infrastructure & Observability (Senior-Grade)

| Area | Implementation |
|------|----------------|
| **CI/CD** | GitHub Actions: lint/typecheck (ruff, mypy strict, tsc), test matrix (Py 3.11–3.13, Node 20/22/24), security (bandit, npm audit, CodeQL), preview + prod deploy (Cloudflare Pages + Render) |
| **OpenTelemetry** | FastAPI, HTTPX, SQLAlchemy auto-instrumentation; structlog JSON logs; OTLP export |
| **MLflow Model Registry** | GARCH versioning with params (ω, α, β), metrics (AIC/BIC/log-likelihood/Kupiec), tags (returns_hash) |
| **Daily Backtest Scheduler** | Fetches fresh BCB data → walk-forward → alerts on Kupiec p-value < 0.05 → registers improved model |
| **Great Expectations** | YAML expectation suites for purchase pipeline; idempotent runs via SHA-256 row hashing |

---

## Quality Gates (Definition of Done)

| Metric | Target | Tool |
|--------|--------|------|
| Domain test coverage | ≥ 95% | pytest-cov |
| Overall coverage | ≥ 80% | pytest-cov |
| Type safety | 100% mypy strict, 0 `any` | mypy |
| Lint | 0 errors, 0 warnings | ruff |
| Security | 0 high/critical | bandit, npm audit, CodeQL |
| Performance | Backtest < 2s, Build < 3min | pytest-benchmark |
| Observability | 100% traces, structured logs | OTel, structlog |
| PWA | Lighthouse ≥ 90 | Lighthouse CI |
| Accessibility | WCAG AA, keyboard nav | axe-core |

---

## What This Demonstrates to a Hiring Manager

| Dimension | Evidence |
|-----------|----------|
| **Quant rigor** | GARCH MLE (not parametrized), walk-forward backtest, Kupiec/Christoffersen, property-based tests |
| **Software architecture** | Clean Architecture + DDD, Ports & Adapters, dependency rule enforced, domain 100% testable |
| **Product craft** | Custom Design System (not off-the-shelf), dark-mode native, fintech trust signals, Command Palette, PWA |
| **Engineering maturity** | CI/CD matrix, OTel/MLflow, Great Expectations, ADR documentation, semantic versioning |
| **Communication** | SPEC.md, CHANGELOG.md, ADRs, component docs, executive summary — all in repo |

---

## Links

- **Repo**: `github.com/Erivan011/RiskLab` (private — request access)
- **Live Demo**: `https://risklab-trade-erivan.onrender.com/`
- **Docs**: `SPEC.md`, `CHANGELOG.md`, `docs/adr/`, `frontend/src/styles/README.md`
- **Previous Commit**: `2bcdfaa` — Clean Architecture + Design System tokens

---

## Next Steps (Roadmap)

1. **FastAPI migration** — replace Node worker with typed Python API
2. **PostgreSQL + Alembic** — production warehouse
3. **Quarto docs site** — technical deep-dive published to GitHub Pages
4. **Demo video** — 5-min walkthrough for portfolio
5. **Case study write-up** — "From parametrized GARCH to MLE: backtest-driven model governance"

---

*Built by Erivan Santos — Senior Quantitative Engineer / Risk Tech Lead candidate. This project exists to demonstrate end-to-end ownership: quant research → production engine → platform architecture → product design → observability → documentation.*