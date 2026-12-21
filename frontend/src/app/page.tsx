"use client";

import { useEffect, useState } from "react";
import { api, type Overview } from "@/lib/api";
import { useReplay } from "@/lib/replay";
import { DEFAULT_THRESHOLD, useStatus } from "@/lib/status";
import { lanlTime, metric, num, pct } from "@/lib/format";
import { ActivityChart } from "@/components/charts";
import { AlertListItem, EventTable } from "@/components/EventTable";
import { Card, Empty, KeyValue, PageTitle, Provenance, Stat, StatStrip } from "@/components/ui";

export default function OverviewPage() {
  const { counters, feed, alerts, replay, tickCount, connection } = useReplay();
  const status = useStatus();
  const [overview, setOverview] = useState<Overview | null>(null);
  const threshold = status?.model.threshold ?? DEFAULT_THRESHOLD;

  // Refresh the per-minute activity and reference metrics every ~3 s.
  useEffect(() => {
    if (tickCount % 6 !== 1 && overview) return;
    api<Overview>("/api/overview").then(setOverview).catch(() => undefined);
  }, [tickCount, overview]);

  const evaluation = counters?.evaluation;
  const totalBins = replay ? Math.ceil((replay.end - replay.start) / 60) : 120;
  const redteamTone =
    !evaluation || evaluation.positives_seen === 0
      ? "default"
      : (evaluation.recall ?? 0) >= 0.8
        ? "ok"
        : evaluation.true_positives === 0
          ? "warn"
          : "accent";

  return (
    <div className="space-y-4">
      <PageTitle title="Overview" />

      <StatStrip>
        <Stat
          flat
          label="Events replayed"
          value={num(counters?.events)}
          sub={status ? `of ${num(status.export.rows)} in W2` : undefined}
        />
        <Stat
          flat
          label="Alerts raised"
          value={num(counters?.alerts)}
          tone={counters?.alerts ? "danger" : "default"}
          sub={`score ≥ ${threshold.toFixed(5)}`}
        />
        <Stat
          flat
          label="Redteam detected"
          value={evaluation ? `${evaluation.true_positives}/${evaluation.positives_seen}` : "—"}
          tone={redteamTone}
          sub={`recall ${pct(evaluation?.recall)}`}
        />
        <Stat
          flat
          label="False positives"
          value={num(evaluation?.false_positives)}
          tone={evaluation?.false_positives ? "warn" : "default"}
          sub={`precision ${pct(evaluation?.precision)}`}
        />
        <Stat
          flat
          label="Missed redteam"
          value={num(evaluation?.missed)}
          sub="not alerted"
        />
        <Stat
          flat
          label="Replay clock"
          value={<span className="mono text-[18px]">{replay ? lanlTime(replay.position, false) : "—"}</span>}
          tone="accent"
          sub={replay ? `${pct(replay.progress, 0)} of W2 · ${replay.speed}×` : connection}
        />
      </StatStrip>

      <Provenance>
        Counts cover the replayed prefix up to the current clock position. Redteam, recall, precision, and missed counts
        use the exact 4-field redteam match (research ground truth, unavailable in production).
      </Provenance>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Authentication activity" subtitle="Events & alerts per minute across W2">
          {overview && overview.activity.length ? (
            <ActivityChart bins={overview.activity} totalBins={totalBins} />
          ) : (
            <Empty>Waiting for replay data…</Empty>
          )}
        </Card>

        <Card title="System & model status">
          {status ? (
            <KeyValue
              items={[
                ["Mode", <span key="m" className="text-soc-ok">Replay · real LANL W2</span>],
                [
                  "Stream",
                  connection === "live" ? (
                    <span key="s" className="text-soc-ok">Connected</span>
                  ) : (
                    <span key="s" className="text-soc-danger">{connection}</span>
                  ),
                ],
                ["Detector", status.model.name],
                ["Threshold", <span key="t" className="mono">{status.model.threshold.toFixed(6)}</span>],
                ["Trained on", `W1 Train · ${num(status.model.train_rows)} events (${status.model.train_positives}+)`],
                ["Features", `${status.model.features} causal behavioural`],
                ["Model digest", <span key="d" className="mono">{status.model.digest.slice(0, 16)}…</span>],
                [
                  "Integrity",
                  status.model.integrity.scores_identical ? (
                    <span key="i" className="text-soc-ok">{num(status.model.integrity.rows_checked)} rows verified</span>
                  ) : (
                    <span key="i" className="text-soc-danger">Verification failed</span>
                  ),
                ],
                ["Export built", new Date(status.export.created_at).toLocaleString()],
              ]}
            />
          ) : (
            <Empty>Loading status…</Empty>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Live event stream" bodyClass="p-0">
          <div className="h-[420px] overflow-y-auto">
            {feed.length ? (
              <EventTable events={feed} threshold={threshold} flashKey dense />
            ) : (
              <Empty>Waiting for events…</Empty>
            )}
          </div>
        </Card>

        <Card title="Recent alerts" bodyClass="p-0">
          <div className="h-[420px] overflow-y-auto">
            {alerts.length ? (
              alerts.slice(0, 40).map((alert) => (
                <AlertListItem key={alert.event_id} alert={alert} />
              ))
            ) : (
              <Empty>No alerts yet in the replayed prefix</Empty>
            )}
          </div>
        </Card>
      </div>

      {overview && (
        <Card title="Detection metrics over complete splits" subtitle={overview.reference_metrics.note}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-[12px]">
              <thead>
                <tr className="border-b border-soc-line text-left text-[11.5px] font-medium text-soc-muted">
                  <th className="py-2 pr-4 font-medium">Split</th>
                  {["PR-AUC", "ROC-AUC", "Precision", "Recall", "F1", "TP", "FP", "FN", "TN"].map((h) => (
                    <th key={h} className="py-2 pr-4 text-right font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["W1 test (in-window)", overview.reference_metrics.w1_test],
                    ["W2 full (cross-window)", overview.reference_metrics.w2_full],
                  ] as const
                ).map(([name, m]) => (
                  <tr key={name} className="table-row">
                    <td className="py-2 pr-4 text-soc-text">{name}</td>
                    <td className="mono py-2 pr-4 text-right tabular-nums">{metric(m.average_precision)}</td>
                    <td className="mono py-2 pr-4 text-right tabular-nums">{metric(m.roc_auc, 6)}</td>
                    <td className="mono py-2 pr-4 text-right tabular-nums">{metric(m.precision)}</td>
                    <td className="mono py-2 pr-4 text-right tabular-nums">{metric(m.recall)}</td>
                    <td className="mono py-2 pr-4 text-right tabular-nums">{metric(m.f1)}</td>
                    <td className="mono py-2 pr-4 text-right tabular-nums text-soc-ok">{m.tp}</td>
                    <td className="mono py-2 pr-4 text-right tabular-nums text-soc-warn">{m.fp}</td>
                    <td className="mono py-2 pr-4 text-right tabular-nums text-soc-danger">{m.fn}</td>
                    <td className="mono py-2 pr-4 text-right tabular-nums text-soc-muted">{num(m.tn)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
