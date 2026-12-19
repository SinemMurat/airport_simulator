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

  const maxNodesInLevel = Math.max(1, ...levels.map((l) => l.length));
  const svgW = Math.max(540, maxNodesInLevel * 86);
  const svgH = Math.max(180, levels.length * 54 + 26);

  const traceRows = useMemo(
    () => new Set((dp?.traceback_edges ?? []).map((e) => e.from_j)),
    [dp]
  );

  return (
    <div className="grid2">
      <div>
        <h4>Min-Heap Ağacı (Kapı Ataması)</h4>
        <p className="muted small">
          En üstteki kapı en erken boşalacak kapıdır. Boşalmışsa yeniden kullanılır, değilse yeni
          kapı açılır.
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
                borderRadius: 6,
                background: "#f8fbff",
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
                          <line x1={pcx} y1={cy - 52 + 16} x2={cx} y2={cy - 16} stroke="#93c5fd" />
                        )}
                        <rect
                          x={cx - 38}
                          y={cy - 17}
                          width={76}
                          height={34}
                          rx={5}
                          fill={hl ? "#2563eb" : "#ffffff"}
                          stroke={hl ? "#1d4ed8" : "#93c5fd"}
                          strokeWidth={hl ? 1.8 : 1.2}
                        />
                        <text
                          x={cx}
                          y={cy - 2}
                          textAnchor="middle"
                          fontSize={10.5}
                          fontWeight={700}
                          fill={hl ? "#ffffff" : "#1e3a5f"}
                        >
                          {n.gate_label} · {n.free_str}
                        </text>
                        <text
                          x={cx}
                          y={cy + 11}
                          textAnchor="middle"
                          fontSize={9.5}
                          fill={hl ? "#dbeafe" : "#5b6b82"}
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

      <div>
        <h4>Dinamik Programlama Tablosu (Pist Planı)</h4>
        <p className="muted small">
          Her adımda uçuşu almak ile atlamak karşılaştırılır; ardından geriye doğru seçilen uçuşlar
          bulunur.
        </p>
        <div className="seg" style={{ margin: "10px 0" }}>
          <button className={mode === "trap" ? "on" : ""} onClick={() => setMode("trap")}>
            Örnek Kıyaslama
          </button>
          <button className={mode === "day" ? "on" : ""} onClick={() => setMode("day")}>
            Güncel Gün
          </button>
        </div>

        {dp && (
          <>
            <div className="chips" style={{ marginTop: 0, marginBottom: 10 }}>
              <span className="chip">En iyi puan: {dp.optimal_value}</span>
              <span className="chip gray">Tablo: {dp.tab_steps} adım</span>
              <span className="chip gray">Özyineleme: {dp.memo_steps} adım</span>
              {dp.brute && <span className="chip amber">Kaba kuvvet: {dp.brute.steps} adım</span>}
            </div>

            {dp.traceback_edges.length > 0 && (
              <div style={{ marginBottom: 10 }}>
                <div className="small muted" style={{ marginBottom: 4 }}>
                  Seçilen Uçuşların Geri İzleme Yolu ({dp.rows.length} → 0):
                </div>
                <div className="trace-flow">
                  {dp.traceback_edges.map((e, i) => {
                    const isPick = e.action.startsWith("SEÇ");
                    return (
                      <span
                        key={i}
                        className={"trace-step " + (isPick ? "pick-step" : "skip-step")}
                      >
                        {e.from_j} → {e.to_j} ({isPick ? `Seç: ${e.code} +${e.prio}` : "Atla"})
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
                    <th>Sıra</th>
                    <th>Uçuş</th>
                    <th>Saat</th>
                    <th className="num">Puan</th>
                    <th className="num">Önceki p(j)</th>
                    <th className="num">En İyi M[j]</th>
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
                            ? { background: "#ecfdf3" }
                            : onPath
                            ? { background: "#f8fbff" }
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