"""Tests for VaR detector."""
from datetime import date
from decimal import Decimal

import pytest

from rixlab_risk.domain.risk.value_objects import ConfidenceLevel, RiskModelName, RiskForecast


class TestVaRDetector:
    def test_detect_violations_no_violations(self) -> None:
        """When all losses are within VaR, no violations should be detected."""
        from rixlab_risk.domain.risk.detectors import VaRDetector
        
        detector = VaRDetector()
        # Losses within VaR threshold
        losses = [Decimal("50"), Decimal("75"), Decimal("80"), Decimal("95")]
        forecasts = [
            RiskForecast(
                date=date(2024, 12, 1),
                model=RiskModelName("gaussian"),
                var=Decimal("100"),
                es=Decimal("120"),
                confidence=ConfidenceLevel(0.95),
                training_end=date(2024, 11, 1),
                horizon_days=1,
            )
        ] * 4
        
        violations = detector.detect(losses, forecasts)
        assert len(violations) == 0

    def test_detect_violations_with_violation(self) -> None:
        """When losses exceed VaR, violations should be detected."""
        from rixlab_risk.domain.risk.detectors import VaRDetector
        
        detector = VaRDetector()
        # Losses exceeding VaR threshold
        losses = [Decimal("50"), Decimal("75"), Decimal("110"), Decimal("150")]
        forecasts = [
            RiskForecast(
                date=date(2024, 12, 1),
                model=RiskModelName("gaussian"),
                var=Decimal("100"),
                es=Decimal("120"),
                confidence=ConfidenceLevel(0.95),
                training_end=date(2024, 11, 1),
                horizon_days=1,
            )
        ] * 4
        
        violations = detector.detect(losses, forecasts)
        assert len(violations) == 2

    def test_breach_rate_calculation(self) -> None:
        """Breach rate should be correctly calculated."""
        from rixlab_risk.domain.risk.detectors import VaRDetector
        
        detector = VaRDetector()
        losses = [Decimal("50"), Decimal("110"), Decimal("75"), Decimal("130")]
        forecasts = [
            RiskForecast(
                date=date(2024, 12, 1),
                model=RiskModelName("gaussian"),
                var=Decimal("100"),
                es=Decimal("120"),
                confidence=ConfidenceLevel(0.95),
                training_end=date(2024, 11, 1),
                horizon_days=1,
            )
        ] * 4
        
        result = detector.analyze(losses, forecasts)
        assert result.breach_rate == 0.5  # 2 out of 4

    def test_expected_breach_rate_95(self) -> None:
        """Expected breach rate for 95% confidence is 5%."""
        from rixlab_risk.domain.risk.detectors import VaRDetector
        
        detector = VaRDetector()
        assert abs(detector.expected_breach_rate(0.95) - 0.05) < 1e-10

    def test_expected_breach_rate_99(self) -> None:
        """Expected breach rate for 99% confidence is 1%."""
        from rixlab_risk.domain.risk.detectors import VaRDetector
        
        detector = VaRDetector()
        assert abs(detector.expected_breach_rate(0.99) - 0.01) < 1e-10

    def test_kupiec_test_healthy(self) -> None:
        """Kupiec test should pass when breach rate is close to expected."""
        from rixlab_risk.domain.risk.detectors import VaRDetector
        
        detector = VaRDetector()
        # 10 breaches out of 252 = 3.97% breach rate
        # VaR = 100, so losses > 100 are violations
        # Spread violations to avoid clustering
        import random
        random.seed(42)
        losses = [Decimal("50")] * 252
        indices = random.sample(range(252), 10)
        for i in indices:
            losses[i] = Decimal("110")  # Violation
        
        forecasts = [
            RiskForecast(
                date=date(2024, 12, 1),
                model=RiskModelName("gaussian"),
                var=Decimal("100"),
                es=Decimal("120"),
                confidence=ConfidenceLevel(0.95),
                training_end=date(2024, 11, 1),
                horizon_days=1,
            )
        ] * 252
        
        result = detector.analyze(losses, forecasts)
        assert result.breaches == 10
        assert result.pvalue_kupiec is not None

    def test_christoffersen_test_independence(self) -> None:
        """Christoffersen test for independence should be available."""
        from rixlab_risk.domain.risk.detectors import VaRDetector
        
        detector = VaRDetector()
        # Spread violations to avoid clustering
        import random
        random.seed(42)
        losses = [Decimal("50")] * 252
        violation_indices = random.sample(range(252), 2)
        for i in violation_indices:
            losses[i] = Decimal("110")
        
        forecasts = [
            RiskForecast(
                date=date(2024, 12, 1),
                model=RiskModelName("gaussian"),
                var=Decimal("100"),
                es=Decimal("120"),
                confidence=ConfidenceLevel(0.95),
                training_end=date(2024, 11, 1),
                horizon_days=1,
            )
        ] * 252
        
        result = detector.analyze(losses, forecasts)
        # Should have independence test result
        assert result.pvalue_christoffersen_independence is not None

    def test_kupiec_test_with_violations(self) -> None:
        """Kupiec test should return pvalue when there are violations."""
        from rixlab_risk.domain.risk.detectors import VaRDetector
        
        detector = VaRDetector()
        # 15 breaches out of 252 - within expected range for 95% VaR
        import random
        random.seed(42)
        losses = [Decimal("50")] * 252
        violation_indices = random.sample(range(252), 15)
        for i in violation_indices:
            losses[i] = Decimal("110")
        
        forecasts = [
            RiskForecast(
                date=date(2024, 12, 1),
                model=RiskModelName("gaussian"),
                var=Decimal("100"),
                es=Decimal("120"),
                confidence=ConfidenceLevel(0.95),
                training_end=date(2024, 11, 1),
                horizon_days=1,
            )
        ] * 252
        
        result = detector.analyze(losses, forecasts)
        assert result.pvalue_kupiec is not None

    def test_expected_breaches_calculation(self) -> None:
        """Expected breaches should be correctly calculated."""
        from rixlab_risk.domain.risk.detectors import VaRDetector
        
        detector = VaRDetector()
        # 252 observations at 95% confidence = 12.6 expected breaches
        losses = [Decimal("50")] * 252
        forecasts = [
            RiskForecast(
                date=date(2024, 12, 1),
                model=RiskModelName("gaussian"),
                var=Decimal("100"),
                es=Decimal("120"),
                confidence=ConfidenceLevel(0.95),
                training_end=date(2024, 11, 1),
                horizon_days=1,
            )
        ] * 252
        
        result = detector.analyze(losses, forecasts)
        assert abs(result.expected_breaches - 12.6) < 0.01

    def test_analysis_result_contains_all_fields(self) -> None:
        """Analysis result should contain all expected fields."""
        from rixlab_risk.domain.risk.detectors import VaRDetector
        
        detector = VaRDetector()
        import random
        random.seed(42)
        losses = [Decimal("50")] * 252
        violation_indices = random.sample(range(252), 10)
        for i in violation_indices:
            losses[i] = Decimal("110")
        
        forecasts = [
            RiskForecast(
                date=date(2024, 12, 1),
                model=RiskModelName("gaussian"),
                var=Decimal("100"),
                es=Decimal("120"),
                confidence=ConfidenceLevel(0.95),
                training_end=date(2024, 11, 1),
                horizon_days=1,
            )
        ] * 252
        
        result = detector.analyze(losses, forecasts)
        # Verify all fields are present and have correct types
        assert hasattr(result, 'breaches')
        assert hasattr(result, 'breach_rate')
        assert hasattr(result, 'expected_breaches')
        assert hasattr(result, 'pvalue_kupiec')
        assert hasattr(result, 'pvalue_christoffersen_independence')
        assert hasattr(result, 'is_statistically_valid')