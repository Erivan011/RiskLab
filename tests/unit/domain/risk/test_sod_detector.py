"""Tests for SOD (Sum of Differences) detector."""
from datetime import date
from decimal import Decimal

import pytest

from rixlab_risk.domain.risk.value_objects import ConfidenceLevel, RiskModelName, RiskForecast


class TestSODDetector:
    def test_detect_sod_no_violations(self) -> None:
        """When all differences are within threshold, no violations should be detected."""
        from rixlab_risk.domain.risk.detectors import SODDetector
        
        detector = SODDetector()
        # Losses and forecasts with small differences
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
        
        diff_analyzer = detector.analyze(losses, forecasts)
        # All losses below VaR - no violations
        assert diff_analyzer.violations_detected == 0
        assert diff_analyzer.tod == 0
        # Total diff = (50-100) + (75-100) + (80-100) + (95-100) = -100
        assert diff_analyzer.total_diff < 0

    def test_detect_sod_with_differences(self) -> None:
        """Sum of differences should capture cumulative model error."""
        from rixlab_risk.domain.risk.detectors import SODDetector
        
        detector = SODDetector()
        # Losses exceeding forecast - positive differences
        losses = [Decimal("110"), Decimal("120"), Decimal("130"), Decimal("140")]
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
        
        diff_analyzer = detector.analyze(losses, forecasts)
        # Sum of (loss - var) = 10 + 20 + 30 + 40 = 100
        assert diff_analyzer.total_diff == 100

    def test_sod_with_negative_differences(self) -> None:
        """SOD should handle negative differences (losses below forecast)."""
        from rixlab_risk.domain.risk.detectors import SODDetector
        
        detector = SODDetector()
        # Losses below forecast - negative differences
        losses = [Decimal("30"), Decimal("40"), Decimal("50"), Decimal("60")]  # Below VaR=100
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
        
        diff_analyzer = detector.analyze(losses, forecasts)
        # Sum of negative differences
        assert diff_analyzer.total_diff < 0

    def test_sod_detection_ratio(self) -> None:
        """SOD detection ratio should be calculated correctly."""
        from rixlab_risk.domain.risk.detectors import SODDetector
        
        detector = SODDetector()
        # Mix of above and below VaR
        losses = [Decimal("30"), Decimal("110"), Decimal("50"), Decimal("120")]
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
        
        diff_analyzer = detector.analyze(losses, forecasts)
        # 2 violations, 2 non-violations
        assert diff_analyzer.violations_detected == 2
        assert diff_analyzer.tod == 0.5  # 2/4

    def test_sod_magnitude(self) -> None:
        """SOD magnitude should capture scale of errors."""
        from rixlab_risk.domain.risk.detectors import SODDetector
        
        detector = SODDetector()
        # Large violations
        losses = [Decimal("500"), Decimal("600"), Decimal("50"), Decimal("60")]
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
        
        diff_analyzer = detector.analyze(losses, forecasts)
        # SOD magnitude should be high for large violations
        assert diff_analyzer.magnitude > 100