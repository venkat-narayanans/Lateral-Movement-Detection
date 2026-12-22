"""Stationary, sliding-window causal feature extractor (M5 upgrade, v2).

Motivation (PROJECT_STATE.md sections 30.8, 31.5-31.7):
The original M3.4 extractor keeps five cumulative counters that never expire,
causing feature magnitudes to drift monotonically with stream position and
encouraging trees to overfit narrow window-position thresholds.

This v2 extractor keeps ONLY bounded sliding-window state (default 5 min and
1 hour), adds novel-destination ratios, user-from-source novelty, and
multi-source jump counts, and removes the redundant ``movement_edge`` feature.

Strict temporal causality:
For an event at time ``T``, only events with timestamp strictly less than ``T``
are visible. Same-timestamp events are buffered and committed only once a
strictly later timestamp arrives.
"""

from __future__ import annotations

from collections import Counter, deque
from dataclasses import dataclass
from typing import Deque, Iterable, Iterator

from ml.preprocessing.schema import CanonicalEvent

DEFAULT_SHORT_WINDOW_SECONDS = 300.0
DEFAULT_LONG_WINDOW_SECONDS = 3600.0
NO_PRIOR_TIME_DELTA = -1.0


@dataclass(frozen=True, slots=True)
class EventFeaturesV2:
    """Immutable stationary ML feature vector for one canonical event."""

    event_id: str
    timestamp: float
    source_equals_destination: int
    failed_authentication: int
    source_dest_seen_1h: int
    user_dest_seen_1h: int
    user_source_seen_1h: int
    source_dest_count_1h: int
    user_dest_count_1h: int
    source_event_count_5m: int
    source_unique_dest_5m: int
    source_novel_dest_ratio_5m: float
    source_event_count_1h: int
    source_unique_dest_1h: int
    source_novel_dest_ratio_1h: float
    source_failure_rate_1h: float
    dest_event_count_1h: int
    dest_unique_source_1h: int
    user_event_count_1h: int
    user_unique_dest_1h: int
    user_unique_source_1h: int
    user_failure_count_1h: int
    time_since_user_prev_1h: float
    time_since_source_prev_1h: float
    time_since_source_dest_1h: float

    @classmethod
    def feature_names(cls) -> tuple[str, ...]:
        return tuple(
            field for field in cls.__dataclass_fields__ if field not in {"event_id", "timestamp"}
        )

    def to_vector(self) -> tuple[int | float, ...]:
        return tuple(getattr(self, name) for name in self.feature_names())


def _inc_counter(table: dict[str, Counter[str]], key: str, item: str) -> None:
    counter = table.get(key)
    if counter is None:
        table[key] = Counter({item: 1})
    else:
        counter[item] += 1


def _dec_counter(table: dict[str, Counter[str]], key: str, item: str) -> None:
    counter = table.get(key)
    if counter is None:
        return
    remaining = counter[item] - 1
    if remaining <= 0:
        del counter[item]
        if not counter:
            del table[key]
    else:
        counter[item] = remaining


def _inc_pair(table: dict[tuple[str, str], int], key: tuple[str, str]) -> None:
    table[key] = table.get(key, 0) + 1


def _dec_pair(table: dict[tuple[str, str], int], key: tuple[str, str]) -> None:
    remaining = table.get(key, 0) - 1
    if remaining <= 0:
        table.pop(key, None)
    else:
        table[key] = remaining


def _inc_scalar(table: dict[str, int], key: str) -> None:
    table[key] = table.get(key, 0) + 1


def _dec_scalar(table: dict[str, int], key: str) -> None:
    remaining = table.get(key, 0) - 1
    if remaining <= 0:
        table.pop(key, None)
    else:
        table[key] = remaining


