"""Thread-safe SSE event bus tests: cross-thread delivery, overflow, unsubscribe, closed loop."""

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


def test_event_bus_overflow_and_unsubscribe_and_closed_loop():
    async def _run():
        bus = QueueEventBus()
        q = bus.subscribe("branch:overflow-shop")

        # Publish 40 messages into maxsize=32 queue; oldest dropped, latest retained
        for i in range(40):
            bus.publish("branch:overflow-shop", "tick", {"seq": i})

        assert q.qsize() == 32
        first = json.loads(q.get_nowait())
        assert first["payload"]["seq"] == 8

        # Unsubscribe removes listener cleanly
        bus.unsubscribe("branch:overflow-shop", q)
        assert "branch:overflow-shop" not in bus._channels
        return bus, q

    bus, _q = asyncio.run(_run())

    # After asyncio.run() closes the loop, a stale subscription must not crash publish()
    loop = asyncio.new_event_loop()
    stale_q: asyncio.Queue[str] = asyncio.Queue(maxsize=32)
    bus._channels["branch:closed-shop"].add((loop, stale_q))
    loop.close()
    bus.publish("branch:closed-shop", "tick", {"seq": 1})
