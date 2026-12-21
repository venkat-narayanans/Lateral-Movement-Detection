import type { Severity, TriageStatus } from "./api";

// LANL timestamps are seconds since the start of the dataset, not wall-clock
// dates. They are shown as "day N hh:mm:ss" of the 58-day collection.
export function lanlTime(seconds: number, withDay = true): string {
  const total = Math.max(0, Math.floor(seconds));
  const day = Math.floor(total / 86400) + 1;
  const rest = total % 86400;
  const hh = String(Math.floor(rest / 3600)).padStart(2, "0");
  const mm = String(Math.floor((rest % 3600) / 60)).padStart(2, "0");
  const ss = String(rest % 60).padStart(2, "0");
  return withDay ? `D${day} ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`;
}

export function duration(seconds: number): string {
  const s = Math.round(Math.abs(seconds));
  const sign = seconds < 0 ? "-" : "+";
  if (s < 60) return `${sign}${s}s`;
  if (s < 3600) return `${sign}${Math.floor(s / 60)}m${String(s % 60).padStart(2, "0")}s`;
  return `${sign}${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m`;
}

export const num = (value: number | null | undefined, digits = 0) =>
  value === null || value === undefined || Number.isNaN(value)
    ? "—"
    : value.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });

export const pct = (value: number | null | undefined, digits = 1) =>
  value === null || value === undefined ? "—" : `${(value * 100).toFixed(digits)}%`;

export const score = (value: number | null | undefined) =>
  value === null || value === undefined
    ? "—"
    : value >= 0.001
      ? value.toFixed(4)
      : value >= 0.0001
        ? value.toFixed(5)
        : "<0.0001";

export const metric = (value: number | null | undefined, digits = 4) =>
  value === null || value === undefined ? "n/a" : value.toFixed(digits);

export const SEVERITY_STYLE: Record<Severity, string> = {
  critical: "bg-destructive/10 text-destructive-text border-destructive/25",
  high: "bg-warning/10 text-warning-text border-warning/25",
  medium: "bg-chart-2/10 text-warning-text border-chart-2/25",
  low: "bg-primary/10 text-primary border-primary/25",
};

export function severityBand(value: number, threshold: number): Severity | null {
  if (value < threshold) return null;
  if (value >= 0.9) return "critical";
  if (value >= 0.5) return "high";
  if (value >= 0.1) return "medium";
  return "low";
}

export const SEVERITY_TEXT: Record<Severity, string> = {
  critical: "text-destructive-text",
  high: "text-warning-text",
  medium: "text-warning-text",
  low: "text-primary",
};

export const SEVERITY_FILL: Record<Severity, string> = {
  critical: "bg-destructive",
  high: "bg-chart-2",
  medium: "bg-warning",
  low: "bg-primary",
};

export const SEVERITY_STROKE: Record<Severity, string> = {
  critical: "var(--destructive)",
  high: "var(--chart-2)",
  medium: "var(--warning)",
  low: "var(--primary)",
};

export const STATUS_LABEL: Record<TriageStatus, string> = {
  new: "New",
  investigating: "Investigating",
  escalated: "Escalated",
  resolved: "Resolved",
  false_positive: "False positive",
};

export const STATUS_STYLE: Record<TriageStatus, string> = {
  new: "text-primary border-primary/25 bg-primary/10",
  investigating: "text-warning-text border-warning/25 bg-warning/10",
  escalated: "text-destructive-text border-destructive/25 bg-destructive/10",
  resolved: "text-success-text border-success/25 bg-success/10",
  false_positive: "text-muted-foreground border-border bg-muted",
};

// Short analyst-facing descriptions of the 17 M3.4 features.
export const FEATURE_HELP: Record<string, string> = {
  source_equals_destination: "Local logon: source host equals destination host",
  user_destination_seen: "User has authenticated to this destination before",
  source_destination_seen: "Source host has reached this destination before",
  user_destination_count: "Prior events: this user to this destination",
  source_destination_count: "Prior events: this source to this destination",
  user_unique_destination_count: "Distinct destinations this user has reached",
  source_unique_destination_count: "Distinct destinations this source has reached (fan-out)",
  destination_unique_source_count: "Distinct sources that have reached this destination",
  user_recent_event_count: "User events in the last hour",
  user_recent_unique_destination_count: "Distinct destinations for this user in the last hour",
  time_since_user_previous_event: "Seconds since the user's previous event (-1: none)",
  time_since_user_destination_event: "Seconds since user last reached this destination (-1: never)",
  time_since_source_destination_event: "Seconds since source last reached this destination (-1: never)",
  failed_authentication: "This authentication failed",
  user_recent_failure_count: "User failures in the last hour",
  destination_recent_event_count: "Events at this destination in the last hour",
  movement_edge: "Source differs from destination (host-to-host movement)",
};
