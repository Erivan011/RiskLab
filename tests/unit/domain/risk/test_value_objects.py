"""Tests for risk domain value objects."""
from datetime import date
from decimal import Decimal

import pytest

from rixlab_risk.domain.risk.value_objects import (
    BacktestResult,
    ConfidenceLevel,
    RiskForecast,
    RiskModelName,
)


class TestConfidenceLevel:
    def test_valid_confidence_level(self) -> None:
        cl = ConfidenceLevel(0.95)
        assert cl.value == 0.95
        assert abs(cl.alpha - 0.05) < 1e-10  # Floating point tolerance

    def test_invalid_confidence_too_low(self) -> None:
        with pytest.raises(ValueError):
            ConfidenceLevel(0.85)

    def test_invalid_confidence_boundary_values(self) -> None:
        # Edge cases: 0.9 is excluded, 1.0 is excluded
        with pytest.raises(ValueError):
            ConfidenceLevel(0.9)
        with pytest.raises(ValueError):
            ConfidenceLevel(0.799)

    def test_p95_factory(self) -> None:
        cl = ConfidenceLevel.p95()
        assert cl.value == 0.95

    def test_p99_factory(self) -> None:
        cl = ConfidenceLevel.p99()
        assert cl.value == 0.99

    def test_p995_factory(self) -> None:
        cl = ConfidenceLevel.p995()
        assert cl.value == 0.995

    def test_str_representation(self) -> None:
        cl = ConfidenceLevel(0.95)
        assert str(cl) == "95.0%"


class TestRiskModelName:
    def test_gaussian_model(self) -> None:
        model = RiskModelName("gaussian")
        assert model.value == "gaussian"
        assert model.display_name == "Gaussiano"

    def test_student_t_model(self) -> None:
        model = RiskModelName("student_t")
        assert model.display_name == "Student-t"

    def test_garch_studentst_model(self) -> None:
        model = RiskModelName("garch_studentst")
        assert model.display_name == "GARCH(1,1) Student-t"


class TestRiskForecast:
    def test_valid_forecast(self) -> None:
        forecast = RiskForecast(
            date=date(2024, 12, 1),
            model=RiskModelName("gaussian"),
            var=Decimal("100.00"),
            es=Decimal("120.00"),
            confidence=ConfidenceLevel(0.95),
            training_end=date(2024, 11, 1),
            horizon_days=1,
        )
        assert forecast.var == Decimal("100.00")
        assert forecast.es == Decimal("120.00")

    def test_var_must_be_non_negative(self) -> None:
        with pytest.raises(ValueError, match="VaR must be non-negative"):
            RiskForecast(
                date=date(2024, 12, 1),
                model=RiskModelName("gaussian"),
                var=Decimal("-10"),
                es=Decimal("120"),
                confidence=ConfidenceLevel(0.95),
                training_end=date(2024, 11, 1),
            )

    def test_es_must_be_non_negative(self) -> None:
        with pytest.raises(ValueError, match="ES must be non-negative"):
            RiskForecast(
                date=date(2024, 12, 1),
                model=RiskModelName("gaussian"),
                var=Decimal("100"),
                es=Decimal("-10"),
                confidence=ConfidenceLevel(0.95),
                training_end=date(2024, 11, 1),
            )

    def test_es_must_be_geq_var(self) -> None:
        with pytest.raises(ValueError, match="ES must be >= VaR"):
            RiskForecast(
                date=date(2024, 12, 1),
                model=RiskModelName("gaussian"),
                var=Decimal("150"),
                es=Decimal("100"),
                confidence=ConfidenceLevel(0.95),
                training_end=date(2024, 11, 1),
            )


class TestBacktestResult:
    def test_healthy_result(self) -> None:
        result = BacktestResult(
            model=RiskModelName("gaussian"),
            currency="USD",
            start_date=date(2024, 1, 1),
            end_date=date(2024, 12, 31),
            observations=252,
            breaches=2,
            breach_rate=0.0079,
            expected_breaches=2.52,
            kupiec_pvalue=0.65,
            christoffersen_independence_pvalue=0.80,
            christoffersen_conditional_pvalue=0.70,
            quantile_loss=0.0015,
            interpretation="Model passes both Kupiec and Christoffersen tests",
        )
        assert result.passes_kupiec is True
        assert result.passes_independence is True
        assert result.is_healthy is True

    def test_unhealthy_result_low_pvalue(self) -> None:
        result = BacktestResult(
            model=RiskModelName("gaussian"),
            currency="USD",
            start_date=date(2024, 1, 1),
            end_date=date(2024, 12, 31),
            observations=252,
            breaches=5,
            breach_rate=0.0198,
            expected_breaches=2.52,
            kupiec_pvalue=0.02,
            christoffersen_independence_pvalue=0.50,
            christoffersen_conditional_pvalue=0.60,
            quantile_loss=0.0018,
            interpretation="Model fails Kupiec test",
        )
        assert result.passes_kupiec is False
        assert result.is_healthy is False

    def test_missing_independence_is_acceptable(self) -> None:
        result = BacktestResult(
            model=RiskModelName("gaussian"),
            currency="USD",
            start_date=date(2024, 1, 1),
            end_date=date(2024, 12, 31),
            observations=252,
            breaches=3,
            breach_rate=0.0119,
            expected_breaches=2.52,
            kupiec_pvalue=0.70,
            christoffersen_independence_pvalue=None,
            christoffersen_conditional_pvalue=None,
            quantile_loss=0.0016,
            interpretation="Independence not testable",
        )
        assert result.passes_independence is True

    def test_str_representation(self) -> None:
        result = BacktestResult(
            model=RiskModelName("gaussian"),
            currency="USD",
            start_date=date(2024, 1, 1),
            end_date=date(2024, 12, 31),
            observations=252,
            breaches=2,
            breach_rate=0.0079,
            expected_breaches=2.52,
            kupiec_pvalue=0.65,
            christoffersen_independence_pvalue=0.80,
            christoffersen_conditional_pvalue=0.70,
            quantile_loss=0.0015,
            interpretation="OK",
        )
        output = str(result)
        assert "✅" in output
        assert "Gaussiano" in output  # display_name is used
        assert "Obs: 252" in output

    def test_str_representation_healthy_status(self) -> None:
        result = BacktestResult(
            model=RiskModelName("historical"),
            currency="BRL",
            start_date=date(2024, 1, 1),
            end_date=date(2024, 12, 31),
            observations=100,
            breaches=2,
            breach_rate=0.02,
            expected_breaches=1.0,
            kupiec_pvalue=0.99,
            christoffersen_independence_pvalue=None,
            christoffersen_conditional_pvalue=None,
            quantile_loss=0.001,
            interpretation="OK",
        )
        output = str(result)
        assert "✅" in output  # Healthy = ✅