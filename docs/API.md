# RixLab Risk Engine API

API de análise quantitativa de risco com VaR, ES, SOD detectores.

## Status

- **51 testes passando** ✅
- **2 commits enviados** para `main`
- **FastAPI + Swagger UI** configurado

## Endpoints

### Health Check
```http
GET /health
```
```json
{"status": "healthy", "version": "2.0.0"}
```

### VaR Violations
```http
POST /api/v1/var/detect
```
Request:
```json
{
  "losses": [{"date": "2024-12-01", "loss": 50}, {"date": "2024-12-02", "loss": 150}],
  "forecasts": [{"date": "2024-12-01", "model": "gaussian", "var": 100, "es": 130, "confidence": 0.95, "horizion_days": 1}]
}
```

### ES Analysis
```http
POST /api/v1/es/analyze
```

### Docs
- Swagger UI: `http://localhost:8000/docs`
- OpenAPI JSON: `http://localhost:8000/openapi.json`

## Quick Start

```bash
# Install dependencies
pip install fastapi uvicorn

# Run server
uvicorn rixlab_risk.api.app:app --reload

# Run tests
pytest tests/
```

## Architecture

```
rixlab_risk/
├── domain/
│   └── risk/          # VaR, ES, SOD detectores (TDD)
├── api/
│   ├── app.py         # FastAPI app
│   ├── routes.py      # Endpoints
│   └── openapi.py     # Custom schema
└── infrastructure/
    ├── repositories.py  # SQLite repos
    └── worker.py        # Background processor
```

## Deploy

```bash
# Local
uvicorn rixlab_risk.api.app:app --host 0.0.0.0 --port 8000

# Production (Docker)
docker run -p 8000:8000 ghcr.io/erivan011/rixlab:latest
```

## GitHub

- Repo: https://github.com/Erivan011/RiskLab
- Status: `main` 2 commits à frente de `origin`