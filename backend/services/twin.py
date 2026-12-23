"""Isolated 3D Enterprise Digital Twin simulator (Phase 2).

Models a 4-zone organization using real LANL host and account identifiers
(workstations, app/file servers, domain controllers, and a sensitive data
vault). Interactive attacker hops are strictly synthetic and isolated from
the W2 replay store, yet every hop runs through the real feature extractor,
real frozen XGBoost model, and exact TreeSHAP explainer.

All credentials and sensitive vault records are mock simulation artifacts.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Any

import numpy as np

from backend.services.store import DashboardStore, severity_for
from ml.baselines.xgboost_baseline import predict_scores
from ml.evaluation.explainability import explain_tree_model
from ml.preprocessing.features import TemporalGraphFeatureExtractor
from ml.preprocessing.features_v2 import EventFeaturesV2, StationaryFeatureExtractorV2
from ml.preprocessing.schema import CanonicalEvent

MAX_TWIN_HOPS = 500


@dataclass(frozen=True)
class TwinNode:
    id: str
    label: str
    role: str
    zone: str
    asset: str  # matches frontend/public/models/<asset>.glb
    x: float
    z: float
    rot_y: float
    lanl_note: str
    access_level: int  # 1=endpoint, 2=server, 3=core/dc, 4=vault


@dataclass(frozen=True)
class TwinCred:
    user: str
    role: str
    demo_secret: str
    max_level: int
    hint: str


TWIN_NODES: tuple[TwinNode, ...] = (
    # Zone 1: Workstations — 15 desks across 3 office pods (front floor)
    # Engineering Pod (left)
    TwinNode("C17693", "C17693 · Foothold", "Primary LANL attacker host", "workstations", "workstation", -11.5, 6.2, 0.0, "701/749 redteam records originate here", 1),
    TwinNode("C18025", "C18025 · Eng 2", "Engineering workstation", "workstations", "workstation", -9.0, 6.2, 0.0, "Secondary LANL redteam source host", 1),
    TwinNode("C1250", "C1250 · Eng 3", "Engineering workstation", "workstations", "workstation", -6.5, 6.2, 0.0, "High-traffic LANL client workstation", 1),
    TwinNode("C1251", "C1251 · Eng 4", "Developer desk", "workstations", "workstation", -10.2, 9.2, 0.0, "Corporate endpoint (Eng Pod)", 1),
    TwinNode("C1252", "C1252 · Eng 5", "QA workstation", "workstations", "workstation", -7.7, 9.2, 0.0, "Corporate endpoint (Eng Pod)", 1),
    # Finance & HR Pod (center)
    TwinNode("C2045", "C2045 · Fin 1", "Finance workstation", "workstations", "workstation", -2.5, 6.2, 0.0, "Corporate endpoint (Finance Pod)", 1),
    TwinNode("C2046", "C2046 · Fin 2", "Payroll desk", "workstations", "workstation", 0.0, 6.2, 0.0, "Corporate endpoint (Finance Pod)", 1),
    TwinNode("C2047", "C2047 · HR 1", "HR desk terminal", "workstations", "workstation", 2.5, 6.2, 0.0, "Corporate endpoint (HR Pod)", 1),
    TwinNode("C2048", "C2048 · Fin 3", "Accounting desk", "workstations", "workstation", -1.25, 9.2, 0.0, "Corporate endpoint (Finance Pod)", 1),
    TwinNode("C2049", "C2049 · HR 2", "Recruiting terminal", "workstations", "workstation", 1.25, 9.2, 0.0, "Corporate endpoint (HR Pod)", 1),
    # Operations & Support Pod (right)
    TwinNode("C3199", "C3199 · Ops 1", "Operations workstation", "workstations", "workstation", 6.5, 6.2, 0.0, "Corporate endpoint (Ops Pod)", 1),
    TwinNode("C3200", "C3200 · Ops 2", "NOC desk terminal", "workstations", "workstation", 9.0, 6.2, 0.0, "Corporate endpoint (Ops Pod)", 1),
    TwinNode("C3201", "C3201 · Sup 1", "Helpdesk workstation", "workstations", "workstation", 11.5, 6.2, 0.0, "IT support jump endpoint", 1),
    TwinNode("C3202", "C3202 · Sup 2", "Tier-2 support desk", "workstations", "workstation", 7.7, 9.2, 0.0, "Corporate endpoint (Support Pod)", 1),
    TwinNode("C3203", "C3203 · Sup 3", "Field admin desk", "workstations", "workstation", 10.2, 9.2, 0.0, "Corporate endpoint (Support Pod)", 1),
    # Zone 2: App, File & DB Servers — 6 server racks (mid row)
    TwinNode("C1003", "C1003 · Build", "CI / Build server", "servers", "server_rack", -8.0, 0.8, 0.0, "Early LANL redteam destination", 2),
    TwinNode("C5439", "C5439 · FileShare", "Internal file server", "servers", "server_rack", -4.8, 0.8, 0.0, "LANL W2 redteam target host", 2),
    TwinNode("C305", "C305 · ERP App", "Business app server", "servers", "server_rack", -1.6, 0.8, 0.0, "LANL redteam destination host", 2),
    TwinNode("C1173", "C1173 · HR Portal", "Internal HR service", "servers", "server_rack", 1.6, 0.8, 0.0, "LANL redteam destination host", 2),
    TwinNode("C1521", "C1521 · Mail", "Internal mail relay", "servers", "server_rack", 4.8, 0.8, 0.0, "High fan-out LANL host", 2),
    TwinNode("C2341", "C2341 · Analytics", "Internal reporting DB", "servers", "server_rack", 8.0, 0.8, 0.0, "LANL redteam destination host", 2),
    # Zone 3: Identity, Auth & Bastion Core — 3 controllers (core row)
    TwinNode("C586", "C586 · Primary DC", "Primary Domain Controller", "core", "domain_controller", -5.5, -4.6, 0.0, "Central LANL auth hub", 3),
    TwinNode("C19932", "C19932 · Bastion", "Admin Jump Host", "core", "domain_controller", 0.0, -4.6, 0.0, "LANL redteam pivot host", 3),
    TwinNode("C625", "C625 · Backup DC", "Secondary Auth Controller", "core", "domain_controller", 5.5, -4.6, 0.0, "Kerberos replica controller", 3),
    # Zone 4: Sensitive Data Vault (crown jewel)
    TwinNode("C4280", "C4280 · Vault DB", "Sensitive Crown-Jewel Vault", "vault", "data_vault", 0.0, -10.0, 0.0, "Simulated sensitive corporate store", 4),
)

TWIN_EDGES: tuple[tuple[str, str], ...] = (
    # Engineering pod -> Build / FileShare
    ("C17693", "C1003"), ("C17693", "C5439"), ("C18025", "C1003"), ("C1250", "C5439"),
    ("C1251", "C1003"), ("C1252", "C5439"),
    # Finance & HR pod -> ERP / HR Portal
    ("C2045", "C305"), ("C2046", "C305"), ("C2047", "C1173"),
    ("C2048", "C305"), ("C2049", "C1173"),
    # Ops & Support pod -> Mail / Analytics
    ("C3199", "C1521"), ("C3200", "C2341"), ("C3201", "C1521"),
    ("C3202", "C2341"), ("C3203", "C1521"),
    # Servers -> Core Controllers
    ("C1003", "C586"), ("C5439", "C586"), ("C305", "C19932"),
    ("C1173", "C19932"), ("C1521", "C625"), ("C2341", "C625"),
    # Core -> Vault
    ("C586", "C19932"), ("C19932", "C625"),
    ("C586", "C4280"), ("C19932", "C4280"), ("C625", "C4280"),
)

TWIN_CREDS: tuple[TwinCred, ...] = (
    TwinCred("U620@DOM1", "Standard Employee", "emp-620", 1, "Workstations only"),
    TwinCred("U4448@DOM1", "IT Administrator", "admin-4448", 2, "Reaches app & file servers"),
    TwinCred("U66@DOM1", "Domain Operator (LANL W2)", "dom-66", 3, "Reaches Domain Controllers"),
    TwinCred("U7375@DOM1", "Privileged Vault Svc (LANL)", "vault-7375", 4, "Full access to Vault DB"),
)

MOCK_SECRETS: tuple[dict[str, str], ...] = (
    {"name": "payroll_2026_export.csv", "classification": "CRITICAL", "preview": "MOCK-DEMO: 1,420 employee compensation records (synthetic placeholder)"},
    {"name": "kerberos_krbtgt_backup.key", "classification": "SECRET", "preview": "MOCK-DEMO: Simulated golden-ticket material (no real key material)"},
    {"name": "rd_blueprint_archive.enc", "classification": "CONFIDENTIAL", "preview": "MOCK-DEMO: Synthetic R&D dataset manifest"},
)

NODE_BY_ID = {n.id: n for n in TWIN_NODES}
CRED_BY_USER = {c.user: c for c in TWIN_CREDS}


class TwinError(ValueError):
    """Raised on invalid twin simulator input."""


class TwinSession:
    """Isolated interactive 3D enterprise digital twin session."""

    def __init__(self, store: DashboardStore) -> None:
        self._store = store
        self._model = store.model
        self.threshold = float(store.threshold)
        self.feature_names = tuple(store.feature_names)
        self.reset()

    def reset(self) -> None:
        if len(self.feature_names) == len(EventFeaturesV2.feature_names()):
            self.extractor: Any = StationaryFeatureExtractorV2()
        else:
            self.extractor = TemporalGraphFeatureExtractor()
        self.clock = 1_000.0
        self.hops: list[dict[str, Any]] = []
        self.compromised: set[str] = set()
        self.vault_unlocked = False
        self.alerts_raised = 0
        self.current_host: str | None = None

    def _serialize_node(self, node: TwinNode) -> dict[str, Any]:
        return {
            "id": node.id,
            "label": node.label,
            "role": node.role,
            "zone": node.zone,
            "asset": node.asset,
            "position": {"x": node.x, "y": 0.0, "z": node.z},
            "rot_y": node.rot_y,
            "lanl_note": node.lanl_note,
            "access_level": node.access_level,
            "compromised": node.id in self.compromised,
        }

    def state(self) -> dict[str, Any]:
        return {
            "synthetic": True,
            "model_name": self._store.manifest["model"]["name"],
            "threshold": self.threshold,
            "feature_count": len(self.feature_names),
            "clock": self.clock,
            "current_host": self.current_host,
            "vault_unlocked": self.vault_unlocked,
            "alerts_raised": self.alerts_raised,
            "secrets": list(MOCK_SECRETS) if self.vault_unlocked else [],
            "nodes": [self._serialize_node(n) for n in TWIN_NODES],
            "topology_edges": [{"source": a, "target": b} for a, b in TWIN_EDGES],
            "credentials": [
                {
                    "user": c.user,
                    "role": c.role,
                    "demo_secret": c.demo_secret,
                    "max_level": c.max_level,
                    "hint": c.hint,
                }
                for c in TWIN_CREDS
            ],
            "hops": self.hops[-100:],
        }

    def _score_event(self, event: CanonicalEvent) -> tuple[float, bool, str | None, dict[str, Any]]:
        feats = self.extractor.process_event(event)
        vec = np.asarray([feats.to_vector()], dtype=np.float64)
        score = float(predict_scores(self._model, vec)[0])
        alert = bool(score >= self.threshold)
        severity = severity_for(score, self.threshold)
        exp = explain_tree_model(self._model, vec, self.feature_names)
        row_phi = exp.contributions[0]
        contribs = [
            {
                "name": name,
                "value": float(vec[0, idx]),
                "contribution": float(row_phi[idx]),
            }
            for idx, name in enumerate(self.feature_names)
        ]
        contribs.sort(key=lambda c: abs(c["contribution"]), reverse=True)
        explanation = {
            "method": "Exact TreeSHAP (XGBoost pred_contribs)",
            "bias": float(exp.bias[0]),
            "margin": float(exp.margins[0]),
            "score": score,
            "contributions": contribs[:10],
        }
        return score, alert, severity, explanation

    def attempt_hop(
        self,
        *,
        source: str,
        destination: str,
        user: str,
        credential: str = "",
        force_fail: bool = False,
        advance: float = 15.0,
    ) -> dict[str, Any]:
        if len(self.hops) >= MAX_TWIN_HOPS:
            raise TwinError(f"Twin session reached {MAX_TWIN_HOPS} hops; reset the twin first")
        if source not in NODE_BY_ID:
            raise TwinError(f"Unknown source host: {source!r}")
        if destination not in NODE_BY_ID:
            raise TwinError(f"Unknown destination host: {destination!r}")
        if not isinstance(user, str) or not user.strip():
            raise TwinError("User account is required")
        user = user.strip()

        dest_node = NODE_BY_ID[destination]
        cred = CRED_BY_USER.get(user)
        if force_fail:
            auth_ok = False
            auth_reason = "Simulated authentication failure"
        elif cred is None:
            auth_ok = False
            auth_reason = f"Unknown sandbox account {user!r}"
        elif credential and credential != cred.demo_secret:
            auth_ok = False
            auth_reason = "Invalid sandbox credential"
        elif dest_node.access_level > cred.max_level:
            auth_ok = False
            auth_reason = f"{user} lacks privilege for {dest_node.zone} (level {dest_node.access_level})"
        else:
            auth_ok = True
            auth_reason = f"Authenticated as {cred.role}"

        self.clock += max(1.0, min(3600.0, float(advance)))
        index = len(self.hops)
        event = CanonicalEvent(
            event_id=f"twin-{index:04d}",
            timestamp=self.clock,
            user=user,
            source_host=source,
            destination_host=destination,
            event_type="authentication",
            success=auth_ok,
        )

        t0 = time.perf_counter()
        score, alert, severity, explanation = self._score_event(event)
        latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)

        if auth_ok:
            self.compromised.add(source)
            self.compromised.add(destination)
            self.current_host = destination
            if destination == "C4280":
                self.vault_unlocked = True
        if alert:
            self.alerts_raised += 1

        hop = {
            "index": index,
            "event_id": event.event_id,
            "timestamp": event.timestamp,
            "source": source,
            "destination": destination,
            "user": user,
            "success": auth_ok,
            "auth_reason": auth_reason,
            "score": score,
            "alert": alert,
            "severity": severity,
            "latency_ms": latency_ms,
            "explanation": explanation,
            "vault_access": auth_ok and destination == "C4280",
            "synthetic": True,
            "real_lanl": False,
        }
        self.hops.append(hop)
        return {"hop": hop, "state": self.state()}

    def replay_real_lanl_sample(self, limit: int = 8) -> dict[str, Any]:
        """Return a real read-only slice of W2 redteam events mapped onto the 3D twin."""
        pos_rows = np.flatnonzero(self._store.labels == 1)
        if pos_rows.size == 0:
            return {"events": [], "state": self.state()}

        # Pick evenly spaced real redteam events (mix of detected + missed!).
        chosen = pos_rows[np.linspace(0, pos_rows.size - 1, num=min(limit, pos_rows.size)).astype(int)]
        fallback_targets = ["C1003", "C5439", "C305", "C1173", "C586", "C625", "C4280"]
        events = []
        for idx, r in enumerate(chosen):
            row = int(r)
            rec = self._store.event(row)
            mapped_src = rec["source"] if rec["source"] in NODE_BY_ID else "C17693"
            mapped_dst = rec["destination"] if rec["destination"] in NODE_BY_ID else fallback_targets[idx % len(fallback_targets)]
            events.append({
                "index": idx,
                "event_id": rec["event_id"],
                "timestamp": rec["timestamp"],
                "source": mapped_src,
                "destination": mapped_dst,
                "original_source": rec["source"],
                "original_destination": rec["destination"],
                "user": rec["user"],
                "success": rec["success"],
                "score": rec["score"],
                "alert": rec["alert"],
                "severity": rec["severity"],
                "ground_truth": True,
                "real_lanl": True,
                "synthetic": False,
            })
        return {"events": events, "total_w2_positives": int(pos_rows.size), "state": self.state()}
