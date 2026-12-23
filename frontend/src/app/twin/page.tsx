"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, post, type Explanation } from "@/lib/api";
import { pct } from "@/lib/format";
import { DigitalTwinScene, type TwinHopArc, type TwinNodeView } from "@/components/DigitalTwinScene";
import { ShapBars } from "@/components/charts";
import { Badge, Card, Empty, ErrorNote, KpiCard, Meter, PageTitle, Provenance, Spinner } from "@/components/ui";

interface TwinCred {
  user: string;
  role: string;
  demo_secret: string;
  max_level: number;
  hint: string;
}

interface TwinHop {
  index: number;
  event_id: string;
  timestamp: number;
  source: string;
  destination: string;
  user: string;
  success: boolean;
  auth_reason: string;
  score: number;
  alert: boolean;
  severity: string | null;
  latency_ms: number;
  explanation: Explanation;
  vault_access: boolean;
  synthetic: boolean;
  real_lanl: boolean;
}

interface TwinState {
  synthetic: boolean;
  model_name: string;
  threshold: number;
  feature_count: number;
  clock: number;
  current_host: string | null;
  vault_unlocked: boolean;
  alerts_raised: number;
  secrets: { name: string; classification: string; preview: string }[];
  nodes: TwinNodeView[];
  topology_edges: { source: string; target: string }[];
  credentials: TwinCred[];
  hops: TwinHop[];
}

interface RealReplayEvent {
  index: number;
  event_id: string;
  timestamp: number;
  source: string;
  destination: string;
  original_source: string;
  original_destination: string;
  user: string;
  success: boolean;
  score: number;
  alert: boolean;
  severity: string | null;
  ground_truth: boolean;
  real_lanl: true;
  synthetic: false;
}

