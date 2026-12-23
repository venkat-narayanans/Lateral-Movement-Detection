"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useReplay } from "@/lib/replay";
import { num } from "@/lib/format";

interface NavItem {
  href: string;
  label: string;
  icon: string;
  badge?: "alerts" | "sandbox";
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: "Workspace",
    items: [
      { href: "/", label: "Overview", icon: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" },
      { href: "/alerts", label: "Alerts", icon: "M12 3 2 20h20L12 3zm0 6v5m0 3.5v.01", badge: "alerts" },
      { href: "/investigation", label: "Investigation", icon: "M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm8.5 14.5-4-4" },
      { href: "/graph", label: "Network Graph", icon: "M6 6a2 2 0 1 0 0-.01M18 6a2 2 0 1 0 0-.01M12 18a2 2 0 1 0 0-.01M7.5 7l3.5 9M16.5 7l-3.5 9M8 6h8" },
      { href: "/twin", label: "Digital Twin", icon: "M12 2 3 7v10l9 5 9-5V7l-9-5zm0 0v10m9-5-9 5-9-5" },
    ],
  },
  {
    title: "Research & Lab",
    items: [
      { href: "/experiments", label: "Experiments", icon: "M4 20V11m6 9V5m6 15v-7m4 7H2" },
      { href: "/pipeline", label: "Pipeline", icon: "M3 7h5v10H3zm6.5-3h5v16h-5zM16 9h5v6h-5z" },
      { href: "/lab", label: "Demo Lab", icon: "M9 3h6M10 3v6L4 19a1 1 0 0 0 .9 1.5h14.2A1 1 0 0 0 20 19l-6-10V3", badge: "sandbox" },
    ],
  },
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

  const content = (
    <aside
      aria-label="Primary navigation"
      className="flex h-full w-64 shrink-0 flex-col border-r border-border bg-surface-background"
    >
      <div className="flex h-16 shrink-0 items-center justify-between px-5">
        <Link href="/" className="flex items-center gap-2.5" aria-label="LMD Analytics home">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
            <svg
              viewBox="0 0 24 24"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="5.5" cy="12" r="2.2" />
              <circle cx="18.5" cy="6.5" r="2.2" />
              <circle cx="18.5" cy="17.5" r="2.2" />
              <path d="M7.6 11.1 16.4 7.4M7.6 12.9l8.8 3.7" />
            </svg>
          </span>
          <span className="text-base font-semibold tracking-tight text-title-foreground">
            LMD Console
          </span>
        </Link>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            className="btn size-8 p-0 md:hidden"
          >
            <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        )}
      </div>

      <nav aria-label="Main" className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pb-6">
        {NAV_GROUPS.map((group, index) => (
          <section
            key={group.title}
            aria-labelledby={`nav-${group.title}`}
            className={index > 0 ? "border-t border-border pt-4" : ""}
          >
            <h2
              id={`nav-${group.title}`}
              className="px-2.5 pb-2 text-sm text-muted-foreground/80"
            >
              {group.title}
            </h2>
            <ul className="flex flex-col gap-0.5">
              {group.items.map((item) => {
                const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`flex h-8 items-center gap-2 rounded-lg border px-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                        active
                          ? "border-border bg-card font-medium text-foreground shadow-xs"
                          : "border-transparent text-muted-foreground hover:bg-[var(--overlay-light)] hover:text-foreground"
                      }`}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                        className={`size-3.5 shrink-0 ${active ? "text-primary" : "text-muted-foreground"}`}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d={item.icon} />
                      </svg>
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.badge === "alerts" && totalAlerts > 0 && (
                        <span className="shrink-0 rounded-md bg-card px-1.5 py-px text-xs tabular-nums text-foreground shadow-xs ring-1 ring-border">
                          {totalAlerts}
                        </span>
                      )}
                      {item.badge === "sandbox" && (
                        <span className="shrink-0 rounded-md bg-card px-1.5 py-px text-[11px] font-medium text-warning-text shadow-xs ring-1 ring-border">
                          Sandbox
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

        <div className="mt-auto border-t border-border pt-4 pb-8 text-xs text-muted-foreground">
          <div className="flex items-center justify-between px-2 py-0.5">
            <span>Events replayed</span>
            <span className="font-mono tabular-nums text-foreground">
              {counters ? num(counters.events) : "—"}
            </span>
          </div>
          <div className="flex items-center justify-between px-2 py-0.5">
            <span>Alerts raised</span>
            <span className="font-mono tabular-nums text-foreground">
              {counters ? num(counters.alerts) : "—"}
            </span>
          </div>
          <p className="mt-2 px-2 text-[11px] leading-snug text-muted-foreground/80">
            LANL W2 replay · XGBoost frozen after W1.
          </p>
        </div>
      </nav>
    </aside>
  );

  return (
    <>
      <div className="fixed inset-y-0 left-0 z-30 hidden md:flex">{content}</div>
      {open && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
            onClick={onClose}
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
