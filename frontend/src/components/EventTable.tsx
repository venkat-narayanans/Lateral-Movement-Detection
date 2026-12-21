"use client";

import Link from "next/link";
import type { AlertRecord, EventRecord } from "@/lib/api";
import { SEVERITY_TEXT, lanlTime } from "@/lib/format";
import { GroundTruthBadge, Hosts, ScoreBar, SeverityBadge, StatusBadge } from "./ui";

export function EventTable({
  events,
  threshold,
  showStatus = false,
  flashKey,
  onSelect,
  selectedId,
  dense = false,
}: {
  events: (EventRecord | AlertRecord)[];
  threshold: number;
  showStatus?: boolean;
  flashKey?: boolean;
  onSelect?: (event: EventRecord) => void;
  selectedId?: string | null;
  dense?: boolean;
}) {
  const padY = dense ? "py-1.5" : "py-2";
  return (
    <div className="w-full overflow-x-auto">
      <table className={`w-full ${showStatus ? "min-w-[490px]" : "min-w-[430px]"} text-left text-xs`}>
        <thead className="sticky top-0 z-10 bg-card">
          <tr className="border-b border-border text-xs font-medium text-muted-foreground">
            <th className="whitespace-nowrap px-2.5 py-2.5 font-medium">Time</th>
            <th className="whitespace-nowrap px-1.5 py-2.5 font-medium">User</th>
            <th className="whitespace-nowrap px-1.5 py-2.5 font-medium">Route</th>
            <th className="whitespace-nowrap px-1.5 py-2.5 font-medium">Score</th>
            <th className="whitespace-nowrap px-1.5 py-2.5 font-medium">Severity</th>
            <th className="whitespace-nowrap px-1.5 py-2.5 font-medium">Truth</th>
            {showStatus && <th className="whitespace-nowrap px-2.5 py-2.5 font-medium">Status</th>}
          </tr>
        </thead>
        <tbody>
          {events.map((event) => {
            const status = (event as AlertRecord).status;
            const selected = selectedId === event.event_id;
            return (
              <tr
                key={event.event_id}
                className={`table-row border-l-2 ${
                  selected ? "border-l-primary bg-primary/5" : "border-l-transparent"
                } ${
                  flashKey ? (event.alert ? "motion-safe:animate-flashDanger" : "motion-safe:animate-fadeIn") : ""
                }`}
              >
                <td className={`mono whitespace-nowrap px-2.5 ${padY} text-muted-foreground`} title={lanlTime(event.timestamp)}>
                  {lanlTime(event.timestamp, false)}
                </td>
                <td className={`max-w-[104px] px-1.5 ${padY} text-foreground`} title={event.user}>
                  <div className="flex items-center gap-1">
                    <span className="min-w-0 truncate">{event.user}</span>
                    {!event.success && (
                      <span className="shrink-0 text-[10px] font-semibold text-warning-text">FAIL</span>
                    )}
                  </div>
                </td>
                <td className={`whitespace-nowrap px-1.5 ${padY}`}>
                  {onSelect ? (
                    <button
                      type="button"
                      onClick={() => onSelect(event)}
                      aria-label={`Inspect ${event.source} to ${event.destination} by ${event.user}`}
                      className="rounded px-1 -mx-1 text-left transition-colors hover:text-primary hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    >
                      <Hosts source={event.source} destination={event.destination} />
                    </button>
                  ) : (
                    <Hosts source={event.source} destination={event.destination} />
                  )}
                </td>
                <td className={`whitespace-nowrap px-1.5 ${padY}`}>
                  <ScoreBar value={event.score} threshold={threshold} compact={showStatus} />
                </td>
                <td className={`whitespace-nowrap px-1.5 ${padY}`}>
                  <SeverityBadge severity={event.severity} />
                </td>
                <td className={`whitespace-nowrap px-1.5 ${padY}`}>
                  {event.ground_truth ? <GroundTruthBadge value /> : <span className="text-muted-foreground/60">—</span>}
                </td>
                {showStatus && (
                  <td className={`whitespace-nowrap px-2.5 ${padY}`}>
                    {status ? <StatusBadge status={status} /> : null}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function AlertListItem({ alert, active }: { alert: AlertRecord; active?: boolean }) {
  return (
    <Link
      href={`/investigation?id=${encodeURIComponent(alert.event_id)}`}
      data-event-id={alert.event_id}
      className={`block border-b border-l-2 border-border/80 px-4 py-3 transition-colors hover:bg-[var(--overlay-light)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40 ${
        active ? "border-l-primary bg-primary/5" : "border-l-transparent"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SeverityBadge severity={alert.severity} />
          {alert.ground_truth && <GroundTruthBadge value />}
        </div>
        <span className="mono text-muted-foreground">{lanlTime(alert.timestamp)}</span>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <Hosts source={alert.source} destination={alert.destination} />
        <span className={`mono tabular-nums ${alert.severity ? SEVERITY_TEXT[alert.severity] : "text-muted-foreground"}`}>
          {alert.score.toFixed(3)}
        </span>
      </div>
      <div className="mt-0.5 truncate text-xs text-muted-foreground">{alert.user}</div>
    </Link>
  );
}
