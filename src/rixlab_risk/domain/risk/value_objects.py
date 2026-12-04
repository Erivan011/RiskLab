"""Value objects for the Risk domain."""
from __future__ import annotations
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Literal
from rixlab_risk.shared.kernel import ValueObject


@dataclass(frozen=True, slots=True)
class ConfidenceLevel(ValueObject):
    """Confidence level for VaR/ES calculations (e.g., 0.95, 0.99)."""
    value: float

    def __post_init__(self) -> None:
        if not 0.9 < self.value < 1.0:
            raise ValueError(f"Confidence level must be in (0.9, 1.0), got {self.value}")

    @property
    def alpha(self) -> float:
        """Significance level (1 - confidence)."""
        return 1.0 - self.value

    def __str__(self) -> str:
        return f"{self.value:.1%}"

    @classmethod
    def p95(cls) -> ConfidenceLevel:
        return cls(0.95)

    @classmethod
    def p99(cls) -> ConfidenceLevel:
        return cls(0.99)

    @classmethod
    def p995(cls) -> ConfidenceLevel:
        return cls(0.995)


@dataclass(frozen=True, slots=True)
class RiskModelName(ValueObject):
    """Standardized risk model identifiers."""
    value: Literal[
        "gaussian", "cornish_fisher", "student_t", "historical",
        "ewma", "garch_normal", "garch_studentst", "garch_ged"
    ]

    # Display names for UI
    _display_names = {
        "gaussian": "Gaussiano",
        "cornish_fisher": "Cornish-Fisher",
        "student_t": "Student-t",
        "historical": "Histórico",
        "ewma": "EWMA",
        "garch_normal": "GARCH(1,1) Normal",
        "garch_studentst": "GARCH(1,1) Student-t",
        "garch_ged": "GARCH(1,1) GED",
    }

    @property
    def display_name(self) -> str:
        return self._display_names.get(self.value, self.value)


@dataclass(frozen=True, slots=True)
class RiskForecast(ValueObject):
    """Single-day risk forecast output."""
    date: date
    model: RiskModelName
    var: Decimal  # Value at Risk (positive = loss)
    es: Decimal   # Expected Shortfall (positive = loss)
    confidence: ConfidenceLevel
    training_end: date
    horizon_days: int = 1

    def __post_init__(self) -> None:
        if self.var < 0:
            raise ValueError("VaR must be non-negative (loss convention)")
        if self.es < 0:
            raise ValueError("ES must be non-negative (loss convention)")
        if self.es < self.var:
            raise ValueError("ES must be >= VaR")


@dataclass(frozen=True, slots=True)
class BacktestResult(ValueObject):
    """Backtest result for a single model over a period."""
    model: RiskModelName
    currency: str
    start_date: date
    end_date: date
    observations: int
    breaches: int
    breach_rate: float
    expected_breaches: float
    kupiec_pvalue: float
    christoffersen_independence_pvalue: float | None
    christoffersen_conditional_pvalue: float | None
    quantile_loss: float
    interpretation: str

    @property
    def passes_kupiec(self) -> bool:
        return self.kupiec_pvalue >= 0.05

    @property
    def passes_independence(self) -> bool:
        if self.christoffersen_independence_pvalue is None:
            return True
        return self.christoffersen_independence_pvalue >= 0.05

    @property
    def is_healthy(self) -> bool:
        return self.passes_kupiec and self.passes_independence

    def __str__(self) -> str:
        status = "✅" if self.is_healthy else "❌"
        return (
            f"{status} {self.model.display_name} | "
            f"Obs: {self.observations} | Breaches: {self.breaches} "
            f"({self.breach_rate:.2%} vs {self.expected_breaches/self.observations:.2%}) | "
            f"Kupiec: {self.kupiec_pvalue:.4f}"
        )