"""Tests for ES (Expected Shortfall) detector."""
from datetime import date
from decimal import Decimal

import pytest

from rixlab_risk.domain.risk.value_objects import ConfidenceLevel, RiskModelName, RiskForecast


class TestESDetector:
    def test_detect_es_violations_no_violations(self) -> None:
        """When all losses are within ES threshold, no violations should be detected."""
        from rixlab_risk.domain.risk.detectors import ESDetector
        
        detector = ESDetector()
        losses = [Decimal("50"), Decimal("75"), Decimal("80"), Decimal("95")]
        forecasts = [
            RiskForecast(
                date=date(2024, 12, 1),
                model=RiskModelName("gaussian"),
                var=Decimal("100"),
                es=Decimal("130"),
                confidence=ConfidenceLevel(0.95),
                training_end=date(2024, 11, 1),
                horizon_days=1,
            )
        ] * 4
        
        violations = detector.detect(losses, forecasts)
        assert len(violations) == 0

    def test_detect_es_violations_with_violations(self) -> None:
        """When losses exceed ES, violations should be detected."""
        from rixlab_risk.domain.risk.detectors import ESDetector
        
        detector = ESDetector()
        losses = [Decimal("50"), Decimal("75"), Decimal("110"), Decimal("150")]
        forecasts = [
            RiskForecast(
                date=date(2024, 12, 1),
                model=RiskModelName("gaussian"),
                var=Decimal("100"),
                es=Decimal("130"),
                confidence=ConfidenceLevel(0.95),
                training_end=date(2024, 11, 1),
                horizon_days=1,
            )
        ] * 4
        
        violations = detector.detect(losses, forecasts)
        # Only 150 > 130 is a violation
        assert len(violations) == 1

    def test_es_calibration_check(self) -> None:
        """ES calibration should be checked against actual average losses above VaR."""
        from rixlab_risk.domain.risk.detectors import ESDetector
        
        detector = ESDetector()
        # VaR = 100, ES = 130
        # Actual losses above VaR should average around 130
        import random
        random.seed(42)
        
        # Generate losses with some exceeding VaR around 130
        losses = [Decimal("50")] * 240
        for i in random.sample(range(240), 10):
            losses[i] = Decimal("128")  # Close to expected ES
        
        forecasts = [
            RiskForecast(
                date=date(2024, 12, 1),
                model=RiskModelName("gaussian"),
                var=Decimal("100"),
                es=Decimal("130"),
                confidence=ConfidenceLevel(0.95),
                training_end=date(2024, 11, 1),
                horizon_days=1,
            )
        ] * 250
        
        result = detector.analyze(losses, forecasts)
        assert result.es_ratio is not None
        assert 0.9 < result.es_ratio < 1.1  # Calibrated within 10%

    def test_es_underestimation_flag(self) -> None:
        """ES underestimation should be flagged (actual ES > expected ES)."""
        from rixlab_risk.domain.risk.detectors import ESDetector
        
        detector = ESDetector()
        # Actual losses above VaR are much higher than ES suggests
        import random
        random.seed(42)
        losses = [Decimal("50")] * 100
        for i in random.sample(range(100), 5):
            losses[i] = Decimal("200")  # Large violations - actual ES ~200
        
        forecasts = [
            RiskForecast(
                date=date(2024, 12, 1),
                model=RiskModelName("gaussian"),
                var=Decimal("100"),
                es=Decimal("130"),  # ES is too low
                confidence=ConfidenceLevel(0.95),
                training_end=date(2024, 11, 1),
                horizon_days=1,
            )
        ] * 100
        
        result = detector.analyze(losses, forecasts)
        # When ES is underestimated, actual > expected, ratio > 1.0
        assert result.es_ratio > 1.0
        assert result.is_healthy == False