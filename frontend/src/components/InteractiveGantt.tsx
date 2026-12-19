import { useMemo, useRef, useState } from "react";
import { State, fmt, gateName } from "../api";

const LABEL_W = 86;
const ROW_H = 26;
const HEAD_H = 26;

interface Props {
  state: State;
  minute: number;
  showGhost: boolean;
  onMove: (code: string, newArr: number, targetGate: number) => void;
  onSelect: (code: string) => void;
  onToggleMaintenance: (gate: number) => void;
}

export default function InteractiveGantt({
  state,
  minute,
  showGhost,
  onMove,
  onSelect,
  onToggleMaintenance,
}: Props) {
  const [zoom, setZoom] = useState(1);
  const [drag, setDrag] = useState<{
    code: string;
    sx: number;
    sy: number;
    dx: number;
    dy: number;
  } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const scale = 0.95 * zoom;
  const contact = state.config.contact_gates;
  const rows = Math.max(state.metrics.total_gates, contact);

  const horizonMin = useMemo(() => {
    const maxEnd = Math.max(
      1440,
      ...state.flights.map((f) => f.gate_free),
      ...state.ghost_diffs.map((d) => d.old_gate_free)
    );
    return Math.ceil(maxEnd / 60) * 60;
  }, [state.flights, state.ghost_diffs]);

  const width = LABEL_W + horizonMin * scale + 24;
  const height = HEAD_H + rows * ROW_H + 8;

  const fullClosed = useMemo(() => new Set(state.closed_gates), [state.closed_gates]);
  const maintWindows = state.maintenance_windows ?? [];

  const conflictCodes = useMemo(() => {
    const s = new Set<string>();
    state.conflicts.forEach((c) => {
      s.add(c.flight_a);
      s.add(c.flight_b);
    });
    return s;
  }, [state.conflicts]);

  const suspended = useMemo(
    () => new Set(state.runway.suspended.map((s) => s.code)),
    [state.runway.suspended]
  );

  const x = (min: number) => LABEL_W + min * scale;
  const rowLabel = (g: number) => gateName(g, contact);

  const onDown = (e: React.PointerEvent, code: string) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setDrag({ code, sx: e.clientX, sy: e.clientY, dx: 0, dy: 0 });
  };

  const onMoveEv = (e: React.PointerEvent) => {
    if (!drag) return;
    setDrag({ ...drag, dx: e.clientX - drag.sx, dy: e.clientY - drag.sy });
  };

  const onUp = () => {
    if (!drag) return;
    const f = state.flights.find((q) => q.code === drag.code);
    const moved = Math.abs(drag.dx) > 4 || Math.abs(drag.dy) > 4;
    const code = drag.code;
    setDrag(null);
    if (!f) return;
    if (!moved) {
      onSelect(code);
      return;
    }
    const oldGate = state.assignments[code];
    const newArr = Math.max(0, Math.min(1430, Math.round((f.arr + drag.dx / scale) / 5) * 5));
    const newGate = Math.max(0, Math.min(rows - 1, oldGate + Math.round(drag.dy / ROW_H)));
    if (newArr === f.arr && newGate === oldGate) return;
    onMove(code, newArr, newGate);
  };

  const totalHours = Math.floor(horizonMin / 60);
  const hours = Array.from({ length: totalHours + 1 }, (_, i) => i);

  return (
    <div>
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
        <span className="muted small">Uçuşları sürükleyerek taşıyın, detay için tıklayın.</span>
        <div className="seg" aria-label="Yakınlaştırma">
          {[0.6, 1, 1.6].map((z) => (
            <button key={z} className={zoom === z ? "on" : ""} onClick={() => setZoom(z)}>
              {z === 0.6 ? "Geniş" : z === 1 ? "Normal" : "Yakın"}
            </button>
          ))}
        </div>
      </div>

      <div className="gantt-shell">
        <svg
          ref={svgRef}
          width={width}
          height={height}
          onPointerMove={onMoveEv}
          onPointerUp={onUp}
          style={{ display: "block", touchAction: "none" }}
        >
          <defs>
            <pattern
              id="hatch"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="6" height="6" fill="#f1f5f9" />
              <line x1="0" y1="0" x2="0" y2="6" stroke="#cbd5e1" strokeWidth="2" />
            </pattern>
            <pattern
              id="maintPart"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="6" height="6" fill="#fce8f0" />
              <line x1="0" y1="0" x2="0" y2="6" stroke="#f48fb1" strokeWidth="2" />
            </pattern>
          </defs>

          {/* Temiz Beyaz Zemin + Hafif Satır Çizgileri */}
          {Array.from({ length: rows }, (_, g) => {
            const hasAnyMaint = maintWindows.some((w) => w.gate === g);
            return (
              <g key={g}>
                <rect
                  x={0}
                  y={HEAD_H + g * ROW_H}
                  width={width}
                  height={ROW_H}
                  fill={fullClosed.has(g) ? "url(#hatch)" : g >= contact ? "#f8fafd" : "#ffffff"}
                />
                <line
                  x1={0}
                  x2={width}
                  y1={HEAD_H + (g + 1) * ROW_H}
                  y2={HEAD_H + (g + 1) * ROW_H}
                  stroke="#e5ebf3"
                />
                <text
                  x={8}
                  y={HEAD_H + g * ROW_H + 17}
                  fontSize={12}
                  fontWeight={700}
                  fill={g >= contact ? "#475569" : "#1e293b"}
                >
                  {rowLabel(g)}
                </text>
                {g < contact && (
                  <text
                    x={LABEL_W - 8}
                    y={HEAD_H + g * ROW_H + 17}
                    fontSize={10.5}
                    textAnchor="end"
                    fill={hasAnyMaint ? "#d12465" : "#64748b"}
                    style={{ cursor: "pointer" }}
                    onClick={() => onToggleMaintenance(g)}
                  >
                    {fullClosed.has(g) ? "kapalı" : hasAnyMaint ? "saatlik" : "bakım"}
                  </text>
                )}
              </g>
            );
          })}

          {/* Dikey Saat Çizgileri */}
          {hours.map((h) => (
            <g key={h}>
              <line
                x1={x(h * 60)}
                y1={HEAD_H - 4}
                x2={x(h * 60)}
                y2={height - 4}
                stroke={h === 24 ? "#d12465" : "#e5ebf3"}
                strokeDasharray={h === 24 ? "3 2" : undefined}
              />
              {h % (zoom < 1 ? 2 : 1) === 0 && h < totalHours && (
                <text x={x(h * 60) + 3} y={16} fontSize={10.5} fill="#64748b">
                  {fmt(h * 60)}
                </text>
              )}
            </g>
          ))}

          {/* Saatlik Bakım Pencereleri */}
          {maintWindows
            .filter((w) => !(w.start <= 0 && w.end >= 1440))
            .map((w, idx) => (
              <rect
                key={`mw-${w.gate}-${w.start}-${idx}`}
                x={x(w.start)}
                y={HEAD_H + w.gate * ROW_H + 1}
                width={Math.max(4, (w.end - w.start) * scale)}
                height={ROW_H - 2}
                fill="url(#maintPart)"
                stroke="#d12465"
                strokeDasharray="3 2"
              >
                <title>
                  {gateName(w.gate, contact)} saatlik bakım: {fmt(w.start)}–{fmt(w.end)}
                </title>
              </rect>
            ))}

          {/* Aktif Müdahale Penceresi */}
          {state.active_window && (
            <rect
              x={x(state.active_window.start)}
              y={HEAD_H}
              width={(state.active_window.end - state.active_window.start) * scale}
              height={rows * ROW_H}
              fill="#d12465"
              opacity={0.07}
            />
          )}

          {/* Önceki Konumlar */}
          {showGhost &&
            state.ghost_diffs.map((d) => (
              <rect
                key={"g" + d.code}
                x={x(d.old_arr)}
                y={HEAD_H + d.old_gate * ROW_H + 3}
                width={Math.max(4, (d.old_gate_free - d.old_arr) * scale)}
                height={ROW_H - 6}
                rx={4}
                fill="none"
                stroke="#3b82f6"
                strokeDasharray="4 3"
                opacity={0.8}
              >
                <title>
                  {d.code}: önceki konum {d.old_gate_label ?? gateName(d.old_gate, contact)}{" "}
                  {fmt(d.old_arr)}
                </title>
              </rect>
            ))}

          {/* Tüm Uçuş Blokları: Tek Renk Açık Mavi (#589EF2) + Bebek Mavisi Tampon (#C2DCFA) */}
          {state.flights.map((f) => {
            const g = state.assignments[f.code];
            if (g === undefined) return null;
            const isDrag = drag && drag.code === f.code;
            const dx = isDrag ? drag.dx : 0;
            const dy = isDrag ? drag.dy : 0;
            const bx = x(f.arr) + dx;
            const by = HEAD_H + g * ROW_H + 3 + dy;
            const wOcc = Math.max(4, (f.gate_out - f.arr) * scale);
            const wBuf = Math.max(0, (f.gate_free - f.gate_out) * scale);
            const bad = conflictCodes.has(f.code);
            return (
              <g
                key={f.code}
                onPointerDown={(e) => onDown(e, f.code)}
                style={{
                  cursor: isDrag ? "grabbing" : "grab",
                  opacity: suspended.has(f.code) ? 0.35 : 1,
                }}
              >
                {wBuf > 0 && (
                  <rect
                    x={bx + wOcc - 2}
                    y={by}
                    width={wBuf + 2}
                    height={ROW_H - 6}
                    rx={4}
                    fill={bad ? "#fecdd3" : "#c2dcfa"}
                  />
                )}
                <rect
                  x={bx}
                  y={by}
                  width={wOcc}
                  height={ROW_H - 6}
                  rx={4}
                  fill={bad ? "#e11d48" : "#589ef2"}
                  stroke={f.urgent ? "#d12465" : bad ? "#be123c" : "#3b82f6"}
                  strokeWidth={f.urgent ? 2.2 : 0.6}
                />
                {wOcc > 44 && (
                  <text
                    x={bx + 6}
                    y={by + 14}
                    fontSize={10.5}
                    fontWeight={600}
                    fill="#ffffff"
                    pointerEvents="none"
                  >
                    {f.code}
                  </text>
                )}
                <title>
                  {f.code} · {f.route} · {gateName(g, contact)} · {fmt(f.arr)}–{fmt(f.gate_out)}
                  {f.urgent ? " · ACİL" : ""}
                </title>
              </g>
            );
          })}

          {/* Canlı Pembe Dikey Saat Çizgisi */}
          <line
            x1={x(minute)}
            y1={HEAD_H - 4}
            x2={x(minute)}
            y2={height - 4}
            stroke="#d12465"
            strokeWidth={2}
          />
        </svg>
      </div>

      <div className="legend">
        <span>
          <i style={{ background: "#589ef2", borderColor: "#3b82f6" }} />
          Uçuş süresi
        </span>
        <span>
          <i style={{ background: "#c2dcfa", borderColor: "#93c5fd" }} />
          Temizlik süresi
        </span>
        <span>
          <i style={{ background: "#fce8f0", borderColor: "#d12465" }} />
          Saatlik bakım
        </span>
        <span>
          <i style={{ background: "#e11d48" }} />
          Çakışma
        </span>
        <span>
          <i style={{ background: "#ffffff", borderStyle: "dashed", borderColor: "#3b82f6" }} />
          Önceki konum
        </span>
      </div>
    </div>
  );
}