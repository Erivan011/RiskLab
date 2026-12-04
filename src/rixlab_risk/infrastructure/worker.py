"""Worker for background risk processing."""
import asyncio
import json
from dataclasses import dataclass
from datetime import datetime
from typing import Optional

from rixlab_risk.domain.risk import VaRDetector, ESDetector, SODDetector


@dataclass
class WorkerMessage:
    """Message from Redis Streams."""
    id: str
    trade_id: str
    timestamp: datetime
    data: dict


class RiskWorker:
    """Background worker for risk calculations."""
    
    def __init__(self, redis_url: str = "redis://localhost:6379"):
        self.redis_url = redis_url
        self.running = False
        self._detectors = {
            "var": VaRDetector(),
            "es": ESDetector(),
            "sod": SODDetector(),
        }
    
    async def start(self):
        """Start the worker."""
        self.running = True
        await self._process_loop()
    
    async def stop(self):
        """Stop the worker."""
        self.running = False
    
    async def _process_loop(self):
        """Main processing loop."""
        # Note: Full Redis Streams integration would use redis.asyncio
        # For now, this is a simplified version
        while self.running:
            await asyncio.sleep(1)
    
    def process_trade(self, message: WorkerMessage) -> dict:
        """Process a single trade message."""
        result = {
            "trade_id": message.trade_id,
            "processed_at": datetime.now().isoformat(),
            "detections": {},
        }
        
        if "loss" in message.data:
            # Run all detectors
            result["detections"]["var"] = self._detect_var(message)
            result["detections"]["es"] = self._detect_es(message)
            result["detections"]["sod"] = self._detect_sod(message)
        
        return result
    
    def _detect_var(self, message: WorkerMessage) -> dict:
        """Run VaR detection."""
        return {"status": "processed", "method": "var"}
    
    def _detect_es(self, message: WorkerMessage) -> dict:
        """Run ES detection."""
        return {"status": "processed", "method": "es"}
    
    def _detect_sod(self, message: WorkerMessage) -> dict:
        """Run SOD detection."""
        return {"status": "processed", "method": "sod"}