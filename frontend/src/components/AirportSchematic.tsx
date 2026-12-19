
import { State, gateLabel } from "../api";

interface Props {
  state: State;
  minute: number;
  onPickGate: (g: number) => void;
  onPickFlight: (code: string) => void;
}

const PLANE_PATH =
  "M 14 0 L 6 -2.2 L -2 -12 L -5 -12 L -1.5 -2.2 L -9.5 -2 L -12.5 -6 L -14.5 -6 L -12.8 0 L -14.5 6 L -12.5 6 L -9.5 2 L -1.5 2.2 L -5 12 L -2 12 L 6 2.2 Z";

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
  const runY = remoteCount > 0 ? 345 : 255;
  const H = runY + 100;
  const gx = (i: number) => 70 + i * ((W - 140) / Math.max(1, contact - 1));
  const rx = (i: number) => 115 + i * ((W - 230) / Math.max(1, remoteCount - 1));

  const colors = {
    free: "#ffffff",
    busy: "#589ef2",
    buffer: "#fef3c7",
    closed: "#fce8f0",
  };

  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        style={{
          background: "#eef5fc",
          border: "1px solid var(--carolina)",
          borderRadius: 7,
        }}
      >
        <defs>
          <pattern
            id="h2"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="6" height="6" fill="#fce8f0" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="#f0a8a6" strokeWidth="2" />
          </pattern>
        </defs>

        {/* Terminal Binası */}
        <rect
          x={40}
          y={14}
          width={W - 80}
          height={48}
          rx={6}
          fill="#cde0f4"
          stroke="#6f9ec9"
          strokeWidth={1.5}
        />
        <text
          x={W / 2}
          y={43}
          textAnchor="middle"
          fontSize={14}
          fontWeight={700}
          fill="#0f2942"
        >
          TERMİNAL BİNASI
        </text>

        {/* Köprülü Kapılar */}
        {Array.from({ length: contact }, (_, g) => {
          const st = status(g);
          const cx = gx(g);

          return (
            <g key={g} style={{ cursor: "pointer" }} onClick={() => onPickGate(g)}>
              <line
                x1={cx}
                y1={62}
                x2={cx}
                y2={98}
                stroke="#6f9ec9"
                strokeWidth={2.5}
              />

              <rect
                x={cx - 29}
                y={98}
                width={58}
                height={62}
                rx={5}
                fill={st.kind === "closed" ? "url(#h2)" : colors[st.kind]}
                stroke={
                  st.kind === "closed"
                    ? "#d1342f"
                    : st.kind === "busy"
                    ? "#3b82f6"
                    : st.kind === "buffer"
                    ? "#d97706"
                    : "#99badd"
                }
                strokeWidth={1.4}
              />

              {st.kind === "busy" ? (
                <>
                  <g transform={`translate(${cx}, 115) rotate(-90) scale(0.55)`}>
                    <path d={PLANE_PATH} fill="#ffffff" />
                  </g>

                  <text
                    x={cx}
                    y={139}
                    textAnchor="middle"
                    fontSize={11}
                    fontWeight={700}
                    fill="#ffffff"
                  >
                    {gateLabel(g)}
                  </text>

                  <text
                    x={cx}
                    y={152}
                    textAnchor="middle"
                    fontSize={9.2}
                    fill="#ffffff"
                  >
                    {st.code}
                  </text>
                </>
              ) : (
                <>
                  <text
                    x={cx}
                    y={125}
                    textAnchor="middle"
                    fontSize={12.5}
                    fontWeight={700}
                    fill={st.kind === "closed" ? "#d1342f" : "#0f2942"}
                  >
                    {gateLabel(g)}
                  </text>

                  <text
                    x={cx}
                    y={144}
                    textAnchor="middle"
                    fontSize={9.5}
                    fill={st.kind === "closed" ? "#d1342f" : "#a35707"}
                  >
                    {st.kind === "closed" ? "Bakımda" : st.code ?? ""}
                  </text>
                </>
              )}

              <title>
                {gateLabel(g)}:{" "}
                {st.kind === "free" ? "Boş" : st.kind === "closed" ? "Bakımda" : st.code}
              </title>
            </g>
          );
        })}

        {/* Ana Taksi Yolu */}
        <rect x={30} y={190} width={W - 60} height={14} rx={3} fill="#99badd" />

        <line
          x1={34}
          y1={197}
          x2={W - 34}
          y2={197}
          stroke="#ffffff"
          strokeDasharray="14 10"
          strokeWidth={1.8}
        />

        <text x={36} y={183} fontSize={11} fill="#4b6580">
          Ana Taksi Yolu
        </text>

        {/* Açık Park Pozisyonları */}
        {Array.from({ length: remoteCount }, (_, i) => {
          const g = contact + i;
          const st = status(g);
          const cx = rx(i);

          return (
            <g key={g} style={{ cursor: "pointer" }} onClick={() => onPickGate(g)}>
              <rect
                x={cx - 28}
                y={232}
                width={56}
                height={58}
                rx={5}
                fill={colors[st.kind]}
                stroke={st.kind === "busy" ? "#3b82f6" : "#8eb2d6"}
                strokeDasharray={st.kind === "busy" ? undefined : "4 3"}
              />

              {st.kind === "busy" ? (
                <>
                  <g transform={`translate(${cx}, 248) rotate(-90) scale(0.5)`}>
                    <path d={PLANE_PATH} fill="#ffffff" />
                  </g>

                  <text
                    x={cx}
                    y={270}
                    textAnchor="middle"
                    fontSize={10.5}
                    fontWeight={700}
                    fill="#ffffff"
                  >
                    R{g + 1}
                  </text>

                  <text
                    x={cx}
                    y={282}
                    textAnchor="middle"
                    fontSize={9}
                    fill="#ffffff"
                  >
                    {st.code}
                  </text>
                </>
              ) : (
                <>
                  <text
                    x={cx}
                    y={258}
                    textAnchor="middle"
                    fontSize={11.5}
                    fontWeight={700}
                    fill="#4b6580"
                  >
                    R{g + 1}
                  </text>

                  {st.code && (
                    <text
                      x={cx}
                      y={275}
                      textAnchor="middle"
                      fontSize={9}
                      fill="#a35707"
                    >
                      {st.code}
                    </text>
                  )}
                </>
              )}

              <title>
                R{g + 1}: {st.kind === "free" ? "Boş" : st.code}
              </title>
            </g>
          );
        })}

        {total - contact > remoteCount && (
          <text
            x={W - 46}
            y={265}
            fontSize={12}
            fontWeight={600}
            fill="#4b6580"
          >
            +{total - contact - remoteCount}
          </text>
        )}

        {remoteCount > 0 && (
          <text x={36} y={225} fontSize={11} fill="#4b6580">
            Açık Park Pozisyonları
          </text>
        )}

        {/* Aktif Pist */}
        <rect
          x={30}
          y={runY}
          width={W - 60}
          height={58}
          rx={6}
          fill="#241439"
        />

        <line
          x1={56}
          y1={runY + 29}
          x2={W - 56}
          y2={runY + 29}
          stroke="#ffffff"
          strokeDasharray="22 14"
          strokeWidth={2.4}
        />

        <text
          x={54}
          y={runY + 20}
          fontSize={11}
          fontWeight={700}
          fill="#ffffff"
        >
          03L
        </text>

        <text
          x={W - 78}
          y={runY + 48}
          fontSize={11}
          fontWeight={700}
          fill="#ffffff"
        >
          21R
        </text>

        <text
          x={W / 2}
          y={runY - 9}
          textAnchor="middle"
          fontSize={11.5}
          fontWeight={600}
          fill="#4b6580"
        >
          Aktif Pist (03L / 21R)
        </text>

        {onRunway && (
          <g
            style={{ cursor: "pointer" }}
            onClick={() => onPickFlight(onRunway.code)}
          >
            <g transform={`translate(${W / 2 - 48}, ${runY + 29}) scale(1.45)`}>
              <path
                d={PLANE_PATH}
                fill="#ffffff"
                stroke="#ffffff"
                strokeWidth={0.8}
              />
            </g>

            <rect
              x={W / 2 - 12}
              y={runY + 14}
              width={158}
              height={30}
              rx={15}
              fill="#ffffff"
              stroke="#d12465"
              strokeWidth={1.6}
            />

            <text
              x={W / 2 + 67}
              y={runY + 33}
              textAnchor="middle"
              fontSize={12.5}
              fontWeight={700}
              fill="#d12465"
            >
              {onRunway.code} · {onRunway.op_type === "INIS" ? "İniş" : "Kalkış"}
            </text>

            <title>
              Pistte: {onRunway.code} ({onRunway.route}) — detay için tıklayın
            </title>
          </g>
        )}
      </svg>

      <div className="legend">
        <span>
          <i style={{ background: "#589ef2" }} />
          Dolu (uçak parkta)
        </span>

        <span>
          <i style={{ background: "#fef3c7", borderColor: "#d97706" }} />
          Temizlik / hazırlık
        </span>

        <span>
          <i style={{ background: "#ffffff" }} />
          Boş
        </span>

        <span>
          <i style={{ background: "#fce8f0", borderColor: "#d1342f" }} />
          Bakımda
        </span>

        <span className="muted">
          Detay için kapıya veya pistteki uçağa tıklayın.
        </span>
      </div>
    </div>
  );
}