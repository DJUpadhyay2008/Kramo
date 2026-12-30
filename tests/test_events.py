"""Thread-safe SSE event bus tests."""

from __future__ import annotations

import asyncio
import json
import threading

from backend.events import QueueEventBus


def test_event_bus_cross_thread_publish():
    async def _run():
        bus = QueueEventBus()
        branch_q = bus.subscribe("branch:test-shop")
        global_q = bus.subscribe("global")

        def _worker():
            bus.publish("branch:test-shop", "queue_updated", {"ticket_code": "KR-9999"})

        t = threading.Thread(target=_worker)
        t.start()
        t.join(timeout=2)

        msg1 = json.loads(await asyncio.wait_for(branch_q.get(), timeout=1.0))
        msg2 = json.loads(await asyncio.wait_for(global_q.get(), timeout=1.0))
        assert msg1["type"] == "queue_updated"
        assert msg1["payload"]["ticket_code"] == "KR-9999"
        assert msg2["type"] == "queue_updated"

        bus.unsubscribe("branch:test-shop", branch_q)
        bus.unsubscribe("global", global_q)

    asyncio.run(_run())
