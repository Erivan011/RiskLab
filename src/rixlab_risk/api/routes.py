"""FastAPI routes for RixLab Risk Engine API."""
from datetime import date
from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from rixlab_risk.domain.risk import (
    VaRDetector,
    ESDetector,
    SODDetector,
    RiskForecast,
    VaRAnalysisResult,
    ESAnalysisResult,
    SODAnalysisResult,
    ConfidenceLevel,
    RiskModelName,
)

router = APIRouter(prefix="/api/v1", tags=["risk"])


# Pydantic models for requests/responses
class LossPoint(BaseModel):
    """Single loss observation."""
    date: str
    loss: float


class RiskForecastRequest(BaseModel):
    """Request model for risk forecasts."""
    date: str
    model: str = Field(default="gaussian")
    var: float = Field(..., gt=0)
    es: float = Field(..., gt=0)
    confidence: float = Field(default=0.95, ge=0.9, le=0.999)
    horizion_days: int = Field(default=1, ge=1)


class RiskAnalysisRequest(BaseModel):
    """Request for full risk backtest."""
    losses: list[LossPoint]
    forecasts: list[RiskForecastRequest]


class VaRAnalysisResponse(BaseModel):
    """VaR analysis response."""
    breaches: int
    breach_rate: float
    expected_breaches: float
    breach_rate_deviation: float
    pvalue_kupiec: Optional[float]
    is_statistically_valid: bool


class ESAnalysisResponse(BaseModel):
    """ES analysis response."""
    breaches: int
    actual_es: float
    expected_es: float
    es_ratio: float
    is_healthy: bool


class ViolationResponse(BaseModel):
    """Single violation detail."""
    index: int
    date: str
    loss: float
    threshold: float
    exceeded_by: float


class VaRResponse(BaseModel):
    """VaR violation results."""
    violations: list[ViolationResponse]
    total_violations: int


@router.post("/var/detect", response_model=VaRResponse)
async def detect_var_violations(
    losses: list[LossPoint],
    forecasts: list[RiskForecastRequest],
):
    """Detect VaR violations."""
    if len(losses) != len(forecasts):
        raise HTTPException(
            status_code=400, 
            detail="losses and forecasts must have same length"
        )
    
    detector = VaRDetector()
    
    loss_decimals = [Decimal(str(lp.loss)) for lp in losses]
    forecast_objects = [
        RiskForecast(
            date=date.fromisoformat(f.date) if 'T' in f.date else date.fromisoformat(f.date),
            model=RiskModelName(f.model),
            var=Decimal(str(f.var)),
            es=Decimal(str(f.es)),
            confidence=ConfidenceLevel(f.confidence),
            training_end=date.today(),
            horizon_days=f.horizion_days,
        )
        for f in forecasts
    ]
    
    violations = detector.detect(loss_decimals, forecast_objects)
    
    return VaRResponse(
        violations=[
            ViolationResponse(
                index=v.index,
                date=forecasts[v.index].date,
                loss=float(v.loss),
                threshold=float(v.var),
                exceeded_by=float(v.exceeded_by),
            )
            for v in violations
        ],
        total_violations=len(violations),
    )


@router.post("/es/analyze", response_model=ESAnalysisResponse)
async def analyze_es(
    losses: list[LossPoint],
    forecasts: list[RiskForecastRequest],
):
    """Analyze Expected Shortfall calibration."""
    if not forecasts:
        raise HTTPException(status_code=400, detail="forecasts cannot be empty")
    
    detector = ESDetector()
    
    loss_decimals = [Decimal(str(lp.loss)) for lp in losses]
    forecast_objects = [
        RiskForecast(
            date=date.fromisoformat(f.date) if 'T' in f.date else date.fromisoformat(f.date),
            model=RiskModelName(f.model),
            var=Decimal(str(f.var)),
            es=Decimal(str(f.es)),
            confidence=ConfidenceLevel(f.confidence),
            training_end=date.today(),
            horizon_days=f.horizion_days,
        )
        for f in forecasts
    ]
    
    result = detector.analyze(loss_decimals, forecast_objects)
    
    return ESAnalysisResponse(
        breaches=result.breaches,
        actual_es=result.actual_es,
        expected_es=result.expected_es,
        es_ratio=result.es_ratio,
        is_healthy=result.is_healthy,
    )