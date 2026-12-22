#!/usr/bin/env python3
"""Update data/processed/dashboard/ to serve the M5 stationary v2 model.

Uses the cached real-LANL windows in data/processed/v2_windows/ and preserves
all event_id / user / source / destination / success identity columns from the
existing dashboard export after verifying exact timestamp and label alignment.

Does not touch frontend/ theme, design, or layout.
"""

from __future__ import annotations

import json
import shutil
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from sklearn.metrics import precision_recall_curve
from xgboost import XGBClassifier

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from ml.baselines.xgboost_baseline import evaluate_at_threshold, predict_scores
from ml.evaluation.cross_window import model_digest

WIN_DIR = PROJECT_ROOT / "data" / "processed" / "v2_windows"
DASH_DIR = PROJECT_ROOT / "data" / "processed" / "dashboard"
BACKUP_DIR = PROJECT_ROOT / "data" / "processed" / "dashboard_m4_0_backup"

W1_TRAIN_END = 769_146.0
W1_VAL_END = 770_226.0
TRAIN_PREFIX_WINDOWS = ("d2_early", "d3_c18025", "d6_c19932", "d9_early", "d9_mid")


def load_win(name: str) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    with np.load(WIN_DIR / f"{name}.npz", allow_pickle=False) as d:
        return d["X"], d["y"], d["t"]


def best_f1_threshold(y_true: np.ndarray, scores: np.ndarray) -> float:
    precision, recall, thresholds = precision_recall_curve(y_true, scores)
    p = precision[:-1]
    r = recall[:-1]
    denom = p + r
    f1 = np.where(denom > 0, 2.0 * p * r / np.maximum(denom, 1e-12), 0.0)
    return float(thresholds[int(np.argmax(f1))])


