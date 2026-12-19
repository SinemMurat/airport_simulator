
export interface NNode {
  id: number;
  label: string;
  kind: string;
  x: number;
  y: number;
}

export interface NEdge {
  u: number;
  v: number;
  w: number;
}

interface Props {
  nodes: NNode[];
  baseEdges: NEdge[];
  hiEdges: { u: number; v: number }[];
  hiNodes?: number[];
  closed: number[];
  hide: string[];
  showWeights?: boolean;
  color?: string;
}

const FILL: Record<string, string> = {
  gate: "#3b9cf5",
  remote: "#64748b",
  terminal: "#211234",
  runway: "#334155",
};

export default function NetworkMap({
  nodes,
  baseEdges,
  hiEdges,
  hiNodes = [],
  closed,
  hide,
  showWeights,
  color = "#dc2626",
}: Props) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const hidden = new Set(hide);
  const vis = (id: number) => !hidden.has(byId.get(id)!.kind);
  const hiSet = new Set(hiNodes);
  const closedSet = new Set(closed);

  return (
    <svg
      viewBox="0 0 1000 505"
      width="100%"
      style={{
        background: "#eef5fc",
        border: "1px solid var(--carolina)",
        borderRadius: 7,
      }}
    >
      {!hidden.has("runway") && (
        <>
          <rect
            x={30}
            y={430}
            width={940}
            height={40}
            rx={5}
            fill={FILL.runway}
          />

          <text
            x={500}
            y={495}
            textAnchor="middle"
            fontSize={11}
            fill="#5b6b82"
          >
            Aktif Pist (03L / 21R)
          </text>
        </>
      )}

      {baseEdges
        .filter((e) => vis(e.u) && vis(e.v))
        .map((e, i) => {
          const a = byId.get(e.u)!;
          const b = byId.get(e.v)!;

          return (
            <line
              key={i}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="#cbd5e1"
              strokeWidth={1.5}
            />
          );
        })}

      {hiEdges.map((e, i) => {
        const a = byId.get(e.u)!;
        const b = byId.get(e.v)!;

        const w = baseEdges.find(
          (q) =>
            (q.u === e.u && q.v === e.v) ||
            (q.u === e.v && q.v === e.u)
        )?.w;

        return (
          <g key={"h" + i}>
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={color}
              strokeWidth={3.8}
              strokeLinecap="round"
            />

            {showWeights && w !== undefined && (
              <text
                x={(a.x + b.x) / 2 + 6}
                y={(a.y + b.y) / 2 - 5}
                fontSize={10.5}
                fill="#1e293b"
                fontWeight={700}
              >
                {w} m
              </text>
            )}
          </g>
        );
      })}

      {nodes
        .filter((n) => !hidden.has(n.kind))
        .map((n) => {
          const isHi = hiSet.has(n.id);
          const r = n.kind === "terminal" ? 0 : n.kind === "taxi" ? 7 : 11;

          // Alt sıradaki düğümlerin etiketleri dairenin altına yazılır.
          const labelBelow =
            n.kind === "remote" ||
            n.kind === "exit" ||
            n.kind === "runway";

          const labelY =
            n.kind === "terminal"
              ? n.y + 4
              : labelBelow
              ? n.y + r + 15
              : n.y - r - 6;

          return (
            <g key={n.id}>
              {n.kind === "terminal" ? (
                <rect
                  x={n.x - 40}
                  y={n.y - 16}
                  width={80}
                  height={32}
                  rx={5}
                  fill={FILL.terminal}
                />
              ) : (
                <circle
                  cx={n.x}
                  cy={n.y}
                  r={r}
                  fill={closedSet.has(n.id) ? "#fef2f2" : FILL[n.kind]}
                  stroke={
                    closedSet.has(n.id)
                      ? "#dc2626"
                      : isHi
                      ? color
                      : "#1e3a5f"
                  }
                  strokeWidth={isHi ? 3.2 : 1.3}
                />
              )}

              <text
                x={n.x}
                y={labelY}
                textAnchor="middle"
                fontSize={n.kind === "taxi" ? 9.5 : 11}
                fontWeight={600}
                fill={
                  n.kind === "terminal"
                    ? "#ffffff"
                    : closedSet.has(n.id)
                    ? "#dc2626"
                    : "#1e3a5f"
                }
              >
                {n.label}
                {closedSet.has(n.id) ? " (bakım)" : ""}
              </text>
            </g>
          );
        })}
    </svg>
  );
}
