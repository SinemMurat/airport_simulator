import { Runway, Slot, fmt } from "../api";

type Mode = "DP" | "Greedy" | "Both";

function Lane({
  label,
  slots,
  color,
  min,
  max,
  W,
  y,
}: {
  label: string;
  slots: Slot[];
  color: string;
  min: number;
  max: number;
  W: number;
  y: number;
}) {
  const sx = (m: number) => 120 + ((m - min) / (max - min)) * (W - 140);
  return (
    <g>
      <text x={4} y={y + 18} fontSize={12} fontWeight={600} fill="#0f2b4c">
        {label}
      </text>
      <rect x={120} y={y} width={W - 140} height={28} fill="#f4f6f9" rx={2} />
      {slots.map((s) => (
        <rect
          key={`${label}-${s.code}-${s.start}`}
          x={sx(s.start)}
          y={y + 2}
          width={Math.max(3, sx(s.end) - sx(s.start))}
          height={24}
          fill={s.urgent ? "#c0392b" : color}
          rx={2}
        >
          <title>
            {s.code} · {s.route} · {fmt(s.start)}–{fmt(s.end)} · {s.prio} puan
            {s.urgent ? " · ACİL" : ""}
          </title>
        </rect>
      ))}
    </g>
  );
}

export default function RunwayTimeline({ runway, mode }: { runway: Runway; mode: Mode }) {
  // Olası çakışmasız/benzersiz tam talep listesi (duplicate key korumalı)
  const allMap = new Map<string, Slot>();
  for (const s of [...runway.greedy, ...runway.greedy_deferred, ...runway.suspended]) {
    allMap.set(`${s.code}-${s.start}`, s);
  }
  const all = Array.from(allMap.values());

  const starts = all.map((s) => s.start);
  const ends = all.map((s) => s.end);
  let min = Math.min(...starts, 1e9);
  let max = Math.max(...ends, -1);
  if (!isFinite(min) || max <= min) {
    min = 0;
    max = 1440;
  } else if (!runway.trap_mode) {
    min = 0;
    max = Math.max(1440, Math.ceil(max / 60) * 60);
  } else {
    min -= 5;
    max += 5;
  }

  const W = 1000;
  const sx = (m: number) => 120 + ((m - min) / (max - min)) * (W - 140);

  const lanes: { label: string; slots: Slot[]; color: string }[] = [
    { label: "Tüm talep", slots: all, color: "#b6c2d4" },
  ];
  if (mode !== "Greedy") lanes.push({ label: "DP planı", slots: runway.dp, color: "#0f2b4c" });
  if (mode !== "DP") lanes.push({ label: "Greedy planı", slots: runway.greedy, color: "#b45309" });

  const H = 30 + lanes.length * 40;
  const step = runway.trap_mode ? 10 : 120;
  const ticks: number[] = [];
  for (let t = Math.ceil(min / step) * step; t <= max; t += step) ticks.push(t);

  const diff = runway.dp_prio - runway.greedy_prio;

  return (
    <div>
      <div className={"notice" + (mode === "Both" && diff <= 0 ? " ok" : " info")} style={{ marginBottom: 10 }}>
        <div>
          {mode === "Both"
            ? diff > 0
              ? `DP (Weighted Interval Scheduling), Greedy (Activity Selection) planından ${diff} puan daha yüksek toplam öncelik sağladı.`
              : "İki yöntem de aynı toplam öncelik puanını elde etti."
            : mode === "DP"
            ? "DP planı: toplam öncelik puanı en yüksek çakışmasız uçuş kümesi seçildi."
            : "Greedy planı: en erken biten uçuşlara öncelik verilerek maksimum uçuş sayısı hedeflendi."}
          {runway.suspended.length > 0 &&
            ` Acil iniş ön-rezervasyonu nedeniyle ${runway.suspended.length} uçuş askıya alındı.`}
        </div>
        <div className="chips" style={{ marginTop: 6 }}>
          <span className="chip">
            DP: {runway.dp_count} uçuş · {runway.dp_prio} puan
          </span>
          <span className="chip gray">
            Greedy: {runway.greedy_count} uçuş · {runway.greedy_prio} puan
          </span>
          {diff > 0 && (
            <span className="chip amber">
              Optimalden Sapma: %{runway.deviation_pct} (+{diff} puan)
            </span>
          )}
          {runway.suspended.length > 0 && (
            <span className="chip red">Askıda: {runway.suspended.length} uçuş</span>
          )}
        </div>
      </div>

      <div className="scroll-x">
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ minWidth: 700 }}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={sx(t)} y1={18} x2={sx(t)} y2={H} stroke="#dfe5ef" />
              <text x={sx(t) + 3} y={13} fontSize={10.5} fill="#55637a">
                {fmt(t)}
              </text>
            </g>
          ))}
          {lanes.map((l, i) => (
            <Lane key={l.label} {...l} min={min} max={max} W={W} y={26 + i * 40} />
          ))}
        </svg>
      </div>

      <p className="muted small" style={{ marginTop: 8 }}>
        Activity Selection (Greedy) her adımda en erken biten uçuşu seçerek uçuş adedini maksimize
        eder; Weighted Interval Scheduling (DP) ise M[j] = max(w_j + M[p(j)], M[j-1]) bağıntısıyla
        en yüksek toplam öncelik puanını garanti eder.
        {runway.trap_mode &&
          " Greedy Tuzak senaryosunda uzun ve yüksek puanlı tek bir uçuş (150 puan), 10 kısa düşük puanlı uçuşla (toplam 40 puan) yarışır: Greedy 10 kısa uçuşu, DP ise 150 puanlık uçuşu seçer."}
      </p>
    </div>
  );
}