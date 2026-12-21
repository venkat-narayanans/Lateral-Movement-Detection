"use client";

import { useReplay } from "@/lib/replay";
import { lanlTime } from "@/lib/format";

export function ReplayBar({
  navOpen = false,
  onToggleNav,
}: {
  navOpen?: boolean;
  onToggleNav?: () => void;
}) {
  const { connection, replay, control } = useReplay();
  const live = connection === "live";
  const connecting = connection === "connecting";

  const statusText = connecting
    ? "Connecting"
    : !live
      ? "Backend offline"
      : replay?.finished
        ? "Replay complete"
        : replay?.playing
          ? "Live replay"
          : "Replay paused";

  const statusTone = connecting
    ? "bg-soc-muted"
    : !live
      ? "bg-soc-danger"
      : replay?.playing
        ? "bg-soc-ok"
        : "bg-soc-warn";

  return (
    <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-soc-line bg-soc-rail px-3 py-1.5 sm:px-5">
      <div className="flex items-center gap-2">
        {onToggleNav && (
          <button
            type="button"
            onClick={onToggleNav}
            aria-label="Toggle navigation"
            aria-expanded={navOpen}
            className="btn h-7 px-2 lg:hidden"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
        )}
        <span className="flex items-center gap-2 text-[12px] font-medium text-soc-text">
          <span className={`h-2 w-2 shrink-0 rounded-sm ${statusTone}`} aria-hidden="true" />
          <span className="whitespace-nowrap">{statusText}</span>
        </span>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className="btn h-7 px-2"
          disabled={!replay}
          aria-label={replay?.playing ? "Pause replay" : "Play replay"}
          title={replay?.playing ? "Pause" : "Play"}
          onClick={() => control(replay?.playing ? "pause" : "play")}
        >
          {replay?.playing ? (
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true">
              <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true">
              <path d="M7 5v14l12-7z" />
            </svg>
          )}
        </button>
        <button
          type="button"
          className="btn h-7 px-2"
          disabled={!replay}
          aria-label="Restart replay"
          title="Restart replay"
          onClick={() => control("restart")}
        >
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <path d="M4 12a8 8 0 1 0 2.3-5.7M4 4v5h5" />
          </svg>
        </button>

        <div className="ml-1 hidden rounded border border-soc-line bg-soc-bg p-0.5 md:inline-flex" role="group" aria-label="Replay speed">
          {(replay?.speeds ?? [1, 5, 20, 60, 300]).map((speed) => (
            <button
              key={speed}
              type="button"
              onClick={() => control("speed", speed)}
              className={`h-6 rounded-[3px] px-2 text-[11px] font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soc-accent/70 ${
                replay?.speed === speed ? "bg-soc-raised text-soc-accent" : "text-soc-faint hover:text-soc-text"
              }`}
            >
              {speed}×
            </button>
          ))}
        </div>

        <select
          aria-label="Replay speed"
          className="input h-7 px-1.5 text-[11.5px] md:hidden"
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
      </div>

      <div className="flex min-w-[140px] flex-1 items-center gap-2.5">
        <span className="mono shrink-0 tabular-nums text-soc-text" title="LANL time: day and time since the start of the dataset">
          {replay ? lanlTime(replay.position) : "—"}
        </span>
        <div className="relative flex h-5 flex-1 items-center">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-soc-line">
            <div
              className="h-full w-full origin-left bg-soc-accent transition-transform duration-300 ease-linear motion-reduce:transition-none"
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
        <span className="mono hidden shrink-0 text-soc-faint sm:inline">
          {replay ? lanlTime(replay.end) : ""}
        </span>
      </div>

      <div className="hidden shrink-0 items-center gap-3 border-l border-soc-line pl-3 font-mono text-[11px] text-soc-faint xl:flex">
        <span>
          Window <span className="text-soc-text">LANL W2</span>
        </span>
        <span className="text-soc-lineStrong">·</span>
        <span>
          Detector <span className="text-soc-accent">XGBoost (frozen)</span>
        </span>
      </div>
    </header>
  );
}
