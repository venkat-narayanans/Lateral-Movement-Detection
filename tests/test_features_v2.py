"""Tests for StationaryFeatureExtractorV2 (Phase 1)."""

import math
import pytest

from ml.preprocessing.features_v2 import (
    EventFeaturesV2,
    NO_PRIOR_TIME_DELTA,
    StationaryFeatureExtractorV2,
)
from ml.preprocessing.schema import CanonicalEvent, EVENT_TYPE_AUTHENTICATION


def _ev(eid: str, t: float, u: str, s: str, d: str, ok: bool = True) -> CanonicalEvent:
    return CanonicalEvent(
        event_id=eid,
        timestamp=t,
        user=u,
        source_host=s,
        destination_host=d,
        event_type=EVENT_TYPE_AUTHENTICATION,
        success=ok,
    )


def test_dimension_and_no_movement_edge_redundancy():
    names = EventFeaturesV2.feature_names()
    assert len(names) == 23
    assert "movement_edge" not in names
    assert "event_id" not in names
    assert "timestamp" not in names


def test_strict_causality_same_timestamp_isolated():
    ext = StationaryFeatureExtractorV2()
    f1 = ext.process_event(_ev("e1", 100.0, "U1", "C1", "C2"))
    f2 = ext.process_event(_ev("e2", 100.0, "U1", "C1", "C2"))
    assert f1.source_dest_seen_1h == 0
    assert f2.source_dest_seen_1h == 0
    assert f2.source_event_count_1h == 0
    assert f2.time_since_source_prev_1h == NO_PRIOR_TIME_DELTA

    f3 = ext.process_event(_ev("e3", 101.0, "U1", "C1", "C2"))
    assert f3.source_dest_count_1h == 2
    assert f3.user_dest_count_1h == 2
    assert f3.user_source_seen_1h == 1
    assert f3.time_since_source_prev_1h == 1.0


def test_non_decreasing_timestamp_enforced():
    ext = StationaryFeatureExtractorV2()
    ext.process_event(_ev("e1", 50.0, "U1", "C1", "C2"))
    with pytest.raises(ValueError, match="non-decreasing"):
        ext.process_event(_ev("e2", 49.0, "U1", "C1", "C2"))


def test_stationarity_across_window_expiry():
    ext = StationaryFeatureExtractorV2(short_window_seconds=300.0, long_window_seconds=3600.0)
    # Pattern A at t=100..120
    ext.process_event(_ev("a1", 100.0, "U1", "C1", "C2", ok=False))
    ext.process_event(_ev("a2", 110.0, "U1", "C1", "C3", ok=True))
    fa = ext.process_event(_ev("a3", 120.0, "U1", "C1", "C4", ok=True))

    # Jump forward well past long_window_seconds so all state must expire
    t0 = 100_000.0
    ext.process_event(_ev("b1", t0, "U1", "C1", "C2", ok=False))
    ext.process_event(_ev("b2", t0 + 10.0, "U1", "C1", "C3", ok=True))
    fb = ext.process_event(_ev("b3", t0 + 20.0, "U1", "C1", "C4", ok=True))

    assert fa.to_vector() == fb.to_vector()
    assert len(ext._last_usr_ts) == 1
    assert len(ext._last_src_ts) == 1
    assert len(ext._last_src_dst_ts) == 2


def test_short_vs_long_window_and_novelty_ratios():
    ext = StationaryFeatureExtractorV2(short_window_seconds=300.0, long_window_seconds=3600.0)
    ext.process_event(_ev("e1", 100.0, "U1", "C1", "C2"))
    ext.process_event(_ev("e2", 110.0, "U1", "C1", "C2"))
    # At t=500, e1 & e2 expired from 5m window but remain in 1h window
    f = ext.process_event(_ev("e3", 500.0, "U1", "C1", "C3"))
    assert f.source_event_count_5m == 0
    assert f.source_unique_dest_5m == 0
    assert f.source_novel_dest_ratio_5m == 0.0
    assert f.source_event_count_1h == 2
    assert f.source_unique_dest_1h == 1
    assert math.isclose(f.source_novel_dest_ratio_1h, 0.5)
    assert all(math.isfinite(float(v)) for v in f.to_vector())


def test_failure_rate_and_user_source_jump():
    ext = StationaryFeatureExtractorV2()
    ext.process_event(_ev("e1", 10.0, "U_jump", "HOST_A", "D1", ok=False))
    ext.process_event(_ev("e2", 20.0, "U_jump", "HOST_A", "D2", ok=True))
    f = ext.process_event(_ev("e3", 30.0, "U_jump", "HOST_B", "D3", ok=True))
    assert f.user_source_seen_1h == 0
    assert f.user_unique_source_1h == 1
    assert f.user_failure_count_1h == 1
    # HOST_B has no prior events
    assert f.source_failure_rate_1h == 0.0
    f2 = ext.process_event(_ev("e4", 40.0, "U_other", "HOST_A", "D4", ok=True))
    assert math.isclose(f2.source_failure_rate_1h, 0.5)