class StationaryFeatureExtractorV2:
    """Streaming, strictly causal, bounded-memory feature extractor (v2)."""

    def __init__(
        self,
        short_window_seconds: float = DEFAULT_SHORT_WINDOW_SECONDS,
        long_window_seconds: float = DEFAULT_LONG_WINDOW_SECONDS,
    ) -> None:
        if short_window_seconds < 0 or long_window_seconds < 0:
            raise ValueError("window durations must be non-negative")
        if short_window_seconds > long_window_seconds:
            raise ValueError("short_window_seconds must not exceed long_window_seconds")
        self.short_window_seconds = float(short_window_seconds)
        self.long_window_seconds = float(long_window_seconds)
        self.reset()

    def reset(self) -> None:
        # (timestamp, user, source, destination, was_failure)
        self._short_window: Deque[tuple[float, str, str, str, bool]] = deque()
        self._long_window: Deque[tuple[float, str, str, str, bool]] = deque()

        # 5-minute source aggregates
        self._src_events_5m: dict[str, int] = {}
        self._src_dests_5m: dict[str, Counter[str]] = {}

        # 1-hour aggregates
        self._src_events_1h: dict[str, int] = {}
        self._src_failures_1h: dict[str, int] = {}
        self._src_dests_1h: dict[str, Counter[str]] = {}
        self._dst_events_1h: dict[str, int] = {}
        self._dst_sources_1h: dict[str, Counter[str]] = {}
        self._usr_events_1h: dict[str, int] = {}
        self._usr_failures_1h: dict[str, int] = {}
        self._usr_dests_1h: dict[str, Counter[str]] = {}
        self._usr_sources_1h: dict[str, Counter[str]] = {}

        # 1-hour pair counts
        self._src_dst_count_1h: dict[tuple[str, str], int] = {}
        self._usr_dst_count_1h: dict[tuple[str, str], int] = {}
        self._usr_src_count_1h: dict[tuple[str, str], int] = {}

        # Bounded last-seen timestamps (expired when > long_window_seconds old)
        self._last_usr_ts: dict[str, float] = {}
        self._last_src_ts: dict[str, float] = {}
        self._last_src_dst_ts: dict[tuple[str, str], float] = {}

        self._pending_timestamp: float | None = None
        self._pending_events: list[CanonicalEvent] = []
        self._events_processed = 0

    def feature_dimension(self) -> int:
        return len(EventFeaturesV2.feature_names())

    def number_of_events_processed(self) -> int:
        return self._events_processed

    def process_event(self, event: CanonicalEvent) -> EventFeaturesV2:
        self._advance_committed_history(event.timestamp)
        self._expire_windows(event.timestamp)
        features = self._build_features(event)
        self._queue_pending_event(event)
        self._events_processed += 1
        return features

    def process_events(self, events: Iterable[CanonicalEvent]) -> Iterator[EventFeaturesV2]:
        for event in events:
            yield self.process_event(event)

    def _bounded_delta(self, now: float, prev: float | None) -> float:
        if prev is None:
            return NO_PRIOR_TIME_DELTA
        delta = float(now - prev)
        if delta >= self.long_window_seconds:
            return NO_PRIOR_TIME_DELTA
        return delta

    def _build_features(self, event: CanonicalEvent) -> EventFeaturesV2:
        u = event.user
        s = event.source_host
        d = event.destination_host
        t = event.timestamp

        sd_key = (s, d)
        ud_key = (u, d)
        us_key = (u, s)

        sd_count = self._src_dst_count_1h.get(sd_key, 0)
        ud_count = self._usr_dst_count_1h.get(ud_key, 0)
        us_count = self._usr_src_count_1h.get(us_key, 0)

        src_ev_5m = self._src_events_5m.get(s, 0)
        src_ud_5m = len(self._src_dests_5m[s]) if s in self._src_dests_5m else 0
        src_ev_1h = self._src_events_1h.get(s, 0)
        src_ud_1h = len(self._src_dests_1h[s]) if s in self._src_dests_1h else 0
        src_fail_1h = self._src_failures_1h.get(s, 0)

        dst_ev_1h = self._dst_events_1h.get(d, 0)
        dst_us_1h = len(self._dst_sources_1h[d]) if d in self._dst_sources_1h else 0

        usr_ev_1h = self._usr_events_1h.get(u, 0)
        usr_ud_1h = len(self._usr_dests_1h[u]) if u in self._usr_dests_1h else 0
        usr_us_1h = len(self._usr_sources_1h[u]) if u in self._usr_sources_1h else 0
        usr_fail_1h = self._usr_failures_1h.get(u, 0)

        return EventFeaturesV2(
            event_id=event.event_id,
            timestamp=t,
            source_equals_destination=int(s == d),
            failed_authentication=int(not event.success),
            source_dest_seen_1h=int(sd_count > 0),
            user_dest_seen_1h=int(ud_count > 0),
            user_source_seen_1h=int(us_count > 0),
            source_dest_count_1h=sd_count,
            user_dest_count_1h=ud_count,
            source_event_count_5m=src_ev_5m,
            source_unique_dest_5m=src_ud_5m,
            source_novel_dest_ratio_5m=(src_ud_5m / src_ev_5m) if src_ev_5m > 0 else 0.0,
            source_event_count_1h=src_ev_1h,
            source_unique_dest_1h=src_ud_1h,
            source_novel_dest_ratio_1h=(src_ud_1h / src_ev_1h) if src_ev_1h > 0 else 0.0,
            source_failure_rate_1h=(src_fail_1h / src_ev_1h) if src_ev_1h > 0 else 0.0,
            dest_event_count_1h=dst_ev_1h,
            dest_unique_source_1h=dst_us_1h,
            user_event_count_1h=usr_ev_1h,
            user_unique_dest_1h=usr_ud_1h,
            user_unique_source_1h=usr_us_1h,
            user_failure_count_1h=usr_fail_1h,
            time_since_user_prev_1h=self._bounded_delta(t, self._last_usr_ts.get(u)),
            time_since_source_prev_1h=self._bounded_delta(t, self._last_src_ts.get(s)),
            time_since_source_dest_1h=self._bounded_delta(t, self._last_src_dst_ts.get(sd_key)),
        )

    def _advance_committed_history(self, timestamp: float) -> None:
        if self._pending_timestamp is None:
            return
        if timestamp < self._pending_timestamp:
            raise ValueError("events must be processed in non-decreasing timestamp order")
        if timestamp > self._pending_timestamp:
            for ev in self._pending_events:
                self._commit_event(ev)
            self._pending_events.clear()
            self._pending_timestamp = None

    def _queue_pending_event(self, event: CanonicalEvent) -> None:
        if self._pending_timestamp is None:
            self._pending_timestamp = event.timestamp
        elif event.timestamp != self._pending_timestamp:
            raise ValueError("pending event timestamp mismatch")
        self._pending_events.append(event)

    def _commit_event(self, event: CanonicalEvent) -> None:
        t = event.timestamp
        u = event.user
        s = event.source_host
        d = event.destination_host
        fail = not event.success
        entry = (t, u, s, d, fail)

        # Short window (5m)
        self._short_window.append(entry)
        _inc_scalar(self._src_events_5m, s)
        _inc_counter(self._src_dests_5m, s, d)

        # Long window (1h)
        self._long_window.append(entry)
        _inc_scalar(self._src_events_1h, s)
        _inc_counter(self._src_dests_1h, s, d)
        if fail:
            _inc_scalar(self._src_failures_1h, s)
            _inc_scalar(self._usr_failures_1h, u)
        _inc_scalar(self._dst_events_1h, d)
        _inc_counter(self._dst_sources_1h, d, s)
        _inc_scalar(self._usr_events_1h, u)
        _inc_counter(self._usr_dests_1h, u, d)
        _inc_counter(self._usr_sources_1h, u, s)

        _inc_pair(self._src_dst_count_1h, (s, d))
        _inc_pair(self._usr_dst_count_1h, (u, d))
        _inc_pair(self._usr_src_count_1h, (u, s))

        self._last_usr_ts[u] = t
        self._last_src_ts[s] = t
        self._last_src_dst_ts[(s, d)] = t

    def _expire_windows(self, timestamp: float) -> None:
        short_cutoff = timestamp - self.short_window_seconds
        while self._short_window and self._short_window[0][0] <= short_cutoff:
            _, _, s, d, _ = self._short_window.popleft()
            _dec_scalar(self._src_events_5m, s)
            _dec_counter(self._src_dests_5m, s, d)

        long_cutoff = timestamp - self.long_window_seconds
        while self._long_window and self._long_window[0][0] <= long_cutoff:
            ts, u, s, d, fail = self._long_window.popleft()
            _dec_scalar(self._src_events_1h, s)
            _dec_counter(self._src_dests_1h, s, d)
            if fail:
                _dec_scalar(self._src_failures_1h, s)
                _dec_scalar(self._usr_failures_1h, u)
            _dec_scalar(self._dst_events_1h, d)
            _dec_counter(self._dst_sources_1h, d, s)
            _dec_scalar(self._usr_events_1h, u)
            _dec_counter(self._usr_dests_1h, u, d)
            _dec_counter(self._usr_sources_1h, u, s)

            _dec_pair(self._src_dst_count_1h, (s, d))
            _dec_pair(self._usr_dst_count_1h, (u, d))
            _dec_pair(self._usr_src_count_1h, (u, s))

            # Clean up expired last-seen keys so memory stays strictly bounded
            if self._last_usr_ts.get(u) == ts:
                del self._last_usr_ts[u]
            if self._last_src_ts.get(s) == ts:
                del self._last_src_ts[s]
            sd_key = (s, d)
            if self._last_src_dst_ts.get(sd_key) == ts:
                del self._last_src_dst_ts[sd_key]
