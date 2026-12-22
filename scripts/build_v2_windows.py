#!/usr/bin/env python3
"""Single-pass real-LANL multi-window extractor for M5 upgrade (Phase 2).

Streams data/raw/lanl/auth.txt.gz ONCE up to W2 emit_end (1,078,448) and writes
compact, compressed .npz caches under data/processed/v2_windows/ (gitignored).

Every window uses an independent StationaryFeatureExtractorV2 instance so no
state leaks between disjoint windows. Exact 4-field redteam matching is used
for labels (RESEARCH_CONSTRAINTS section 4). W2 stays strictly held out for
cross-window evaluation.
"""

from __future__ import annotations

import gzip
import json
import sys
import time
from dataclasses import dataclass
from pathlib import Path

import numpy as np

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from ml.preprocessing.features_v2 import EventFeaturesV2, StationaryFeatureExtractorV2
from ml.preprocessing.schema import CanonicalEvent, EVENT_TYPE_AUTHENTICATION

AUTH_PATH = PROJECT_ROOT / "data" / "raw" / "lanl" / "auth.txt.gz"
REDTEAM_PATH = PROJECT_ROOT / "data" / "raw" / "lanl" / "redteam.txt.gz"
OUT_DIR = PROJECT_ROOT / "data" / "processed" / "v2_windows"


@dataclass(frozen=True)
class WindowDef:
    name: str
    role: str
    context_start: float
    emit_start: float
    emit_end: float


WINDOWS: tuple[WindowDef, ...] = (
    WindowDef("d2_early", "train", 147_285.0, 150_885.0, 158_085.0),
    WindowDef("d3_c18025", "train", 206_486.0, 210_086.0, 217_286.0),
    WindowDef("d6_c19932", "train", 460_000.0, 463_600.0, 470_800.0),
    WindowDef("d9_early", "train", 721_800.0, 725_400.0, 732_600.0),
    WindowDef("d9_mid", "train", 742_000.0, 745_600.0, 752_800.0),
    WindowDef("w1", "w1_ref", 760_506.0, 764_106.0, 771_306.0),
    WindowDef("d10_c22409", "unseen_host_val", 826_900.0, 830_500.0, 837_700.0),
    WindowDef("w2", "heldout_test", 1_067_648.0, 1_071_248.0, 1_078_448.0),
)


class WindowCollector:
    """Buffers one window's v2 feature matrix and flushes it to .npz."""

    def __init__(self, spec: WindowDef, redteam_keys: set[tuple[int, str, str, str]]) -> None:
        self.spec = spec
        self.redteam_keys = redteam_keys
        self.extractor = StationaryFeatureExtractorV2()
        self.context_events = 0
        self.emitted_events = 0
        self.positives = 0
        self._X_chunks: list[np.ndarray] = []
        self._y_chunks: list[np.ndarray] = []
        self._t_chunks: list[np.ndarray] = []
        self._buf_X: list[tuple[int | float, ...]] = []
        self._buf_y: list[int] = []
        self._buf_t: list[float] = []
        self._saved = False

    def _flush_buf(self) -> None:
        if not self._buf_X:
            return
        self._X_chunks.append(np.asarray(self._buf_X, dtype=np.float32))
        self._y_chunks.append(np.asarray(self._buf_y, dtype=np.uint8))
        self._t_chunks.append(np.asarray(self._buf_t, dtype=np.float64))
        self._buf_X.clear()
        self._buf_y.clear()
        self._buf_t.clear()

    def feed(self, event) -> None:
        feats = self.extractor.process_event(event)
        if event.timestamp < self.spec.emit_start:
            self.context_events += 1
            return
        key = (int(round(event.timestamp)), event.user, event.source_host, event.destination_host)
        label = 1 if key in self.redteam_keys else 0
        self._buf_X.append(feats.to_vector())
        self._buf_y.append(label)
        self._buf_t.append(event.timestamp)
        self.emitted_events += 1
        self.positives += label
        if len(self._buf_X) >= 65_536:
            self._flush_buf()

    def save(self, out_dir: Path) -> dict[str, object]:
        if self._saved:
            return {}
        self._flush_buf()
        n_feats = len(EventFeaturesV2.feature_names())
        if self._X_chunks:
            X = np.concatenate(self._X_chunks, axis=0)
            y = np.concatenate(self._y_chunks, axis=0)
            t = np.concatenate(self._t_chunks, axis=0)
        else:
            X = np.empty((0, n_feats), dtype=np.float32)
            y = np.empty((0,), dtype=np.uint8)
            t = np.empty((0,), dtype=np.float64)

        out_path = out_dir / f"{self.spec.name}.npz"
        np.savez_compressed(out_path, X=X, y=y, t=t)
        self._X_chunks.clear()
        self._y_chunks.clear()
        self._t_chunks.clear()
        self._saved = True
        return {
            "name": self.spec.name,
            "role": self.spec.role,
            "context_start": self.spec.context_start,
            "emit_start": self.spec.emit_start,
            "emit_end": self.spec.emit_end,
            "context_events": self.context_events,
            "emitted_events": self.emitted_events,
            "positives": self.positives,
            "bytes": out_path.stat().st_size,
        }


