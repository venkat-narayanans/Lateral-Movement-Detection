"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { API_BASE, api, post, type AlertRecord, type Counters, type EventRecord, type ReplayState, type Tick } from "./api";

type Connection = "connecting" | "live" | "offline";

interface ReplayContextValue {
  connection: Connection;
  replay: ReplayState | null;
  counters: Counters | null;
  feed: EventRecord[];
  alerts: AlertRecord[];
  /** Increments whenever new alerts arrive or the replay is reset; pages refetch on change. */
  alertVersion: number;
  /** Increments on every tick; use sparingly for periodic refresh. */
  tickCount: number;
  control: (action: "play" | "pause" | "restart" | "seek" | "speed", value?: number) => Promise<void>;
}

const ReplayContext = createContext<ReplayContextValue | null>(null);

const FEED_LIMIT = 80;
const ALERT_LIMIT = 200;

export function ReplayProvider({ children }: { children: React.ReactNode }) {
  const [connection, setConnection] = useState<Connection>("connecting");
  const [replay, setReplay] = useState<ReplayState | null>(null);
  const [counters, setCounters] = useState<Counters | null>(null);
  const [feed, setFeed] = useState<EventRecord[]>([]);
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [alertVersion, setAlertVersion] = useState(0);
  const [tickCount, setTickCount] = useState(0);
  const seeded = useRef(false);

  const seedAlerts = useCallback(async () => {
    try {
      const list = await api<{ items: AlertRecord[] }>("/api/alerts?limit=50");
      setAlerts(list.items);
    } catch {
      /* the stream will retry */
    }
  }, []);

  useEffect(() => {
    const source = new EventSource(`${API_BASE}/api/stream`);
    source.addEventListener("open", () => setConnection("live"));
    source.addEventListener("error", () => setConnection("offline"));
    source.addEventListener("tick", (message) => {
      const tick = JSON.parse((message as MessageEvent).data) as Tick;
      setConnection("live");
      setReplay(tick.replay);
      setCounters(tick.counters);
      setTickCount((n) => n + 1);
      if (tick.reset || !seeded.current) {
        seeded.current = true;
        setFeed([...tick.feed].reverse());
        void seedAlerts();
        setAlertVersion((n) => n + 1);
        return;
      }
      if (tick.feed.length) {
        setFeed((previous) => [...[...tick.feed].reverse(), ...previous].slice(0, FEED_LIMIT));
      }
      if (tick.alerts.length) {
        setAlerts((previous) => [...[...tick.alerts].reverse(), ...previous].slice(0, ALERT_LIMIT));
        setAlertVersion((n) => n + 1);
      }
    });
    return () => source.close();
  }, [seedAlerts]);

  const control = useCallback(
    async (action: "play" | "pause" | "restart" | "seek" | "speed", value?: number) => {
      const state = await post<ReplayState>("/api/replay", { action, value });
      setReplay(state);
    },
    [],
  );

  return (
    <ReplayContext.Provider value={{ connection, replay, counters, feed, alerts, alertVersion, tickCount, control }}>
      {children}
    </ReplayContext.Provider>
  );
}

export function useReplay(): ReplayContextValue {
  const value = useContext(ReplayContext);
  if (!value) throw new Error("useReplay must be used inside ReplayProvider");
  return value;
}
