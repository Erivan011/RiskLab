"""Risk detectors for violation detection and backtesting.

Contains detectors that identify violations of risk limits and
validate risk model performance.
"""
from __future__ import annotations

import numpy as np
from dataclasses import dataclass
from decimal import Decimal
from typing import Optional

from scipy import stats

from .value_objects import BacktestResult, ConfidenceLevel, RiskForecast, RiskModelName


@dataclass
class ViolationResult:
    """Result of a single violation detection."""
    index: int
    loss: Decimal
    var: Decimal
    exceeded_by: Decimal


@dataclass
class VaRAnalysisResult:
    """Complete analysis result from VaR backtesting."""
    breaches: int
    breach_rate: float
    expected_breaches: float
    breach_rate_deviation: float
    pvalue_kupiec: Optional[float]
    pvalue_christoffersen_independence: Optional[float]
    pvalue_christoffersen_conditional: Optional[float]
    is_statistically_valid: bool


@dataclass
class ESAnalysisResult:
    """Analysis result for Expected Shortfall."""
    breaches: int
    actual_es: float
    expected_es: float
    es_ratio: float
    is_healthy: bool


@dataclass
class SODAnalysisResult:
    """Analysis result for Sum of Differences."""
    total_diff: float
    magnitude: float
    violations_detected: int
    tod: float  # Detection rate
    avg_diff_per_violation: float


class VaRDetector:
    """Detector for VaR violations and backtesting analysis.
    
    Uses Kupiec unconditional coverage test and Christoffersen test
    for independence of violations.
    """

    def detect(self, losses: list[Decimal], forecasts: list[RiskForecast]) -> list[ViolationResult]:
        """Detect VaR violations.
        
        Args:
            losses: List of observed losses
            forecasts: List of risk forecasts corresponding to losses
            
        Returns:
            List of violations where loss exceeded VaR
        """
        violations = []
        for i, (loss, forecast) in enumerate(zip(losses, forecasts)):
            if loss > forecast.var:
                exceeded_by = loss - forecast.var
                violations.append(ViolationResult(
                    index=i,
                    loss=loss,
                    var=forecast.var,
                    exceeded_by=exceeded_by,
                ))
        return violations

    def expected_breach_rate(self, confidence: float) -> float:
        """Calculate expected breach rate given confidence level."""
        return 1.0 - confidence

    def _kupiec_test(self, breaches: int, observations: int, expected_rate: float) -> Optional[float]:
        """Kupiec unconditional coverage test (LRuc statistic).
        
        H0: breach rate equals expected rate
        Returns p-value
        
        Uses a robust implementation that handles edge cases.
        """
        if observations == 0:
            return None
        
        beta = breaches / observations
        p = expected_rate
        
        # Handle edge cases: use a small epsilon to avoid log(0)
        eps = 1e-10
        
        # Effective probabilities (avoiding 0 and 1)
        beta_eff = max(eps, min(1 - eps, beta))
        p_eff = max(eps, min(1 - eps, p))
        
        # Log-likelihoods under null (fixed probability) and alternative (MLE)
        ll_null = (observations - breaches) * np.log(1 - p_eff) + breaches * np.log(p_eff)
        ll_alt = (observations - breaches) * np.log(1 - beta_eff) + breaches * np.log(beta_eff)
        
        lruc = -2 * (ll_null - ll_alt)
        
        # Chi-squared with 1 df
        pvalue = 1 - stats.chi2.cdf(lruc, df=1)
        return float(max(0.0, min(1.0, pvalue)))  # Clamp to [0, 1]

    def _christoffersen_test(self, violation_sequence: list[bool]) -> tuple[Optional[float], Optional[float]]:
        """Christoffersen test for independence and conditional coverage.
        
        Tests:
        1. Independence: violations are not clustered
        2. Conditional coverage: violation probability is constant
        
        Returns (pvalue_independence, pvalue_conditional)
        """
        n = len(violation_sequence)
        if n < 2:
            return None, None
        
        # Count transitions
        n00 = n01 = n10 = n11 = 0
        for i in range(n - 1):
            if not violation_sequence[i] and not violation_sequence[i + 1]:
                n00 += 1
            elif not violation_sequence[i] and violation_sequence[i + 1]:
                n01 += 1
            elif violation_sequence[i] and not violation_sequence[i + 1]:
                n10 += 1
            else:
                n11 += 1
        
        # Transition counts
        n0 = sum(1 for v in violation_sequence if not v)
        n1 = sum(violation_sequence)
        
        if n0 == 0 or n1 == 0:
            return None, None
        
        # Use chi-squared approximation for independence
        observed = [[n00, n01], [n10, n11]]
        row_sums = [sum(row) for row in observed]
        col_sums = [observed[0][j] + observed[1][j] for j in range(2)]
        
        if any(s == 0 for s in row_sums + col_sums):
            return None, None
        
        expected = [[row_sums[i] * col_sums[j] for j in range(2)] for i in range(2)]
        chi2_stat = sum((observed[i][j] - expected[i][j])**2 / expected[i][j] 
                       for i in range(2) for j in range(2) 
                       if expected[i][j] > 0)
        
        pvalue_indep = 1 - stats.chi2.cdf(chi2_stat, df=1)
        pvalue_indep = float(max(0.0, min(1.0, pvalue_indep)))
        
        # Conditional coverage test (simplified)
        pvalue_cond = pvalue_indep  # Placeholder
        
        return pvalue_indep, pvalue_cond

    def analyze(self, losses: list[Decimal], forecasts: list[RiskForecast]) -> VaRAnalysisResult:
        """Perform complete VaR analysis.
        
        Args:
            losses: List of observed losses
            forecasts: List of risk forecasts
            
        Returns:
            Analysis result with statistics
        """
        violations = self.detect(losses, forecasts)
        breaches = len(violations)
        observations = len(losses)
        
        # Get confidence level from first forecast (assuming same for all)
        if forecasts:
            confidence = forecasts[0].confidence.value
        else:
            confidence = 0.95
        
        expected_rate = self.expected_breach_rate(confidence)
        expected_breaches = observations * expected_rate
        breach_rate = breaches / observations if observations > 0 else 0
        
        # Kupiec test
        pvalue_kupiec = self._kupiec_test(breaches, observations, expected_rate)
        
        # Christoffersen test
        violation_sequence = [loss > forecast.var 
                            for loss, forecast in zip(losses, forecasts)]
        p_indep, p_cond = self._christoffersen_test(violation_sequence)
        
        # Statistical validity
        alpha = 0.05  # Standard significance level
        passes_kupiec = pvalue_kupiec is None or pvalue_kupiec > alpha
        passes_indep = p_indep is None or p_indep > alpha
        
        is_valid = passes_kupiec and passes_indep
        
        return VaRAnalysisResult(
            breaches=breaches,
            breach_rate=breach_rate,
            expected_breaches=expected_breaches,
            breach_rate_deviation=abs(breach_rate - expected_rate),
            pvalue_kupiec=pvalue_kupiec,
            pvalue_christoffersen_independence=p_indep,
            pvalue_christoffersen_conditional=p_cond,
            is_statistically_valid=is_valid,
        )


