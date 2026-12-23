"""Tests for the isolated 3D Enterprise Digital Twin backend (Phase 2)."""

import asyncio

import pytest
from aiohttp.test_utils import TestClient, TestServer

from backend.api.server import create_app
from backend.services.store import DashboardStore
from backend.services.twin import TwinError, TwinSession


@pytest.fixture(scope="module")
def store():
    return DashboardStore("data/processed/dashboard")


def test_twin_uses_v2_extractor_and_isolates_store(store):
    twin = TwinSession(store)
    assert len(twin.feature_names) == 23
    before_alerts = int(store.alert_rows.size)
    st = twin.state()
    assert st["synthetic"] is True
    assert st["vault_unlocked"] is False
    assert len(st["nodes"]) == 25

    # Unprivileged user cannot access Vault DB
    res = twin.attempt_hop(
        source="C17693",
        destination="C4280",
        user="U620@DOM1",
        credential="emp-620",
    )
    assert res["hop"]["success"] is False
    assert res["state"]["vault_unlocked"] is False
    assert res["hop"]["explanation"]["contributions"]

    # Wrong password produces failed auth
    bad = twin.attempt_hop(
        source="C17693",
        destination="C1003",
        user="U4448@DOM1",
        credential="wrong-pass",
    )
    assert bad["hop"]["success"] is False

    # Privileged account reaches Vault DB and unlocks mock secrets
    ok = twin.attempt_hop(
        source="C586",
        destination="C4280",
        user="U7375@DOM1",
        credential="vault-7375",
    )
    assert ok["hop"]["success"] is True
    assert ok["state"]["vault_unlocked"] is True
    assert len(ok["state"]["secrets"]) == 3

    # Replay store stays completely untouched
    assert int(store.alert_rows.size) == before_alerts


def test_twin_rejects_unknown_host(store):
    twin = TwinSession(store)
    with pytest.raises(TwinError, match="Unknown source host"):
        twin.attempt_hop(source="NOPE", destination="C1003", user="U620@DOM1")


def test_twin_real_lanl_replay_returns_real_events(store):
    twin = TwinSession(store)
    rep = twin.replay_real_lanl_sample(limit=6)
    assert rep["total_w2_positives"] == 92
    assert len(rep["events"]) == 6
    assert all(ev["real_lanl"] is True and ev["synthetic"] is False for ev in rep["events"])


def test_twin_http_routes(store):
    async def _run():
        app = create_app(store)
        async with TestClient(TestServer(app)) as client:
            r = await client.get("/api/twin/state")
            assert r.status == 200
            body = await r.json()
            assert body["synthetic"] is True

            r2 = await client.post(
                "/api/twin/hop",
                json={
                    "source": "C17693",
                    "destination": "C1003",
                    "user": "U4448@DOM1",
                    "credential": "admin-4448",
                },
            )
            assert r2.status == 200
            hop_body = await r2.json()
            assert hop_body["hop"]["success"] is True

            r3 = await client.post("/api/twin/replay-lanl", json={"limit": 4})
            assert r3.status == 200
            rep = await r3.json()
            assert len(rep["events"]) == 4

            r4 = await client.post("/api/twin/reset")
            assert r4.status == 200
            reset_body = await r4.json()
            assert reset_body["hops"] == []

    asyncio.run(_run())
