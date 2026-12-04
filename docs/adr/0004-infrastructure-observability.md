# ADR 0004: Infrastructure — FastAPI + Cloudflare Workers + DuckDB + OpenTelemetry

## Status
Accepted

## Context
Current deployment uses:
- Cloudflare Worker (`worker/server.mjs`) for static assets + `/api/market` + `/api/java/price`
- Render for Python backend (Java risk API)
- SQLite for local development, no production database
- No structured logging, no tracing, no metrics
- Manual deploy process

Need a unified, observable, scalable infrastructure that supports:
- Python quantitative engine as first-class API
- Automated CI/CD with preview deployments
- Full observability (traces, metrics, logs)
- Cost-effective scaling (serverless where possible)

## Decision

### API Layer: FastAPI on Cloudflare Workers (via `wrangler` + `asgi`)
- Replace `worker/server.mjs` with FastAPI app (`interfaces/api/main.py`)
- Deploy to Cloudflare Workers using `@cloudflare/workers-async` + `asgi` adapter
- Benefits: Single codebase, OpenAPI auto-generation, dependency injection, native async

### Database: DuckDB (local) → PostgreSQL (production)
- **Development**: DuckDB embedded (single file, zero config, analytical workloads)
- **Production**: PostgreSQL on Neon/Railway/Render (serverless, branch-based previews)
- Migrations via **Alembic** (versioned, reversible, reviewable in PRs)
- Read replicas for analytical queries (Materialized views for dashboards)

### Observability Stack:
| Signal | Tool | Sampling |
|--------|------|----------|
| Traces | OpenTelemetry → Grafana Cloud (free tier: 50k traces/mo) | 100% (low volume) |
| Metrics | Prometheus client → Grafana Cloud (free tier: 10k series) | 15s scrape |
| Logs | Structlog (JSON) → Loki (Grafana Cloud) | All levels |
| Alerts | Grafana Alerting → Slack/Telegram/Email | P1: <5min, P2: <1h |

**Instrumentation:**
```python
# Automatic via opentelemetry-instrument
FastAPIInstrumentor.instrument()
HTTPXClientInstrumentor.instrument()
SQLAlchemyInstrumentor.instrument()
RedisInstrumentor.instrument()

# Manual spans for domain operations
@tracer.start_as_current_span("garch.fit")
def fit_garch(...): ...
```

### CI/CD: GitHub Actions (Full Pipeline)
```yaml
# .github/workflows/ci.yml - Key stages
1. Lint & Typecheck (ruff, mypy, tsc, eslint)
2. Test Matrix (Python 3.11/3.12/3.13 × Node 20/22/24)
3. Security (bandit, npm audit, CodeQL)
4. Build (Python package, Vite frontend, Docker images)
5. Deploy Preview (Cloudflare Workers preview URL per PR)
6. Deploy Production (on merge to main, with approval gate)
7. Daily Scheduled Backtest (cron, alerts on model degradation)
```

### Secrets Management:
- **GitHub Environments** (production, staging) with required reviewers
- **OIDC** for cloud provider auth (no long-lived keys)
- **1Password CLI** for local development (`op run --env-file=.env`)

### Feature Flags:
- **Unleash** (self-hosted on Render free tier) or **LaunchDarkly** free tier
- Flags: `new_garch_mle`, `pwa_enabled`, `advanced_backtest`, `mlflow_registry`
- Client-side evaluation via React Context + server-side via FastAPI dependency

## Consequences
### Positive
- Unified Python API (FastAPI) replaces fragmented Node.js + Python workers
- Full observability enables debugging production issues in minutes
- Preview deployments per PR = instant feedback for reviewers
- DuckDB → PostgreSQL migration path is seamless (same SQL dialect for analytics)
- Feature flags enable trunk-based development with safe rollouts

### Negative
- Cloudflare Workers + FastAPI requires `workers-async` adapter (maturity risk)
- PostgreSQL costs more than SQLite (mitigated by serverless tier)
- Observability stack adds moving parts (mitigated by managed Grafana Cloud)
- Team must learn OpenTelemetry patterns

## Migration Path
1. Create FastAPI app with existing endpoints (`/api/market`, `/api/version`, `/healthz`)
2. Add OpenTelemetry instrumentation
3. Set up DuckDB + Alembic for purchase pipeline
4. Configure GitHub Actions with preview deployments
5. Migrate Cloudflare Worker → FastAPI on Workers
6. Add PostgreSQL (Neon) for production
7. Enable Grafana Cloud dashboards

## References
- [FastAPI on Cloudflare Workers](https://github.com/cloudflare/workers-async)
- [DuckDB](https://duckdb.org/)
- [Alembic](https://alembic.sqlalchemy.org/)
- [OpenTelemetry Python](https://opentelemetry.io/docs/instrumentation/python/)
- [Grafana Cloud Free Tier](https://grafana.com/products/cloud/free/)