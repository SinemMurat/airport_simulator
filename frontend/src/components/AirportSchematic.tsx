import { State, gateLabel } from "../api";

interface Props {
  state: State;
  minute: number;
  onPickGate: (g: number) => void;
  onPickFlight: (code: string) => void;
}

export default function AirportSchematic({ state, minute, onPickGate, onPickFlight }: Props) {
  const contact = state.config.contact_gates;
  const total = Math.max(state.metrics.total_gates, contact);
  const remoteCount = Math.min(12, total - contact);
  const maintWindows = state.maintenance_windows ?? [];
  const suspended = new Set(state.runway.suspended.map((s) => s.code));

  const isUnderMaintenance = (g: number) =>
    state.closed_gates.includes(g) ||
    maintWindows.some((w) => w.gate === g && w.start <= minute && minute < w.end);

  const status = (g: number): { kind: "free" | "busy" | "buffer" | "closed"; code?: string } => {
    if (isUnderMaintenance(g)) return { kind: "closed" };
    for (const f of state.flights) {
      if (state.assignments[f.code] !== g) continue;
      if (f.arr <= minute && minute < f.gate_out) return { kind: "busy", code: f.code };
      if (f.gate_out <= minute && minute < f.gate_free) return { kind: "buffer", code: f.code };
    }
    return { kind: "free" };
  };

  const onRunway = state.flights.find(
    (f) => !suspended.has(f.code) && f.rw_start <= minute && minute < f.rw_end
  );

  const W = 1000;
  const runY = remoteCount > 0 ? 330 : 250;
  const H = runY + 95;
  const gx = (i: number) => 70 + i * ((W - 140) / Math.max(1, contact - 1));
  const rx = (i: number) => 120 + i * ((W - 240) / Math.max(1, remoteCount - 1));
  const colors = { free: "#ffffff", busy: "#1a4170", buffer: "#fef3d8", closed: "#e6ebf2" };

  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        style={{ background: "#f7f9fc", border: "1px solid var(--line)", borderRadius: 6 }}
      >
        <defs>
          <pattern
            id="h2"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="6" height="6" fill="#fdecea" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="#e4a199" strokeWidth="2" />
          </pattern>
        </defs>

        {/* Terminal Binası */}
        <rect x={40} y={14} width={W - 80} height={50} rx={5} fill="#e8eff8" stroke="#0f2b4c" />
        <text x={W / 2} y={44} textAnchor="middle" fontSize={14} fontWeight={700} fill="#0f2b4c">
          TERMİNAL BİNASI (AOCC KÖPRÜLÜ KAPILAR)
        </text>

        {/* Köprülü Kapılar */}
        {Array.from({ length: contact }, (_, g) => {
          const st = status(g);
          return (
            <g key={g} style={{ cursor: "pointer" }} onClick={() => onPickGate(g)}>
              <line x1={gx(g)} y1={64} x2={gx(g)} y2={102} stroke="#0f2b4c" strokeWidth={2.5} />
              <rect
                x={gx(g) - 27}
                y={102}
                width={54}
                height={52}
                rx={4}
                fill={st.kind === "closed" ? "url(#h2)" : colors[st.kind]}
                stroke={st.kind === "closed" ? "#c0392b" : "#0f2b4c"}
                strokeWidth={1.3}
              />
              <text
                x={gx(g)}
                y={122}
                textAnchor="middle"
                fontSize={12.5}
                fontWeight={700}
                fill={
                  st.kind === "busy" ? "#ffffff" : st.kind === "closed" ? "#c0392b" : "#0f2b4c"
                }
              >
                {gateLabel(g)}
              </text>
              <text
                x={gx(g)}
                y={140}
                textAnchor="middle"
                fontSize={9.5}
                fill={
                  st.kind === "busy"
                    ? "#d9e6f5"
                    : st.kind === "closed"
                    ? "#c0392b"
                    : "#9a5b08"
                }
              >
                {st.kind === "closed" ? "Bakımda" : st.code ?? ""}
              </text>
              <title>
                {gateLabel(g)}:{" "}
                {st.kind === "free" ? "Boş" : st.kind === "closed" ? "Bakımda" : st.code}
              </title>
            </g>
          );
        })}

        {/* Ana Taksi Yolu */}
        <rect x={30} y={184} width={W - 60} height={14} fill="#cfd7e3" />
        <line
          x1={34}
          y1={191}
          x2={W - 34}
          y2={191}
          stroke="#ffffff"
          strokeDasharray="14 10"
          strokeWidth={1.8}
        />
        <text x={36} y={177} fontSize={11} fill="#55637a">
          Ana Taksi Yolu (TWY-A)
        </text>

        {/* Açık Park Pozisyonları */}
        {Array.from({ length: remoteCount }, (_, i) => {
          const g = contact + i;
          const st = status(g);
          return (
            <g key={g} style={{ cursor: "pointer" }} onClick={() => onPickGate(g)}>
              <rect
                x={rx(i) - 27}
                y={228}
                width={54}
                height={46}
                rx={4}
                fill={colors[st.kind]}
                stroke="#6c7a91"
                strokeDasharray="4 3"
              />
              <text
                x={rx(i)}
                y={247}
                textAnchor="middle"
                fontSize={12}
                fontWeight={700}
                fill={st.kind === "busy" ? "#ffffff" : "#55637a"}
              >
                R{g + 1}
              </text>
              {st.code && (
                <text
                  x={rx(i)}
                  y={263}
                  textAnchor="middle"
                  fontSize={9.5}
                  fill={st.kind === "busy" ? "#d9e6f5" : "#9a5b08"}
                >
                  {st.code}
                </text>
              )}
            </g>
          );
        })}
        {total - contact > remoteCount && (
          <text x={W - 56} y={256} fontSize={12} fontWeight={600} fill="#55637a">
            +{total - contact - remoteCount}
          </text>
        )}
        {remoteCount > 0 && (
          <text x={36} y={221} fontSize={11} fill="#55637a">
            Açık Park Pozisyonları (Otobüsle Biniş)
          </text>
        )}

        {/* Aktif Pist */}
        <rect x={30} y={runY} width={W - 60} height={54} rx={4} fill="#1f2d3d" />
        <line
          x1={50}
          y1={runY + 27}
          x2={W - 50}
          y2={runY + 27}
          stroke="#ffffff"
          strokeDasharray="22 14"
          strokeWidth={2.5}
        />
        <text x={56} y={runY + 19} fontSize={11} fontWeight={600} fill="#c5d4e8">
          RWY 03L
        </text>
        <text x={W - 105} y={runY + 46} fontSize={11} fontWeight={600} fill="#c5d4e8">
          RWY 21R
        </text>
        <text x={W / 2} y={runY - 8} textAnchor="middle" fontSize={11} fill="#55637a">
          Aktif Pist (03L / 21R)
        </text>

        {onRunway && (
          <g style={{ cursor: "pointer" }} onClick={() => onPickFlight(onRunway.code)}>
            <rect x={W / 2 - 120} y={runY + 8} width={240} height={38} rx={4} fill="#c0392b" />
            <text
              x={W / 2}
              y={runY + 31}
              textAnchor="middle"
              fontSize={13}
              fontWeight={700}
              fill="#ffffff"
            >
              Pistte: {onRunway.code} ({onRunway.op_type === "INIS" ? "İniş" : "Kalkış"})
            </text>
          </g>
        )}
      </svg>

      <div className="legend">
        <span>
          <i style={{ background: "#1a4170" }} />
          Dolu
        </span>
        <span>
          <i style={{ background: "#fef3d8", borderColor: "#e0b25c" }} />
          Hazırlık / temizlik tamponu
        </span>
        <span>
          <i style={{ background: "#ffffff" }} />
          Boş
        </span>
        <span>
          <i style={{ background: "#fdecea", borderColor: "#c0392b" }} />
          Bakımda
        </span>
        <span className="muted">
          Kapıya veya pistteki uçağa tıklayarak detay çekmecesini açabilirsiniz.
        </span>
      </div>
    </div>
  );
}