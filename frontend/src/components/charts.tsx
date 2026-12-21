"use client";

import { useMemo, useState } from "react";
import type { BinaryMetrics } from "@/lib/api";
import { lanlTime, num, pct } from "@/lib/format";

// ---------------------------------------------------------------------------
// Activity: events per minute with alert and ground-truth markers.
// ---------------------------------------------------------------------------
export function ActivityChart({
  bins,
  totalBins,
  height = 160,
}: {
  bins: { t: number; events: number; alerts: number; positives: number }[];
  totalBins: number;
  height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const maxEvents = Math.max(1, ...bins.map((b) => b.events));
  const maxAlerts = Math.max(1, ...bins.map((b) => b.alerts));
  const width = 820;
  const pad = { l: 50, r: 10, t: 10, b: 24 };
  const plotW = width - pad.l - pad.r;
  const chartH = height - pad.b;
  const slot = plotW / Math.max(totalBins, 1);
  const active = hover !== null ? bins[hover] : null;

  // Build well-separated X-axis ticks (min 115px apart in viewBox units) so early timestamps never overlap.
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

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-[164px] w-full"
        onMouseLeave={() => setHover(null)}
        role="img"
        aria-label="Per-minute authentication event and alert volume chart"
      >
        <rect
          x={pad.l}
          y={pad.t}
          width={plotW}
          height={chartH - pad.t - 18}
          fill="#0b0e12"
          opacity={0.55}
        />
        {[0, 0.5, 1].map((f) => {
          const y = pad.t + (1 - f) * (chartH - pad.t - 18);
          return (
            <g key={f}>
              <line x1={pad.l} x2={width - pad.r} y1={y} y2={y} stroke="#1e242e" strokeDasharray={f > 0 ? "2 4" : undefined} />
              <text x={pad.l - 7} y={y + 4} textAnchor="end" className="fill-soc-faint font-mono text-[11px]">
                {num(Math.round(maxEvents * f))}
              </text>
            </g>
          );
        })}

        {bins.map((b, i) => {
          const barAreaH = chartH - pad.t - 18;
          const h = (b.events / maxEvents) * barAreaH;
          const x = pad.l + i * slot;
          const yBase = pad.t + barAreaH;
          return (
            <g key={i} onMouseEnter={() => setHover(i)}>
              <rect x={x} y={0} width={slot} height={chartH} fill="transparent" />
              <rect
                x={x + slot * 0.14}
                y={yBase - h}
                width={Math.max(1.2, slot * 0.72)}
                height={h}
                fill={hover === i ? "#22d3ee" : "#1b4e64"}
                className="transition-colors"
              />
              {b.alerts > 0 && (
                <rect
                  x={x + slot * 0.14}
                  y={pad.t + (1 - b.alerts / maxAlerts) * 12}
                  width={Math.max(1.2, slot * 0.72)}
                  height={Math.max(2.5, (b.alerts / maxAlerts) * 12)}
                  fill="#f43f5e"
                  opacity={0.95}
                />
              )}
              {b.positives > 0 && (
                <rect
                  x={x + slot / 2 - 2}
                  y={yBase + 4}
                  width={4}
                  height={4}
                  rx={1}
                  fill="#c084fc"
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
            y2={chartH - 16}
            stroke="#22d3ee"
            strokeWidth={1.2}
            strokeDasharray="3 3"
            opacity={0.75}
          />
        )}

        {xTicks.map((t) => (
          <text
            key={`${t.idx}-${t.label}`}
            x={pad.l + t.idx * slot}
            y={height - 5}
            textAnchor={t.anchor}
            className="fill-soc-faint font-mono text-[11px]"
          >
            {t.label}
          </text>
        ))}
      </svg>
      <div className="mt-1.5 flex flex-wrap items-center gap-4 text-[11px] text-soc-muted">
        <span className="flex items-center gap-1.5">
          <i className="h-2.5 w-2.5 rounded-[2px] bg-[#1b4e64]" aria-hidden="true" />
          Events / min
        </span>
        <span className="flex items-center gap-1.5">
          <i className="h-2.5 w-2.5 rounded-[2px] bg-soc-danger" aria-hidden="true" />
          Alerts / min
        </span>
        <span className="flex items-center gap-1.5">
          <i className="h-2.5 w-2.5 rounded-[2px] bg-soc-violet" aria-hidden="true" />
          Redteam (ground truth)
        </span>
        {active && (
          <span className="ml-auto mono text-soc-text">
            {lanlTime(active.t)} · {num(active.events)} events · {active.alerts} alerts · {active.positives} redteam
          </span>
        )}
      </div>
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
    const f = logX ? (Math.log10(x) - Math.log10(x0)) / (Math.log10(x1) - Math.log10(x0)) : (x - x0) / (x1 - x0 || 1);
    return pad.l + f * (width - pad.l - pad.r);
  };
  const ty = (y: number) => pad.t + (1 - (y - yDomain[0]) / (yDomain[1] - yDomain[0] || 1)) * (height - pad.t - pad.b);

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
            <line x1={pad.l} x2={width - pad.r} y1={ty(v)} y2={ty(v)} stroke="#1e242e" />
            <text x={pad.l - 6} y={ty(v) + 3.5} textAnchor="end" className="fill-soc-faint font-mono text-[10.5px]">
              {format(v)}
            </text>
          </g>
        ))}
        {xticks.map((v) => (
          <text key={`x${v}`} x={tx(v)} y={height - pad.b + 14} textAnchor="middle" className="fill-soc-faint font-mono text-[10.5px]">
            {logX ? (v >= 1 ? "1" : `1e${Math.round(Math.log10(v))}`) : format(v)}
          </text>
        ))}
        <text x={(width + pad.l) / 2} y={height - 3} textAnchor="middle" className="fill-soc-muted text-[11px]">
          {xLabel}
        </text>
        <text
          x={10}
          y={(height - pad.b) / 2}
          textAnchor="middle"
          transform={`rotate(-90 10 ${(height - pad.b) / 2})`}
          className="fill-soc-muted text-[11px]"
        >
          {yLabel}
        </text>
        {marker && (
          <g>
            <line x1={tx(marker.x)} x2={tx(marker.x)} y1={pad.t} y2={height - pad.b} stroke="#eab308" strokeDasharray="3 3" />
            <text x={tx(marker.x) + 4} y={pad.t + 10} className="fill-soc-warn text-[9.5px]">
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
            strokeWidth={1.8}
            strokeDasharray={s.dashed ? "4 3" : undefined}
          />
        ))}
      </svg>
      <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] text-soc-muted">
        {series.map((s) => (
          <span key={s.name} className="flex items-center gap-1.5">
            <i className="h-[2px] w-3" style={{ background: s.color }} aria-hidden="true" />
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
    { label: "TP", value: metrics.tp, hint: "Redteam, alerted", tone: "border-soc-ok/40 bg-soc-ok/10 text-soc-ok" },
    { label: "FN", value: metrics.fn, hint: "Redteam, missed", tone: "border-soc-danger/40 bg-soc-danger/10 text-soc-danger" },
    { label: "FP", value: metrics.fp, hint: "Benign, alerted", tone: "border-soc-warn/40 bg-soc-warn/10 text-soc-warn" },
    { label: "TN", value: metrics.tn, hint: "Benign, not alerted", tone: "border-soc-line bg-soc-raised text-soc-muted" },
  ];
  return (
    <div className="grid grid-cols-[auto_1fr_1fr] gap-1.5 text-[11.5px]">
      <div />
      <div className="text-center text-soc-muted">Alerted</div>
      <div className="text-center text-soc-muted">Not alerted</div>
      <div className="flex items-center pr-1 text-soc-muted">Redteam</div>
      {[cells[0], cells[1]].map((c) => (
        <Cell key={c.label} {...c} />
      ))}
      <div className="flex items-center pr-1 text-soc-muted">Benign</div>
      {[cells[2], cells[3]].map((c) => (
        <Cell key={c.label} {...c} />
      ))}
    </div>
  );
}

function Cell({ label, value, hint, tone }: { label: string; value: number; hint: string; tone: string }) {
  return (
    <div className={`rounded border px-3 py-2 ${tone}`}>
      <div className="flex items-baseline justify-between">
        <span className="text-[11px] font-semibold">{label}</span>
        <span className="text-[17px] font-semibold tabular-nums">{num(value)}</span>
      </div>
      <div className="text-[10.5px] opacity-80">{hint}</div>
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
          <div key={c.name} className="grid grid-cols-[minmax(0,220px)_52px_1fr_64px] items-center gap-2 text-[11.5px]">
            <div className="truncate text-soc-muted" title={c.name}>
              {c.name}
            </div>
            <div className="mono text-right tabular-nums text-soc-text">
              = {Number.isInteger(c.value) ? c.value : c.value.toFixed(2)}
            </div>
            <div className="relative h-3.5">
              <div className="absolute inset-y-0 left-1/2 w-px bg-soc-lineStrong" />
              <div
                className={`absolute inset-y-0.5 rounded-sm transition-opacity duration-200 motion-reduce:transition-none ${
                  positive ? "bg-soc-danger/85" : "bg-soc-accent/75"
                }`}
                style={positive ? { left: "50%", width: `${w}%` } : { right: "50%", width: `${w}%` }}
              />
            </div>
            <div className={`mono text-right tabular-nums ${positive ? "text-soc-danger" : "text-soc-accent"}`}>
              {c.contribution >= 0 ? "+" : ""}
              {c.contribution.toFixed(3)}
            </div>
          </div>
        );
      })}
      <div className="mt-2 flex flex-wrap justify-between gap-2 border-t border-soc-line pt-2 text-[11.5px] text-soc-muted">
        <span>
          bias <span className="mono text-soc-text">{bias.toFixed(3)}</span> + contributions ={" "}
          <span className="mono text-soc-text">{margin.toFixed(3)}</span> log-odds
        </span>
        <span>
          sigmoid = <span className="mono text-soc-text">{pct(1 / (1 + Math.exp(-margin)), 2)}</span>
        </span>
      </div>
    </div>
  );
}
