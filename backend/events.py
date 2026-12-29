"""Lightweight in-process event bus for real-time SSE queue updates.

In multi-instance production deployments backed by Supabase, replace this
with Supabase Realtime channels or Redis pub/sub without changing router contracts.
"""

from __future__ import annotations

import asyncio
import json
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any


class QueueEventBus:
    def __init__(self) -> None:
        self._channels: dict[str, set[asyncio.Queue[str]]] = defaultdict(set)

    def subscribe(self, channel: str) -> asyncio.Queue[str]:
        q: asyncio.Queue[str] = asyncio.Queue(maxsize=32)
        self._channels[channel].add(q)
        return q

    def unsubscribe(self, channel: str, q: asyncio.Queue[str]) -> None:
        listeners = self._channels.get(channel)
        if not listeners:
            return
        listeners.discard(q)
        if not listeners:
            self._channels.pop(channel, None)

    def publish(self, channel: str, event_type: str, payload: dict[str, Any] | None = None) -> None:
        message = json.dumps(
            {
                "type": event_type,
                "channel": channel,
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "payload": payload or {},
            }
        )
        targets = set(self._channels.get(channel, ()))
        if channel != "global":
            targets |= self._channels.get("global", set())
        for q in list(targets):
            if q.full():
                try:
                    q.get_nowait()
                except asyncio.QueueEmpty:
                    pass
            try:
                q.put_nowait(message)
            except asyncio.QueueFull:
                pass


event_bus = QueueEventBus()
