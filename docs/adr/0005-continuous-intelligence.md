# ADR 0005: Continuous Intelligence — MLflow Model Registry + Automated Backtest Loop

## Status
Accepted

## Context
Current RiskLab runs backtests on demand via CLI. No model versioning, no automated retraining, no alerting when models degrade, no feedback loop from hedge decisions to model improvement. For a senior-level quant portfolio project, we need:
- Model versioning with full lineage (data hash, params, metrics)
- Automated daily backtest on fresh BCB data
- Alerting when Kupiec/Christoffersen tests fail
- Feedback loop: hedge decisions → ex-post analysis → model selection

## Decision

### MLflow Model Registry (Local SQLite → PostgreSQL)
```
mlflow/
├── mlflow.db              # SQLite for local dev
├── artifacts/             # Model pickles, conda envs
└── backend.db             # PostgreSQL for production (same schema)
```

**Registered Models:**
- `RiskLab-GARCH` — GARCH(1,1) variants (normal, studentst, GED)
- `RiskLab-EWMA` — EWMA lambda optimization
- `RiskLab-VaR` — VaR/ES model ensemble (gaussian, cornish_fisher, student, historical)

**Model Signature:**
```python
# Input: returns series (np.ndarray), confidence (float), window (int)
# Output: RiskForecast (var, es, model_name, training_end)
```

**Tags for Lineage:**
- `returns_hash`: SHA256 of training data
- `data_as_of`: Latest date in training window
- `git_commit`: SHA of code that produced model
- `pipeline_version`: Semantic version of pipeline logic

### Automated Daily Backtest (GitHub Actions Cron)
```yaml
# .github/workflows/daily-backtest.yml
on:
  schedule:
    - cron: '30 2 * * *'  # 02:30 UTC = 23:30 BRT (after BCB close)
  workflow_dispatch:  # Manual trigger

jobs:
  backtest:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v3
      - run: uv sync --all-extras
      - name: Fetch fresh BCB data
        run: uv run python -m rixlab_risk.cli fetch-bcb --output data/market_latest.json
      - name: Run walk-forward backtest
        run: uv run python -m rixlab_risk.cli backtest --input data/market_latest.json --output results/backtest_latest.json
      - name: Check model health
        run: uv run python -m rixlab_risk.cli check-health --input results/backtest_latest.json --alert-webhook ${{ secrets.ALERT_WEBHOOK }}
      - name: Register improved models
        if: success()
        run: uv run python -m rixlab_risk.cli register-models --input results/backtest_latest.json
```

### Health Check Rules (Alerting Thresholds)
| Metric | Warning | Critical | Action |
|--------|---------|----------|--------|
| Kupiec p-value | < 0.10 | < 0.05 | Alert + auto-retrain |
| Christoffersen independence p-value | < 0.10 | < 0.05 | Alert |
| Breach rate vs expected | > 1.5x | > 2.0x | Alert + fallback to historical |
| Quantile loss increase | > 10% WoW | > 25% WoW | Alert |
| Data freshness | > 2 days | > 5 days | Alert (BCB API down) |

### Feedback Loop: Hedge Decision → Ex-Post Analysis
```python
# domain/hedging/feedback.py
@dataclass(frozen=True, slots=True)
class HedgeDecision:
    timestamp: datetime
    currency: str
    notional: Decimal
    hedge_ratio_pct: float
    model_version: str  # MLflow model version used
    forward_points: Decimal
    spot_rate: Decimal

@dataclass(frozen=True, slots=True)
class HedgeOutcome:
    decision: HedgeDecision
    realized_spot: Decimal
    realized_forward: Decimal
    pnl_brl: Decimal
    cost_of_carry: Decimal
    effectiveness_pct: float  # 100% = perfect hedge

class HedgeFeedbackLoop:
    def __init__(self, repo: HedgeDecisionRepository, mlflow: MLflowClient):
        self.repo = repo
        self.mlflow = mlflow
    
    def record_decision(self, decision: HedgeDecision) -> None:
        self.repo.save(decision)
    
    def evaluate_outcomes(self, as_of: date) -> list[HedgeOutcome]:
        decisions = self.repo.get_pending(as_of)
        outcomes = []
        for d in decisions:
            realized = self._fetch_realized_rates(d.currency, d.timestamp, as_of)
            outcome = HedgeOutcome(
                decision=d,
                realized_spot=realized.spot,
                realized_forward=realized.forward,
                pnl_brl=self._calculate_pnl(d, realized),
                cost_of_carry=self._calculate_carry(d, realized),
                effectiveness_pct=self._calculate_effectiveness(d, realized),
            )
            outcomes.append(outcome)
            self.repo.mark_evaluated(d.id, outcome)
        return outcomes
    
    def recommend_model_update(self, outcomes: list[HedgeOutcome]) -> ModelRecommendation:
        """Analyze which model version would have performed best ex-post."""
        by_version = groupby(outcomes, key=lambda o: o.decision.model_version)
        best = max(by_version.items(), key=lambda kv: mean(o.effectiveness_pct for o in kv[1]))
        return ModelRecommendation(
            recommended_version=best[0],
            effectiveness_improvement=best[1] - current_version_effectiveness,
            sample_size=len(best[1]),
        )
```

### Model Selection Strategy
1. **Champion/Challenger**: Current production model (champion) vs. new candidates (challengers)
2. **A/B Testing**: Route 10% of hedge decisions to challenger model
3. **Automatic Promotion**: If challenger beats champion by >5% effectiveness over 30 decisions with p<0.05, promote
4. **Rollback**: If champion degrades (Kupiec p<0.05), auto-rollback to previous version

## Consequences
### Positive
- Full model lineage enables reproducibility (regulatory ready)
- Automated backtest catches data drift and model decay early
- Feedback loop closes the gap between model metrics and business outcomes
- Champion/challenger framework enables safe experimentation

### Negative
- MLflow adds infrastructure (mitigated by SQLite local, PostgreSQL managed)
- Feedback loop requires reliable hedge execution data (simulated for now)
- Automated promotion needs careful guardrails (human-in-the-loop for first 3 months)

## Implementation Priority
1. MLflow tracking (local) + model registration CLI
2. Daily backtest GitHub Action + Slack/Telegram alerts
3. Hedge decision logging (extend existing NDF simulator)
4. Ex-post evaluation + model recommendation engine
5. Champion/challenger A/B framework

## References
- [MLflow Model Registry](https://mlflow.org/docs/latest/model-registry.html)
- [GitHub Actions Scheduled Workflows](https://docs.github.com/en/actions/using-workflows/events-that-trigger-workflows#schedule)
- [Champion/Challenger in ML](https://docs.databricks.com/en/machine-learning/model-serving/champion-challenger.html)