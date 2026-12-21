"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, patch, type AlertDetail, type AlertList, type AlertRecord, type Severity, type TriageStatus } from "@/lib/api";
import { useReplay } from "@/lib/replay";
import { DEFAULT_THRESHOLD, useStatus } from "@/lib/status";
import { FEATURE_HELP, SEVERITY_TEXT, STATUS_LABEL, lanlTime, num } from "@/lib/format";
import { EventTable } from "@/components/EventTable";
import {
  Card,
  Empty,
  ErrorNote,
  GroundTruthBadge,
  InvestigateLink,
  KeyValue,
  PageTitle,
  Provenance,
  SeverityBadge,
  Spinner,
} from "@/components/ui";

const SEVERITIES: Severity[] = ["critical", "high", "medium", "low"];
const PAGE = 100;

interface Filters {
  q: string;
  user: string;
  source: string;
  destination: string;
  severity: string;
  status: string;
  ground_truth: string;
  from: string;
  to: string;
}

const EMPTY: Filters = { q: "", user: "", source: "", destination: "", severity: "", status: "", ground_truth: "", from: "", to: "" };

export default function AlertsPage() {
  return (
    <Suspense fallback={<Empty><Spinner /></Empty>}>
      <AlertsContent />
    </Suspense>
  );
}

