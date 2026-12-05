// Typed client for the dashboard backend (backend/api/server.py).

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE?.replace(/\/$/, "") ?? "http://127.0.0.1:8000";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
      cache: "no-store",
    });
  } catch {
    throw new ApiError(`Backend unreachable at ${API_BASE}`, 0);
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError((body as { error?: string }).error ?? response.statusText, response.status);
  }
  return body as T;
}

export const post = <T,>(path: string, body: unknown) =>
  api<T>(path, { method: "POST", body: JSON.stringify(body) });

export const patch = <T,>(path: string, body: unknown) =>
  api<T>(path, { method: "PATCH", body: JSON.stringify(body) });

// ---------------------------------------------------------------------------
// Shared records
// ---------------------------------------------------------------------------

export type Severity = "critical" | "high" | "medium" | "low";
export type TriageStatus = "new" | "investigating" | "escalated" | "resolved" | "false_positive";

export interface EventRecord {
  row: number;
  event_id: string;
  timestamp: number;
  user: string;
  source: string;
  destination: string;
  success: boolean;
  score: number;
  alert: boolean;
  severity: Severity | null;
  ground_truth: boolean;
}

export interface AlertRecord extends EventRecord {
  status: TriageStatus;
  note: string;
  status_updated: string | null;
}

export interface ReplayState {
  position: number;
  start: number;
  end: number;
  speed: number;
  speeds: number[];
  playing: boolean;
  finished: boolean;
  generation: number;
  progress: number;
}

export interface Counters {
  events: number;
  alerts: number;
  evaluation: {
    true_positives: number;
    false_positives: number;
    missed: number;
    positives_seen: number;
    precision: number | null;
    recall: number | null;
  };
}

export interface Tick {
  replay: ReplayState;
  reset: boolean;
  new_events: number;
  new_alerts: number;
  alerts: AlertRecord[];
  feed: EventRecord[];
  counters: Counters;
}

export interface BinaryMetrics {
  threshold: number;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  predicted_positive: number;
  precision: number;
  recall: number;
  f1: number;
  average_precision: number | null;
  roc_auc: number | null;
  support_positive: number;
  support_negative: number;
  fp_per_hour?: number | null;
}

export interface Status {
  mode: string;
  data_source: string;
  uptime_seconds: number;
  replay: ReplayState;
  model: {
    name: string;
    selection: string;
    digest: string;
    threshold: number;
    threshold_rule: string;
    train_rows: number;
    train_positives: number;
    validation_rows: number;
    validation_positives: number;
    features: number;
    integrity: { rows_checked: number; scores_identical: boolean; digest_matches: boolean };
  };
  export: {
    created_at: string;
    rows: number;
    alerts_total: number;
    users: number;
    hosts: number;
    window: Record<string, number>;
  };
  severity_bands: { name: Severity; min_score: number }[];
  severity_note: string;
  triage_statuses: TriageStatus[];
}

export interface Overview {
  position: number;
  counters: Counters;
  activity: { t: number; events: number; alerts: number; positives: number }[];
  recent_alerts: AlertRecord[];
  reference_metrics: { w1_test: BinaryMetrics; w2_full: BinaryMetrics; note: string };
}

export interface AlertList {
  total: number;
  revealed: number;
  severity_counts: Record<Severity, number>;
  items: AlertRecord[];
}

export interface FeatureValue {
  name: string;
  value: number;
}

export interface AlertDetail {
  event: AlertRecord | EventRecord;
  features: FeatureValue[];
  threshold: number;
  ground_truth_note: string;
}

export interface Explanation {
  method: string;
  bias: number;
  margin: number;
  score: number;
  local_accuracy_error?: number;
  contributions: { name: string; value: number; contribution: number }[];
}

export interface RelatedEvent extends EventRecord {
  relation: string[];
  offset_seconds: number;
}

