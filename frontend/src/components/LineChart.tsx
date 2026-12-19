export interface Series {
  name: string;
  color: string;
  pts: [number, number | null | undefined][];
  dash?: string;
}

const W = 680;
const H = 310;
const L = 66;
const R = 18;
const T = 16;
const B = 44;

function niceTicks(min: number, max: number, n = 5): number[] {
  if (max <= min) return [min];
  const raw = (max - min) / n;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / mag;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-12; v += step) out.push(v);
  return out;
}

function short(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(".", ",") + "M";
  if (a >= 1e3) return (v / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(".", ",") + "k";
  if (a === 0) return "0";
  if (a < 0.001) return v.toExponential(0);
  if (a < 1) return v.toFixed(3);
  return v.toFixed(a < 10 ? 2 : 0);
}

export default function LineChart({
  series,
  log,
  xTitle,
  yTitle,
}: {
  series: Series[];
  log: boolean;
  xTitle: string;
  yTitle: string;
}) {
  const cleanSeries = series.map((s) => ({
    ...s,
    validPts: s.pts.filter(
      (p): p is [number, number] =>
        p[0] > 0 && typeof p[1] === "number" && p[1] > 0 && isFinite(p[1])
    ),
  }));

  const all = cleanSeries.flatMap((s) => s.validPts);
  if (!all.length) return <p className="muted small">Gösterilecek sayısal ölçüm yok.</p>;

  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const tx = (v: number) => (log ? Math.log10(v) : v);

  let x0 = tx(Math.min(...xs));
  let x1 = tx(Math.max(...xs));
  let y0 = tx(Math.min(...ys));
  let y1 = tx(Math.max(...ys));
  if (!log) y0 = 0;
  if (x1 === x0) x1 = x0 + 1;
  if (y1 === y0) y1 = y0 + 1;
  if (log) {
    y0 = Math.floor(y0);
    y1 = Math.ceil(y1);
    x0 = Math.floor(x0 * 4) / 4;
    x1 = Math.ceil(x1 * 4) / 4;
  }

  const px = (v: number) => L + ((tx(v) - x0) / (x1 - x0)) * (W - L - R);
  const py = (v: number) => H - B - ((tx(v) - y0) / (y1 - y0)) * (H - T - B);

  const xTicks = log ? Array.from(new Set(xs)) : niceTicks(Math.min(...xs), Math.max(...xs), 5);
  const yTicks = log
    ? Array.from({ length: Math.round(y1 - y0) + 1 }, (_, i) => Math.pow(10, y0 + i))
    : niceTicks(0, y1, 5);

  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        style={{ maxWidth: 740, background: "#fafbfe", border: "1px solid var(--line-soft)", borderRadius: 6 }}
        role="img"
        aria-label={yTitle + " grafiği"}
      >
        {yTicks.map((v) => (
          <g key={"y" + v}>
            <line x1={L} x2={W - R} y1={py(v)} y2={py(v)} stroke="#e6e9f2" />
            <text x={L - 7} y={py(v) + 4} fontSize={10.5} textAnchor="end" fill="#5a617d">
              {short(v)}
            </text>
          </g>
        ))}
        {xTicks.map((v) => (
          <g key={"x" + v}>
            <line x1={px(v)} x2={px(v)} y1={T} y2={H - B} stroke="#eef0f7" />
            <text x={px(v)} y={H - B + 16} fontSize={10.5} textAnchor="middle" fill="#5a617d">
              {short(v)}
            </text>
          </g>
        ))}
        <line x1={L} x2={L} y1={T} y2={H - B} stroke="#98a0bc" />
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="#98a0bc" />
        <text x={(L + W - R) / 2} y={H - 8} fontSize={11} textAnchor="middle" fill="#161a33">
          {xTitle}
        </text>
        <text
          x={14}
          y={(T + H - B) / 2}
          fontSize={11}
          textAnchor="middle"
          fill="#161a33"
          transform={`rotate(-90 14 ${(T + H - B) / 2})`}
        >
          {yTitle}
        </text>
        {cleanSeries.map((s) => (
          <g key={s.name}>
            <polyline
              fill="none"
              stroke={s.color}
              strokeWidth={2.3}
              strokeDasharray={s.dash}
              points={s.validPts.map(([x, y]) => `${px(x)},${py(y)}`).join(" ")}
            />
            {s.validPts.map(([x, y], i) => (
              <circle key={i} cx={px(x)} cy={py(y)} r={3.4} fill={s.color}>
                <title>
                  {s.name}: N={x}, {short(y)}
                </title>
              </circle>
            ))}
          </g>
        ))}
      </svg>
      <div className="legend">
        {cleanSeries
          .filter((s) => s.validPts.length > 0)
          .map((s) => (
            <span key={s.name}>
              <i style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
      </div>
    </div>
  );
}