def main() -> int:
    # Verify non-overlapping emission ranges.
    for a, b in zip(WINDOWS, WINDOWS[1:]):
        if b.emit_start <= a.emit_end:
            raise RuntimeError(f"Overlapping windows: {a.name} and {b.name}")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    redteam_keys: set[tuple[int, str, str, str]] = set()
    with gzip.open(REDTEAM_PATH, "rt", encoding="utf-8") as rf:
        for line in rf:
            line = line.strip()
            if not line:
                continue
            rt_t, rt_u, rt_s, rt_d = line.split(",")
            redteam_keys.add((int(rt_t), rt_u, rt_s, rt_d))

    collectors = [WindowCollector(spec, redteam_keys) for spec in WINDOWS]
    min_ts = min(w.context_start for w in WINDOWS)
    max_ts = max(w.emit_end for w in WINDOWS)
    results: list[dict[str, object]] = []

    print(
        f"Streaming {AUTH_PATH.name} ONCE (skipping gaps) for {len(WINDOWS)} windows "
        f"[{min_ts:.0f}..{max_ts:.0f}] ({len(EventFeaturesV2.feature_names())} v2 features)...",
        flush=True,
    )
    t0 = time.time()
    n_seen = 0
    active_idx = 0
    n_win = len(collectors)

    with gzip.open(AUTH_PATH, "rt", encoding="utf-8", errors="replace") as f:
        for line_num, raw_line in enumerate(f, start=1):
            comma = raw_line.find(",")
            if comma <= 0:
                continue
            ts = float(raw_line[:comma])
            if ts > max_ts:
                break

            # Flush any window that has already ended.
            while active_idx < n_win and ts > collectors[active_idx].spec.emit_end:
                col = collectors[active_idx]
                meta = col.save(OUT_DIR)
                results.append(meta)
                print(
                    f"  [saved] {meta['name']:10s} role={meta['role']:15s} "
                    f"ctx={meta['context_events']:>9,} emit={meta['emitted_events']:>9,} "
                    f"pos={meta['positives']:>3d} ({time.time()-t0:.1f}s)",
                    flush=True,
                )
                active_idx += 1

            if active_idx >= n_win:
                break

            col = collectors[active_idx]
            if ts < col.spec.context_start:
                continue

            parts = raw_line.rstrip("\r\n").split(",")
            if len(parts) != 9:
                continue
            event = CanonicalEvent(
                event_id=f"lanl_l{line_num}",
                timestamp=ts,
                user=parts[1],
                source_host=parts[3],
                destination_host=parts[4],
                event_type=EVENT_TYPE_AUTHENTICATION,
                success=(parts[8] == "Success"),
            )
            col.feed(event)
            n_seen += 1

    for col in collectors:
        if not col._saved:
            meta = col.save(OUT_DIR)
            results.append(meta)
            print(
                f"  [saved] {meta['name']:10s} role={meta['role']:15s} "
                f"ctx={meta['context_events']:>9,} emit={meta['emitted_events']:>9,} "
                f"pos={meta['positives']:>3d} ({time.time()-t0:.1f}s)",
                flush=True,
            )

    manifest = {
        "feature_names": list(EventFeaturesV2.feature_names()),
        "windows": results,
        "runtime_seconds": round(time.time() - t0, 1),
        "events_inside_span": n_seen,
    }
    (OUT_DIR / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Done in {time.time() - t0:.1f}s. Manifest written to {OUT_DIR / 'manifest.json'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