def main() -> int:
    t0 = time.time()
    v2_manifest = json.loads((WIN_DIR / "manifest.json").read_text(encoding="utf-8"))
    feature_names: list[str] = v2_manifest["feature_names"]
    old_manifest = json.loads((DASH_DIR / "manifest.json").read_text(encoding="utf-8"))

    # Back up the original M4.0 export once (gitignored).
    if not BACKUP_DIR.exists():
        print(f"Backing up existing M4.0 export to {BACKUP_DIR} ...")
        shutil.copytree(DASH_DIR, BACKUP_DIR)

    # Load existing W2 identity arrays from backup so source is immutable.
    with np.load(BACKUP_DIR / "w2.npz", allow_pickle=False) as old_w2:
        old_ts = old_w2["timestamps"].astype(np.float64)
        event_ids = old_w2["event_ids"]
        old_labels = old_w2["labels"].astype(np.int8)
        user = old_w2["user"]
        source = old_w2["source"]
        destination = old_w2["destination"]
        success = old_w2["success"]
        users = old_w2["users"]
        hosts = old_w2["hosts"]

    X_w2, y_w2, t_w2 = load_win("w2")
    if old_ts.shape != t_w2.shape:
        raise RuntimeError(f"W2 row count mismatch: old={old_ts.shape} vs v2={t_w2.shape}")
    if not np.array_equal(old_ts, t_w2):
        raise RuntimeError("W2 timestamp mismatch between M4.0 export and v2 window cache")
    if not np.array_equal(old_labels, y_w2.astype(np.int8)):
        raise RuntimeError("W2 label mismatch between M4.0 export and v2 window cache")
    print(f"Verified W2 alignment: {len(y_w2):,} rows, {int(y_w2.sum())} exact positives match.")

    # Load W1 + pre-W2 multi-window training data.
    X_w1, y_w1, t_w1 = load_win("w1")
    tr_mask = t_w1 < W1_TRAIN_END
    va_mask = (t_w1 >= W1_TRAIN_END) & (t_w1 < W1_VAL_END)
    te_mask = t_w1 >= W1_VAL_END

    X_w1_tr, y_w1_tr = X_w1[tr_mask], y_w1[tr_mask]
    X_w1_va, y_w1_va = X_w1[va_mask], y_w1[va_mask]
    X_w1_te, y_w1_te = X_w1[te_mask], y_w1[te_mask]

    X_parts = [X_w1_tr]
    y_parts = [y_w1_tr]
    for wname in TRAIN_PREFIX_WINDOWS:
        xw, yw, _ = load_win(wname)
        X_parts.append(xw)
        y_parts.append(yw)
    X_multi = np.concatenate(X_parts, axis=0)
    y_multi = np.concatenate(y_parts, axis=0)

    print(f"Training C_xgb_v2_multi_reg on {len(y_multi):,} events ({int(y_multi.sum())} positives)...")
    model = XGBClassifier(
        n_estimators=400,
        max_depth=4,
        learning_rate=0.05,
        subsample=0.8,
        colsample_bytree=0.8,
        min_child_weight=5.0,
        reg_lambda=5.0,
        reg_alpha=1.0,
        tree_method="hist",
        random_state=0,
        n_jobs=-1,
        objective="binary:logistic",
        eval_metric="aucpr",
    )
    model.fit(X_multi, y_multi)

    # Predict float64 scores using the exact same helper DashboardStore verifies with.
    val_scores = predict_scores(model, X_w1_va.astype(np.float64))
    test_scores = predict_scores(model, X_w1_te.astype(np.float64))
    w2_scores = predict_scores(model, X_w2.astype(np.float64))

    threshold = best_f1_threshold(y_w1_va, val_scores)
    digest = model_digest(model)

    m_val = evaluate_at_threshold(y_w1_va, val_scores, threshold).as_dict()
    m_test = evaluate_at_threshold(y_w1_te, test_scores, threshold).as_dict()
    m_w2 = evaluate_at_threshold(y_w2, w2_scores, threshold).as_dict()

    print(f"W1 Val : PR-AUC={m_val['average_precision']:.4f} P={m_val['precision']:.3f} R={m_val['recall']:.3f} TP={m_val['tp']} FP={m_val['fp']} FN={m_val['fn']}")
    print(f"W1 Test: PR-AUC={m_test['average_precision']:.4f} P={m_test['precision']:.3f} R={m_test['recall']:.3f} TP={m_test['tp']} FP={m_test['fp']} FN={m_test['fn']}")
    print(f"W2 Full: PR-AUC={m_w2['average_precision']:.4f} P={m_w2['precision']:.3f} R={m_w2['recall']:.3f} TP={m_w2['tp']} FP={m_w2['fp']} FN={m_w2['fn']} FP/h={m_w2['fp']/2.0:.1f}")
    print(f"Frozen W1-val threshold: {threshold:.6f} | digest: {digest[:16]}...")

    # Save updated export atomically over DASH_DIR.
    model.save_model(str(DASH_DIR / "model.ubj"))

    np.savez(
        DASH_DIR / "w1.npz",
        validation_labels=y_w1_va.astype(np.int8),
        validation_scores=val_scores.astype(np.float64),
        test_labels=y_w1_te.astype(np.int8),
        test_scores=test_scores.astype(np.float64),
    )

    np.savez(
        DASH_DIR / "w2.npz",
        timestamps=old_ts,
        event_ids=event_ids,
        features=X_w2.astype(np.float32),
        labels=y_w2.astype(np.int8),
        scores=w2_scores.astype(np.float64),
        user=user,
        source=source,
        destination=destination,
        success=success,
        users=users,
        hosts=hosts,
    )

    # Clear stale triage state if present so old M4.0 alerts don't linger.
    triage_path = DASH_DIR / "triage.json"
    if triage_path.exists():
        triage_path.unlink()

    new_manifest = {
        **old_manifest,
        "export_version": 2,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "runtime_seconds": round(time.time() - t0, 1),
        "model": {
            "name": "XGBoost v2 Reg (M5, multi-window)",
            "selection": "highest W1 validation PR-AUC among v2 models (M5 section 40)",
            "digest": digest,
            "threshold": threshold,
            "threshold_rule": "W1 validation F1-maximising threshold, frozen (M5)",
            "feature_names": feature_names,
            "train_rows": int(len(y_multi)),
            "train_positives": int(y_multi.sum()),
            "validation_rows": int(len(y_w1_va)),
            "validation_positives": int(y_w1_va.sum()),
        },
        "metrics": {
            "w1_validation": m_val,
            "w1_test": m_test,
            "w2": m_w2,
        },
        "versions": {
            **old_manifest.get("versions", {}),
            "python": sys.version.split()[0],
        },
    }
    (DASH_DIR / "manifest.json").write_text(json.dumps(new_manifest, indent=2), encoding="utf-8")
    print(f"Updated {DASH_DIR} in {time.time() - t0:.1f}s.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
