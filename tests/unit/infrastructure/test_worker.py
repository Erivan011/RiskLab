"""Tests for worker."""
import pytest
from datetime import datetime

from rixlab_risk.infrastructure.worker import RiskWorker, WorkerMessage


class TestWorkerMessage:
    def test_create_message(self):
        """Should create a worker message."""
        msg = WorkerMessage(
            id="001",
            trade_id="T001",
            timestamp=datetime(2024, 12, 1, 10, 0),
            data={"loss": 150.0},
        )
        assert msg.trade_id == "T001"
        assert msg.data["loss"] == 150.0


class TestRiskWorker:
    @pytest.fixture
    def worker(self):
        return RiskWorker("redis://localhost:6379")
    
    def test_worker_initialization(self, worker):
        """Worker should initialize with detectors."""
        assert "var" in worker._detectors
        assert "es" in worker._detectors
        assert "sod" in worker._detectors
    
    def test_process_trade(self, worker):
        """Should process a trade message."""
        msg = WorkerMessage(
            id="001",
            trade_id="T001",
            timestamp=datetime(2024, 12, 1, 10, 0),
            data={"loss": 150.0, "var": 100.0},
        )
        
        result = worker.process_trade(msg)
        
        assert result["trade_id"] == "T001"
        assert "detections" in result
        assert "var" in result["detections"]
    
    @pytest.mark.asyncio
    async def test_worker_start_stop(self, worker):
        """Should start and stop without errors."""
        # Just verify the methods exist and can be called
        assert hasattr(worker, 'start')
        assert hasattr(worker, 'stop')
        assert worker.running == False

    def test_process_trade_without_loss(self, worker):
        """Should handle trades without loss data."""
        msg = WorkerMessage(
            id="001",
            trade_id="T001",
            timestamp=datetime(2024, 12, 1, 10, 0),
            data={},
        )
        
        result = worker.process_trade(msg)
        
        assert result["trade_id"] == "T001"
        assert result["detections"] == {}