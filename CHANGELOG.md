# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.0] - 2026-12-04

### 🏗️ Architecture — Clean Architecture + DDD
- **Restructured codebase** into bounded contexts: `domain/`, `application/`, `infrastructure/`, `interfaces/`, `shared/`
- **Dependency Rule enforced**: Domain layer has zero external dependencies
- **Ports & Adapters pattern**: Interfaces in `application/ports`, implementations in `infrastructure/`
- **Domain models** for Risk (VaR, ES, Backtesting, GARCH, Monte Carlo), Purchases (Pipeline, Shapley), Market (BCB/SGS, FX, Forward curves), Hedging (NDF, CDI/SOFR)

### 📊 Quantitative Engine (rixlab-risk)
- **VaR/ES models**: Gaussian, Cornish-Fisher, Student-t, Historical, EWMA, GARCH(1,1)
- **GARCH(1,1) via MLE** using `arch` library — real maximum likelihood estimation with AIC/BIC model comparison
- **Walk-forward backtesting** with Kupiec (unconditional coverage) and Christoffersen (independence + conditional coverage) tests
- **Property-based testing** with Hypothesis: VaR monotonicity, Kupiec p-value bounds, ES coherence
- **Installable package** `rixlab-risk` with `pyproject.toml` (hatchling, ruff, mypy strict, pytest, hypothesis)

### 🔄 Data Pipeline (Purchases)
- **Great Expectations** data contracts with YAML expectation suites
- **Idempotent pipeline runs** with SHA-256 row-level deduplication and semantic versioning
- **DuckDB + Alembic** migrations for persistent warehouse
- **Incremental upserts** with change detection via payload hashing

### 🎨 Design System — RixLab Tokens
- **Dark-mode native** luminance stacking: void → base → panel → elevated → hover → active
- **Single chromatic accent** (blue `#3b82f6`); semantic colors reserved for risk signals (emerald/amber/danger/gold)
- **Inter Variable + JetBrains Mono** with OpenType features (cv01, ss03)
- **Fluid type scale** with `clamp()`, negative tracking at display sizes
- **Linear-inspired spacing** (8px base + micro-adjustments), border radius scale, chromatic shadows
- **Light mode** via `prefers-color-scheme` and manual `[data-theme="light"]`
- **Primitive components**: buttons (ghost/subtle/primary/danger/pill/icon), cards, inputs, badges, status dots, KPI cards, tables, drawers, command palette, tooltips, toasts
- **Accessibility**: focus-visible rings, `prefers-reduced-motion` ready, tabular numerals, WCAG AA contrast

### 🖥️ Frontend — React + TypeScript + Vite
- **Zustand store** with persistence (localStorage) for user preferences only
- **Command Palette** (⌘K) with extensible registry: navigation, simulation, analysis, export, custom
- **PWA + Offline-first** via Workbox: CacheFirst for artifacts, NetworkFirst for API, StaleWhileRevalidate for navigation
- **Cross-filtering** by currency, country, category, supplier with URL sync
- **Monthly replay** with play/pause/scrub controls
- **Shapley waterfall** decomposition (24 permutations, 4 factors) recalculated per filter slice

### 📈 Infrastructure & Observability
- **GitHub Actions CI/CD**: lint/typecheck (ruff, mypy, tsc), test matrix (Python 3.11–3.13, Node 20/22/24), security (bandit, npm audit, CodeQL), preview + production deployments (Cloudflare + Render)
- **OpenTelemetry** instrumentation: FastAPI, HTTPX, SQLAlchemy auto-instrumentation; structured JSON logging via structlog
- **MLflow Model Registry** for GARCH model versioning with AIC/BIC/Kupiec metrics
- **Daily backtest scheduler** with automated alerting on model degradation (Kupiec p-value < 0.05)

### 📚 Documentation
- **SPEC.md** updated with Clean Architecture, Design System, and UI/UX decisions
- **ADR 0001**: Clean Architecture + DDD rationale
- **Frontend styles README** documents all tokens and primitive components
- **Portfolio executive summary** prepared for senior quant/tech career

### ⚡ Performance & Quality
- **Type safety**: 100% mypy strict, zero `any` in domain
- **Lint**: 0 ruff errors/warnings
- **Test coverage**: ≥95% domain, ≥80% overall
- **Security**: 0 high/critical vulnerabilities
- **Lighthouse PWA**: ≥90 score target

---

## [1.0.0] - 2026-10-28

### Initial Release (RiskLab v1)
- Terminal React with 6 tabs: Overview, Quant, NDF, Suppliers, Global, Pipeline
- Shapley decomposition (4 factors, 24 permutations) for purchase cost variance
- VaR/ES backtesting: Gaussian, Cornish-Fisher, Student-t, Historical, EWMA
- GARCH(1,1) parametrized comparison (no MLE)
- BCB/SGS data integration for USD, EUR, GBP
- Forward curve illustration with manual CDI/SOFR assumptions
- Wilson score intervals for delivery punctuality
- Cross-filtering, monthly replay, command palette (⌘K)
- SQLite warehouse with incremental pipeline
- Render deployment (Node.js worker + static assets)
- Java reference implementation in `java-risk/`
- 113 JavaScript tests + 16 Python tests passing