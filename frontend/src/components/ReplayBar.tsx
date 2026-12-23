"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useReplay } from "@/lib/replay";
import { lanlTime } from "@/lib/format";
import { type ThemeMode, useTheme } from "@/lib/theme";

const PAGE_NAMES: Record<string, string> = {
  "/": "Overview",
  "/alerts": "Alerts",
  "/investigation": "Investigation",
  "/graph": "Network Graph",
  "/twin": "Digital Twin",
  "/experiments": "Experiments",
  "/pipeline": "Pipeline",
  "/lab": "Demo Lab",
};

const THEME_OPTIONS: { id: ThemeMode; label: string }[] = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "system", label: "System" },
];

export function ReplayBar({
  navOpen = false,
  onToggleNav,
}: {
  navOpen?: boolean;
  onToggleNav?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { connection, replay, control } = useReplay();
  const { mode, resolved, setMode } = useTheme();
  const [searchQuery, setSearchQuery] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const helpRef = useRef<HTMLDivElement>(null);
  const themeRef = useRef<HTMLDivElement>(null);

  const live = connection === "live";
  const connecting = connection === "connecting";

  const pageLabel =
    Object.entries(PAGE_NAMES).find(([path]) =>
      path === "/" ? pathname === "/" : pathname.startsWith(path),
    )?.[1] ?? "Console";

  const statusText = connecting
    ? "Connecting"
    : !live
      ? "Offline"
      : replay?.finished
        ? "Complete"
        : replay?.playing
          ? "Live replay"
          : "Paused";

  const statusTone = connecting
    ? "bg-muted-foreground"
    : !live
      ? "bg-destructive"
      : replay?.playing
        ? "bg-success"
        : "bg-warning";

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (helpRef.current && !helpRef.current.contains(e.target as Node)) setHelpOpen(false);
      if (themeRef.current && !themeRef.current.contains(e.target as Node)) setThemeMenuOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  return (
    <header className="sticky top-0 z-40 flex min-h-[74px] shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 sm:px-5">
      <div className="flex min-w-0 items-center gap-2">
        {onToggleNav && (
          <button
            type="button"
            onClick={onToggleNav}
            aria-label="Open sidebar"
            aria-expanded={navOpen}
            className="btn size-8 rounded-[10px] p-0 md:hidden"
          >
            <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
        )}

        <nav aria-label="Breadcrumb" className="min-w-0">
          <ol className="flex items-center gap-1.5 text-sm">
            <li className="hidden items-center gap-1.5 text-muted-foreground/80 sm:flex">
              <svg viewBox="0 0 24 24" className="size-3.5" fill="currentColor" aria-hidden="true">
                <rect x="3" y="3" width="8" height="8" rx="1.5" />
                <rect x="13" y="3" width="8" height="8" rx="1.5" />
                <rect x="3" y="13" width="8" height="8" rx="1.5" />
                <rect x="13" y="13" width="8" height="8" rx="1.5" />
              </svg>
              <Link href="/" className="transition-colors duration-150 hover:text-foreground">
                Workspace
              </Link>
              <svg
                viewBox="0 0 24 24"
                className="size-3.5 text-subtitle-foreground"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="m9 6 6 6-6 6" />
              </svg>
            </li>
            <li>
              <span aria-current="page" className="truncate font-medium text-subtitle-foreground">
                {pageLabel}
              </span>
            </li>
          </ol>
        </nav>

        <span className="hidden h-4 w-px bg-border lg:inline-block" aria-hidden="true" />

        {/* Live W2 Replay Strip */}
        <div className="flex items-center gap-1.5">
          <span className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-border bg-surface-background px-2.5 text-xs font-medium text-foreground">
            <span className={`size-2 shrink-0 rounded-full ${statusTone}`} aria-hidden="true" />
            <span className="whitespace-nowrap">{statusText}</span>
          </span>

          <button
            type="button"
            className="btn size-8 rounded-[10px] p-0"
            disabled={!replay}
            aria-label={replay?.playing ? "Pause replay" : "Play replay"}
            title={replay?.playing ? "Pause" : "Play"}
            onClick={() => control(replay?.playing ? "pause" : "play")}
          >
            {replay?.playing ? (
              <svg viewBox="0 0 24 24" className="size-3.5" fill="currentColor" aria-hidden="true">
                <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="size-3.5" fill="currentColor" aria-hidden="true">
                <path d="M7 5v14l12-7z" />
              </svg>
            )}
          </button>

          <button
            type="button"
            className="btn size-8 rounded-[10px] p-0"
            disabled={!replay}
            aria-label="Restart replay"
            title="Restart replay"
            onClick={() => control("restart")}
          >
            <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
              <path d="M4 12a8 8 0 1 0 2.3-5.7M4 4v5h5" />
            </svg>
          </button>

          <div
            className="hidden rounded-[10px] border border-border bg-surface-background p-0.5 2xl:inline-flex"
            role="group"
            aria-label="Replay speed"
          >
            {(replay?.speeds ?? [1, 5, 20, 60, 300]).map((speed) => (
              <button
                key={speed}
                type="button"
                onClick={() => control("speed", speed)}
                className={`h-6.5 rounded-[7px] px-2 text-xs font-medium tabular-nums transition-colors ${
                  replay?.speed === speed
                    ? "bg-card text-primary shadow-xs ring-1 ring-border"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {speed}×
              </button>
            ))}
          </div>

          <select
            aria-label="Replay speed"
            className="input h-8 px-2 text-xs tabular-nums 2xl:hidden"
            disabled={!replay}
            value={replay?.speed ?? 1}
            onChange={(e) => void control("speed", Number(e.target.value))}
          >
            {(replay?.speeds ?? [1, 5, 20, 60, 300]).map((speed) => (
              <option key={speed} value={speed}>
                {speed}×
              </option>
            ))}
          </select>

          <div className="hidden items-center gap-2 pl-1 xl:flex">
            <span className="font-mono text-xs tabular-nums text-foreground" title="LANL W2 replay time">
              {replay ? lanlTime(replay.position, false) : "—"}
            </span>
            <div className="relative flex h-5 w-20 items-center">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full w-full origin-left bg-primary transition-transform duration-300 ease-linear motion-reduce:transition-none"
                  style={{ transform: `scaleX(${replay?.progress ?? 0})` }}
                />
              </div>
              <input
                type="range"
                aria-label="Seek within W2 replay"
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                min={replay?.start ?? 0}
                max={replay?.end ?? 1}
                step={1}
                value={replay?.position ?? 0}
                disabled={!replay}
                onChange={(event) => void control("seek", Number(event.target.value))}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Right utilities: Search, Help, Theme Menu */}
      <div className="flex shrink-0 items-center gap-1.5">
        <form
          className="hidden w-44 sm:block xl:w-52"
          onSubmit={(e) => {
            e.preventDefault();
            const q = searchQuery.trim();
            if (!q) return;
            if (q.startsWith("lanl_")) {
              router.push(`/investigation?id=${encodeURIComponent(q)}`);
            } else {
              router.push(`/alerts?q=${encodeURIComponent(q)}`);
            }
          }}
        >
          <div className="relative">
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              className="input h-8 w-full rounded-[10px] pl-8 pr-2.5 text-sm"
              placeholder="Search host, user, id…"
              aria-label="Search alerts or event ID"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </form>

        <div className="relative" ref={helpRef}>
          <button
            type="button"
            onClick={() => setHelpOpen((v) => !v)}
            aria-expanded={helpOpen}
            className="btn h-8 rounded-[10px] px-2.5 text-sm font-normal text-subtitle-foreground"
          >
            Help
          </button>
          {helpOpen && (
            <div
              role="dialog"
              aria-label="Console provenance and help"
              className="absolute right-0 top-10 z-50 w-80 rounded-xl border border-border bg-popover p-4 text-xs leading-relaxed text-popover-foreground shadow-[var(--popover-shadow)]"
            >
              <div className="font-semibold text-title-foreground">LMD Research Console</div>
              <p className="mt-1.5 text-muted-foreground">
                Replays real historical LANL W2 authentication events (2,174,232 events) scored by the frozen M4.0
                XGBoost detector trained on W1.
              </p>
              <div className="mt-2.5 space-y-1 border-t border-border pt-2.5 text-muted-foreground">
                <div><span className="font-medium text-foreground">Search:</span> Enter host/user or <span className="font-mono">lanl_…</span> ID.</div>
                <div><span className="font-medium text-foreground">Ground truth:</span> Exact 4-field redteam match (research only).</div>
                <div><span className="font-medium text-foreground">Demo Lab:</span> Synthetic & isolated from replay metrics.</div>
              </div>
            </div>
          )}
        </div>

        <div className="relative" ref={themeRef}>
          <button
            type="button"
            onClick={() => setThemeMenuOpen((v) => !v)}
            aria-label="Appearance and theme"
            aria-expanded={themeMenuOpen}
            className="btn size-8 rounded-[10px] p-0"
            title={`Theme: ${mode} (${resolved})`}
          >
            {resolved === "dark" ? (
              <svg viewBox="0 0 24 24" className="size-4 text-foreground" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="size-4 text-foreground" fill="none" stroke="currentColor" strokeWidth="1.9">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" />
              </svg>
            )}
          </button>
          {themeMenuOpen && (
            <div
              role="menu"
              aria-label="Appearance"
              className="absolute right-0 top-10 z-50 w-44 rounded-xl border border-border bg-popover p-1.5 text-sm shadow-[var(--popover-shadow)]"
            >
              <div className="px-2.5 py-1.5 text-xs font-medium text-muted-foreground">Appearance</div>
              {THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={mode === opt.id}
                  onClick={() => {
                    setMode(opt.id);
                    setThemeMenuOpen(false);
                  }}
                  className={`flex h-8 w-full items-center justify-between rounded-lg px-2.5 text-left text-sm transition-colors hover:bg-[var(--overlay-light)] ${
                    mode === opt.id ? "bg-[var(--overlay-light)] font-medium text-title-foreground" : "text-foreground"
                  }`}
                >
                  <span>{opt.label}</span>
                  {mode === opt.id && (
                    <svg viewBox="0 0 24 24" className="size-3.5 text-primary" fill="none" stroke="currentColor" strokeWidth="2.4">
                      <path d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
