"""SQLite repository for trade data."""
import sqlite3
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Optional

from rixlab_risk.domain.risk import RiskForecast


@dataclass
class TradeRecord:
    """Single trade record."""
    trade_id: str
    timestamp: datetime
    symbol: str
    price: float
    quantity: float
    PnL: float  # Profit/Loss
    trade_type: str  # long/short


@dataclass
class RiskRecord:
    """Risk forecast record."""
    trade_id: str
    var: float
    es: float
    confidence: float
    model: str


class RiskRepository:
    """SQLite repository for risk data."""
    
    def __init__(self, db_path: str = ":memory:"):
        self.db_path = db_path
        self.conn: Optional[sqlite3.Connection] = None
    
    def _get_connection(self) -> sqlite3.Connection:
        if self.conn is None:
            self.conn = sqlite3.connect(self.db_path)
            self._init_schema()
        return self.conn
    
    def _init_schema(self):
        conn = self._get_connection()
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS trades (
                trade_id TEXT PRIMARY KEY,
                timestamp TEXT NOT NULL,
                symbol TEXT NOT NULL,
                price REAL NOT NULL,
                quantity REAL NOT NULL,
                pnl REAL NOT NULL,
                trade_type TEXT NOT NULL
            );
            
            CREATE TABLE IF NOT EXISTS risk_forecasts (
                trade_id TEXT PRIMARY KEY,
                var REAL NOT NULL,
                es REAL NOT NULL,
                confidence REAL NOT NULL,
                model TEXT NOT NULL,
                FOREIGN KEY (trade_id) REFERENCES trades(trade_id)
            );
            
            CREATE INDEX IF NOT EXISTS idx_trades_timestamp ON trades(timestamp);
            CREATE INDEX IF NOT EXISTS idx_trades_symbol ON trades(symbol);
        """)
    
    def add_trade(self, trade: TradeRecord):
        conn = self._get_connection()
        conn.execute(
            "INSERT OR REPLACE INTO trades VALUES (?, ?, ?, ?, ?, ?, ?)",
            (trade.trade_id, trade.timestamp.isoformat(), trade.symbol,
             trade.price, trade.quantity, trade.PnL, trade.trade_type)
        )
        conn.commit()
    
    def get_trade(self, trade_id: str) -> Optional[TradeRecord]:
        conn = self._get_connection()
        row = conn.execute(
            "SELECT * FROM trades WHERE trade_id = ?", (trade_id,)
        ).fetchone()
        if row:
            return TradeRecord(
                trade_id=row[0],
                timestamp=datetime.fromisoformat(row[1]),
                symbol=row[2],
                price=row[3],
                quantity=row[4],
                PnL=row[5],
                trade_type=row[6],
            )
        return None
    
    def list_trades(
        self, 
        symbol: Optional[str] = None, 
        limit: int = 100,
        offset: int = 0
    ) -> list[TradeRecord]:
        conn = self._get_connection()
        if symbol:
            rows = conn.execute(
                "SELECT * FROM trades WHERE symbol = ? ORDER BY timestamp DESC LIMIT ? OFFSET ?",
                (symbol, limit, offset)
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM trades ORDER BY timestamp DESC LIMIT ? OFFSET ?",
                (limit, offset)
            ).fetchall()
        
        return [
            TradeRecord(
                trade_id=row[0],
                timestamp=datetime.fromisoformat(row[1]),
                symbol=row[2],
                price=row[3],
                quantity=row[4],
                PnL=row[5],
                trade_type=row[6],
            )
            for row in rows
        ]
    
    def add_forecast(self, forecast: RiskForecast, trade_id: str):
        conn = self._get_connection()
        conn.execute(
            "INSERT OR REPLACE INTO risk_forecasts VALUES (?, ?, ?, ?, ?)",
            (trade_id, float(forecast.var), float(forecast.es),
             forecast.confidence.value, str(forecast.model))
        )
        conn.commit()
    
    def get_forecast(self, trade_id: str) -> Optional[RiskForecast]:
        conn = self._get_connection()
        row = conn.execute(
            "SELECT * FROM risk_forecasts WHERE trade_id = ?", (trade_id,)
        ).fetchone()
        if row:
            return RiskForecast(
                date=datetime.now().date(),  # Would be stored in real implementation
                model=RiskForecast.__args__[0],
                var=row[1],
                es=row[2],
                confidence=type('ConfidenceLevel', (), {'value': row[3]})(),
                training_end=datetime.now().date(),
                horizon_days=1,
            )
        return None