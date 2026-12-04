# ADR 0001: Clean Architecture + Domain-Driven Design

## Status
Accepted

## Context
The current RiskLab codebase mixes quantitative domain logic (VaR, GARCH, Shapley), data pipeline code, infrastructure concerns (SQLite, BCB API, Cloudflare Workers), and React UI in a flat structure. This makes:
- Unit testing domain logic difficult (requires DB, API mocks)
- Swapping infrastructure (e.g., SQLite → PostgreSQL) invasive
- Onboarding new contributors confusing
- Independent deployment of components impossible

## Decision
Adopt **Clean Architecture** with **Domain-Driven Design (DDD)** boundaries:

```
src/
├── domain/           # Pure Python, zero external deps
│   ├── risk/         # VaR, ES, Backtesting, GARCH, Monte Carlo
│   ├── purchases/    # Shapley, Supplier metrics, Order entities
│   ├── market/       # FX curves, Volatility surfaces, BCB contracts
│   └── hedging/      # NDF, CDI/SOFR, Hedge optimization
├── application/      # Use cases, Ports (interfaces), DTOs
│   ├── use_cases/    # Orchestration services
│   ├── ports/        # Repository interfaces, External API interfaces
│   └── dto/          # Data Transfer Objects
├── infrastructure/   # Adapters implementing ports
│   ├── persistence/  # DuckDB/PostgreSQL + Alembic, MLflow
│   ├── external/     # BCB Client, Render/Cloudflare adapters
│   ├── observability/# OpenTelemetry, Structlog, Metrics
│   └── config/       # Pydantic Settings, Feature flags
├── interfaces/       # Entry points
│   ├── api/          # FastAPI (replaces worker/server.mjs)
│   ├── cli/          # Typer commands for pipelines
│   └── web/          # React/TypeScript (Vite + Tailwind v4)
└── shared/           # Kernel primitives
    ├── kernel/       # Value objects, Entities, Domain events
    └── utils/        # Pure functions, Date helpers
```

**Dependency Rule**: Inner layers never depend on outer layers. Domain has zero external dependencies.

## Consequences
### Positive
- Domain logic 100% unit-testable without mocks (pure functions + value objects)
- Infrastructure swaps (SQLite→DuckDB→PostgreSQL, Cloudflare→AWS Lambda) don't touch domain
- Clear ownership boundaries enable parallel team work
- Quant models can be published as standalone PyPI package (`rixlab-risk`)
- Natural fit for MLflow model registry (domain models = ML models)

### Negative
- Initial refactoring effort (~2-3 sprints)
- More files/abstractions for simple operations
- Requires discipline to maintain boundaries (enforced by `import-linter` in CI)

## Implementation Notes
- Enforce with `import-linter` in CI: `forbidden_imports = ["domain.": "infrastructure.", "domain.": "interfaces."]`
- Use `pydantic` for DTOs at application boundary
- Domain uses `dataclass(slots=True, frozen=True)` for value objects
- Domain events for cross-context communication (e.g., `PurchasePipelineCompleted`)

## References
- [Clean Architecture (Robert Martin)](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html)
- [DDD Reference (Eric Evans)](https://domainlanguage.com/ddd/reference/)
- [Python Clean Architecture Template](https://github.com/cjolowicz/cookiecutter-hypermodern-python)