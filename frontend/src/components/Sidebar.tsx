"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useReplay } from "@/lib/replay";

const NAV = [
  { href: "/", label: "Overview", icon: "M3 13h8V3H3zm10 8h8V11h-8zM3 21h8v-6H3zm10-18v6h8V3z" },
  { href: "/graph", label: "Network Graph", icon: "M6 6a2 2 0 1 0 0-.01M18 6a2 2 0 1 0 0-.01M12 18a2 2 0 1 0 0-.01M7.5 7l3.5 9M16.5 7l-3.5 9M8 6h8" },
  { href: "/investigation", label: "Investigation", icon: "M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm9 17-4.3-4.3" },
  { href: "/alerts", label: "Alerts", icon: "M12 3 2 20h20L12 3zm0 6v5m0 3v.01" },
  { href: "/experiments", label: "Experiments", icon: "M4 20V10m6 10V4m6 16v-8m4 8H2" },
  { href: "/pipeline", label: "Pipeline", icon: "M3 7h5v10H3zm8-3h5v16h-5zm8 5h2v6h-2M8 12h3m5 0h3" },
  { href: "/lab", label: "Demo Lab", icon: "M9 3h6M10 3v6L4 19a1 1 0 0 0 .9 1.5h14.2A1 1 0 0 0 20 19l-6-10V3" },
];

export function Sidebar({ open = false, onClose }: { open?: boolean; onClose?: () => void }) {
  const pathname = usePathname();
  const { counters } = useReplay();
  const totalAlerts = counters?.alerts ?? 0;

  useEffect(() => {
    onClose?.();
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const rail = (
    <aside
      aria-label="Primary navigation"
      className="flex h-full w-[216px] shrink-0 flex-col border-r border-soc-line bg-soc-rail"
    >
      <div className="flex h-12 items-center justify-between gap-2 border-b border-soc-line px-4">
        <div className="flex items-center gap-2.5">
          <div className="grid h-7 w-7 place-items-center rounded-md border border-soc-accent/30 bg-soc-accent/10">
            <svg viewBox="0 0 24 24" className="h-4 w-4 text-soc-accent" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="5.5" cy="12" r="2.2" />
              <circle cx="18.5" cy="6.5" r="2.2" />
              <circle cx="18.5" cy="17.5" r="2.2" />
              <path d="M7.6 11.1 16.4 7.4M7.6 12.9l8.8 3.7" />
            </svg>
          </div>
          <div className="leading-tight">
            <div className="text-[13px] font-semibold tracking-tight text-soc-text">LMD Console</div>
            <div className="font-mono text-[10.5px] text-soc-faint">LANL W2 telemetry</div>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            className="btn h-7 px-2 lg:hidden"
          >
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-3">
        {NAV.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          const isLab = item.href === "/lab";
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`group relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[12.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soc-accent/70 ${
                active ? "bg-soc-raised font-medium text-soc-text" : "text-soc-muted hover:bg-soc-panel hover:text-soc-text"
              }`}
            >
              {active && <span className="absolute inset-y-1.5 left-0 w-[2.5px] rounded-r bg-soc-accent" />}
              <svg
                viewBox="0 0 24 24"
                className={`h-4 w-4 shrink-0 ${active ? "text-soc-accent" : "text-soc-faint group-hover:text-soc-muted"}`}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={item.icon} />
              </svg>
              <span className="flex-1">{item.label}</span>
              {item.href === "/alerts" && totalAlerts > 0 && (
                <span className="mono rounded border border-soc-danger/45 bg-soc-danger/12 px-1.5 py-[1px] text-[10.5px] font-medium tabular-nums text-soc-danger">
                  {totalAlerts}
                </span>
              )}
              {isLab && (
                <span className="rounded border border-soc-warn/40 bg-soc-warn/10 px-1.5 py-[1px] text-[10px] font-medium text-soc-warn">
                  Sandbox
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="space-y-1.5 border-t border-soc-line px-4 pb-14 pt-3 text-[11px] text-soc-faint">
        <div className="flex justify-between gap-2">
          <span>Events replayed</span>
          <span className="mono tabular-nums text-soc-text">{counters ? counters.events.toLocaleString() : "—"}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Alerts raised</span>
          <span className="mono tabular-nums text-soc-text">{counters ? counters.alerts.toLocaleString() : "—"}</span>
        </div>
        <p className="pt-1 leading-snug text-soc-faint">W2 replay · XGBoost frozen after W1.</p>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block">{rail}</div>
      {open && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            className="fixed inset-0 bg-black/65"
            onClick={onClose}
          />
          <div className="relative z-10 h-full">{rail}</div>
        </div>
      )}
    </>
  );
}