export default function TwinPage() {
  const [state, setState] = useState<TwinState | null>(null);
  const [source, setSource] = useState("C17693");
  const [target, setTarget] = useState("C5439");
  const [pickMode, setPickMode] = useState<"source" | "target">("target");
  const [user, setUser] = useState("U4448@DOM1");
  const [credential, setCredential] = useState("admin-4448");
  const [forceFail, setForceFail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestHop, setLatestHop] = useState<TwinHop | null>(null);
  const [realReplay, setRealReplay] = useState<RealReplayEvent[]>([]);
  const [modeLabel, setModeLabel] = useState<"sandbox" | "lanl">("sandbox");

  const loadState = useCallback(async () => {
    const s = await api<TwinState>("/api/twin/state");
    setState(s);
    if (s.hops.length && !latestHop) setLatestHop(s.hops[s.hops.length - 1]);
  }, [latestHop]);

  useEffect(() => {
    loadState().catch((err) => setError((err as Error).message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelectNode = useCallback(
    (id: string) => {
      if (pickMode === "source") {
        setSource(id);
        setPickMode("target");
      } else {
        setTarget(id);
      }
    },
    [pickMode],
  );

  const attemptHop = async () => {
    setBusy(true);
    setError(null);
    setModeLabel("sandbox");
    try {
      const res = await post<{ hop: TwinHop; state: TwinState }>("/api/twin/hop", {
        source,
        destination: target,
        user,
        credential,
        force_fail: forceFail,
        advance: 20,
      });
      setState(res.state);
      setLatestHop(res.hop);
      if (res.hop.success) {
        setSource(res.hop.destination);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const replayLanl = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await post<{ events: RealReplayEvent[]; state: TwinState }>("/api/twin/replay-lanl", { limit: 10 });
      setRealReplay(res.events);
      setModeLabel("lanl");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const resetTwin = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await post<TwinState>("/api/twin/reset", {});
      setState(next);
      setLatestHop(null);
      setRealReplay([]);
      setModeLabel("sandbox");
      setSource("C17693");
      setTarget("C5439");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const activeArcs: TwinHopArc[] = useMemo(() => {
    if (modeLabel === "lanl" && realReplay.length > 0) {
      return realReplay.map((ev) => ({
        id: ev.event_id,
        source: ev.source,
        destination: ev.destination,
        alert: ev.alert,
        success: ev.success,
        vault_access: ev.destination === "C4280",
        real_lanl: true,
      }));
    }
    return (state?.hops ?? []).map((h) => ({
      id: h.event_id,
      source: h.source,
      destination: h.destination,
      alert: h.alert,
      success: h.success,
      vault_access: h.vault_access,
      real_lanl: false,
    }));
  }, [modeLabel, realReplay, state?.hops]);

  const compromisedCount = useMemo(
    () => (state ? state.nodes.filter((n) => n.compromised).length : 0),
    [state],
  );

  if (error && !state) return <ErrorNote error={error} />;
  if (!state) return <Empty><Spinner /></Empty>;

  return (
    <div className="space-y-4">
      <PageTitle
        title="3D Enterprise Digital Twin"
        subtitle="Sculta-modeled organization topology — act as an attacker, pivot with credentials, and watch the live M5 v2 detector respond"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn h-8 text-xs" disabled={busy} onClick={replayLanl}>
              Replay real LANL W2 attack
            </button>
            <button type="button" className="btn btn-danger h-8 text-xs" disabled={busy} onClick={resetTwin}>
              Reset twin
            </button>
          </div>
        }
      />

      <div className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/[0.06] px-4 py-2.5 text-xs text-muted-foreground">
        <span className="mt-0.5 font-semibold text-warning-text">Authorized Local Sandbox:</span>
        <span>
          Interactive hops and vault files are synthetic simulations isolated from real LANL metrics and never touch any
          real system or credential. Every hop is scored live by the real frozen{" "}
          <strong className="text-foreground">{state.model_name}</strong> ({state.feature_count} v2 features, threshold{" "}
          <span className="mono text-foreground">{state.threshold.toFixed(4)}</span>) with exact TreeSHAP.
        </span>
      </div>

      <section aria-label="Twin status" className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Simulated hops"
          value={state.hops.length}
          delta={modeLabel === "lanl" ? `${realReplay.length} real W2` : "interactive"}
          deltaPositive
          hint={`Clock: +${Math.round(state.clock - 1000)} s`}
          tone="chart-1"
          progress={Math.min(1, state.hops.length / 20)}
        />
        <KpiCard
          label="Alerts triggered"
          value={state.alerts_raised}
          delta={`thr ≥ ${state.threshold.toFixed(3)}`}
          deltaPositive={state.alerts_raised === 0}
          hint="Live M5 XGBoost v2"
          tone="chart-2"
          progress={state.hops.length ? state.alerts_raised / state.hops.length : 0}
        />
        <KpiCard
          label="Hosts compromised"
          value={`${compromisedCount} / ${state.nodes.length}`}
          delta={state.current_host ? `at ${state.current_host}` : "pick start"}
          deltaPositive={compromisedCount === 0}
          hint="Authenticated footholds"
          tone="chart-4"
          progress={compromisedCount / state.nodes.length}
        />
        <KpiCard
          label="Sensitive Vault"
          value={state.vault_unlocked ? "BREACHED" : "SECURE"}
          delta={state.vault_unlocked ? `${state.secrets.length} files` : "C4280 locked"}
          deltaPositive={!state.vault_unlocked}
          hint="Mock crown-jewel store"
          tone={state.vault_unlocked ? "destructive" : "chart-3"}
          progress={state.vault_unlocked ? 1 : 0.15}
        />
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_23rem]">
        <Card
          title="Organization 3D Topology"
          subtitle="4-zone enterprise floor modeled with watertight Sculta (.glb) assets & LANL host IDs"
          bodyClass="p-0"
          actions={
            <div className="inline-flex rounded-[10px] border border-border bg-surface-background p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPickMode("source")}
                className={`rounded-[7px] px-2 py-1 font-medium transition-colors ${
                  pickMode === "source" ? "bg-card text-primary shadow-xs ring-1 ring-border" : "text-muted-foreground"
                }`}
              >
                Pick source
              </button>
              <button
                type="button"
                onClick={() => setPickMode("target")}
                className={`rounded-[7px] px-2 py-1 font-medium transition-colors ${
                  pickMode === "target" ? "bg-card text-warning-text shadow-xs ring-1 ring-border" : "text-muted-foreground"
                }`}
              >
                Pick target
              </button>
            </div>
          }
        >
          <div className="h-[520px] w-full">
            <DigitalTwinScene
              nodes={state.nodes}
              topologyEdges={state.topology_edges}
              activeArcs={activeArcs}
              selectedSource={source}
              selectedTarget={target}
              vaultUnlocked={state.vault_unlocked}
              onSelectNode={handleSelectNode}
            />
          </div>
        </Card>

        <div className="flex min-w-0 flex-col gap-4">
          <Card title="Red-Team Attacker Console" subtitle="Select systems, enter sandbox credentials, and pivot">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="label">Source host</span>
                  <select className="input w-full" value={source} onChange={(e) => setSource(e.target.value)}>
                    {state.nodes.map((n) => (
                      <option key={n.id} value={n.id}>{n.id}</option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="label">Target host</span>
                  <select className="input w-full" value={target} onChange={(e) => setTarget(e.target.value)}>
                    {state.nodes.map((n) => (
                      <option key={n.id} value={n.id}>{n.id}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="label">Account (LANL identity)</span>
                <select
                  className="input w-full"
                  value={user}
                  onChange={(e) => {
                    const next = e.target.value;
                    setUser(next);
                    const found = state.credentials.find((c) => c.user === next);
                    if (found) setCredential(found.demo_secret);
                  }}
                >
                  {state.credentials.map((c) => (
                    <option key={c.user} value={c.user}>
                      {c.user} ({c.role})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="label">Sandbox credential / token</span>
                <input
                  className="input mono w-full"
                  value={credential}
                  onChange={(e) => setCredential(e.target.value)}
                  placeholder="Enter demo secret…"
                />
              </label>

              <div className="flex flex-wrap gap-1">
                {state.credentials.map((c) => (
                  <button
                    key={c.user}
                    type="button"
                    onClick={() => {
                      setUser(c.user);
                      setCredential(c.demo_secret);
                    }}
                    className="rounded-md border border-border bg-surface-background px-1.5 py-0.5 text-[10.5px] text-muted-foreground hover:border-border-strong hover:text-foreground"
                    title={`${c.role}: ${c.hint} (secret: ${c.demo_secret})`}
                  >
                    {c.user.split("@")[0]} (L{c.max_level})
                  </button>
                ))}
              </div>

              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={forceFail}
                  onChange={(e) => setForceFail(e.target.checked)}
                />
                Simulate failed login (wrong password / brute force)
              </label>

              <button
                type="button"
                className="btn btn-primary w-full justify-center"
                disabled={busy}
                onClick={attemptHop}
              >
                {busy ? "Scoring hop…" : `Attempt hop: ${source} → ${target}`}
              </button>

              <ErrorNote error={error} />

              {latestHop && (
                <div className="space-y-2 rounded-xl border border-border bg-surface-background p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="mono font-medium text-foreground">
                      {latestHop.source} → {latestHop.destination}
                    </span>
                    <Badge
                      className={
                        latestHop.alert
                          ? "border-destructive/30 bg-destructive/10 text-destructive-text"
                          : "border-success/30 bg-success/10 text-success-text"
                      }
                    >
                      {latestHop.alert ? "ALERT" : "Below thr"}
                    </Badge>
                  </div>
                  <div className="text-muted-foreground">{latestHop.auth_reason}</div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Model score</span>
                    <span className="mono font-semibold text-foreground">
                      {pct(latestHop.score, 2)} ({latestHop.latency_ms} ms)
                    </span>
                  </div>
                  <Meter
                    value={Math.min(100, latestHop.score * 100)}
                    variant={latestHop.alert ? "destructive" : latestHop.score >= 0.1 ? "warning" : "primary"}
                  />
                </div>
              )}
            </div>
          </Card>

          <Card
            title="Sensitive Data Vault (C4280)"
            subtitle={state.vault_unlocked ? "Mock data exposed via lateral movement" : "Authenticate to C4280 with L4 credential"}
          >
            {state.vault_unlocked ? (
              <div className="space-y-2">
                {state.secrets.map((sec) => (
                  <div key={sec.name} className="rounded-lg border border-chart-4/30 bg-chart-4/10 p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="mono font-medium text-foreground">{sec.name}</span>
                      <Badge className="border-chart-4/30 bg-card text-chart-4">{sec.classification}</Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">{sec.preview}</p>
                  </div>
                ))}
              </div>
            ) : (
              <Empty>Vault locked. Pivot to C4280 using U7375@DOM1 (L4) to simulate gaining sensitive access.</Empty>
            )}
          </Card>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card
          title="Live TreeSHAP Explanation"
          subtitle={latestHop ? `${latestHop.event_id} (${latestHop.source} → ${latestHop.destination})` : "Execute a hop to explain the detector's decision"}
        >
          {latestHop ? (
            <ShapBars
              contributions={latestHop.explanation.contributions}
              bias={latestHop.explanation.bias}
              margin={latestHop.explanation.margin}
              limit={10}
            />
          ) : (
            <Empty>No simulated hop scored yet.</Empty>
          )}
        </Card>

        <Card
          title={modeLabel === "lanl" ? "Real LANL W2 Attack Trace (Read-Only)" : "Interactive Hop Log"}
          subtitle={
            modeLabel === "lanl"
              ? "Actual redteam positives from W2 mapped onto the 3D twin topology"
              : "Every authentication hop you executed in this sandbox"
          }
          bodyClass="p-0"
        >
          <div className="max-h-[340px] overflow-y-auto">
            {modeLabel === "lanl" && realReplay.length > 0 ? (
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-card">
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="px-3 py-2 font-medium">Real LANL Route</th>
                    <th className="px-2 py-2 font-medium">User</th>
                    <th className="px-2 py-2 text-right font-medium">Score</th>
                    <th className="px-3 py-2 font-medium">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {realReplay.map((ev) => (
                    <tr key={ev.event_id} className="table-row">
                      <td className="mono px-3 py-2 text-foreground">
                        {ev.original_source} → {ev.original_destination}
                      </td>
                      <td className="px-2 py-2 text-muted-foreground">{ev.user}</td>
                      <td className="mono px-2 py-2 text-right tabular-nums">{ev.score.toFixed(4)}</td>
                      <td className="px-3 py-2">
                        <Badge
                          className={
                            ev.alert
                              ? "border-destructive/30 bg-destructive/10 text-destructive-text"
                              : "border-border bg-muted text-muted-foreground"
                          }
                        >
                          {ev.alert ? "Detected" : "Missed"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : state.hops.length > 0 ? (
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-card">
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="px-3 py-2 font-medium">Hop</th>
                    <th className="px-2 py-2 font-medium">Route</th>
                    <th className="px-2 py-2 font-medium">Auth</th>
                    <th className="px-2 py-2 text-right font-medium">Score</th>
                    <th className="px-3 py-2 font-medium">Detector</th>
                  </tr>
                </thead>
                <tbody>
                  {[...state.hops].reverse().map((h) => (
                    <tr
                      key={h.event_id}
                      onClick={() => setLatestHop(h)}
                      className={`table-row cursor-pointer ${latestHop?.event_id === h.event_id ? "bg-primary/5" : ""}`}
                    >
                      <td className="mono px-3 py-2 text-muted-foreground">{h.event_id}</td>
                      <td className="mono px-2 py-2 text-foreground">
                        {h.source} → {h.destination}
                      </td>
                      <td className="px-2 py-2">
                        <span className={h.success ? "text-success-text" : "text-warning-text"}>
                          {h.success ? "OK" : "FAIL"}
                        </span>
                      </td>
                      <td className="mono px-2 py-2 text-right tabular-nums">{h.score.toFixed(4)}</td>
                      <td className="px-3 py-2">
                        <Badge
                          className={
                            h.alert
                              ? "border-destructive/30 bg-destructive/10 text-destructive-text"
                              : "border-success/30 bg-success/10 text-success-text"
                          }
                        >
                          {h.alert ? "ALERT" : "Benign"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty>No hops yet — select hosts and click Attempt hop, or Replay real LANL W2 attack.</Empty>
            )}
          </div>
        </Card>
      </div>

      <Provenance>
        The 3D topology uses custom watertight meshes built with Sculta (workstation, server_rack, domain_controller,
        data_vault .glb) and rendered with Three.js. Interactive attacker credentials and vault secrets are mock sandbox
        data; the real LANL W2 replay button reads verified ground-truth attack events from the exported store.
      </Provenance>
    </div>
  );
}
