"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, type EdgeDetail, type GraphSlice, type NodeDetail } from "@/lib/api";
import { useReplay } from "@/lib/replay";
import { DEFAULT_THRESHOLD, useStatus } from "@/lib/status";
import { lanlTime, num } from "@/lib/format";
import { GraphCanvas } from "@/components/GraphCanvas";
import { EventTable } from "@/components/EventTable";
import { Card, Empty, ErrorNote, KeyValue, PageTitle, Provenance, Segmented, Spinner } from "@/components/ui";

const WINDOWS = [
  { value: 60, label: "1m" },
  { value: 300, label: "5m" },
  { value: 900, label: "15m" },
  { value: 1800, label: "30m" },
  { value: 3600, label: "60m" },
];
const NODE_CAPS = [
  { value: 80, label: "80" },
  { value: 150, label: "150" },
  { value: 250, label: "250" },
  { value: 400, label: "400" },
];

type Selection = { kind: "node"; id: string } | { kind: "edge"; id: string } | null;

export default function GraphPage() {
  const { replay, tickCount } = useReplay();
  const status = useStatus();
  const threshold = status?.model.threshold ?? DEFAULT_THRESHOLD;

  const [windowSeconds, setWindowSeconds] = useState(300);
  const [maxNodes, setMaxNodes] = useState(150);
  const [showIdentity, setShowIdentity] = useState(false);
  const [highlight, setHighlight] = useState(false);
  const [showTruth, setShowTruth] = useState(false);
  const [focus, setFocus] = useState("");
  const [focusInput, setFocusInput] = useState("");
  const [followLive, setFollowLive] = useState(true);
  const [tEnd, setTEnd] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [data, setData] = useState<GraphSlice | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [detail, setDetail] = useState<NodeDetail | EdgeDetail | null>(null);

  const position = replay?.position ?? null;
  const effectiveEnd = followLive ? position : tEnd;
  const requestId = useRef(0);

  const load = useCallback(async () => {
    if (effectiveEnd === null) return;
    const id = ++requestId.current;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        t_end: String(effectiveEnd),
        window: String(windowSeconds),
        max_nodes: String(maxNodes),
      });
      if (focus) params.set("focus", focus);
      const slice = await api<GraphSlice>(`/api/graph?${params}`);
      if (id === requestId.current) {
        setData(slice);
        setError(null);
      }
    } catch (err) {
      if (id === requestId.current) setError((err as Error).message);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [effectiveEnd, windowSeconds, maxNodes, focus]);

  const liveBucket = followLive ? Math.floor(tickCount / 10) : 0;
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveBucket, windowSeconds, maxNodes, focus, followLive, followLive ? null : tEnd]);

  useEffect(() => {
    if (!playing || followLive || position === null) return;
    const timer = setInterval(() => {
      setTEnd((current) => {
        const next = (current ?? replay!.start) + windowSeconds / 5;
        if (next >= position) {
          setPlaying(false);
          return position;
        }
        return next;
      });
    }, 1100);
    return () => clearInterval(timer);
  }, [playing, followLive, position, windowSeconds, replay]);

  useEffect(() => {
    if (!selection || effectiveEnd === null) {
      setDetail(null);
      return;
    }
    const params = new URLSearchParams({ id: selection.id, t_end: String(effectiveEnd), window: String(windowSeconds) });
    api<NodeDetail | EdgeDetail>(`/api/graph/${selection.kind}?${params}`)
      .then(setDetail)
      .catch((err) => setError((err as Error).message));
  }, [selection, data?.t_end, windowSeconds]); // eslint-disable-line react-hooks/exhaustive-deps

  const fitKey = `${windowSeconds}|${maxNodes}|${focus}|${showIdentity}`;
  const alertEdges = useMemo(() => (data ? data.edges.filter((e) => e.alerts > 0) : []), [data]);
  const visibleAlertEdges = useMemo(
    () => (showIdentity ? alertEdges : alertEdges.filter((e) => e.relation === "movement")),
    [alertEdges, showIdentity],
  );
  const hiddenIdentityAlerts = alertEdges.length - visibleAlertEdges.length;

  const applyFocus = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) {
      setFocus("");
      return;
    }
    setFocus(trimmed.includes(":") ? trimmed : `host:${trimmed}`);
    setSelection(null);
  };

  return (
    <div className="flex flex-col gap-3 xl:h-[calc(100vh-120px)]">
      <PageTitle
        title="Network Graph"
        subtitle="Bounded temporal user-host multigraph slice up to the replay clock"
      />

      <div className="panel flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-2.5">
        <div className="flex items-center gap-1.5">
          <span className="label">Window</span>
          <Segmented label="Graph time window" value={windowSeconds} options={WINDOWS} onChange={setWindowSeconds} />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="label">Nodes</span>
          <Segmented label="Maximum graph nodes" value={maxNodes} options={NODE_CAPS} onChange={setMaxNodes} />
        </div>
        <Toggle label="Identity" value={showIdentity} onChange={setShowIdentity} />
        <Toggle label="Suspicious paths" value={highlight} onChange={setHighlight} tone="danger" />
        <Toggle label="Ground truth" value={showTruth} onChange={setShowTruth} tone="violet" />
        <form
          className="flex flex-wrap items-center gap-1.5 xl:ml-auto"
          onSubmit={(event) => {
            event.preventDefault();
            applyFocus(focusInput);
          }}
        >
          <input
            aria-label="Focus node by host or user"
            className="input w-36 sm:w-44"
            placeholder="C17693 or user:U66"
            value={focusInput}
            onChange={(event) => setFocusInput(event.target.value)}
          />
          <button className="btn" type="submit">
            Focus
          </button>
          {focus && (
            <button
              className="btn"
              type="button"
              onClick={() => {
                setFocus("");
                setFocusInput("");
              }}
            >
              Clear
            </button>
          )}
        </form>
      </div>

      <div className="panel flex flex-wrap items-center gap-3 px-3.5 py-2.5">
        <button
          type="button"
          className={`btn h-8 ${followLive ? "btn-primary" : ""}`}
          onClick={() => {
            setFollowLive(!followLive);
            setPlaying(false);
            setTEnd(position);
          }}
        >
          Follow live
        </button>
        <button
          type="button"
          className="btn h-8"
          disabled={followLive}
          onClick={() => {
            if (tEnd !== null && position !== null && tEnd >= position - 1 && replay) setTEnd(replay.start + windowSeconds);
            setPlaying(!playing);
          }}
        >
          {playing ? "Pause timeline" : "Play timeline"}
        </button>
        <input
          type="range"
          aria-label="Graph window end time"
          className="min-w-[140px] flex-1 accent-primary"
          min={replay?.start ?? 0}
          max={position ?? 1}
          step={10}
          value={effectiveEnd ?? 0}
          disabled={!replay}
          onChange={(event) => {
            setFollowLive(false);
            setPlaying(false);
            setTEnd(Number(event.target.value));
          }}
        />
        <span className="mono text-right text-muted-foreground sm:w-[210px]">
          {data ? `${lanlTime(data.t_start)} → ${lanlTime(data.t_end, false)}` : "—"}
        </span>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="panel relative min-h-[420px] overflow-hidden xl:min-h-0">
          {data && (
            <GraphCanvas
              nodes={data.nodes}
              edges={data.edges}
              showIdentity={showIdentity}
              highlightSuspicious={highlight}
              showTruth={showTruth}
              selectedId={selection?.id ?? null}
              fitKey={fitKey}
              onSelectNode={(id) => setSelection({ kind: "node", id })}
              onSelectEdge={(id) => setSelection({ kind: "edge", id })}
              onClear={() => setSelection(null)}
            />
          )}
          <div className="pointer-events-none absolute left-2.5 top-2.5">
            <Legend />
          </div>
          <div className="pointer-events-none absolute bottom-2.5 right-2.5">
            <div className="panel pointer-events-auto flex items-center gap-2 px-3 py-1.5 font-mono text-xs text-muted-foreground">
              {loading && <Spinner />}
              {data ? (
                <span>
                  {num(data.events)} ev · {data.totals.active_hosts.toLocaleString()} hosts ·{" "}
                  {data.totals.active_users.toLocaleString()} users ·{" "}
                  <span className="font-medium text-destructive-text">{data.totals.alerts} alerts</span>
                  {data.truncated && <span className="text-muted-foreground/75"> · top {data.nodes.length}</span>}
                </span>
              ) : (
                "Loading graph…"
              )}
            </div>
          </div>
          {error && (
            <div className="absolute right-3 top-3 w-72">
              <ErrorNote error={error} />
            </div>
          )}
        </div>

        <Card
          title={selection ? (selection.kind === "node" ? "Node activity" : "Edge events") : "Suspicious movement"}
          subtitle={
            selection
              ? selection.id.replaceAll("|", " · ")
              : `${visibleAlertEdges.length} alerted ${visibleAlertEdges.length === 1 ? "edge" : "edges"}${
                  hiddenIdentityAlerts > 0 ? ` · ${hiddenIdentityAlerts} identity hidden` : ""
                }`
          }
          bodyClass="p-0"
          className="min-h-[280px] xl:min-h-0"
          actions={
            selection && (
              <button type="button" className="btn h-7 text-xs" onClick={() => setSelection(null)}>
                Close
              </button>
            )
          }
        >
          <div className="h-full max-h-[420px] overflow-y-auto xl:max-h-full">
            {!selection ? (
              visibleAlertEdges.length ? (
                visibleAlertEdges.map((edge) => (
                  <button
                    key={edge.id}
                    type="button"
                    onClick={() => setSelection({ kind: "edge", id: edge.id })}
                    className="block w-full border-b border-border/80 px-4 py-3 text-left transition-colors hover:bg-[var(--overlay-light)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40"
                  >
                    <div className="mono flex items-center justify-between text-xs">
                      <span className="font-medium text-foreground">
                        {edge.source.split(":")[1]} <span className="text-muted-foreground">→</span> {edge.target.split(":")[1]}
                      </span>
                      <span className="font-medium text-destructive-text">
                        {edge.alerts} {edge.alerts === 1 ? "alert" : "alerts"}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {edge.relation} · {edge.events} {edge.events === 1 ? "event" : "events"} · max score {edge.max_score?.toFixed(3)}
                      {edge.ground_truth ? <span className="text-chart-4"> · {edge.ground_truth} redteam</span> : null}
                    </div>
                  </button>
                ))
              ) : (
                <Empty>
                  {hiddenIdentityAlerts > 0
                    ? `${hiddenIdentityAlerts} alerted identity ${hiddenIdentityAlerts === 1 ? "edge is" : "edges are"} hidden (enable Identity)`
                    : "No alerted edges in this window"}
                </Empty>
              )
            ) : detail ? (
              <DetailPanel
                detail={detail}
                threshold={threshold}
                onFocus={(id) => {
                  setFocus(id);
                  setFocusInput(id);
                }}
              />
            ) : (
              <Empty>
                <Spinner />
              </Empty>
            )}
          </div>
        </Card>
      </div>
      <Provenance>
        Edges aggregate events in the selected window; local logons count toward node activity without drawing self-loops.
        The graph inspects replayed traffic, while the served detector scores the 17 causal behavioural features.
      </Provenance>
    </div>
  );
}

