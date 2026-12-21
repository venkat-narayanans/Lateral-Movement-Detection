"use client";

import { useMemo, useState } from "react";
import type { BinaryMetrics } from "@/lib/api";
import { lanlTime, num, pct } from "@/lib/format";

// ---------------------------------------------------------------------------
// Activity: events per minute with alert and ground-truth markers.
// Styled after Axon "Runs over time" stacked bar chart.
// ---------------------------------------------------------------------------
export function ActivityChart({
  bins,
  totalBins,
  height = 240,
}: {
  bins: { t: number; events: number; alerts: number; positives: number }[];
  totalBins: number;
  height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const maxEvents = Math.max(1, ...bins.map((b) => b.events));
  const width = 820;
  const pad = { l: 44, r: 14, t: 12, b: 28 };
  const plotW = width - pad.l - pad.r;
  const chartH = height - pad.b;
  const barAreaH = chartH - pad.t - 10;
  const slot = plotW / Math.max(totalBins, 1);
  const active = hover !== null ? bins[hover] : null;

  const xTicks: { idx: number; label: string; anchor: "start" | "middle" | "end" }[] = [];
  if (bins.length > 0) {
    const startX = pad.l;
    xTicks.push({ idx: 0, label: lanlTime(bins[0].t, false), anchor: "start" });
    const endIdx = bins.length - 1;
    const endX = pad.l + endIdx * slot;
    if (endX - startX >= 115) {
      const midIdx = Math.floor(endIdx / 2);
      const midX = pad.l + midIdx * slot;
      if (midX - startX >= 115 && endX - midX >= 115) {
        xTicks.push({ idx: midIdx, label: lanlTime(bins[midIdx].t, false), anchor: "middle" });
      }
      xTicks.push({ idx: endIdx, label: lanlTime(bins[endIdx].t, false), anchor: "end" });
    }
  }
  const playheadX = pad.l + bins.length * slot;

  const compactCount = (val: number) =>
    val >= 1000 ? `${(val / 1000).toFixed(val >= 10000 ? 0 : 1)}k` : String(val);

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-[248px] w-full"
        onMouseLeave={() => setHover(null)}
        role="img"
        aria-label="Per-minute authentication event and alert volume chart"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const y = pad.t + (1 - f) * barAreaH;
          return (
            <g key={f}>
              <line
                x1={pad.l}
                x2={width - pad.r}
                y1={y}
                y2={y}
                stroke="var(--border)"
                strokeDasharray={f > 0 ? "3 4" : undefined}
              />
              <text
                x={pad.l - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-muted-foreground font-mono text-[11px]"
              >
                {compactCount(Math.round(maxEvents * f))}
              </text>
            </g>
          );
        })}

        {bins.map((b, i) => {
          const h = (b.events / maxEvents) * barAreaH;
          const x = pad.l + i * slot;
          const yBase = pad.t + barAreaH;
          const barW = Math.max(1.5, slot * 0.72);
          const alertH = b.alerts > 0 ? Math.min(h, Math.max(4, (b.alerts / Math.max(b.events, 1)) * h * 8 + 4)) : 0;
          const isHover = hover === i;
          return (
            <g key={i} onMouseEnter={() => setHover(i)}>
              <rect
                x={x}
                y={pad.t}
                width={slot}
                height={barAreaH}
                fill={isHover ? "var(--overlay-light)" : "transparent"}
              />
              <rect
                x={x + slot * 0.14}
                y={yBase - h}
                width={barW}
                height={h}
                rx={Math.min(3, barW / 3)}
                fill="var(--chart-1)"
                opacity={isHover ? 1 : 0.88}
                className="transition-opacity duration-150"
              />
              {alertH > 0 && (
                <rect
                  x={x + slot * 0.14}
                  y={yBase - h}
                  width={barW}
                  height={alertH}
                  rx={Math.min(3, barW / 3)}
                  fill="var(--destructive)"
                />
              )}
              {b.positives > 0 && (
                <circle
                  cx={x + slot / 2}
                  cy={yBase + 6}
                  r={2.5}
                  fill="var(--chart-4)"
                />
              )}
            </g>
          );
        })}

        {bins.length > 0 && bins.length < totalBins && (
          <line
            x1={playheadX}
            x2={playheadX}
            y1={pad.t}
            y2={pad.t + barAreaH}
            stroke="var(--primary)"
            strokeWidth={1.5}
            strokeDasharray="3 3"
          />
        )}

        {xTicks.map((t) => (
          <text
            key={`${t.idx}-${t.label}`}
            x={pad.l + t.idx * slot}
            y={height - 5}
            textAnchor={t.anchor}
            className="fill-muted-foreground font-mono text-[11px]"
          >
            {t.label}
          </text>
        ))}
      </svg>

      <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <i className="h-1 w-2.5 rounded-full bg-chart-1" aria-hidden="true" />
          Events / min
        </span>
        <span className="flex items-center gap-1.5">
          <i className="h-1 w-2.5 rounded-full bg-destructive" aria-hidden="true" />
          Alerts raised
        </span>
        <span className="flex items-center gap-1.5">
          <i className="size-2 rounded-full bg-chart-4" aria-hidden="true" />
          Redteam (ground truth)
        </span>
        {active && (
          <span className="ml-auto font-mono text-xs text-foreground">
            {lanlTime(active.t)} · {num(active.events)} events · {active.alerts} alerts · {active.positives} redteam
          </span>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Segmented Donut Chart (Axon "Time saved by team" style).
// ---------------------------------------------------------------------------
export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

export function DonutChart({
  slices,
  centerValue,
  centerLabel,
}: {
  slices: DonutSlice[];
  centerValue: string;
  centerLabel: string;
}) {
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const nonZero = slices.filter((s) => s.value > 0);
  const r = 58;
  const circumference = 2 * Math.PI * r;
  const gap = nonZero.length > 1 ? 4 : 0;

  let offset = 0;
  const arcs = nonZero.map((s) => {
    const rawLen = total > 0 ? (s.value / total) * circumference : 0;
    const len = Math.max(0, rawLen - gap);
    const arc = { ...s, len, offset };
    offset += rawLen;
    return arc;
  });

  return (
    <div className="flex flex-col">
      <div className="relative mx-auto size-40">
        <svg viewBox="0 0 160 160" className="size-full -rotate-90" role="img" aria-label={centerLabel}>
          <circle
            cx="80"
            cy="80"
            r={r}
            fill="none"
            stroke="var(--muted)"
            strokeWidth="16"
          />
          {arcs.map((a) => (
            <circle
              key={a.label}
              cx="80"
              cy="80"
              r={r}
              fill="none"
              stroke={a.color}
              strokeWidth="16"
              strokeLinecap="round"
              strokeDasharray={`${a.len} ${circumference}`}
              strokeDashoffset={-a.offset}
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-medium tracking-tight text-title-foreground tabular-nums">
            {centerValue}
          </span>
          <span className="text-sm text-muted-foreground">{centerLabel}</span>
        </div>
      </div>

      <ul className="mt-4 flex flex-col">
        {slices.map((s) => {
          const share = total > 0 ? Math.round((s.value / total) * 100) : 0;
          return (
            <li key={s.label} className="flex items-center gap-2 py-1.5 text-sm">
              <span
                aria-hidden="true"
                className="size-2.5 shrink-0 rounded-[3px]"
                style={{ background: s.color }}
              />
              <span className="flex-1 truncate text-muted-foreground">{s.label}</span>
              <span className="min-w-[4.5rem] text-right font-mono text-xs text-foreground tabular-nums">
                {num(s.value)}
              </span>
              <span className="w-10 text-right font-mono text-xs text-muted-foreground tabular-nums">
                {share}%
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Generic line chart (PR, ROC, threshold sweeps).
// ---------------------------------------------------------------------------
export interface Series {
  name: string;
  color: string;
  points: { x: number; y: number }[];
  step?: boolean;
  dashed?: boolean;
}

export function LineChart({
  series,
  xLabel,
  yLabel,
  logX = false,
  xDomain,
  yDomain = [0, 1],
  marker,
  height = 240,
  format = (v: number) => v.toFixed(2),
}: {
  series: Series[];
  xLabel: string;
  yLabel: string;
  logX?: boolean;
  xDomain?: [number, number];
  yDomain?: [number, number];
  marker?: { x: number; label: string };
  height?: number;
  format?: (v: number) => string;
}) {
  const width = 520;
  const pad = { l: 54, r: 22, t: 10, b: 30 };
  const all = series.flatMap((s) => s.points);
  const xs = all.map((p) => p.x);
  const [x0, x1] = xDomain ?? [Math.min(...xs), Math.max(...xs)];
  const tx = (x: number) => {
    const f = logX
      ? (Math.log10(x) - Math.log10(x0)) / (Math.log10(x1) - Math.log10(x0))
      : (x - x0) / (x1 - x0 || 1);
    return pad.l + f * (width - pad.l - pad.r);
  };
  const ty = (y: number) =>
    pad.t + (1 - (y - yDomain[0]) / (yDomain[1] - yDomain[0] || 1)) * (height - pad.t - pad.b);

  const path = (s: Series) =>
    s.points
      .map((p, i) => {
        const x = tx(p.x);
        const y = ty(p.y);
        if (i === 0) return `M${x},${y}`;
        if (s.step) {
          const prev = s.points[i - 1];
          return `L${x},${ty(prev.y)} L${x},${y}`;
        }
        return `L${x},${y}`;
      })
      .join(" ");

  const xticks = logX
    ? [-4, -3, -2, -1, 0].map((e) => 10 ** e).filter((v) => v >= x0 * 0.999 && v <= x1 * 1.001)
    : [0, 0.25, 0.5, 0.75, 1].map((f) => x0 + f * (x1 - x0));
  const yticks = [0, 0.25, 0.5, 0.75, 1].map((f) => yDomain[0] + f * (yDomain[1] - yDomain[0]));

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label={`${yLabel} vs ${xLabel}`}>
        {yticks.map((v) => (
          <g key={`y${v}`}>
            <line
              x1={pad.l}
              x2={width - pad.r}
              y1={ty(v)}
              y2={ty(v)}
              stroke="var(--border)"
              strokeDasharray={v > yDomain[0] ? "3 4" : undefined}
            />
            <text
              x={pad.l - 6}
              y={ty(v) + 3.5}
              textAnchor="end"
              className="fill-muted-foreground font-mono text-[10.5px]"
            >
              {format(v)}
            </text>
          </g>
        ))}
        {xticks.map((v) => (
          <text
            key={`x${v}`}
            x={tx(v)}
            y={height - pad.b + 14}
            textAnchor="middle"
            className="fill-muted-foreground font-mono text-[10.5px]"
          >
            {logX ? (v >= 1 ? "1" : `1e${Math.round(Math.log10(v))}`) : format(v)}
          </text>
        ))}
        <text x={(width + pad.l) / 2} y={height - 3} textAnchor="middle" className="fill-muted-foreground text-[11px]">
          {xLabel}
        </text>
        <text
          x={10}
          y={(height - pad.b) / 2}
          textAnchor="middle"
          transform={`rotate(-90 10 ${(height - pad.b) / 2})`}
          className="fill-muted-foreground text-[11px]"
        >
          {yLabel}
        </text>
        {marker && (
          <g>
            <line
              x1={tx(marker.x)}
              x2={tx(marker.x)}
              y1={pad.t}
              y2={height - pad.b}
              stroke="var(--warning)"
              strokeDasharray="3 3"
            />
            <text x={tx(marker.x) + 4} y={pad.t + 10} className="fill-warning-text text-[9.5px] font-medium">
              {marker.label}
            </text>
          </g>
        )}
        {series.map((s) => (
          <path
            key={s.name}
            d={path(s)}
            fill="none"
            stroke={s.color}
            strokeWidth={2}
            strokeDasharray={s.dashed ? "4 3" : undefined}
          />
        ))}
      </svg>
      <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
        {series.map((s) => (
          <span key={s.name} className="flex items-center gap-1.5">
            <i className="h-[2.5px] w-3 rounded-full" style={{ background: s.color }} aria-hidden="true" />
            {s.name}
          </span>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Confusion matrix at the frozen threshold.
// ---------------------------------------------------------------------------
export function ConfusionMatrix({ metrics }: { metrics: BinaryMetrics }) {
  const cells = [
    { label: "TP", value: metrics.tp, hint: "Redteam, alerted", tone: "border-success/25 bg-success/10 text-success-text" },
    { label: "FN", value: metrics.fn, hint: "Redteam, missed", tone: "border-destructive/25 bg-destructive/10 text-destructive-text" },
    { label: "FP", value: metrics.fp, hint: "Benign, alerted", tone: "border-warning/25 bg-warning/10 text-warning-text" },
    { label: "TN", value: metrics.tn, hint: "Benign, not alerted", tone: "border-border bg-muted text-muted-foreground" },
  ];
  return (
    <div className="grid grid-cols-[auto_1fr_1fr] gap-2 text-xs">
      <div />
      <div className="text-center font-medium text-muted-foreground">Alerted</div>
      <div className="text-center font-medium text-muted-foreground">Not alerted</div>
      <div className="flex items-center pr-1 font-medium text-muted-foreground">Redteam</div>
      {[cells[0], cells[1]].map((c) => (
        <Cell key={c.label} {...c} />
      ))}
      <div className="flex items-center pr-1 font-medium text-muted-foreground">Benign</div>
      {[cells[2], cells[3]].map((c) => (
        <Cell key={c.label} {...c} />
      ))}
    </div>
  );
}

function Cell({ label, value, hint, tone }: { label: string; value: number; hint: string; tone: string }) {
  return (
    <div className={`rounded-lg border px-3 py-2.5 ${tone}`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold">{label}</span>
        <span className="font-mono text-[17px] font-semibold tabular-nums">{num(value)}</span>
      </div>
      <div className="mt-0.5 text-[11px] opacity-85">{hint}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// TreeSHAP diverging bars (log-odds contributions).
// ---------------------------------------------------------------------------
export function ShapBars({
  contributions,
  bias,
  margin,
  limit = 17,
}: {
  contributions: { name: string; value: number; contribution: number }[];
  bias: number;
  margin: number;
  limit?: number;
}) {
  const rows = contributions.slice(0, limit);
  const max = useMemo(() => Math.max(0.01, ...rows.map((c) => Math.abs(c.contribution))), [rows]);
  return (
    <div className="space-y-1.5">
      {rows.map((c) => {
        const w = (Math.abs(c.contribution) / max) * 50;
        const positive = c.contribution >= 0;
        return (
          <div key={c.name} className="grid grid-cols-[minmax(0,220px)_52px_1fr_64px] items-center gap-2 text-xs">
            <div className="truncate text-muted-foreground" title={c.name}>
              {c.name}
            </div>
            <div className="mono text-right tabular-nums text-foreground">
              = {Number.isInteger(c.value) ? c.value : c.value.toFixed(2)}
            </div>
            <div className="relative h-3.5 rounded-full bg-muted/60">
              <div className="absolute inset-y-0 left-1/2 w-px bg-border-strong" />
              <div
                className={`absolute inset-y-0.5 rounded-full transition-opacity duration-200 motion-reduce:transition-none ${
                  positive ? "bg-destructive" : "bg-chart-1"
                }`}
                style={positive ? { left: "50%", width: `${w}%` } : { right: "50%", width: `${w}%` }}
              />
            </div>
            <div className={`mono text-right tabular-nums ${positive ? "text-destructive-text" : "text-primary"}`}>
              {c.contribution >= 0 ? "+" : ""}
              {c.contribution.toFixed(3)}
            </div>
          </div>
        );
      })}
      <div className="mt-2.5 flex flex-wrap justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground">
        <span>
          bias <span className="mono text-foreground">{bias.toFixed(3)}</span> + contributions ={" "}
          <span className="mono text-foreground">{margin.toFixed(3)}</span> log-odds
        </span>
        <span>
          sigmoid = <span className="mono text-foreground">{pct(1 / (1 + Math.exp(-margin)), 2)}</span>
        </span>
      </div>
    </div>
  );
}