function AlertsContent() {
  const searchParams = useSearchParams();
  const initialQ = searchParams.get("q") ?? "";
  const { alertVersion, replay } = useReplay();
  const status = useStatus();
  const threshold = status?.model.threshold ?? DEFAULT_THRESHOLD;
  const [filters, setFilters] = useState<Filters>({ ...EMPTY, q: initialQ });
  const [debounced, setDebounced] = useState<Filters>({ ...EMPTY, q: initialQ });
  const [page, setPage] = useState(0);
  const [data, setData] = useState<AlertList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AlertRecord | null>(null);

  useEffect(() => {
    if (initialQ) setFilters((f) => ({ ...f, q: initialQ }));
  }, [initialQ]);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(filters), 250);
    return () => clearTimeout(timer);
  }, [filters]);
  useEffect(() => setPage(0), [debounced]);

  useEffect(() => {
    const params = new URLSearchParams({ limit: String(PAGE), offset: String(page * PAGE) });
    for (const [key, value] of Object.entries(debounced)) if (value) params.set(key, value);
    api<AlertList>(`/api/alerts?${params}`)
      .then((result) => {
        setData(result);
        setError(null);
      })
      .catch((err) => setError((err as Error).message));
  }, [debounced, page, alertVersion]);

  const set = (key: keyof Filters) => (value: string) => setFilters((f) => ({ ...f, [key]: value }));
  const active = useMemo(() => Object.values(filters).some(Boolean), [filters]);

  const quickRange = (minutes: number) => {
    if (!replay) return;
    setFilters((f) => ({ ...f, from: String(Math.floor(replay.position - minutes * 60)), to: "" }));
  };

  return (
    <div className="space-y-4">
      <PageTitle
        title="Alerts"
        subtitle="Replayed events scored at or above the frozen validation threshold"
        actions={
          data && (
            <div className="text-right text-xs text-muted-foreground">
              <span className="text-lg font-semibold tabular-nums text-title-foreground">{num(data.total)}</span> matching ·{" "}
              {num(data.revealed)} raised so far
            </div>
          )
        }
      />

      <div className="panel space-y-2.5 p-3.5">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
          <input
            aria-label="Search event id, user, or host"
            className="input w-full lg:w-60"
            placeholder="Search id, user, host…"
            value={filters.q}
            onChange={(e) => set("q")(e.target.value)}
          />
          <input
            aria-label="Filter by user"
            className="input w-full lg:w-36"
            placeholder="User"
            value={filters.user}
            onChange={(e) => set("user")(e.target.value)}
          />
          <input
            aria-label="Filter by source host"
            className="input w-full lg:w-32"
            placeholder="Source host"
            value={filters.source}
            onChange={(e) => set("source")(e.target.value)}
          />
          <input
            aria-label="Filter by destination host"
            className="input w-full lg:w-32"
            placeholder="Destination"
            value={filters.destination}
            onChange={(e) => set("destination")(e.target.value)}
          />
          <select
            aria-label="Filter by triage status"
            className="input w-full lg:w-auto"
            value={filters.status}
            onChange={(e) => set("status")(e.target.value)}
          >
            <option value="">Any status</option>
            {(Object.keys(STATUS_LABEL) as TriageStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by ground truth"
            className="input w-full lg:w-auto"
            value={filters.ground_truth}
            onChange={(e) => set("ground_truth")(e.target.value)}
          >
            <option value="">Any ground truth</option>
            <option value="true">Redteam only</option>
            <option value="false">Benign only</option>
          </select>
          {active && (
            <button type="button" className="btn" onClick={() => setFilters(EMPTY)}>
              Reset filters
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2.5">
          <span className="label">Severity</span>
          {SEVERITIES.map((severity) => (
            <button
              key={severity}
              type="button"
              aria-pressed={filters.severity === severity}
              onClick={() => set("severity")(filters.severity === severity ? "" : severity)}
              className={`rounded-lg border px-2 py-0.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                filters.severity === severity
                  ? "border-primary bg-primary/10"
                  : "border-border hover:border-border-strong"
              }`}
            >
              <SeverityBadge severity={severity} />{" "}
              <span className="ml-1 tabular-nums text-muted-foreground">{data?.severity_counts[severity] ?? 0}</span>
            </button>
          ))}
          <span className="label lg:ml-3">Time range (s)</span>
          <input
            aria-label="Start timestamp in seconds"
            className="input w-24"
            placeholder="From (s)"
            value={filters.from}
            onChange={(e) => set("from")(e.target.value)}
          />
          <input
            aria-label="End timestamp in seconds"
            className="input w-24"
            placeholder="To (s)"
            value={filters.to}
            onChange={(e) => set("to")(e.target.value)}
          />
          {[5, 15, 60].map((m) => (
            <button key={m} type="button" className="btn h-7 px-2.5 text-xs" onClick={() => quickRange(m)}>
              Last {m}m
            </button>
          ))}
          {filters.from && (
            <span className="mono text-xs text-muted-foreground">from {lanlTime(Number(filters.from))}</span>
          )}
        </div>
      </div>
      <ErrorNote error={error} />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_310px]">
        <Card bodyClass="p-0" className="min-w-0">
          <div className="max-h-[calc(100vh-330px)] overflow-y-auto">
            {data ? (
              data.items.length ? (
                <EventTable
                  events={data.items}
                  threshold={threshold}
                  showStatus
                  selectedId={selected?.event_id}
                  onSelect={(event) => setSelected(event as AlertRecord)}
                />
              ) : (
                <Empty>No alerts match these filters</Empty>
              )
            ) : (
              <Empty>
                <Spinner />
              </Empty>
            )}
          </div>
          {data && data.total > PAGE && (
            <div className="flex items-center justify-between border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
              <span className="tabular-nums">
                {page * PAGE + 1}–{Math.min((page + 1) * PAGE, data.total)} of {num(data.total)}
              </span>
              <div className="flex gap-2">
                <button type="button" className="btn h-7 text-xs" disabled={page === 0} onClick={() => setPage(page - 1)}>
                  Previous
                </button>
                <button
                  type="button"
                  className="btn h-7 text-xs"
                  disabled={(page + 1) * PAGE >= data.total}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </Card>

        <div className="min-w-0 xl:sticky xl:top-24 xl:self-start">
          {selected ? (
            <AlertDrawer key={selected.event_id} alert={selected} onUpdated={(updated) => setSelected(updated)} />
          ) : (
            <Card title="Alert details">
              <Empty>Select an alert route in the table to inspect and triage it.</Empty>
            </Card>
          )}
        </div>
      </div>
      <Provenance>
        Severity is a fixed presentation band on the model score (critical ≥ 0.9, high ≥ 0.5, medium ≥ 0.1, low ≥ threshold),
        not a model output. Triage status is analyst workflow state, stored locally and never used by any model or metric.
      </Provenance>
    </div>
  );
}

function AlertDrawer({ alert, onUpdated }: { alert: AlertRecord; onUpdated: (alert: AlertRecord) => void }) {
  const [detail, setDetail] = useState<AlertDetail | null>(null);
  const [value, setValue] = useState<TriageStatus>(alert.status);
  const [note, setNote] = useState(alert.note);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<AlertDetail>(`/api/alerts/${encodeURIComponent(alert.event_id)}`)
      .then(setDetail)
      .catch((err) => setError((err as Error).message));
  }, [alert.event_id]);

  const save = async () => {
    setSaving(true);
    try {
      const result = await patch<{ status: TriageStatus; note: string; updated_at: string }>(
        `/api/alerts/${encodeURIComponent(alert.event_id)}`,
        { status: value, note },
      );
      onUpdated({ ...alert, status: result.status, note: result.note, status_updated: result.updated_at });
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const top = detail ? [...detail.features].filter((f) => f.value !== 0).slice(0, 17) : [];

  return (
    <Card
      title={
        <span className="mono text-sm">
          {alert.source} → {alert.destination}
        </span>
      }
      subtitle={alert.event_id}
      actions={<InvestigateLink eventId={alert.event_id}>Open case</InvestigateLink>}
    >
      <div className="space-y-3.5">
        <div className="flex items-center gap-2">
          <SeverityBadge severity={alert.severity} />
          <GroundTruthBadge value={alert.ground_truth} />
        </div>
        <KeyValue
          items={[
            ["Time", <span key="t" className="mono">{lanlTime(alert.timestamp)}</span>],
            ["User", alert.user],
            ["Score", <span key="s" className={`mono font-medium ${alert.severity ? SEVERITY_TEXT[alert.severity] : "text-muted-foreground"}`}>{alert.score.toFixed(4)}</span>],
            ["Authentication", alert.success ? "Success" : <span key="f" className="text-warning-text">Failed</span>],
          ]}
        />
        <div className="space-y-2 border-t border-border pt-3">
          <label className="block space-y-1">
            <span className="label block">Investigation status</span>
            <select
              className="input w-full"
              value={value}
              onChange={(e) => setValue(e.target.value as TriageStatus)}
            >
              {(Object.keys(STATUS_LABEL) as TriageStatus[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="label block">Analyst note</span>
            <textarea
              className="input h-16 w-full resize-none py-1.5"
              placeholder="Record triage findings"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <button type="button" className="btn btn-primary w-full justify-center" onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save status"}
          </button>
          {alert.status_updated && (
            <p className="text-xs text-muted-foreground">Last updated {new Date(alert.status_updated).toLocaleString()}</p>
          )}
          <ErrorNote error={error} />
        </div>
        <div className="border-t border-border pt-3">
          <div className="label mb-1.5">Non-zero behavioural features ({top.length})</div>
          {detail ? (
            <div className="max-h-[190px] space-y-1 overflow-y-auto pr-1">
              {top.map((f) => (
                <div key={f.name} className="flex justify-between gap-3 text-xs" title={FEATURE_HELP[f.name]}>
                  <span className="truncate text-muted-foreground">{f.name}</span>
                  <span className="mono text-foreground">{Number.isInteger(f.value) ? f.value : f.value.toFixed(2)}</span>
                </div>
              ))}
            </div>
          ) : (
            <Spinner />
          )}
        </div>
      </div>
    </Card>
  );
}
