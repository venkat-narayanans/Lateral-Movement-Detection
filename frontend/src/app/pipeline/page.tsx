"use client";

import { useEffect, useState } from "react";
import { api, type Pipeline } from "@/lib/api";
import { useReplay } from "@/lib/replay";
import { num } from "@/lib/format";
import { Card, Empty, KeyValue, PageTitle, Provenance, Spinner } from "@/components/ui";

const MODULES: Record<string, { modules: string[]; explain: string; summary?: string }> = {
  lanl: {
    modules: ["data/raw/lanl/auth.txt.gz", "data/raw/lanl/redteam.txt.gz"],
    explain: "The original LANL Comprehensive Multi-Source Cyber-Security Events data. Read-only; never modified.",
  },
  ingestion: {
    modules: ["ml/preprocessing/lanl_adapter.py", "ml/preprocessing/ml_window.py"],
    explain: "Streams the 7.6 GB gzip without decompressing it to disk, and selects bounded windows (W1, W2) by a fixed rule on the redteam file alone.",
  },
  canonical: {
    modules: ["ml/preprocessing/schema.py"],
    explain: "Each record becomes a validated CanonicalEvent with a deterministic event id. Malformed input is rejected, not repaired.",
  },
  features: {
    modules: ["ml/preprocessing/features.py"],
    explain: "17 causal temporal/behavioural features. An event at time T only sees events strictly before T; same-timestamp events cannot see each other.",
  },
  graph: {
    modules: ["ml/graph/temporal_graph.py", "ml/models/graph_data.py"],
    explain: "User and host nodes; every event adds a user→destination identity edge and a source→destination movement edge.",
  },
  model: {
    modules: ["ml/baselines/xgboost_baseline.py", "ml/evaluation/cross_window.py"],
    explain: "Standard XGBoost fitted on W1 Train, threshold chosen on W1 Validation, then frozen with a SHA-256 digest verified at startup.",
  },
  explain: {
    modules: ["ml/evaluation/explainability.py"],
    explain: "Exact TreeSHAP: per-feature contributions that sum, with the bias, to the model's log-odds output.",
    summary: "Exact TreeSHAP · on demand per event",
  },
  alert: {
    modules: ["backend/services/store.py"],
    explain: "An event scoring at or above the frozen threshold becomes an alert, surfaced when the replay clock reaches it.",
  },
};

const STAT_LABELS: Record<string, string> = {
  auth_bytes: "auth.txt.gz",
  redteam_records: "Redteam records",
  w2_context_events: "W2 context events",
  w2_emitted_events: "W2 emitted events",
  replayed: "Replayed so far",
  users: "Users in W2",
  hosts: "Hosts in W2",
  features: "Features",
  node_types: "Node types",
  edges_per_event: "Edges per event",
  threshold: "Threshold",
  integrity_rows: "Rows re-verified",
  alerts_so_far: "Alerts so far",
  alerts_total: "Alerts in W2",
};

function formatStat(key: string, value: number) {
  if (key === "auth_bytes") return `${(value / 1e9).toFixed(2)} GB`;
  if (key === "threshold") return value.toFixed(6);
  return num(value);
}

export default function PipelinePage() {
  const { replay, tickCount } = useReplay();
  const [data, setData] = useState<Pipeline | null>(null);
  const [active, setActive] = useState("model");

  useEffect(() => {
    if (tickCount % 4 !== 0 && data) return;
    api<Pipeline>("/api/pipeline").then(setData).catch(() => undefined);
  }, [tickCount, data]);

  if (!data) return <Empty><Spinner /></Empty>;
  const flowing = Boolean(replay?.playing);
  const selected = data.stages.find((s) => s.key === active) ?? data.stages[0];

  return (
    <div className="space-y-4">
      <PageTitle
        title="Pipeline"
        subtitle="How a raw LANL record becomes an explained alert, with live counts from the running backend"
      />

      <Card
        title="8-stage detection flow"
        subtitle="Select a stage to inspect implementing modules and live counts"
        actions={
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-background px-2.5 py-1 text-xs font-medium ${
              flowing ? "text-success-text" : "text-muted-foreground"
            }`}
          >
            <span className={`size-2 rounded-full ${flowing ? "bg-success" : "bg-muted-foreground/50"}`} />
            {flowing ? "Replay active" : "Replay paused"}
          </span>
        }
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {data.stages.map((stage, i) => {
            const entries = Object.entries(stage.stats).slice(0, 2);
            const fallbackSummary = MODULES[stage.key]?.summary;
            const isSelected = active === stage.key;
            return (
              <button
                key={stage.key}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setActive(stage.key)}
                className={`flex h-full w-full flex-col rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                  isSelected
                    ? "border-primary bg-primary/[0.06] shadow-xs"
                    : stage.key === "alert"
                      ? "border-destructive/30 bg-destructive/[0.04] hover:border-destructive/60"
                      : "border-border bg-surface-background hover:border-border-strong"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="mono text-xs text-muted-foreground">Stage {String(i + 1).padStart(2, "0")}</span>
                  {i < data.stages.length - 1 && (
                    <span className="text-xs text-muted-foreground" aria-hidden="true">→</span>
                  )}
                </div>
                <span className={`mt-1 text-sm font-semibold ${stage.key === "alert" ? "text-destructive-text" : "text-title-foreground"}`}>
                  {stage.title}
                </span>
                <span className="mt-2 space-y-0.5">
                  {entries.length > 0 ? (
                    entries.map(([key, value]) => (
                      <span key={key} className="block text-xs text-muted-foreground">
                        <span className="mono font-medium tabular-nums text-foreground">{formatStat(key, value)}</span>{" "}
                        <span>{STAT_LABELS[key] ?? key}</span>
                      </span>
                    ))
                  ) : (
                    <span className="block text-xs text-muted-foreground">{fallbackSummary ?? "On demand"}</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card title={selected.title} subtitle={selected.detail}>
          <p className="text-sm leading-relaxed text-muted-foreground">{MODULES[selected.key]?.explain}</p>
          <div className="mt-4 grid grid-cols-1 gap-4 border-t border-border pt-4 md:grid-cols-2">
            <div>
              <div className="label mb-2">Live statistics</div>
              {Object.keys(selected.stats).length ? (
                <KeyValue
                  items={Object.entries(selected.stats).map(([k, v]) => [
                    STAT_LABELS[k] ?? k,
                    <span key={k} className="mono">{formatStat(k, v)}</span>,
                  ])}
                />
              ) : (
                <span className="text-xs text-muted-foreground">Computed on demand per event.</span>
              )}
            </div>
            <div>
              <div className="label mb-2">Implemented in</div>
              <ul className="space-y-1.5">
                {MODULES[selected.key]?.modules.map((m) => (
                  <li key={m} className="mono text-xs font-medium text-primary">{m}</li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
        <Card title="Demo Lab pipeline" subtitle="Isolated synthetic runs through the same components">
          <KeyValue
            items={[
              ["Lab events", num(data.lab.events)],
              ["Lab alerts", num(data.lab.alerts)],
            ]}
          />
          <div className="mt-3">
            <Provenance>
              Lab events are synthetic and isolated. They never enter the W2 replay, the alert queue, or any evaluation metric.
            </Provenance>
          </div>
        </Card>
      </div>
    </div>
  );
}