function DetailPanel({
  detail,
  threshold,
  onFocus,
}: {
  detail: NodeDetail | EdgeDetail;
  threshold: number;
  onFocus: (id: string) => void;
}) {
  const isNode = "kind" in detail;
  return (
    <div className="space-y-3">
      <div className="space-y-3 px-4 pt-3">
        {isNode ? (
          <>
            <div className="flex items-center justify-between">
              <span className="mono text-sm font-medium text-foreground">{detail.label}</span>
              <span className="text-xs capitalize text-muted-foreground">{detail.kind}</span>
            </div>
            <KeyValue
              items={[
                ["Events in window", num(detail.events)],
                ["Alerts", <span key="a" className={detail.alerts ? "text-destructive-text" : ""}>{detail.alerts}</span>],
                ["Failed authentications", num(detail.failures)],
                ...(detail.kind === "host"
                  ? ([["Outbound / inbound", `${num(detail.outbound)} / ${num(detail.inbound)}`]] as [string, string][])
                  : []),
                ["Distinct peers", num(detail.distinct_peers)],
              ]}
            />
            {detail.top_peers.length > 0 && (
              <div>
                <div className="label mb-1.5">Top peers</div>
                <div className="flex flex-wrap gap-1.5">
                  {detail.top_peers.map((peer) => (
                    <span key={peer.name} className="mono rounded-md border border-border bg-surface-background px-1.5 py-0.5 text-xs text-muted-foreground">
                      {peer.name} <span className="text-foreground">{peer.events}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
            <button type="button" className="btn btn-primary w-full justify-center" onClick={() => onFocus(detail.id)}>
              Focus graph on this {detail.kind}
            </button>
          </>
        ) : (
          <KeyValue
            items={[
              ["Relation", detail.relation],
              ["Events in window", num(detail.events)],
              ["Alerts", <span key="a" className={detail.alerts ? "text-destructive-text" : ""}>{detail.alerts}</span>],
            ]}
          />
        )}
      </div>
      <div className="label px-4">Recent events (select route to investigate)</div>
      <EventTable
        events={detail.recent.slice(0, 60)}
        threshold={threshold}
        dense
        onSelect={(event) => {
          window.location.href = `/investigation?id=${encodeURIComponent(event.event_id)}`;
        }}
      />
    </div>
  );
}

function Toggle({
  label,
  value,
  onChange,
  tone = "accent",
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  tone?: "accent" | "danger" | "violet";
}) {
  const on = { accent: "bg-primary", danger: "bg-destructive", violet: "bg-chart-4" }[tone];
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      onClick={() => onChange(!value)}
      className="flex items-center gap-2 rounded text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      <span className={`relative h-4 w-7 rounded-full transition-colors ${value ? on : "bg-[var(--overlay-strong)]"}`}>
        <span
          className={`absolute left-0.5 top-0.5 size-3 rounded-full bg-white shadow-xs transition-transform motion-reduce:transition-none ${
            value ? "translate-x-3" : "translate-x-0"
          }`}
        />
      </span>
      {label}
    </button>
  );
}

function Legend() {
  return (
    <div className="panel pointer-events-auto flex flex-wrap items-center gap-3 bg-card/90 px-3 py-1.5 text-xs text-muted-foreground backdrop-blur-sm">
      <span className="flex items-center gap-1.5">
        <svg viewBox="0 0 10 10" className="size-2.5" aria-hidden="true">
          <circle cx="5" cy="5" r="4" fill="var(--muted)" stroke="var(--primary)" strokeWidth="1.4" />
        </svg>
        Host
      </span>
      <span className="flex items-center gap-1.5">
        <svg viewBox="0 0 10 10" className="size-2.5" aria-hidden="true">
          <polygon points="5,0.5 9.5,5 5,9.5 0.5,5" fill="var(--muted)" stroke="var(--chart-4)" strokeWidth="1.4" />
        </svg>
        User
      </span>
      <span className="flex items-center gap-1.5">
        <i className="h-[2px] w-4 bg-border-strong" aria-hidden="true" />
        Movement
      </span>
      <span className="flex items-center gap-1.5">
        <i className="h-[2px] w-4 border-t border-dashed border-chart-4" aria-hidden="true" />
        Identity
      </span>
      <span className="flex items-center gap-1.5">
        <i className="h-[2px] w-4 bg-destructive" aria-hidden="true" />
        Alerted
      </span>
    </div>
  );
}
