"""Tests for FastAPI routes."""
import pytest
from fastapi.testclient import TestClient

from rixlab_risk.api.app import app


@pytest.fixture
def client():
    """Create test client."""
    return TestClient(app)


class TestHealthCheck:
    def test_health_endpoint(self, client):
        """Health check should return 200."""
        response = client.get("/health")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "healthy"


class TestVaRDetection:
    def test_detect_var_violations(self, client):
        """VaR violation detection endpoint."""
        losses = [
            {"date": "2024-12-01", "loss": 50},
            {"date": "2024-12-02", "loss": 150},  # Exceeds VaR
        ]
        forecasts = [
            {"date": "2024-12-01", "model": "gaussian", "var": 100, "es": 130, "confidence": 0.95, "horizion_days": 1},
            {"date": "2024-12-02", "model": "gaussian", "var": 100, "es": 130, "confidence": 0.95, "horizion_days": 1},
        ]
        
        response = client.post("/api/v1/var/detect", json={"losses": losses, "forecasts": forecasts})
        assert response.status_code == 200
        
        data = response.json()
        assert data["total_violations"] == 1
        assert len(data["violations"]) == 1
        assert data["violations"][0]["exceeded_by"] == 50


class TestESAnalysis:
    def test_analyze_es_endpoint(self, client):
        """ES analysis endpoint."""
        losses = [
            {"date": "2024-12-01", "loss": 50},
            {"date": "2024-12-02", "loss": 80},
        ]
        forecasts = [
            {"date": "2024-12-01", "model": "gaussian", "var": 100, "es": 130, "confidence": 0.95, "horizion_days": 1},
            {"date": "2024-12-02", "model": "gaussian", "var": 100, "es": 130, "confidence": 0.95, "horizion_days": 1},
        ]
        
        response = client.post("/api/v1/es/analyze", json={"losses": losses, "forecasts": forecasts})
        assert response.status_code == 200
        
        data = response.json()
        assert "es_ratio" in data
        assert "is_healthy" in data


class TestValidation:
    def test_var_mismatched_lengths(self, client):
        """Should reject mismatched lengths."""
        losses = [{"date": "2024-12-01", "loss": 50}]
        forecasts = [
            {"date": "2024-12-01", "model": "gaussian", "var": 100, "es": 130, "confidence": 0.95, "horizion_days": 1},
            {"date": "2024-12-02", "model": "gaussian", "var": 100, "es": 130, "confidence": 0.95, "horizion_days": 1},
        ]
        
        response = client.post("/api/v1/var/detect", json={"losses": losses, "forecasts": forecasts})
        assert response.status_code == 400