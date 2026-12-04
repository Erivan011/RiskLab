"""Tests for repository."""
import pytest
from datetime import datetime

from rixlab_risk.infrastructure.repositories import (
    TradeRecord,
    RiskRepository,
)


class TestTradeRecord:
    def test_create_trade(self):
        """Should create a trade record."""
        trade = TradeRecord(
            trade_id="T001",
            timestamp=datetime(2024, 12, 1, 10, 0),
            symbol="BTCUSD",
            price=50000.0,
            quantity=0.5,
            PnL=1000.0,
            trade_type="long",
        )
        assert trade.trade_id == "T001"
        assert trade.symbol == "BTCUSD"
        assert trade.PnL == 1000.0


class TestRiskRepository:
    @pytest.fixture
    def repo(self):
        return RiskRepository(":memory:")
    
    def test_add_and_get_trade(self, repo):
        """Should add and retrieve a trade."""
        trade = TradeRecord(
            trade_id="T001",
            timestamp=datetime(2024, 12, 1, 10, 0),
            symbol="BTCUSD",
            price=50000.0,
            quantity=0.5,
            PnL=1000.0,
            trade_type="long",
        )
        repo.add_trade(trade)
        retrieved = repo.get_trade("T001")
        
        assert retrieved is not None
        assert retrieved.trade_id == "T001"
        assert retrieved.symbol == "BTCUSD"
    
    def test_list_trades(self, repo):
        """Should list trades."""
        trades = [
            TradeRecord(
                trade_id=f"T{i:03d}",
                timestamp=datetime(2024, 12, 1, 10, 0),
                symbol="BTCUSD" if i % 2 == 0 else "ETHUSD",
                price=50000.0 + i,
                quantity=0.5,
                PnL=1000.0 * i,
                trade_type="long",
            )
            for i in range(3)
        ]
        
        for t in trades:
            repo.add_trade(t)
        
        all_trades = repo.list_trades()
        assert len(all_trades) == 3
    
    def test_list_trades_by_symbol(self, repo):
        """Should filter trades by symbol."""
        trades = [
            TradeRecord(
                trade_id=f"T{i:03d}",
                timestamp=datetime(2024, 12, 1, 10, 0),
                symbol="BTCUSD",
                price=50000.0,
                quantity=0.5,
                PnL=1000.0,
                trade_type="long",
            )
            for i in range(5)
        ]
        
        for t in trades:
            repo.add_trade(t)
        
        btc_trades = repo.list_trades(symbol="BTCUSD", limit=2)
        assert len(btc_trades) == 2
        assert all(t.symbol == "BTCUSD" for t in btc_trades)