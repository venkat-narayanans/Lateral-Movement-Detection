#!/usr/bin/env python3
"""Phase 3: M5 Upgrade & False-Positive Reduction Study.

Compares the frozen M4.0 baseline (17 cumulative features, W1 train) against
stationary v2 features (23 bounded sliding-window features) and multi-window
real-LANL training coverage (d2 + d3 + d6 + d9 + w1_train) on:
  - W1 test (in-window reference)
  - d10_c22409 (unseen attacker host C22409 diagnostic)
  - W2 full (strictly held-out cross-window evaluation)

Every threshold is selected on W1 VALIDATION ONLY and then frozen.
No W2 labels are ever used for fitting, tuning, or threshold selection.
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np
import xgboost as xgb
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import average_precision_score, precision_recall_curve, roc_auc_score
from xgboost import XGBClassifier

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

WIN_DIR = PROJECT_ROOT / "data" / "processed" / "v2_windows"
BASELINE_MANIFEST = PROJECT_ROOT / "data" / "processed" / "dashboard" / "manifest.json"
OUT_JSON = PROJECT_ROOT / "experiments" / "results" / "m5_upgrade_summary.json"

W1_TRAIN_END = 769_146.0
W1_VAL_END = 770_226.0
TRAIN_PREFIX_WINDOWS = ("d2_early", "d3_c18025", "d6_c19932", "d9_early", "d9_mid")


def load_win(name: str) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    data = np.load(WIN_DIR / f"{name}.npz")
    return data["X"], data["y"], data["t"]


def best_fbeta_threshold(y_true: np.ndarray, scores: np.ndarray, beta: float = 1.0) -> tuple[float, float]:
    precision, recall, thresholds = precision_recall_curve(y_true, scores)
    p = precision[:-1]
    r = recall[:-1]
    b2 = beta * beta
    denom = b2 * p + r
    f = np.where(denom > 0, (1.0 + b2) * p * r / np.maximum(denom, 1e-12), 0.0)
    idx = int(np.argmax(f))
    return float(thresholds[idx]), float(f[idx])


def eval_split(
    y_true: np.ndarray,
    scores: np.ndarray,
    threshold: float,
    hours: float,
) -> dict[str, Any]:
    pred = scores >= threshold
    tp = int(np.sum(pred & (y_true == 1)))
    fp = int(np.sum(pred & (y_true == 0)))
    fn = int(np.sum((~pred) & (y_true == 1)))
    tn = int(np.sum((~pred) & (y_true == 0)))
    prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    f1 = 2 * prec * rec / (prec + rec) if (prec + rec) > 0 else 0.0
    ap = float(average_precision_score(y_true, scores)) if y_true.sum() > 0 else 0.0
    roc = float(roc_auc_score(y_true, scores)) if (y_true.sum() > 0 and y_true.sum() < len(y_true)) else 0.0
    return {
        "rows": int(len(y_true)),
        "positives": int(y_true.sum()),
        "threshold": threshold,
        "pr_auc": ap,
        "roc_auc": roc,
        "precision": prec,
        "recall": rec,
        "f1": f1,
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
        "pred_pos": tp + fp,
        "fp_per_hour": fp / hours if hours > 0 else 0.0,
    }


def fmt_row(label: str, m: dict[str, Any]) -> str:
    return (
        f"  {label:28s} | PR-AUC={m['pr_auc']:.4f} | ROC={m['roc_auc']:.5f} | "
        f"P={m['precision']:.3f} R={m['recall']:.3f} F1={m['f1']:.3f} | "
        f"TP={m['tp']:2d} FP={m['fp']:4d} FN={m['fn']:2d} | FP/h={m['fp_per_hour']:6.1f}"
    )


def treeshap_summary(
    model: XGBClassifier,
    X: np.ndarray,
    y: np.ndarray,
    scores: np.ndarray,
    threshold: float,
    feature_names: list[str],
) -> dict[str, Any]:
    pred = scores >= threshold
    pos_or_alert = (y == 1) | pred
    neg_idx = np.flatnonzero(~pos_or_alert)
    if len(neg_idx) > 100_000:
        step = max(1, len(neg_idx) // 100_000)
        sample_neg = neg_idx[::step][:100_000]
    else:
        sample_neg = neg_idx
    idx = np.concatenate([np.flatnonzero(pos_or_alert), sample_neg])

    Xs = X[idx]
    ys = y[idx]
    ps = pred[idx]

    booster = model.get_booster()
    dmat = xgb.DMatrix(Xs)
    contribs = booster.predict(dmat, pred_contribs=True)
    phi = contribs[:, :-1]
    bias = contribs[:, -1]
    margins = booster.predict(dmat, output_margin=True)
    max_err = float(np.max(np.abs(np.sum(phi, axis=1) + bias - margins)))

    mean_abs = np.mean(np.abs(phi), axis=0)
    order = np.argsort(-mean_abs)
    top_global = [
        {"feature": feature_names[i], "mean_abs_phi": float(mean_abs[i])}
        for i in order[:10]
    ]

    tp_mask = ps & (ys == 1)
    fp_mask = ps & (ys == 0)
    fn_mask = (~ps) & (ys == 1)
    group_means = {}
    for name, mask in (("tp", tp_mask), ("fp", fp_mask), ("fn", fn_mask)):
        if mask.any():
            vals = np.mean(phi[mask], axis=0)
            group_means[name] = {
                feature_names[i]: round(float(vals[i]), 3) for i in order[:8]
            }
    return {
        "rows_explained": int(len(idx)),
        "max_local_accuracy_error": max_err,
        "bias": float(bias[0]),
        "top_global": top_global,
        "group_means": group_means,
    }


def main() -> int:
    manifest = json.loads((WIN_DIR / "manifest.json").read_text(encoding="utf-8"))
    feature_names: list[str] = manifest["feature_names"]
    baseline = json.loads(BASELINE_MANIFEST.read_text(encoding="utf-8"))

    print("Loading cached v2 windows...")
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
    X_multi_tr = np.concatenate(X_parts, axis=0)
    y_multi_tr = np.concatenate(y_parts, axis=0)

    X_d10, y_d10, _ = load_win("d10_c22409")
    X_w2, y_w2, _ = load_win("w2")

    print(
        f"W1 train: {len(y_w1_tr):,} ({int(y_w1_tr.sum())}+) | "
        f"Multi train: {len(y_multi_tr):,} ({int(y_multi_tr.sum())}+) | "
        f"W1 val: {len(y_w1_va):,} ({int(y_w1_va.sum())}+) | "
        f"W1 test: {len(y_w1_te):,} ({int(y_w1_te.sum())}+) | "
        f"d10_c22409: {len(y_d10):,} ({int(y_d10.sum())}+) | "
        f"W2: {len(y_w2):,} ({int(y_w2.sum())}+)"
    )

    neg_multi = int((y_multi_tr == 0).sum())
    pos_multi = int(y_multi_tr.sum())
    sqrt_spw = float(np.sqrt(neg_multi / max(1, pos_multi)))

    experiments: list[tuple[str, Any, np.ndarray, np.ndarray]] = [
        (
            "A_xgb_v2_w1_only",
            XGBClassifier(
                n_estimators=300, max_depth=6, learning_rate=0.1,
                subsample=1.0, colsample_bytree=1.0, min_child_weight=1.0,
                tree_method="hist", random_state=0, n_jobs=-1,
                objective="binary:logistic", eval_metric="aucpr",
            ),
            X_w1_tr, y_w1_tr,
        ),
        (
            "B_xgb_v2_multi",
            XGBClassifier(
                n_estimators=300, max_depth=6, learning_rate=0.1,
                subsample=1.0, colsample_bytree=1.0, min_child_weight=1.0,
                tree_method="hist", random_state=0, n_jobs=-1,
                objective="binary:logistic", eval_metric="aucpr",
            ),
            X_multi_tr, y_multi_tr,
        ),
        (
            "C_xgb_v2_multi_reg",
            XGBClassifier(
                n_estimators=400, max_depth=4, learning_rate=0.05,
                subsample=0.8, colsample_bytree=0.8, min_child_weight=5.0,
                reg_lambda=5.0, reg_alpha=1.0,
                tree_method="hist", random_state=0, n_jobs=-1,
                objective="binary:logistic", eval_metric="aucpr",
            ),
            X_multi_tr, y_multi_tr,
        ),
        (
            "D_xgb_v2_multi_reg_spw",
            XGBClassifier(
                n_estimators=400, max_depth=4, learning_rate=0.05,
                subsample=0.8, colsample_bytree=0.8, min_child_weight=5.0,
                reg_lambda=5.0, reg_alpha=1.0, scale_pos_weight=sqrt_spw,
                tree_method="hist", random_state=0, n_jobs=-1,
                objective="binary:logistic", eval_metric="aucpr",
            ),
            X_multi_tr, y_multi_tr,
        ),
        (
            "E_hgb_v2_multi",
            HistGradientBoostingClassifier(
                max_iter=150, max_bins=128, max_depth=5, learning_rate=0.08,
                min_samples_leaf=30, l2_regularization=5.0, random_state=0,
            ),
            X_multi_tr, y_multi_tr,
        ),
    ]

    results: dict[str, Any] = {
        "baseline_m4_0_w2": baseline["metrics"]["w2"],
        "baseline_m4_0_w1_test": baseline["metrics"]["w1_test"],
        "models": {},
    }

    best_name = ""
    best_val_ap = -1.0
    best_model = None
    best_w2_scores = None
    best_thr_f1 = 0.0

    print("\n" + "=" * 95)
    print(f"M4.0 BASELINE (17 cum., W1 train) -> W2 PR-AUC={baseline['metrics']['w2']['average_precision']:.4f} | "
          f"TP={baseline['metrics']['w2']['tp']} FP={baseline['metrics']['w2']['fp']} FN={baseline['metrics']['w2']['fn']} "
          f"| FP/h={baseline['metrics']['w2']['fp']/2.0:.1f}")
    print("=" * 95)

    for name, model, X_tr, y_tr in experiments:
        t0 = time.time()
        model.fit(X_tr, y_tr)
        fit_s = time.time() - t0

        s_va = model.predict_proba(X_w1_va)[:, 1]
        s_te = model.predict_proba(X_w1_te)[:, 1]
        s_d10 = model.predict_proba(X_d10)[:, 1]
        s_w2 = model.predict_proba(X_w2)[:, 1]

        thr_f1, val_f1 = best_fbeta_threshold(y_w1_va, s_va, beta=1.0)
        thr_f05, val_f05 = best_fbeta_threshold(y_w1_va, s_va, beta=0.5)

        m_va = eval_split(y_w1_va, s_va, thr_f1, hours=1080.0 / 3600.0)
        m_te = eval_split(y_w1_te, s_te, thr_f1, hours=1080.0 / 3600.0)
        m_d10 = eval_split(y_d10, s_d10, thr_f1, hours=2.0)
        m_w2_f1 = eval_split(y_w2, s_w2, thr_f1, hours=2.0)
        m_w2_f05 = eval_split(y_w2, s_w2, thr_f05, hours=2.0)

        print(f"\n[{name}] fit={fit_s:.1f}s | thr_F1={thr_f1:.5f} (val F1={val_f1:.3f}) | thr_F0.5={thr_f05:.5f} (val F0.5={val_f05:.3f})")
        print(fmt_row("W1 val (F1 thr)", m_va))
        print(fmt_row("W1 test (F1 thr)", m_te))
        print(fmt_row("d10 C22409 unseen (F1 thr)", m_d10))
        print(fmt_row("W2 held-out (F1 thr)", m_w2_f1))
        print(fmt_row("W2 held-out (F0.5 thr)", m_w2_f05))

        results["models"][name] = {
            "fit_seconds": round(fit_s, 2),
            "threshold_f1": thr_f1,
            "threshold_f05": thr_f05,
            "w1_val": m_va,
            "w1_test": m_te,
            "d10_c22409": m_d10,
            "w2_f1": m_w2_f1,
            "w2_f05": m_w2_f05,
        }

        if isinstance(model, XGBClassifier) and m_va["pr_auc"] > best_val_ap:
            best_val_ap = m_va["pr_auc"]
            best_name = name
            best_model = model
            best_w2_scores = s_w2
            best_thr_f1 = thr_f1

    if best_model is not None and best_w2_scores is not None:
        print(f"\nRunning exact TreeSHAP on validation-selected XGBoost model: {best_name} (val PR-AUC={best_val_ap:.4f})...")
        shap_info = treeshap_summary(best_model, X_w2, y_w2, best_w2_scores, best_thr_f1, feature_names)
        results["selected_xgb_model"] = best_name
        results["treeshap_w2"] = shap_info
        print(f"  Local accuracy max error: {shap_info['max_local_accuracy_error']:.2e}")
        print("  Top global features (W2 mean |phi|):")
        for row in shap_info["top_global"][:8]:
            print(f"    {row['feature']:32s} {row['mean_abs_phi']:.4f}")

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(f"\nSaved summary to {OUT_JSON}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
