"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, type Overview } from "@/lib/api";
import { useReplay } from "@/lib/replay";
import { DEFAULT_THRESHOLD, useStatus } from "@/lib/status";
import { lanlTime, metric, num, pct } from "@/lib/format";
import { ActivityChart, DonutChart } from "@/components/charts";
import { AlertListItem, EventTable } from "@/components/EventTable";
import { Card, Empty, KeyValue, KpiCard, Meter, PageTitle, Provenance } from "@/components/ui";

export default function OverviewPage() {
  const { counters, feed, alerts, replay, tickCount, connection } = useReplay();
  const status = useStatus();
  const [overview, setOverview] = useState<Overview | null>(null);
  const threshold = status?.model.threshold ?? DEFAULT_THRESHOLD;

  useEffect(() => {
    if (tickCount % 6 !== 1 && overview) return;
    api<Overview>("/api/overview").then(setOverview).catch(() => undefined);
  }, [tickCount, overview]);

  const evaluation = counters?.evaluation;
  const totalBins = replay ? Math.ceil((replay.end - replay.start) / 60) : 120;
  const totalRows = status?.export.rows ?? 2_174_232;
  const totalAlertsExpected = status?.export.alerts_total ?? 551;

  const recall = evaluation?.recall ?? 0;
  const precision = evaluation?.precision ?? 0;
  const tp = evaluation?.true_positives ?? 0;
  const fp = evaluation?.false_positives ?? 0;
  const fn = evaluation?.missed ?? 0;
  const outcomeTotal = tp + fp + fn;

  const donutSlices =
    outcomeTotal > 0
      ? [
          { label: "True positives", value: tp, color: "var(--chart-3)" },
          { label: "False positives", value: fp, color: "var(--chart-2)" },
          { label: "Missed redteam", value: fn, color: "var(--chart-4)" },
        ]
      : [
          { label: "Events replayed", value: counters?.events ?? 0, color: "var(--chart-1)" },
          { label: "Remaining in W2", value: Math.max(0, totalRows - (counters?.events ?? 0)), color: "var(--muted)" },
        ];

  return (
    <div className="flex flex-col gap-4">
      <PageTitle
        title="Overview"
        subtitle="Real-LANL W2 authentication telemetry scored by the frozen W1 XGBoost detector."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-8 items-center gap-2 rounded-[10px] border border-border bg-card px-3 text-xs text-muted-foreground shadow-xs">
              <span className="font-mono text-foreground">{replay ? lanlTime(replay.position) : "—"}</span>
              <span aria-hidden="true">·</span>
              <span>{replay ? `${pct(replay.progress, 0)} of W2` : connection}</span>
            </span>
            <Link href="/experiments" className="btn h-8 text-xs">
              Compare splits
            </Link>
          </div>
        }
      />

      <section aria-label="Key metrics" className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Events replayed"
          value={num(counters?.events)}
          delta={replay ? `${pct(replay.progress, 0)} · ${replay.speed}×` : connection}
          deltaPositive
          hint={status ? `of ${num(status.export.rows)} in W2` : "LANL W2 window"}
          tone="chart-1"
          progress={replay?.progress ?? 0}
          href="/pipeline"
        />
        <KpiCard
          label="Alerts raised"
          value={num(counters?.alerts)}
          delta={`thr ≥ ${threshold.toFixed(4)}`}
          deltaPositive={(counters?.alerts ?? 0) === 0}
          hint={`of ${num(totalAlertsExpected)} total in W2`}
          tone="chart-2"
          progress={(counters?.alerts ?? 0) / Math.max(1, totalAlertsExpected)}
          href="/alerts"
        />
        <KpiCard
          label="Redteam detected"
          value={evaluation ? `${evaluation.true_positives} / ${evaluation.positives_seen}` : "—"}
          delta={`recall ${pct(evaluation?.recall)}`}
          deltaPositive={recall >= 0.5 || (evaluation?.positives_seen ?? 0) === 0}
          hint={`${num(evaluation?.missed)} missed (exact 4-field)`}
          tone="chart-4"
          progress={recall}
          href="/experiments"
        />
        <KpiCard
          label="Precision"
          value={pct(evaluation?.precision)}
          delta={`${num(evaluation?.false_positives)} FP`}
          deltaPositive={precision >= 0.5 || (evaluation?.false_positives ?? 0) === 0}
          hint="Research ground truth only"
          tone="chart-5"
          progress={precision}
          href="/alerts"
        />
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22.5rem]">
        <Card
          title="Authentication activity"
          subtitle={
            counters
              ? `${num(counters.events)} events · per minute across W2`
              : "Events & alerts per minute across W2"
          }
          actions={
            <span className="text-xs text-muted-foreground">
              Clock <span className="font-mono text-foreground">{replay ? lanlTime(replay.position, false) : "—"}</span>
            </span>
          }
        >
          {overview && overview.activity.length ? (
            <ActivityChart bins={overview.activity} totalBins={totalBins} />
          ) : (
            <Empty>Waiting for replay data…</Empty>
          )}
        </Card>

        <Card
          title="Alert & truth breakdown"
          subtitle={outcomeTotal > 0 ? `${tp} TP · ${fp} FP · ${fn} missed` : "Replay progress"}
        >
          {counters ? (
            <DonutChart
              slices={donutSlices}
              centerValue={outcomeTotal > 0 ? num(counters.alerts) : pct(replay?.progress ?? 0, 0)}
              centerLabel={outcomeTotal > 0 ? "alerts" : "replayed"}
            />
          ) : (
            <Empty>Waiting for replay stream…</Empty>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22.5rem]">
        <Card
          title="Live event stream"
          subtitle="Most recent replayed authentication records"
          bodyClass="p-0"
          actions={
            <Link href="/alerts" className="text-xs font-medium text-primary hover:underline">
              View all alerts
            </Link>
          }
        >
          <div className="h-[400px] overflow-y-auto">
            {feed.length ? (
              <EventTable events={feed} threshold={threshold} flashKey dense />
            ) : (
              <Empty>Waiting for events…</Empty>
            )}
          </div>
        </Card>

        <div className="flex min-w-0 flex-col gap-4">
          <Card title="Recent alerts" subtitle="Latest events ≥ threshold" bodyClass="p-0">
            <div className="max-h-[260px] overflow-y-auto">
              {alerts.length ? (
                alerts.slice(0, 25).map((alert) => (
                  <AlertListItem key={alert.event_id} alert={alert} />
                ))
              ) : (
                <Empty>No alerts yet in the replayed prefix</Empty>
              )}
            </div>
          </Card>

          <Card title="System & model status" subtitle="Frozen W1 detector provenance">
            {status ? (
              <div className="space-y-3">
                <KeyValue
                  items={[
                    ["Mode", <span key="m" className="font-medium text-success-text">Replay · LANL W2</span>],
                    [
                      "Stream",
                      connection === "live" ? (
                        <span key="s" className="font-medium text-success-text">Connected</span>
                      ) : (
                        <span key="s" className="font-medium text-destructive-text">{connection}</span>
                      ),
                    ],
                    ["Detector", status.model.name],
                    ["Threshold", <span key="t" className="mono">{status.model.threshold.toFixed(6)}</span>],
                    ["Features", `${status.model.features} causal behavioural`],
                    ["Digest", <span key="d" className="mono">{status.model.digest.slice(0, 14)}…</span>],
                    [
                      "Integrity",
                      status.model.integrity.scores_identical ? (
                        <span key="i" className="text-success-text">{num(status.model.integrity.rows_checked)} rows verified</span>
                      ) : (
                        <span key="i" className="text-destructive-text">Failed</span>
                      ),
                    ],
                  ]}
                />
                {overview && (
                  <div className="space-y-2 border-t border-border pt-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">W1 test PR-AUC</span>
                      <span className="font-mono font-medium text-foreground">
                        {metric(overview.reference_metrics.w1_test.average_precision)}
                      </span>
                    </div>
                    <Meter value={(overview.reference_metrics.w1_test.average_precision ?? 0) * 100} variant="success" />
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">W2 full PR-AUC</span>
                      <span className="font-mono font-medium text-foreground">
                        {metric(overview.reference_metrics.w2_full.average_precision)}
                      </span>
                    </div>
                    <Meter value={(overview.reference_metrics.w2_full.average_precision ?? 0) * 100} variant="warning" />
                  </div>
                )}
              </div>
            ) : (
              <Empty>Loading status…</Empty>
            )}
          </Card>
        </div>
      </div>

      {overview && (
        <Card title="Detection metrics over complete splits" subtitle={overview.reference_metrics.note}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-xs">
              <thead>
                <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                  <th className="py-2.5 pr-4 font-medium">Split</th>
                  {["PR-AUC", "ROC-AUC", "Precision", "Recall", "F1", "TP", "FP", "FN", "TN"].map((h) => (
                    <th key={h} className="py-2.5 pr-4 text-right font-medium">{h}</th>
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
                    <td className="py-2.5 pr-4 font-medium text-foreground">{name}</td>
                    <td className="mono py-2.5 pr-4 text-right tabular-nums">{metric(m.average_precision)}</td>
                    <td className="mono py-2.5 pr-4 text-right tabular-nums">{metric(m.roc_auc, 6)}</td>
                    <td className="mono py-2.5 pr-4 text-right tabular-nums">{metric(m.precision)}</td>
                    <td className="mono py-2.5 pr-4 text-right tabular-nums">{metric(m.recall)}</td>
                    <td className="mono py-2.5 pr-4 text-right tabular-nums">{metric(m.f1)}</td>
                    <td className="mono py-2.5 pr-4 text-right tabular-nums text-success-text">{m.tp}</td>
                    <td className="mono py-2.5 pr-4 text-right tabular-nums text-warning-text">{m.fp}</td>
                    <td className="mono py-2.5 pr-4 text-right tabular-nums text-destructive-text">{m.fn}</td>
                    <td className="mono py-2.5 pr-4 text-right tabular-nums text-muted-foreground">{num(m.tn)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Provenance>
        Counts cover the replayed prefix up to the current clock position. Redteam, recall, precision, and missed counts
        use the exact 4-field redteam match (research ground truth, unavailable in production).
      </Provenance>
    </div>
  );
}
