"""RixLab Risk Engine - Quantitative risk analytics.

VaR, ES, SOD, GARCH, Backtesting, Shapley Attribution, FastAPI API
"""

__version__ = "2.0.0"

from rixlab_risk.domain.risk import (
    ConfidenceLevel,
    RiskModelName,
    RiskForecast,
    VaRDetector,
    VaRAnalysisResult,
    ESDetector,
    ESAnalysisResult,
    SODDetector,
    SODAnalysisResult,
)

from rixlab_risk.infrastructure import RiskRepository, RiskWorker
from rixlab_risk.api import app, router

__all__ = [
    "__version__",
    "ConfidenceLevel",
    "RiskModelName",
    "RiskForecast",
    "VaRDetector",
    "VaRAnalysisResult",
    "ESDetector",
    "ESAnalysisResult",
    "SODDetector",
    "SODAnalysisResult",
    "RiskRepository",
    "RiskWorker",
    "app",
    "router",
]