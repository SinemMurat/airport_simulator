export const API_BASE =
  typeof location !== "undefined" && location.protocol === "file:"
    ? "http://127.0.0.1:8000"
    : "";

export interface Flight {
  code: string;
  airline: string;
  origin: string;
  destination: string;
  route: string;
  ac: string;
  wake: string;
  capacity: number;
  pax: number;
  op_type: "INIS" | "KALKIS";
  arr: number;
  turn: number;
  buf: number;
  gate_out: number;
  gate_free: number;
  rw_start: number;
  rw_end: number;
  delay: number;
  prio: number;
  urgent: boolean;
  status: string;
}

export interface Slot {
  code: string;
  airline: string;
  route: string;
  ac: string;
  op_type: string;
  start: number;
  end: number;
  prio: number;
  urgent: boolean;
}

export interface Conflict {
  gate: number;
  gate_label: string;
  flight_a: string;
  flight_b: string;
  overlap_min: number;
}

export interface GhostDiff {
  code: string;
  old_gate: number;
  new_gate: number;
  old_gate_label?: string;
  new_gate_label?: string;
  old_arr: number;
  old_gate_out: number;
  old_gate_free: number;
  new_arr: number;
  new_gate_out: number;
  new_gate_free: number;
  gate_changed: boolean;
  time_changed: boolean;
  reason: string;
}

export interface ShiftedTime {
  code: string;
  op_type: string;
  old_time: string;
  new_time: string;
  old_gate_window: string;
  new_gate_window: string;
  effect: string;
}

export interface MaintenanceWindow {
  gate: number;
  start: number;
  end: number;
}

export interface Runway {
  trap_mode: boolean;
  total_slots: number;
  greedy: Slot[];
  dp: Slot[];
  greedy_count: number;
  dp_count: number;
  greedy_prio: number;
  dp_prio: number;
  deviation_pct: number;
  fixed_urgent: Slot | null;
  suspended: Slot[];
  greedy_deferred: Slot[];
  dp_deferred: Slot[];
  dp_rows: Record<string, any>[];
  greedy_cnt: Record<string, number>;
  dp_cnt: Record<string, number>;
}

export interface State {
  cursor: number;
  can_undo: boolean;
  can_redo: boolean;
  history_steps: { index: number; label: string }[];
  config: {
    n: number;
    dist: string;
    seed: number;
    contact_gates: number;
    buffer_min: number;
    wide_body_first_four: boolean;
    runway_policy: "DP" | "Greedy";
  };
  closed_gates: number[];
  maintenance_windows: MaintenanceWindow[];
  summary: {
    title: string;
    detail: string;
    strategy?: string;
    gates_before: number;
    gates_after: number;
    gate_changes: number;
    time_shifts: number;
    suspended_count: number;
    remote_delta: number;
  };
  metrics: {
    flight_count: number;
    used_gates: number;
    total_gates: number;
    depth: number;
    bridge_flights: number;
    remote_flights: number;
    conflict_count: number;
  };
  peak: { minute: number; time_str: string; depth: number; codes: string[] };
  active_window: { type: string; start: number; end: number; code?: string } | null;
  flights: Flight[];
  assignments: Record<string, number>;
  conflicts: Conflict[];
  ghost_diffs: GhostDiff[];
  shifted_times: ShiftedTime[];
  runway: Runway;
}

export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  const method = body === undefined ? "GET" : "POST";
  const res = await fetch(API_BASE + path, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let msg = `İstek başarısız (${res.status})`;
    try {
      const j = await res.json();
      if (typeof j.detail === "string") msg = j.detail;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  return res.json();
}

export function fmt(totalMinutes: number): string {
  const total = Math.max(0, Math.round(totalMinutes));
  const day = Math.floor(total / 1440);
  const rem = total % 1440;
  const hh = String(Math.floor(rem / 60)).padStart(2, "0");
  const mm = String(rem % 60).padStart(2, "0");
  return day === 0 ? `${hh}:${mm}` : `G${day + 1} ${hh}:${mm}`;
}

export function gateLabel(g: number): string {
  return `G${g + 1}`;
}

export function gateName(g: number, contactGates: number): string {
  return g < contactGates ? `G${g + 1}` : `R${g + 1}`;
}

export function shownTime(f: Flight): number {
  return f.op_type === "INIS" ? f.arr : f.gate_out;
}

export function downloadText(filename: string, text: string, mime = "text/csv"): void {
  const blob = new Blob(["\uFEFF" + text], { type: `${mime};charset=utf-8` });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function toCsv(rows: Record<string, any>[]): string {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
}