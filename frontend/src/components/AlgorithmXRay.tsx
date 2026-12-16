import { useEffect, useMemo, useState } from "react";
import { api } from "../api";

interface HeapNode {
  free_str: string;
  gate_label: string;
  code: string;
}

interface Frame {
  title: string;
  op: string;
  detail: string;
  nodes: HeapNode[];
  highlight: number[];
}

interface TracebackEdge {
  from_j: number;
  to_j: number;
  action: string;
  code: string;
  prio: number;
}

interface DpRow {
  j: number;
  [k: string]: any;
}

interface DpData {
  rows: DpRow[];
  optimal_value: number;
  memo_value: number;
  tab_steps: number;
  memo_steps: number;
  brute: { value: number; steps: number } | null;
  traceback_edges: TracebackEdge[];
}

export default function AlgorithmXRay() {
  const [heap, setHeap] = useState<{ frames: Frame[]; flight_count: number } | null>(null);
  const [step, setStep] = useState(0);
  const [dp, setDp] = useState<DpData | null>(null);
  const [mode, setMode] = useState("trap");

  useEffect(() => {
    api("/api/xray/heap").then((h) => {
      setHeap(h);
      setStep(0);
    });
  }, []);

  useEffect(() => {
    api<DpData>("/api/xray/dp?mode=" + mode).then(setDp);
  }, [mode]);

  const frame = heap?.frames[step];
  const levels: HeapNode[][] = [];
  if (frame) {
    let i = 0;
    let size = 1;
    while (i < frame.nodes.length) {
      levels.push(frame.nodes.slice(i, i + size));
      i += size;
      size *= 2;
    }
  }

  // 4. seviyedeki 8 düğümün birbirine binmemesi için katman genişliğine göre dinamik SVG eni
  const maxNodesInLevel = Math.max(1, ...levels.map((l) => l.length));
  const svgW = Math.max(540, maxNodesInLevel * 86);
  const svgH = Math.max(180, levels.length * 54 + 26);

  const traceRows = useMemo(
    () => new Set((dp?.traceback_edges ?? []).map((e) => e.from_j)),
    [dp]
  );

  return (
    <div className="grid2">
      {/* Sol: Min-Heap Swim/Sink Ağacı */}
      <div>
        <h4>Min-Heap Adım Adım (Swim / Sink Hareketleri)</h4>
        <p className="muted small">
          Kök düğüm (indeks 1) her zaman en erken boşalacak kapıdır. Yeni uçuş geldiğinde kök
          boşalmışsa çıkarılıp (pop + sink) yeniden kullanılır, yoksa yeni kapı eklenir (push + swim).
        </p>
        {heap && frame && (
          <>
            <div className="row" style={{ margin: "10px 0", alignItems: "center" }}>
              <button
                className="btn secondary small"
                disabled={step === 0}
                onClick={() => setStep(step - 1)}
              >
                Geri
              </button>
              <input
                type="range"
                min={0}
                max={heap.frames.length - 1}
                value={step}
                onChange={(e) => setStep(+e.target.value)}
                style={{ flex: 1 }}
                aria-label="Min-Heap adımı"
              />
              <button
                className="btn secondary small"
                disabled={step >= heap.frames.length - 1}
                onClick={() => setStep(step + 1)}
              >
                İleri
              </button>
              <span className="small muted" style={{ fontVariantNumeric: "tabular-nums" }}>
                {step + 1} / {heap.frames.length}
              </span>
            </div>
            <div className="notice info">
              <strong>{frame.title}</strong>
              <br />
              {frame.detail}
            </div>
            <div
              className="scroll-x"
              style={{
                marginTop: 8,
                border: "1px solid var(--line-soft)",
                borderRadius: 5,
                background: "#fafbfd",
              }}
            >
              <svg width={svgW} height={svgH} style={{ display: "block", margin: "0 auto" }}>
                {levels.map((lvl, li) =>
                  lvl.map((n, ni) => {
                    const cx = ((ni + 0.5) / lvl.length) * (svgW - 24) + 12;
                    const cy = 28 + li * 52;
                    const idx = Math.pow(2, li) + ni;
                    const parentIdx = Math.floor(idx / 2);
                    const pl = li > 0 ? Math.floor(ni / 2) : 0;
                    const pcx =
                      li > 0 ? ((pl + 0.5) / levels[li - 1].length) * (svgW - 24) + 12 : 0;
                    const hl = frame.highlight.includes(idx);
                    return (
                      <g key={idx}>
                        {li > 0 && parentIdx >= 1 && (
                          <line x1={pcx} y1={cy - 52 + 16} x2={cx} y2={cy - 16} stroke="#9fb0c7" />
                        )}
                        <rect
                          x={cx - 38}
                          y={cy - 17}
                          width={76}
                          height={34}
                          rx={5}
                          fill={hl ? "#0f2b4c" : "#ffffff"}
                          stroke={hl ? "#c0392b" : "#0f2b4c"}
                          strokeWidth={hl ? 1.8 : 1.1}
                        />
                        <text
                          x={cx}
                          y={cy - 2}
                          textAnchor="middle"
                          fontSize={10.5}
                          fontWeight={700}
                          fill={hl ? "#ffffff" : "#0f2b4c"}
                        >
                          {n.gate_label} · {n.free_str}
                        </text>
                        <text
                          x={cx}
                          y={cy + 11}
                          textAnchor="middle"
                          fontSize={9.5}
                          fill={hl ? "#d9e6f5" : "#55637a"}
                        >
                          {n.code}
                        </text>
                      </g>
                    );
                  })
                )}
              </svg>
            </div>
          </>
        )}
      </div>

      {/* Sağ: DP Tablosu ve Geri İzleme Okları */}
      <div>
        <h4>DP Tablosu (M[j], p(j)) ve Geri İzleme Okları</h4>
        <p className="muted small">
          M[j] = max(w_j + M[p(j)], M[j−1]) tablosu doldurulduktan sonra j = n’den j = 0’a geri
          izleme oklarıyla optimal uçuş kümesi çıkarılır.
        </p>
        <div className="seg" style={{ margin: "10px 0" }}>
          <button className={mode === "trap" ? "on" : ""} onClick={() => setMode("trap")}>
            Greedy Tuzak Senaryosu
          </button>
          <button className={mode === "day" ? "on" : ""} onClick={() => setMode("day")}>
            Güncel Gün (Yoğun Pencere)
          </button>
        </div>

        {dp && (
          <>
            <div className="chips" style={{ marginTop: 0, marginBottom: 10 }}>
              <span className="chip">Optimal puan: {dp.optimal_value}</span>
              <span className="chip gray">Tabulation: {dp.tab_steps} adım</span>
              <span className="chip gray">Memoization: {dp.memo_steps} adım</span>
              {dp.brute && <span className="chip amber">Brute-Force: {dp.brute.steps} adım</span>}
            </div>

            {dp.traceback_edges.length > 0 && (
              <div style={{ marginBottom: 10 }}>
                <div className="small muted" style={{ marginBottom: 4 }}>
                  Find-Solution Geri İzleme Yolu (j = {dp.rows.length} → 0):
                </div>
                <div className="trace-flow">
                  {dp.traceback_edges.map((e, i) => {
                    const isPick = e.action.startsWith("SEÇ");
                    return (
                      <span
                        key={i}
                        className={"trace-step " + (isPick ? "pick-step" : "skip-step")}
                      >
                        j={e.from_j} → j={e.to_j} ({isPick ? `SEÇ ${e.code} +${e.prio}` : "ATLA"})
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="tbl-wrap" style={{ maxHeight: 300 }}>
              <table>
                <thead>
                  <tr>
                    <th>j</th>
                    <th>Uçuş</th>
                    <th>Aralık</th>
                    <th className="num">w_j</th>
                    <th className="num">p(j)</th>
                    <th className="num">M[j]</th>
                    <th>Karar</th>
                  </tr>
                </thead>
                <tbody>
                  {dp.rows.slice(0, 40).map((r) => {
                    const picked = r["Karar"] === "Seçildi";
                    const onPath = traceRows.has(r.j);
                    return (
                      <tr
                        key={r.j}
                        style={
                          picked
                            ? { background: "#e7f6ee" }
                            : onPath
                            ? { background: "#f7f9fc" }
                            : undefined
                        }
                      >
                        <td>
                          <strong>{r.j}</strong>
                        </td>
                        <td>{r["Uçuş"]}</td>
                        <td className="mono">
                          {r.start_str}–{r.end_str}
                        </td>
                        <td className="num">{r["Puan (w_j)"]}</td>
                        <td className="num">{r["p(j)"]}</td>
                        <td className="num">
                          <strong>{r["M[j]"]}</strong>
                        </td>
                        <td>
                          <span className={"badge " + (picked ? "ok" : "")}>
                            {picked ? `Seçildi (→ ${r["p(j)"]})` : "Atlandı"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}