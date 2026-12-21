"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { Severity, TriageStatus } from "@/lib/api";
import {
  SEVERITY_FILL,
  SEVERITY_STYLE,
  SEVERITY_TEXT,
  STATUS_LABEL,
  STATUS_STYLE,
  score as fmtScore,
  severityBand,
} from "@/lib/format";

export const KPI_TICKS = 78;

const CHART_BG = {
  "chart-1": "bg-chart-1",
  "chart-2": "bg-chart-2",
  "chart-3": "bg-chart-3",
  "chart-4": "bg-chart-4",
  "chart-5": "bg-chart-5",
  destructive: "bg-destructive",
  success: "bg-success",
} as const;

export type KpiTone = keyof typeof CHART_BG;

export function KpiCard({
  label,
  value,
  delta,
  deltaPositive = true,
  hint,
  tone = "chart-1",
  progress = 0.5,
  href,
}: {
  label: ReactNode;
  value: ReactNode;
  delta?: ReactNode;
  deltaPositive?: boolean;
  hint?: ReactNode;
  tone?: KpiTone;
  /** Fraction [0, 1] of the 78-bar tick gauge to fill. */
  progress?: number;
  href?: string;
}) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const filled = Math.round(clamped * KPI_TICKS);
  const bg = CHART_BG[tone];

  return (
    <article className="relative h-[132px] overflow-hidden rounded-xl bg-card ring-1 ring-border shadow-[var(--card-shadow)]">
      {/* Left accent bar with dot */}
      <span aria-hidden="true" className={`absolute bottom-[17px] left-[17px] top-[27px] w-px ${bg}`}>
        <span className={`absolute -left-[3px] -top-[3px] size-[7px] rounded-full ${bg}`} />
      </span>

      <div className="flex flex-col gap-2.5 pl-[25px] pr-4 pt-[17px]">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-1.5">
            <h3 className="truncate text-sm font-medium text-muted-foreground">{label}</h3>
            <p className="flex items-baseline gap-2 text-sm">
              <span className="text-[15px] font-semibold tracking-tight text-title-foreground tabular-nums">
                {value}
              </span>
              {delta !== undefined && delta !== null && (
                <span
                  className={`inline-flex items-center gap-0.5 text-xs font-medium tabular-nums ${
                    deltaPositive ? "text-success-text" : "text-destructive-text"
                  }`}
                >
                  <svg viewBox="0 0 24 24" className="size-3" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                    <path d={deltaPositive ? "M7 17 17 7M9 7h8v8" : "M7 7l10 10M17 9v8H9"} />
                  </svg>
                  {delta}
                </span>
              )}
            </p>
          </div>

          {href ? (
            <Link
              href={href}
              aria-label={`Open ${String(label)}`}
              className="btn size-8 shrink-0 rounded-[7px] p-0 text-muted-foreground/70 shadow-none hover:text-foreground"
            >
              <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden="true">
                <circle cx="12" cy="5.5" r="1.5" />
                <circle cx="12" cy="12" r="1.5" />
                <circle cx="12" cy="18.5" r="1.5" />
              </svg>
            </Link>
          ) : (
            <span
              aria-hidden="true"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-[7px] border border-border bg-[var(--control-raised)] text-muted-foreground/60"
            >
              <svg viewBox="0 0 24 24" className="size-4" fill="currentColor">
                <circle cx="12" cy="5.5" r="1.5" />
                <circle cx="12" cy="12" r="1.5" />
                <circle cx="12" cy="18.5" r="1.5" />
              </svg>
            </span>
          )}
        </div>
        {hint && <p className="truncate text-sm text-muted-foreground">{hint}</p>}
      </div>

      {/* 78-bar tick meter */}
      <span aria-hidden="true" className="absolute bottom-4 left-4 right-[18px] flex h-[13px] justify-between">
        {Array.from({ length: KPI_TICKS }, (_, i) => {
          const isFilled = i < filled;
          const fade =
            isFilled && filled > 20 && i > filled * 0.72
              ? "opacity-75"
              : isFilled && filled > 12 && i > filled * 0.5
                ? "opacity-90"
                : "";
          return (
            <span
              key={i}
              className={`h-full w-0.5 rounded-[1px] shadow-[inset_0_1.5px_1.5px_rgb(255_255_255/0.25)] ${
                isFilled ? `${bg} ${fade}` : "bg-border-strong/80"
              }`}
            />
          );
        })}
      </span>
    </article>
  );
}

