"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, patch, type AlertContext, type AlertDetail, type AlertRecord, type Explanation, type TriageStatus } from "@/lib/api";
import { useReplay } from "@/lib/replay";
import { DEFAULT_THRESHOLD, useStatus } from "@/lib/status";
import { FEATURE_HELP, SEVERITY_STROKE, SEVERITY_TEXT, STATUS_LABEL, duration, lanlTime, pct, severityBand } from "@/lib/format";
import { ShapBars } from "@/components/charts";
import { AlertListItem } from "@/components/EventTable";
import { Badge, Card, Empty, ErrorNote, GroundTruthBadge, PageTitle, Provenance, SeverityBadge, Spinner, StatusBadge } from "@/components/ui";

export default function InvestigationPage() {
  return (
    <Suspense fallback={<Empty><Spinner /></Empty>}>
      <Investigation />
    </Suspense>
  );
}

function Investigation() {
  const params = useSearchParams();
  const router = useRouter();
  const eventId = params.get("id");
  const { alerts } = useReplay();
  const [lookup, setLookup] = useState("");

  useEffect(() => {
    if (!eventId) return;
    const item = document.querySelector(`[data-event-id="${CSS.escape(eventId)}"]`);
    item?.scrollIntoView({ block: "nearest" });
  }, [eventId, alerts.length]);

  return (
    <div className="space-y-4">
      <PageTitle
        title="Investigation"
        subtitle="Inspect TreeSHAP attribution, source fan-out, and causal feature context for any revealed alert"
      />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[290px_minmax(0,1fr)]">
        <Card
          title="Alert queue"
          bodyClass="p-0"
          className="min-w-0 xl:sticky xl:top-24 xl:self-start"
        >
          <form
            className="flex gap-2 border-b border-border p-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (lookup.trim()) router.push(`/investigation?id=${encodeURIComponent(lookup.trim())}`);
            }}
          >
            <input
              aria-label="Lookup event id"
              className="input min-w-0 flex-1"
              placeholder="Event id (lanl_…)"
              value={lookup}
              onChange={(e) => setLookup(e.target.value)}
            />
            <button className="btn shrink-0" type="submit">
              Open
            </button>
          </form>
          <div className="max-h-[320px] overflow-y-auto xl:max-h-[calc(100vh-260px)]">
            {alerts.length ? (
              alerts.slice(0, 80).map((alert) => (
                <AlertListItem key={alert.event_id} alert={alert} active={alert.event_id === eventId} />
              ))
            ) : (
              <Empty>No alerts yet</Empty>
            )}
          </div>
        </Card>
        <div className="min-w-0">
          {eventId ? (
            <Case key={eventId} eventId={eventId} />
          ) : (
            <Card>
              <Empty>Select an alert from the queue to open its case file.</Empty>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function Case({ eventId }: { eventId: string }) {
  const status = useStatus();
  const threshold = status?.model.threshold ?? DEFAULT_THRESHOLD;
  const [detail, setDetail] = useState<AlertDetail | null>(null);
  const [explanation, setExplanation] = useState<Explanation | null>(null);
  const [context, setContext] = useState<AlertContext | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [relationFilter, setRelationFilter] = useState<string>("all");

  useEffect(() => {
    const id = encodeURIComponent(eventId);
    setError(null);
    Promise.all([
      api<AlertDetail>(`/api/alerts/${id}`),
      api<Explanation>(`/api/alerts/${id}/explain`),
      api<AlertContext>(`/api/alerts/${id}/context`),
    ])
      .then(([d, e, c]) => {
        setDetail(d);
        setExplanation(e);
        setContext(c);
      })
      .catch((err) => setError((err as Error).message));
  }, [eventId]);

  const related = useMemo(() => {
    if (!context) return [];
    return context.related.events.filter((e) => relationFilter === "all" || e.relation.includes(relationFilter));
  }, [context, relationFilter]);

  if (error) return <ErrorNote error={error} />;
  if (!detail || !explanation || !context) return <Empty><Spinner /></Empty>;
  const event = detail.event;
  const isAlert = event.score >= threshold;

  return (
    <div className="min-w-0 space-y-4">
      <div className="panel p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <SeverityBadge severity={event.severity} />
              {"status" in event && <StatusBadge status={(event as AlertRecord).status} />}
              <GroundTruthBadge value={event.ground_truth} />
              {!event.success && <Badge className="border-warning/30 bg-warning/10 text-warning-text">Failed auth</Badge>}
            </div>
            <div className="mono break-all text-xl font-semibold tracking-tight text-title-foreground">
              {event.source} <span className="text-muted-foreground">→</span> {event.destination}
            </div>
            <div className="break-words text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{event.user}</span> · {lanlTime(event.timestamp)} ·{" "}
              <span className="mono text-muted-foreground">{event.event_id}</span>
            </div>
          </div>
          <ScoreGauge score={event.score} threshold={threshold} />
        </div>
        {"status" in event && <Triage alert={event as AlertRecord} />}
      </div>

      <Card
        title="Movement trace"
        subtitle={`Heuristic: follows account ${context.path.account} through the alert's hosts`}
      >
        <div className="flex items-stretch gap-0 overflow-x-auto pb-1">
          {context.path.hops.map((hop, i) => (
            <div key={hop.event_id} className="flex items-center">
              {i === 0 && <HostChip name={hop.source} />}
              <div className="flex flex-col items-center px-1.5">
                <div className={`mono mb-1.5 text-[10px] ${hop.anchor ? "font-semibold text-destructive-text" : "text-muted-foreground"}`}>
                  {hop.anchor ? "ALERT" : duration(hop.timestamp - event.timestamp)}
                </div>
                <div
                  className={`relative h-[2px] w-28 ${
                    hop.anchor ? "bg-destructive" : hop.alert ? "bg-destructive/60" : "bg-border-strong"
                  }`}
                >
                  <span
                    className={`absolute -right-1 -top-[3px] h-2 w-2 rotate-45 border-r-2 border-t-2 ${
                      hop.anchor ? "border-destructive" : "border-border-strong"
                    }`}
                  />
                </div>
                <div className="mt-2 max-w-28 truncate text-[11px] text-muted-foreground" title={hop.user}>
                  {hop.user}
                </div>
                <div className="mono text-[10px] text-muted-foreground">{hop.score.toFixed(3)}</div>
              </div>
              <HostChip name={hop.destination} active={hop.anchor} />
            </div>
          ))}
        </div>
        <div className="mt-3">
          <Provenance>{context.path.note}</Provenance>
        </div>
      </Card>

      <Card
        title="Source fan-out"
        subtitle={`${context.fanout.source} reached ${context.fanout.distinct_destinations} distinct destinations in the ${Math.round(
          context.fanout.lookback_seconds / 60,
        )} minutes up to this alert · ${context.fanout.alerted} alerted · ${context.fanout.ground_truth} redteam`}
      >
        <div className="flex flex-wrap gap-1.5">
          {context.fanout.first_contacts.map((hop) => (
            <a
              key={hop.event_id}
              href={`/investigation?id=${encodeURIComponent(hop.event_id)}`}
              title={`${hop.user} · ${lanlTime(hop.timestamp)} · score ${hop.score.toFixed(4)}`}
              className={`mono inline-flex items-center rounded-lg border px-2 py-1 text-xs transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                hop.anchor
                  ? "border-destructive bg-destructive/10 text-destructive-text"
                  : hop.ground_truth && hop.alert
                    ? "border-chart-4/60 bg-destructive/10 text-chart-4"
                    : hop.ground_truth
                      ? "border-chart-4/40 bg-chart-4/10 text-chart-4"
                      : hop.alert
                        ? "border-destructive/40 text-destructive-text"
                        : "border-border bg-surface-background text-muted-foreground"
              }`}
            >
              {(hop.alert || hop.anchor) && hop.ground_truth && (
                <span className="mr-1 font-bold text-destructive-text" title="Alerted">!</span>
              )}
              {hop.destination}
              <span className="ml-1.5 text-muted-foreground/80">{duration(hop.offset_seconds)}</span>
            </a>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <i className="inline-block size-2.5 rounded-[3px] bg-destructive" aria-hidden="true" />
            Alerted
          </span>
          <span className="flex items-center gap-1.5">
            <i className="inline-block size-2.5 rounded-[3px] bg-chart-4" aria-hidden="true" />
            Redteam (ground truth)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="mono font-bold text-destructive-text" aria-hidden="true">!</span>
            Redteam + alerted
          </span>
          <span className="flex items-center gap-1.5">
            <i className="inline-block size-2.5 rounded-[3px] bg-border-strong" aria-hidden="true" />
            Benign, not alerted
          </span>
        </div>
        <div className="mt-2">
          <Provenance>{context.fanout.note}</Provenance>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 2xl:grid-cols-2">
        <Card title="TreeSHAP explanation" subtitle={explanation.method}>
          <ShapBars contributions={explanation.contributions} bias={explanation.bias} margin={explanation.margin} limit={12} />
          <div className="mt-3">
            <Provenance>
              Red pushes toward attack, blue toward benign. Exact Shapley values of the frozen detector; local accuracy
              error {explanation.local_accuracy_error?.toExponential(1)}. Correlated features share attribution credit.
            </Provenance>
          </div>
        </Card>

        <Card
          title="17 behavioural features"
          subtitle="Causal: computed strictly from events prior to this authentication"
          bodyClass="p-0"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <tbody>
                {detail.features.map((feature) => {
                  const phi = explanation.contributions.find((c) => c.name === feature.name)?.contribution ?? 0;
                  return (
                    <tr key={feature.name} className="table-row">
                      <td className="px-5 py-2">
                        <div className="font-medium text-foreground">{feature.name}</div>
                        <div className="text-[11px] text-muted-foreground">{FEATURE_HELP[feature.name]}</div>
                      </td>
                      <td className="mono px-2 text-right tabular-nums text-foreground">
                        {Number.isInteger(feature.value) ? feature.value : feature.value.toFixed(2)}
                      </td>
                      <td
                        className={`mono w-20 px-5 text-right tabular-nums ${
                          phi > 0.05 ? "text-destructive-text" : phi < -0.05 ? "text-primary" : "text-muted-foreground"
                        }`}
                      >
                        {phi >= 0 ? "+" : ""}
                        {phi.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Card
        title="Related activity timeline"
        subtitle={`${context.related.total_matching.toLocaleString()} events share this user or host within ±${Math.round(
          context.related.window_seconds / 60,
        )} min (showing ${context.related.returned} nearest, gated by replay clock)`}
        bodyClass="p-0"
        actions={
          <select
            aria-label="Filter related activity relation"
            className="input h-8"
            value={relationFilter}
            onChange={(e) => setRelationFilter(e.target.value)}
          >
            <option value="all">All relations</option>
            <option value="same_user">Same user</option>
            <option value="touches_source">Touches source host</option>
            <option value="touches_destination">Touches destination host</option>
          </select>
        }
      >
        <div className="max-h-[440px] overflow-x-auto overflow-y-auto px-5 py-3">
          <ol className="relative min-w-[540px] space-y-0 border-l border-border pl-4">
            {related.map((item) => {
              const anchor = item.event_id === event.event_id;
              return (
                <li key={item.event_id} className="relative py-1">
                  <span
                    className={`absolute -left-[21px] top-2.5 size-2 rounded-full ${
                      anchor
                        ? "bg-destructive ring-4 ring-destructive/20"
                        : item.alert
                          ? "bg-destructive/75"
                          : item.ground_truth
                            ? "bg-chart-4"
                            : "bg-border-strong"
                    }`}
                  />
                  <div
                    className={`grid grid-cols-[72px_100px_1fr_140px_68px] items-center gap-2 rounded-lg px-2 py-1 text-xs ${
                      anchor ? "bg-destructive/10" : "hover:bg-[var(--overlay-light)]"
                    }`}
                  >
                    <span className={`mono ${anchor ? "font-semibold text-destructive-text" : "text-muted-foreground"}`}>
                      {anchor ? "ALERT" : duration(item.offset_seconds)}
                    </span>
                    <span className="mono text-muted-foreground">{lanlTime(item.timestamp, false)}</span>
                    <span className="mono truncate">
                      {item.source} <span className="text-muted-foreground">→</span> {item.destination}
                      {!item.success && <span className="ml-1 text-[10.5px] font-semibold text-warning-text">FAIL</span>}
                    </span>
                    <span className="truncate text-muted-foreground" title={item.user}>
                      {item.user}
                    </span>
                    <span className={`mono text-right tabular-nums ${item.alert ? "text-destructive-text" : "text-muted-foreground"}`}>
                      {item.score.toFixed(3)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </Card>

      <Card title="Ground-truth status">
        <div className="flex flex-wrap items-center gap-3">
          <GroundTruthBadge value={event.ground_truth} />
          <span className="text-sm text-muted-foreground">
            {event.ground_truth
              ? "This event matches a LANL redteam record on (timestamp, user, source, destination)."
              : "No LANL redteam record matches this event exactly."}{" "}
            {isAlert
              ? event.ground_truth
                ? "Outcome: true positive."
                : "Outcome: false positive."
              : event.ground_truth
                ? "Outcome: missed (false negative)."
                : ""}
          </span>
        </div>
        <div className="mt-2">
          <Provenance>{detail.ground_truth_note}</Provenance>
        </div>
      </Card>
    </div>
  );
}

function ScoreGauge({ score, threshold }: { score: number; threshold: number }) {
  const angle = Math.min(1, score) * 180;
  const t = Math.min(1, threshold) * 180;
  const point = (deg: number, r: number) => {
    const rad = ((180 - deg) * Math.PI) / 180;
    return [60 + r * Math.cos(rad), 60 - r * Math.sin(rad)];
  };
  const [ex, ey] = point(angle, 46);
  const [tx, ty] = point(t, 52);
  const band = severityBand(score, threshold);
  const stroke = band ? SEVERITY_STROKE[band] : "var(--primary)";
  const textTone = band ? SEVERITY_TEXT[band] : "text-primary";
  return (
    <div className="flex shrink-0 items-center gap-3">
      <svg viewBox="0 0 120 68" className="h-[68px] w-[120px]" aria-hidden="true">
        <path d="M14 60 A46 46 0 0 1 106 60" fill="none" stroke="var(--muted)" strokeWidth="9" strokeLinecap="round" />
        <path
          d={`M14 60 A46 46 0 0 1 ${ex} ${ey}`}
          fill="none"
          stroke={stroke}
          strokeWidth="9"
          strokeLinecap="round"
          className="transition-[stroke,opacity] duration-500 motion-reduce:transition-none"
        />
        <line x1={tx} y1={ty} x2={point(t, 38)[0]} y2={point(t, 38)[1]} stroke="var(--warning)" strokeWidth="2" />
      </svg>
      <div>
        <div className={`font-mono text-[22px] font-semibold tabular-nums ${textTone}`}>
          {pct(score, 2)}
        </div>
        <div className="text-xs text-muted-foreground">
          prob <span className="mono text-foreground">{score.toFixed(4)}</span> · thr{" "}
          <span className="mono text-warning-text">{threshold.toFixed(5)}</span>
        </div>
      </div>
    </div>
  );
}

function HostChip({ name, active = false }: { name: string; active?: boolean }) {
  return (
    <div
      className={`mono shrink-0 rounded-lg border px-2.5 py-1.5 text-xs ${
        active
          ? "border-destructive/40 bg-destructive/10 font-medium text-destructive-text"
          : "border-border bg-surface-background text-foreground"
      }`}
    >
      {name}
    </div>
  );
}

function Triage({ alert }: { alert: AlertRecord }) {
  const status = useStatus();
  const [value, setValue] = useState<TriageStatus>(alert.status);
  const [note, setNote] = useState(alert.note);
  const [saved, setSaved] = useState<string | null>(alert.status_updated);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    try {
      const result = await patch<{ updated_at: string }>(
        `/api/alerts/${encodeURIComponent(alert.event_id)}`,
        { status: value, note },
      );
      setSaved(result.updated_at);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3.5">
      <span className="label mr-1">Triage</span>
      <select
        aria-label="Alert triage status"
        className="input"
        value={value}
        onChange={(e) => setValue(e.target.value as TriageStatus)}
      >
        {(status?.triage_statuses ?? (Object.keys(STATUS_LABEL) as TriageStatus[])).map((s) => (
          <option key={s} value={s}>
            {STATUS_LABEL[s]}
          </option>
        ))}
      </select>
      <input
        aria-label="Analyst note"
        className="input min-w-56 flex-1"
        placeholder="Analyst note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
        {saving ? "Saving…" : "Save"}
      </button>
      {saved && <span className="text-xs text-muted-foreground">saved {new Date(saved).toLocaleTimeString()}</span>}
      {error && <ErrorNote error={error} />}
    </div>
  );
}
