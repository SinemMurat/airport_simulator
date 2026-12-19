
import { useMemo, useState } from "react";
import { Runway, Slot, fmt } from "../api";

type Mode = "DP" | "Greedy" | "Both";
type WindowKey = "peak" | "morning" | "noon" | "afternoon" | "evening" | "all";

/** Çakışan talep slotlarını alt satırlara dizer; böylece hangi uçakların çakıştığı gözle görülür. */
function packLanes(slots: Slot[]): Slot[][] {
  const sorted = [...slots].sort((a, b) => a.start - b.start || a.end - b.end);
  const rows: Slot[][] = [];
  const rowEnds: number[] = [];

  for (const s of sorted) {
    let placed = false;

    for (let i = 0; i < rows.length; i++) {
      if (rowEnds[i] <= s.start) {
        rows[i].push(s);
        rowEnds[i] = s.end;
        placed = true;
        break;
      }
    }

    if (!placed) {
      rows.push([s]);
      rowEnds.push(s.end);
    }
  }

  return rows.length ? rows : [[]];
}

export default function RunwayTimeline({
  runway,
  mode,
  peakMinute = 600,
}: {
  runway: Runway;
  mode: Mode;
  peakMinute?: number;
}) {
  const [win, setWin] = useState<WindowKey>("peak");

  // Benzersiz tam talep listesi
  const all = useMemo(() => {
    const map = new Map<string, Slot>();

    for (const s of [...runway.greedy, ...runway.greedy_deferred, ...runway.suspended]) {
      map.set(`${s.code}-${s.start}`, s);
    }

    return Array.from(map.values()).sort((a, b) => a.start - b.start);
  }, [runway]);

  // Görünüm zaman penceresini hesapla
  const [minT, maxT] = useMemo(() => {
    if (runway.trap_mode) {
      const s = Math.min(...all.map((q) => q.start), 480);
      const e = Math.max(...all.map((q) => q.end), 580);
      return [s - 5, e + 5];
    }

    if (win === "morning") return [300, 540];
    if (win === "noon") return [540, 780];
    if (win === "afternoon") return [780, 1020];
    if (win === "evening") return [1020, 1320];

    if (win === "all") {
      const maxEnd = Math.max(1440, ...all.map((q) => q.end));
      return [0, Math.ceil(maxEnd / 60) * 60];
    }

    // En yoğun 2 saat (peakMinute etrafında)
    const center = Math.round(peakMinute / 30) * 30;
    const start = Math.max(0, Math.min(1320, center - 60));
    return [start, start + 120];
  }, [runway.trap_mode, win, all, peakMinute]);

  const inWin = (s: Slot) => s.end > minT && s.start < maxT;

  const visAll = useMemo(() => all.filter(inWin), [all, minT, maxT]);
  const visDp = useMemo(() => runway.dp.filter(inWin), [runway.dp, minT, maxT]);
  const visGreedy = useMemo(() => runway.greedy.filter(inWin), [runway.greedy, minT, maxT]);

  // Çakışan talepleri katmanlara ayır
  const demandRows = useMemo(() => packLanes(visAll), [visAll]);

  // DP ve Greedy'nin farklı karar verdiği uçuşlar
  const disagreements = useMemo(() => {
    const dpSet = new Set(runway.dp.map((s) => s.code));
    const gSet = new Set(runway.greedy.map((s) => s.code));

    return all
      .filter((s) => dpSet.has(s.code) !== gSet.has(s.code))
      .map((s) => ({
        ...s,
        dpPicked: dpSet.has(s.code),
        greedyPicked: gSet.has(s.code),
      }));
  }, [all, runway.dp, runway.greedy]);

  const W = 1000;
  const L = 112;
  const R = 48; // Sağ kenar yazıları kesilmesin
  const span = Math.max(1, maxT - minT);

  const sx = (m: number) =>
    L + ((Math.max(minT, Math.min(maxT, m)) - minT) / span) * (W - L - R);

  const ROW_H = 26;
  const demandH = Math.max(1, demandRows.length) * ROW_H + 6;
  const dpY = 30 + demandH + 14;
  const greedyY = mode === "Both" ? dpY + 42 : dpY;
  const H = (mode === "Both" ? greedyY + 42 : dpY + 42) + 8;

  const step = runway.trap_mode ? 10 : span <= 150 ? 15 : span <= 300 ? 30 : 120;
  const ticks: number[] = [];

  for (let t = Math.ceil(minT / step) * step; t <= maxT; t += step) {
    ticks.push(t);
  }

  const diff = runway.dp_prio - runway.greedy_prio;

  const dpSet = useMemo(
    () => new Set(runway.dp.map((s) => s.code)),
    [runway.dp]
  );

  const renderSlot = (
    s: Slot,
    y: number,
    h: number,
    fill: string,
    keyPrefix: string,
    textColor = "#ffffff"
  ) => {
    const x1 = sx(s.start);
    const x2 = sx(s.end);
    const w = Math.max(4, x2 - x1);

    return (
      <g key={`${keyPrefix}-${s.code}-${s.start}`}>
        <rect
          x={x1}
          y={y}
          width={w}
          height={h}
          fill={s.urgent ? "#dc2626" : fill}
          rx={3}
        />

        {w > 46 && (
          <text
            x={x1 + 5}
            y={y + h / 2 + 3.5}
            fontSize={9.5}
            fontWeight={600}
            fill={textColor}
          >
            {s.code} ({s.prio}p)
          </text>
        )}

        {w > 26 && w <= 46 && (
          <text
            x={x1 + 3}
            y={y + h / 2 + 3.5}
            fontSize={9}
            fontWeight={600}
            fill={textColor}
          >
            {s.prio}p
          </text>
        )}

        <title>
          {s.code} · {s.route} · {fmt(s.start)}–{fmt(s.end)} · Öncelik: {s.prio} puan
          {s.urgent ? " · ACİL" : ""}
        </title>
      </g>
    );
  };

  return (
    <div className="stack">
      {/* Özet + Saat Penceresi Seçici */}
      <div className={"notice" + (mode === "Both" && diff <= 0 ? " ok" : " info")}>
        <div>
          {mode === "Both"
            ? diff > 0
              ? `Tek pistte çakışan talepler arasından DP, Greedy’den +${diff} puan daha yüksek toplam öncelik sağladı.`
              : "İki yöntem de aynı toplam öncelik puanını buldu."
            : mode === "DP"
            ? `DP planı: ${runway.dp_count} uçuş seçildi, ${runway.dp_deferred.length} uçuş çakışma nedeniyle ertelendi.`
            : `Greedy planı: ${runway.greedy_count} uçuş seçildi, ${runway.greedy_deferred.length} uçuş ertelendi.`}

          {runway.suspended.length > 0 &&
            ` Acil iniş nedeniyle ${runway.suspended.length} uçuş askıya alındı.`}
        </div>

        <div className="chips">
          <span className="chip">
            DP: {runway.dp_count} uçuş · {runway.dp_prio} puan
          </span>

          <span className="chip gray">
            Greedy: {runway.greedy_count} uçuş · {runway.greedy_prio} puan
          </span>

          {diff > 0 && (
            <span className="chip amber">
              DP farkı: +{diff} puan (%{runway.deviation_pct})
            </span>
          )}

          {runway.suspended.length > 0 && (
            <span className="chip red">
              Askıda: {runway.suspended.length} uçuş
            </span>
          )}
        </div>
      </div>

      {!runway.trap_mode && (
        <div
          className="row"
          style={{ justifyContent: "space-between", alignItems: "center" }}
        >
          <span className="small muted">
            Saat penceresi ({fmt(minT)}–{fmt(maxT)}): çakışan talepler alt alta gösterilir.
          </span>

          <div className="seg" aria-label="Saat penceresi">
            {(
              [
                ["peak", "En Yoğun 2 Saat"],
                ["morning", "05–09"],
                ["noon", "09–13"],
                ["afternoon", "13–17"],
                ["evening", "17–22"],
                ["all", "Tüm Gün"],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                className={win === k ? "on" : ""}
                onClick={() => setWin(k)}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Yakınlaştırılmış, Çakışması Görünür Çizelge */}
      <div
        className="scroll-x"
        style={{
          border: "1px solid var(--line-soft)",
          borderRadius: 6,
          background: "#ffffff",
          padding: "6px 0",
        }}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width="100%"
          style={{ minWidth: 720, display: "block" }}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={sx(t)}
                y1={20}
                x2={sx(t)}
                y2={H - 4}
                stroke="#e7eef7"
              />

              <text
                x={sx(t)}
                y={14}
                textAnchor="middle"
                fontSize={10}
                fill="#64748b"
              >
                {fmt(t)}
              </text>
            </g>
          ))}

          {/* 1) Tüm Talep (çakışanlar alt satırlara ayrılır) */}
          <text
            x={8}
            y={30 + demandH / 2 + 4}
            fontSize={12}
            fontWeight={700}
            fill="#1e3a5f"
          >
            Tüm talep
          </text>

          <rect
            x={L}
            y={28}
            width={W - L - R}
            height={demandH}
            fill="#f8fbff"
            rx={4}
          />

          {demandRows.map((row, rIdx) =>
            row.map((s) =>
              renderSlot(
                s,
                31 + rIdx * ROW_H,
                ROW_H - 4,
                dpSet.has(s.code) ? "#93c5fd" : "#cbd5e1",
                `all-${rIdx}`,
                "#1e3a5f"
              )
            )
          )}

          {/* 2) DP Planı */}
          {mode !== "Greedy" && (
            <g>
              <text
                x={8}
                y={dpY + 18}
                fontSize={12}
                fontWeight={700}
                fill="#3b9cf5"
              >
                DP planı
              </text>

              <rect
                x={L}
                y={dpY}
                width={W - L - R}
                height={28}
                fill="#eff6ff"
                rx={4}
              />

              {visDp.map((s) =>
                renderSlot(s, dpY + 2, 24, "#3b9cf5", "dp")
              )}
            </g>
          )}

          {/* 3) Greedy Planı */}
          {mode !== "DP" && (
            <g>
              <text
                x={8}
                y={greedyY + 18}
                fontSize={12}
                fontWeight={700}
                fill="#d12465"
              >
                Greedy planı
              </text>

              <rect
                x={L}
                y={greedyY}
                width={W - L - R}
                height={28}
                fill="#fff1f5"
                rx={4}
              />

              {visGreedy.map((s) =>
                renderSlot(s, greedyY + 2, 24, "#d12465", "greedy")
              )}
            </g>
          )}
        </svg>
      </div>

      <p className="muted small">
        Greedy en çok uçuşu, DP ise önceliği en yüksek uçuşları seçer.
        {runway.trap_mode &&
          " Bu örnekte 150 puanlık tek uzun uçuş, 10 kısa ve 4 puanlık uçuşla yarışır: Greedy 10 kısa uçuşu (40 puan), DP ise tek değerli uçuşu (150 puan) seçer."}
      </p>

      {/* DP ve Greedy'nin Farklı Karar Verdiği Uçuşlar */}
      {disagreements.length > 0 && (
        <details open={runway.trap_mode}>
          <summary>
            DP ile Greedy’nin Farklı Karar Verdiği Uçuşlar ({disagreements.length} uçuş)
          </summary>

          <div className="tbl-wrap" style={{ maxHeight: 220 }}>
            <table>
              <thead>
                <tr>
                  <th>Uçuş</th>
                  <th>Saat</th>
                  <th className="num">Öncelik</th>
                  <th>DP Kararı</th>
                  <th>Greedy Kararı</th>
                </tr>
              </thead>

              <tbody>
                {disagreements.map((s) => (
                  <tr key={s.code}>
                    <td>
                      <strong>{s.code}</strong>
                    </td>

                    <td className="mono">
                      {fmt(s.start)}–{fmt(s.end)}
                    </td>

                    <td className="num">
                      <strong>{s.prio}</strong>
                    </td>

                    <td>
                      <span className={"badge " + (s.dpPicked ? "ok" : "")}>
                        {s.dpPicked ? "Seçildi" : "Ertelendi"}
                      </span>
                    </td>

                    <td>
                      <span className={"badge " + (s.greedyPicked ? "late" : "")}>
                        {s.greedyPicked ? "Seçildi" : "Ertelendi"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}
