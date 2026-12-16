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

  // Gece yarısını (1440 dk) aşan ötelenmiş uçuşları kesmeden göstermek için dinamik ufuk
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
        <span className="muted small">
          Uçuş bloğunu sürükleyip başka saat/kapıya taşıyabilir, tıklayarak detayını görebilirsiniz.
          Köprülü kapı etiketindeki "bakım" linki tüm gün bakımı açıp kapatır.
        </span>
        <div className="seg" aria-label="Yakınlaştırma">
          {[0.6, 1, 1.6].map((z) => (
            <button key={z} className={zoom === z ? "on" : ""} onClick={() => setZoom(z)}>
              {z === 0.6 ? "Geniş" : z === 1 ? "Normal" : "Yakın"}
            </button>
          ))}
        </div>
      </div>

      <div className="scroll-x" style={{ border: "1px solid var(--line)", borderRadius: 5 }}>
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
              <rect width="6" height="6" fill="#eef1f6" />
              <line x1="0" y1="0" x2="0" y2="6" stroke="#b9c3d4" strokeWidth="2" />
            </pattern>
            <pattern
              id="maintPart"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="6" height="6" fill="#fdecea" />
              <line x1="0" y1="0" x2="0" y2="6" stroke="#e4a199" strokeWidth="2" />
            </pattern>
            <pattern
              id="buf"
              width="5"
              height="5"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="5" height="5" fill="#fef3d8" />
              <line x1="0" y1="0" x2="0" y2="5" stroke="#e0b25c" strokeWidth="2" />
            </pattern>
          </defs>

          {/* Kapı satır arka planları */}
          {Array.from({ length: rows }, (_, g) => {
            const hasAnyMaint = maintWindows.some((w) => w.gate === g);
            return (
              <g key={g}>
                <rect
                  x={0}
                  y={HEAD_H + g * ROW_H}
                  width={width}
                  height={ROW_H}
                  fill={
                    fullClosed.has(g)
                      ? "url(#hatch)"
                      : g >= contact
                      ? "#f3f5f8"
                      : g % 2
                      ? "#fafbfd"
                      : "#ffffff"
                  }
                />
                <line
                  x1={0}
                  x2={width}
                  y1={HEAD_H + (g + 1) * ROW_H}
                  y2={HEAD_H + (g + 1) * ROW_H}
                  stroke="#e6ebf2"
                />
                <text
                  x={8}
                  y={HEAD_H + g * ROW_H + 17}
                  fontSize={12}
                  fontWeight={700}
                  fill={g >= contact ? "#55637a" : "#0f2b4c"}
                >
                  {rowLabel(g)}
                </text>
                {g < contact && (
                  <text
                    x={LABEL_W - 8}
                    y={HEAD_H + g * ROW_H + 17}
                    fontSize={10.5}
                    textAnchor="end"
                    fill={hasAnyMaint ? "#c0392b" : "#7b8ba3"}
                    style={{ cursor: "pointer" }}
                    onClick={() => onToggleMaintenance(g)}
                  >
                    {fullClosed.has(g) ? "kapalı" : hasAnyMaint ? "saatlik" : "bakım"}
                  </text>
                )}
              </g>
            );
          })}

          {/* Saat ekseni */}
          {hours.map((h) => (
            <g key={h}>
              <line
                x1={x(h * 60)}
                y1={HEAD_H - 4}
                x2={x(h * 60)}
                y2={height - 4}
                stroke={h === 24 ? "#c0392b" : "#dfe5ef"}
                strokeDasharray={h === 24 ? "3 2" : undefined}
              />
              {h % (zoom < 1 ? 2 : 1) === 0 && h < totalHours && (
                <text x={x(h * 60) + 3} y={16} fontSize={10.5} fill="#55637a">
                  {fmt(h * 60)}
                </text>
              )}
            </g>
          ))}

          {/* Saatlik (kısmi) bakım pencereleri */}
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
                stroke="#c0392b"
                strokeDasharray="3 2"
              >
                <title>
                  {gateName(w.gate, contact)} saatlik bakım: {fmt(w.start)}–{fmt(w.end)}
                </title>
              </rect>
            ))}

          {/* Aktif müdahale zaman penceresi */}
          {state.active_window && (
            <rect
              x={x(state.active_window.start)}
              y={HEAD_H}
              width={(state.active_window.end - state.active_window.start) * scale}
              height={rows * ROW_H}
              fill="#c0392b"
              opacity={0.07}
            />
          )}

          {/* Hayalet (önceki) konumlar — Ghost Diff */}
          {showGhost &&
            state.ghost_diffs.map((d) => (
              <rect
                key={"g" + d.code}
                x={x(d.old_arr)}
                y={HEAD_H + d.old_gate * ROW_H + 3}
                width={Math.max(4, (d.old_gate_free - d.old_arr) * scale)}
                height={ROW_H - 6}
                rx={3}
                fill="none"
                stroke="#0f2b4c"
                strokeDasharray="4 3"
                opacity={0.7}
              >
                <title>
                  {d.code}: önceki konum {d.old_gate_label ?? gateName(d.old_gate, contact)}{" "}
                  {fmt(d.old_arr)}
                </title>
              </rect>
            ))}

          {/* Uçuş blokları */}
          {state.flights.map((f) => {
            const g = state.assignments[f.code];
            if (g === undefined) return null;
            const isDrag = drag && drag.code === f.code;
            const dx = isDrag ? drag.dx : 0;
            const dy = isDrag ? drag.dy : 0;
            const bx = x(f.arr) + dx;
            const by = HEAD_H + g * ROW_H + 3 + dy;
            const wOcc = Math.max(3, (f.gate_out - f.arr) * scale);
            const wBuf = Math.max(0, (f.gate_free - f.gate_out) * scale);
            const bad = conflictCodes.has(f.code);
            const remote = g >= contact;
            const fill = bad ? "#c0392b" : remote ? "#6c7a91" : "#1a4170";
            return (
              <g
                key={f.code}
                onPointerDown={(e) => onDown(e, f.code)}
                style={{
                  cursor: isDrag ? "grabbing" : "grab",
                  opacity: suspended.has(f.code) ? 0.35 : 1,
                }}
              >
                <rect
                  x={bx}
                  y={by}
                  width={wOcc}
                  height={ROW_H - 6}
                  rx={3}
                  fill={fill}
                  stroke={f.urgent ? "#c0392b" : "none"}
                  strokeWidth={f.urgent ? 2.5 : 0}
                />
                {wBuf > 0 && (
                  <rect
                    x={bx + wOcc}
                    y={by}
                    width={wBuf}
                    height={ROW_H - 6}
                    rx={3}
                    fill={bad ? "#e7b4ae" : "url(#buf)"}
                  />
                )}
                {wOcc > 44 && (
                  <text
                    x={bx + 5}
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

          {/* Seçili operasyon saati çizgisi */}
          <line x1={x(minute)} y1={HEAD_H - 4} x2={x(minute)} y2={height - 4} stroke="#c0392b" strokeWidth={1.5} />
        </svg>
      </div>

      <div className="legend">
        <span>
          <i style={{ background: "#1a4170" }} />
          Köprülü kapı
        </span>
        <span>
          <i style={{ background: "#6c7a91" }} />
          Açık park (R)
        </span>
        <span>
          <i style={{ background: "#fef3d8", borderColor: "#e0b25c" }} />
          Temizlik / tampon
        </span>
        <span>
          <i style={{ background: "#fdecea", borderColor: "#c0392b" }} />
          Saatlik bakım
        </span>
        <span>
          <i style={{ background: "#c0392b" }} />
          Çakışma
        </span>
        <span>
          <i style={{ background: "#ffffff", borderStyle: "dashed", borderColor: "#0f2b4c" }} />
          Önceki konum (Ghost Diff)
        </span>
      </div>
    </div>
  );
}