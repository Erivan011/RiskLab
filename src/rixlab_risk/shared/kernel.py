"""Shared kernel primitives for RixLab domain."""
from __future__ import annotations
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from typing import Generic, TypeVar
from uuid import UUID, uuid4

T = TypeVar("T")


@dataclass(frozen=True, slots=True)
class EntityId(Generic[T]):
    """Generic typed identifier for domain entities."""
    value: UUID

    @classmethod
    def generate(cls) -> EntityId[T]:
        return cls(uuid4())

    @classmethod
    def from_string(cls, s: str) -> EntityId[T]:
        return cls(UUID(s))

    def __str__(self) -> str:
        return str(self.value)


@dataclass(frozen=True, slots=True)
class ValueObject:
    """Base class for all value objects — immutable, compared by value."""
    pass


@dataclass(frozen=True, slots=True)
class DomainEvent:
    """Base class for domain events."""
    event_id: UUID
    occurred_at: datetime
    aggregate_id: str

    def __init__(self, aggregate_id: str):
        object.__setattr__(self, "event_id", uuid4())
        object.__setattr__(self, "occurred_at", datetime.now())
        object.__setattr__(self, "aggregate_id", aggregate_id)


class AggregateRoot:
    """Base class for aggregate roots — manages domain events."""
    def __init__(self):
        self._domain_events: list[DomainEvent] = []

    def add_event(self, event: DomainEvent) -> None:
        self._domain_events.append(event)

    def collect_events(self) -> list[DomainEvent]:
        events = self._domain_events.copy()
        self._domain_events.clear()
        return events