export function Meter({
  value,
  max = 100,
  variant = "primary",
  className = "",
}: {
  value: number;
  max?: number;
  variant?: "primary" | "success" | "warning" | "destructive";
  className?: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const fill = {
    primary: "bg-primary",
    success: "bg-success",
    warning: "bg-warning",
    destructive: "bg-destructive",
  }[variant];
  return (
    <div className={`h-1.5 w-full overflow-hidden rounded-full bg-muted ${className}`}>
      <div
        className={`h-full rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none ${fill}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export function Card({
  title,
  subtitle,
  actions,
  children,
  className = "",
  bodyClass = "px-5 pb-5",
  headerClass = "",
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClass?: string;
  headerClass?: string;
}) {
  const hasHeader = Boolean(title || subtitle || actions);
  const effectiveBody =
    bodyClass === "p-0" ? "p-0" : hasHeader ? bodyClass : "p-5";

  return (
    <section className={`panel flex min-w-0 flex-col overflow-hidden ${className}`}>
      {hasHeader && (
        <header
          className={`flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pb-4 pt-5 ${
            bodyClass === "p-0" ? "border-b border-border" : ""
          } ${headerClass}`}
        >
          <div className="flex min-w-0 flex-col gap-0.5">
            {title && (
              <h2 className="text-base font-medium tracking-tight text-title-foreground">{title}</h2>
            )}
            {subtitle && <p className="text-sm leading-snug text-muted-foreground">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={`min-h-0 flex-1 ${effectiveBody}`}>{children}</div>
    </section>
  );
}

export function StatStrip({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`panel grid grid-cols-2 divide-y divide-border sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0 ${className}`}
    >
      {children}
    </div>
  );
}

export function Stat({
  label,
  value,
  sub,
  tone = "default",
  flat = false,
}: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "default" | "danger" | "high" | "ok" | "warn" | "accent";
  flat?: boolean;
}) {
  const color = {
    default: "text-title-foreground",
    danger: "text-destructive-text",
    high: "text-warning-text",
    ok: "text-success-text",
    warn: "text-warning-text",
    accent: "text-primary",
  }[tone];
  return (
    <div className={flat ? "px-4 py-3.5" : "panel px-4 py-3.5"}>
      <div className="label">{label}</div>
      <div className={`mt-1 font-mono text-xl font-semibold leading-tight tabular-nums ${color}`}>
        {value}
      </div>
      {sub && <div className="mt-1 text-xs leading-snug text-muted-foreground">{sub}</div>}
    </div>
  );
}

export function Badge({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium capitalize ${className}`}
    >
      {children}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: Severity | null }) {
  if (!severity) return <span className="text-xs text-muted-foreground">—</span>;
  return <Badge className={SEVERITY_STYLE[severity]}>{severity}</Badge>;
}

export function StatusBadge({ status }: { status: TriageStatus }) {
  return <Badge className={STATUS_STYLE[status]}>{STATUS_LABEL[status]}</Badge>;
}

export function GroundTruthBadge({ value }: { value: boolean }) {
  return value ? (
    <Badge className="border-chart-4/25 bg-chart-4/10 text-chart-4">Redteam</Badge>
  ) : (
    <Badge className="border-border bg-muted text-muted-foreground">Benign</Badge>
  );
}

export function ScoreBar({
  value,
  threshold,
  compact = false,
}: {
  value: number;
  threshold: number;
  compact?: boolean;
}) {
  // Log scale so scores near the 0.015 threshold remain distinguishable.
  const toPos = (v: number) => Math.min(1, Math.max(0, (Math.log10(Math.max(v, 1e-5)) + 5) / 5));
  const band = severityBand(value, threshold);
  const barTone = band ? SEVERITY_FILL[band] : "bg-border-strong";
  const textTone = band ? SEVERITY_TEXT[band] : "text-muted-foreground";
  return (
    <div className="flex items-center gap-1.5">
      <div className={`relative h-1.5 ${compact ? "w-10" : "w-14"} shrink-0 overflow-hidden rounded-full bg-muted`}>
        <div
          className={`absolute inset-y-0 left-0 rounded-full ${barTone}`}
          style={{ width: `${toPos(value) * 100}%` }}
        />
        <div
          className="absolute inset-y-0 w-px bg-foreground/70"
          style={{ left: `${toPos(threshold) * 100}%` }}
        />
      </div>
      <span title={String(value)} className={`mono whitespace-nowrap tabular-nums ${textTone}`}>
        {fmtScore(value)}
      </span>
    </div>
  );
}

export function Hosts({ source, destination }: { source: string; destination: string }) {
  return (
    <span className="mono whitespace-nowrap">
      <span className="text-foreground">{source}</span>
      <span className="mx-1 text-muted-foreground" aria-hidden="true">→</span>
      <span className="text-foreground">{destination}</span>
    </span>
  );
}

export function InvestigateLink({ eventId, children }: { eventId: string; children?: ReactNode }) {
  return (
    <Link
      href={`/investigation?id=${encodeURIComponent(eventId)}`}
      className="rounded text-xs font-medium text-primary underline-offset-4 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      {children ?? "Investigate"}
    </Link>
  );
}

export function Provenance({ children }: { children: ReactNode }) {
  return <p className="text-xs leading-relaxed text-muted-foreground">{children}</p>;
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full min-h-24 items-center justify-center px-4 py-6 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

export function Spinner() {
  return (
    <div
      className="size-4 animate-spin rounded-full border-2 border-border border-t-primary motion-reduce:animate-none"
      role="status"
      aria-label="Loading"
    />
  );
}

export function ErrorNote({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <div
      role="alert"
      className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive-text"
    >
      {error}
    </div>
  );
}

export function KeyValue({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
      {items.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="min-w-0 truncate text-right text-foreground tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
  label?: string;
}) {
  return (
    <div
      className="inline-flex rounded-[10px] border border-border bg-surface-background p-0.5"
      role="group"
      aria-label={label}
    >
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          onClick={() => onChange(option.value)}
          aria-pressed={option.value === value}
          className={`h-7 rounded-[7px] px-2.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
            option.value === value
              ? "bg-card text-title-foreground shadow-xs ring-1 ring-border"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function PageTitle({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex min-w-0 flex-col gap-0.5">
        <h1 className="text-base font-medium tracking-tight text-title-foreground">{title}</h1>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}
