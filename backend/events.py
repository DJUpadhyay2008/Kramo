"""Thread-safe in-process event bus for real-time SSE queue updates.

Designed for single-instance pilot deployments (Render free tier). For
multi-instance horizontal scaling, swap this for Postgres LISTEN/NOTIFY,
Supabase Realtime, or Redis pub/sub without changing router contracts.
"""

from __future__ import annotations

import asyncio
import json
import threading
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any


class QueueEventBus:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._channels: dict[str, set[tuple[asyncio.AbstractEventLoop, asyncio.Queue[str]]]] = defaultdict(set)

    def subscribe(self, channel: str) -> asyncio.Queue[str]:
        loop = asyncio.get_running_loop()
        q: asyncio.Queue[str] = asyncio.Queue(maxsize=32)
        with self._lock:
            self._channels[channel].add((loop, q))
        return q

    def unsubscribe(self, channel: str, q: asyncio.Queue[str]) -> None:
        with self._lock:
            listeners = self._channels.get(channel)
            if not listeners:
                return
            to_remove = {pair for pair in listeners if pair[1] is q}
            listeners -= to_remove
            if not listeners:
                self._channels.pop(channel, None)

    @staticmethod
    def _enqueue(q: asyncio.Queue[str], message: str) -> None:
        if q.full():
            try:
                q.get_nowait()
            except asyncio.QueueEmpty:
                pass
        try:
            q.put_nowait(message)
        except asyncio.QueueFull:
            pass

    def publish(self, channel: str, event_type: str, payload: dict[str, Any] | None = None) -> None:
        message = json.dumps(
            {
                "type": event_type,
                "channel": channel,
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "payload": payload or {},
            }
        )
        with self._lock:
            targets = set(self._channels.get(channel, ()))
            if channel != "global":
                targets |= self._channels.get("global", set())

        try:
            running_loop = asyncio.get_running_loop()
        except RuntimeError:
            running_loop = None

        for loop, q in targets:
            if loop.is_closed():
                continue
            try:
                if running_loop is loop:
                    self._enqueue(q, message)
                else:
                    loop.call_soon_threadsafe(self._enqueue, q, message)
            except RuntimeError:
                # Event loop closed during shutdown
                pass


event_bus = QueueEventBus()