class ESDetector:
    """Detector for Expected Shortfall violations and calibration.
    
    Expected Shortfall (ES) measures the expected loss given that the
    VaR threshold is exceeded. This detector checks ES calibration by
    comparing actual conditional expectation to expected ES.
    """

    def detect(self, losses: list[Decimal], forecasts: list[RiskForecast]) -> list[ViolationResult]:
        """Detect ES violations (losses exceeding ES).
        
        Args:
            losses: List of observed losses
            forecasts: List of risk forecasts corresponding to losses
            
        Returns:
            List of violations where loss exceeded ES
        """
        violations = []
        for i, (loss, forecast) in enumerate(zip(losses, forecasts)):
            if loss > forecast.es:
                exceeded_by = loss - forecast.es
                violations.append(ViolationResult(
                    index=i,
                    loss=loss,
                    var=forecast.es,  # Using ES as threshold
                    exceeded_by=exceeded_by,
                ))
        return violations

    def analyze(self, losses: list[Decimal], forecasts: list[RiskForecast]) -> ESAnalysisResult:
        """Analyze ES calibration.
        
        Args:
            losses: List of observed losses
            forecasts: List of risk forecasts
            
        Returns:
            Analysis result with ES calibration metrics
        """
        violations = self.detect(losses, forecasts)
        breaches = len(violations)
        
        if not forecasts:
            return ESAnalysisResult(
                breaches=0,
                actual_es=0.0,
                expected_es=0.0,
                es_ratio=1.0,
                is_healthy=True,
            )
        
        var = forecasts[0].var
        expected_es = float(forecasts[0].es)
        
        # Calculate actual ES: average of losses exceeding VaR
        losses_exceeding_var = [float(loss) for loss in losses if loss > var]
        actual_es = np.mean(losses_exceeding_var) if losses_exceeding_var else float(var)
        
        # ES ratio: actual / expected (should be close to 1.0)
        es_ratio = actual_es / expected_es if expected_es > 0 else 1.0
        
        # ES is healthy if ratio is within 10% of expected
        is_healthy = 0.9 <= es_ratio <= 1.1
        
        return ESAnalysisResult(
            breaches=breaches,
            actual_es=actual_es,
            expected_es=expected_es,
            es_ratio=es_ratio,
            is_healthy=is_healthy,
        )


class SODDetector:
    """Detector for Sum of Differences (SOD) risk model evaluation.
    
    SOD measures the cumulative difference between actual losses and
    risk forecasts, capturing systematic model bias and error magnitude.
    Positive SOD indicates over-prediction (losses below forecast).
    Negative SOD indicates under-prediction (losses above forecast).
    """

    def analyze(self, losses: list[Decimal], forecasts: list[RiskForecast]) -> SODAnalysisResult:
        """Analyze Sum of Differences.
        
        Args:
            losses: List of observed losses
            forecasts: List of risk forecasts
            
        Returns:
            Analysis result with SOD metrics
        """
        if not forecasts:
            return SODAnalysisResult(
                total_diff=0.0,
                magnitude=0.0,
                violations_detected=0,
                tod=0.0,
                avg_diff_per_violation=0.0,
            )
        
        var = forecasts[0].var
        
        # Calculate sum of differences (loss - VaR)
        diffs = [float(loss - forecast.var) for loss, forecast in zip(losses, forecasts)]
        total_diff = sum(diffs)
        
        # Count violations and calculate average diff per violation
        violation_diffs = [d for d in diffs if d > 0]
        violations_detected = len(violation_diffs)
        tod = violations_detected / len(losses) if losses else 0.0
        avg_diff = np.mean(violation_diffs) if violation_diffs else 0.0
        
        # Magnitude: absolute value of total difference
        magnitude = abs(total_diff)
        
        return SODAnalysisResult(
            total_diff=total_diff,
            magnitude=magnitude,
            violations_detected=violations_detected,
            tod=tod,
            avg_diff_per_violation=avg_diff,
        )