export interface AlertContext {
  related: {
    anchor_row: number;
    window_seconds: number;
    total_matching: number;
    returned: number;
    events: RelatedEvent[];
  };
  path: { note: string; lookback_seconds: number; account: string; hops: (EventRecord & { anchor?: boolean })[] };
  fanout: {
    note: string;
    source: string;
    lookback_seconds: number;
    distinct_destinations: number;
    alerted: number;
    ground_truth: number;
    first_contacts: (EventRecord & { offset_seconds: number; anchor: boolean })[];
  };
}

export interface GraphNode {
  id: string;
  kind: "user" | "host";
  label: string;
  events?: number;
  alerts?: number;
}

export interface GraphEdge {
  id: string;
  relation: "movement" | "identity";
  source: string;
  target: string;
  events: number;
  alerts: number;
  ground_truth?: number;
  max_score?: number;
  last_seen?: number;
}

export interface GraphSlice {
  t_start: number;
  t_end: number;
  window: number;
  events: number;
  focus: string | null;
  nodes: GraphNode[];
  edges: GraphEdge[];
  totals: { active_hosts: number; active_users: number; alerts: number };
  truncated: boolean;
}

export interface NodeDetail {
  id: string;
  kind: "user" | "host";
  label: string;
  t_start: number;
  t_end: number;
  events: number;
  alerts: number;
  failures: number;
  outbound: number | null;
  inbound: number | null;
  distinct_peers: number;
  top_peers: { name: string; events: number }[];
  recent: EventRecord[];
}

export interface EdgeDetail {
  id: string;
  relation: "movement" | "identity";
  source: string;
  target: string;
  t_start: number;
  t_end: number;
  events: number;
  alerts: number;
  recent: EventRecord[];
}

export interface SweepRow {
  threshold: number;
  predicted_positive: number;
  tp: number;
  fp: number;
  precision: number;
  recall: number;
  f1: number;
  fp_per_hour: number | null;
  selected: boolean;
}

export interface SplitResult {
  title: string;
  hours: number;
  rows: number;
  positives: number;
  metrics: BinaryMetrics;
  curves: {
    pr: { recall: number; precision: number; threshold: number | null }[];
    roc: { fpr: number; tpr: number }[];
  };
  sweep: SweepRow[];
}

export interface RecordedRun {
  model: string;
  inputs: string;
  section: string;
  parameters?: number;
  threshold: number;
  pr_auc: number;
  roc_auc: number;
  precision: number;
  recall: number;
  f1: number;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  predicted_positive: number;
  reproducible: boolean;
}

export interface AblationRow {
  model: string;
  inputs: string;
  w1_pr_auc: number;
  w1_range: [number, number];
  w2_pr_auc: number;
  w2_range: [number, number];
  w2_recall: number;
  w2_fp_per_hour: number;
}

export interface Experiments {
  computed: {
    kind: "computed";
    source: string;
    model: string;
    threshold: number;
    splits: Record<"w1_validation" | "w1_test" | "w2", SplitResult>;
  };
  recorded: {
    kind: "recorded";
    note: string;
    source: string;
    input_legend: Record<string, string>;
    w1_test_single_runs: RecordedRun[];
    ablation: { section: string; seeds: number; rows: AblationRow[] };
    marginal_contributions: {
      section: string;
      rows: { contribution: string; w1: number; w2: number }[];
    };
  };
}

export interface PipelineStage {
  key: string;
  title: string;
  detail: string;
  stats: Record<string, number>;
}

export interface Pipeline {
  stages: PipelineStage[];
  lab: { events: number; alerts: number };
}

export interface LabEvent {
  index: number;
  event_id: string;
  timestamp: number;
  user: string;
  source: string;
  destination: string;
  success: boolean;
  score: number;
  alert: boolean;
  severity: Severity | null;
  features: FeatureValue[];
  stage_ms: { features: number; graph: number; score: number };
  synthetic: true;
}

export interface LabState {
  synthetic: true;
  clock: number;
  events: number;
  alerts: number;
  threshold: number;
  graph: { nodes: number; edges: number };
  recent: LabEvent[];
  alert_events: LabEvent[];
  scenarios: Record<string, string>;
  limits: { events: number; batch: number };
}

export interface LabGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  synthetic: true;
}
