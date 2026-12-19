
import { useEffect, useMemo, useState } from "react";
import {
  API_BASE,
  Flight,
  Runway,
  State,
  api,
  downloadText,
  fmt,
  gateLabel,
  gateName,
  toCsv,
} from "../api";
import AirportSchematic from "../components/AirportSchematic";
import InteractiveGantt from "../components/InteractiveGantt";
import RunwayTimeline from "../components/RunwayTimeline";
import Drawer from "../components/Drawer";
import { Group, Menu, Split } from "../components/Split";

type View = "setup" | "ops" | "gantt" | "schema" | "runway";

const VIEWS: { id: View; name: string; note?: string }[] = [
  { id: "gantt", name: "Kapı çizelgesi" },
  { id: "ops", name: "Müdahale uygula" },
  { id: "schema", name: "Havalimanı şeması" },
  { id: "runway", name: "Pist çizelgesi", note: "DP ve Greedy" },
  { id: "setup", name: "Gün kurulumu & CSV" },
];

interface Props {
  state: State;
  run: (path: string, body?: unknown) => Promise<void>;
  upload: (file: File) => Promise<void>;
  busy: boolean;
}

const timeOptions = (stepMin: number, max = 1440) => {
  const out: { v: number; t: string }[] = [];
  for (let m = 0; m < max; m += stepMin) out.push({ v: m, t: fmt(m) });
  return out;
};

export default function OperationsDesk({ state, run, upload, busy }: Props) {
  const cfg = state.config;
  const m = state.metrics;
  const [minute, setMinute] = useState(state.peak.minute);
  const [showGhost, setShowGhost] = useState(true);
  const [mode, setMode] = useState<"DP" | "Greedy" | "Both">("Both");
  const [trap, setTrap] = useState<Runway | null>(null);
  const [selFlight, setSelFlight] = useState<string | null>(null);
  const [selGate, setSelGate] = useState<number | null>(null);
  const [view, setView] = useState<View>("gantt");

  // Müdahale form durumları
  const [bufStart, setBufStart] = useState(480);
  const [bufEnd, setBufEnd] = useState(720);
  const [bufExtra, setBufExtra] = useState(15);
  const [windStart, setWindStart] = useState(600);
  const [emgStart, setEmgStart] = useState(700);
  const [bagCode, setBagCode] = useState("");
  const [maintGate, setMaintGate] = useState(0);
  const [maintStart, setMaintStart] = useState(540);
  const [maintEnd, setMaintEnd] = useState(660);

  const apply = async (path: string, body?: unknown) => {
    await run(path, body);
    setView("gantt");
  };

  useEffect(() => {
    const pk = state.peak.minute;
    setMinute(pk);
    setWindStart(Math.min(1380, Math.round(pk / 30) * 30));
    setEmgStart(Math.min(1390, Math.round(pk / 10) * 10));
    const h = Math.floor(pk / 60) * 60;
    setBufStart(Math.max(0, h - 60));
    setBufEnd(Math.min(1440, h + 180));
    setMaintStart(Math.max(0, h - 60));
    setMaintEnd(Math.min(1440, h + 60));
  }, [state.config.n, state.history_steps[0]?.label]);

  useEffect(() => {
    if (maintGate >= cfg.contact_gates) setMaintGate(0);
  }, [cfg.contact_gates, maintGate]);

  const flightByCode = useMemo(
    () => new Map(state.flights.map((f) => [f.code, f])),
    [state.flights]
  );

  // Bagaj arızası açılır listesi için saate göre sıralı normal uçuşlar
  const selectableFlights = useMemo(
    () => state.flights.filter((f) => !f.urgent).sort((a, b) => a.arr - b.arr),
    [state.flights]
  );

  useEffect(() => {
    if (selectableFlights.length > 0 && (!bagCode || !flightByCode.has(bagCode))) {
      setBagCode(selectableFlights[0].code);
    }
  }, [selectableFlights, bagCode, flightByCode]);

  const sf = selFlight ? flightByCode.get(selFlight) : undefined;
  const sum = state.summary;
  const runway = trap ?? state.runway;
  const changedGates = useMemo(
    () => state.ghost_diffs.filter((d) => d.gate_changed),
    [state.ghost_diffs]
  );

  const { usedBridges, usedRemotes } = useMemo(() => {
    const ids = new Set(Object.values(state.assignments));
    let bridges = 0;
    let remotes = 0;
    ids.forEach((g) => (g < cfg.contact_gates ? bridges++ : remotes++));
    return { usedBridges: bridges, usedRemotes: remotes };
  }, [state.assignments, cfg.contact_gates]);

  const gateFlights = (g: number): Flight[] =>
    state.flights
      .filter((f) => state.assignments[f.code] === g)
      .sort((a, b) => a.arr - b.arr);

  const exportPlan = () => {
    const rows = state.flights.map((f) => ({
      ucus: f.code,
      rota: f.route,
      tip: f.op_type === "INIS" ? "İniş" : "Kalkış",
      ucak: f.ac,
      kapi: gateName(state.assignments[f.code], cfg.contact_gates),
      kapiya_giris: fmt(f.arr),
      kapidan_cikis: fmt(f.gate_out),
      temizlik_bitis: fmt(f.gate_free),
      gecikme_dk: f.delay,
      oncelik: f.prio,
    }));
    downloadText("gun_sonu_plani.csv", toCsv(rows));
  };

  const tooltipPeak = `${state.peak.time_str} saatinde ${state.peak.depth} uçak aynı anda kapı talep ediyor`;

  const activeRunwayCount =
    cfg.runway_policy === "DP" ? state.runway.dp_count : state.runway.greedy_count;

  const resetBtn = (id: string, name: string, note: string) => (
    <button
      key={id}
      className="pick"
      disabled={busy}
      onClick={() => {
        run("/api/session/init", {
          profile: id,
          contact_gates: cfg.contact_gates,
          buffer_min: cfg.buffer_min,
          wide_body_first_four: cfg.wide_body_first_four,
          runway_policy: cfg.runway_policy,
        });
        setView("gantt");
      }}
    >
      <strong>{name}</strong>
      <span>{note}</span>
    </button>
  );

  return (
    <>
      <Split
        side={
          <>
            <Group title="Görünüm">
              <Menu items={VIEWS} value={view} onChange={setView} />
            </Group>

            <Group title="Geçmiş & Dışa Aktarım">
              <div className="row" style={{ alignItems: "center", justifyContent: "space-between" }}>
                <div className="row">
                  <button
                    className="btn secondary small"
                    disabled={!state.can_undo || busy}
                    onClick={() => run("/api/session/undo")}
                  >
                    Geri al
                  </button>
                  <button
                    className="btn secondary small"
                    disabled={!state.can_redo || busy}
                    onClick={() => run("/api/session/redo")}
                  >
                    İleri al
                  </button>
                </div>
                <span className="small muted" style={{ fontVariantNumeric: "tabular-nums" }}>
                  Adım {state.cursor + 1} / {state.history_steps.length}
                </span>
              </div>

              {state.history_steps.length > 1 && (
                <details style={{ marginTop: 8 }}>
                  <summary>Geçmiş adımlar ({state.history_steps.length})</summary>
                  <div className="history-list" aria-label="Karar geçmişi adımları">
                    {state.history_steps.map((st) => (
                      <button
                        key={st.index}
                        className={
                          "history-step" +
                          (st.index === state.cursor
                            ? " active"
                            : st.index > state.cursor
                            ? " future"
                            : "")
                        }
                        disabled={busy}
                        onClick={() => run(`/api/session/jump/${st.index}`)}
                      >
                        <span className="muted">{st.index + 1}.</span>
                        <span>{st.label}</span>
                      </button>
                    ))}
                  </div>
                </details>
              )}

              <div className="row" style={{ marginTop: 10 }}>
                <button className="btn pink small" onClick={exportPlan}>
                  Planı indir (CSV)
                </button>
                <a
                  className="btn pink small"
                  href={API_BASE + "/api/session/report"}
                  download="ozet_rapor.md"
                >
                  Özet rapor
                </a>
              </div>
            </Group>
          </>
        }
      >
        {/* 4 Sade KPI Kartı */}
        <div className="kpi-row">
          <div className="kpi" title={tooltipPeak}>
            <div className="lbl">Toplam Uçuş</div>
            <div className="val">{m.flight_count}</div>
            <div className="sub">
              En yoğun an: {state.peak.time_str} ({state.peak.depth} uçak)
            </div>
          </div>
          <div className="kpi">
            <div className="lbl">Aktif Kapı / Park</div>
            <div className="val">{m.used_gates}</div>
            <div className="sub pink">
              {usedBridges} köprülü + {usedRemotes} açık park
              {state.maintenance_windows.length > 0
                ? ` · ${state.maintenance_windows.length} bakım`
                : ""}
            </div>
          </div>
          <div className="kpi">
            <div className="lbl">Köprülü / Açık Park</div>
            <div className="val">
              {m.bridge_flights} <span className="small muted">/ {m.remote_flights}</span>
            </div>
            <div className="sub">
              {m.remote_flights > 0
                ? `${m.remote_flights} uçuş açık parkta`
                : "Tüm uçuşlar köprülü kapıda"}
            </div>
          </div>
          <div className="kpi">
            <div className="lbl">Pistte Planlanan</div>
            <div className="val">
              {activeRunwayCount} <span className="small muted">/ {m.flight_count}</span>
            </div>
            <div className="sub">Aktif politika: {cfg.runway_policy}</div>
          </div>
        </div>

        {/* Sade Durum & Tek "Çakışmaları Gider" Butonu */}
        <div className={"strip" + (m.conflict_count > 0 ? " conflict" : "")}>
          <div style={{ flex: 1, minWidth: 240 }}>
            <strong>{sum.title}</strong>
            <p>{sum.detail}</p>
            {(sum.suspended_count > 0 || sum.gate_changes > 0) && (
              <div className="chips">
                {sum.gate_changes > 0 && (
                  <span className="chip amber">{sum.gate_changes} kapı değişti</span>
                )}
                {sum.suspended_count > 0 && (
                  <span className="chip red">{sum.suspended_count} uçuş askıda</span>
                )}
              </div>
            )}
          </div>
          <div className="row" style={{ alignItems: "center" }}>
            <span className={"badge " + (m.conflict_count ? "bad" : "ok")}>
              {m.conflict_count ? `${m.conflict_count} Çakışma` : "Çakışma yok"}
            </span>
            {m.conflict_count > 0 && (
              <button
                className="btn danger small"
                disabled={busy}
                onClick={() => run("/api/ops/resolve-conflicts", { strategy: "min_heap" })}
              >
                Çakışmaları Gider
              </button>
            )}
          </div>
        </div>

        {/* Değişen Kapılar & Ertelenen Saatler (Açılır) */}
        {(changedGates.length > 0 || state.shifted_times.length > 0) && (
          <details>
            <summary>
              Son Değişiklikler ({changedGates.length} kapı, {state.shifted_times.length} saat)
            </summary>
            {changedGates.length > 0 && (
              <div style={{ marginBottom: state.shifted_times.length > 0 ? 10 : 0 }}>
                <div className="chips" style={{ marginTop: 0 }}>
                  {changedGates.slice(0, 24).map((d) => (
                    <button
                      key={d.code}
                      className="chip"
                      style={{ cursor: "pointer" }}
                      onClick={() => setSelFlight(d.code)}
                    >
                      {d.code}: {d.old_gate_label ?? gateName(d.old_gate, cfg.contact_gates)} →{" "}
                      {d.new_gate_label ?? gateName(d.new_gate, cfg.contact_gates)}
                    </button>
                  ))}
                  {changedGates.length > 24 && (
                    <span className="chip gray">+{changedGates.length - 24} uçuş daha</span>
                  )}
                </div>
              </div>
            )}
            {state.shifted_times.length > 0 && (
              <div className="tbl-wrap" style={{ maxHeight: 180 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Uçuş</th>
                      <th>Tip</th>
                      <th>Yeni Saat</th>
                      <th>Kapı Penceresi</th>
                      <th>Etki</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.shifted_times.map((s) => (
                      <tr key={s.code} className="click" onClick={() => setSelFlight(s.code)}>
                        <td>
                          <strong>{s.code}</strong>
                        </td>
                        <td>{s.op_type === "INIS" ? "İniş" : "Kalkış"}</td>
                        <td>
                          {s.old_time} → <strong>{s.new_time}</strong>
                        </td>
                        <td>
                          {s.old_gate_window} → {s.new_gate_window}
                        </td>
                        <td>{s.effect}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </details>
        )}

        {/* Görünüm 1: Gün Kurulumu */}
        {view === "setup" && (
          <section className="card">
            <header>
              <div>
                <h3>Gün Kurulumu ve Kısıtlar</h3>
                <p>Hazır bir gün seçin veya kendi CSV uçuş listenizi yükleyin</p>
              </div>
            </header>
            <h4 style={{ marginBottom: 8 }}>Hazır Gün Profilleri</h4>
            <div className="grid3" style={{ marginBottom: 18 }}>
              {resetBtn("sakin", "Sakin gün", "60 uçuş · dengeli dağılım")}
              {resetBtn("yogun", "Yoğun yaz günü", "100 uçuş · yoğun saat dalgaları")}
              {resetBtn("rotarli", "Rötarlı gün", "110 uçuş · yüksek gecikme yoğunluğu")}
            </div>

            <h4 style={{ marginBottom: 8 }}>CSV Dosyası Yükleme</h4>
            <div className="row" style={{ marginBottom: 18 }}>
              <label className="btn secondary" style={{ cursor: "pointer" }}>
                CSV dosyası seç
                <input
                  type="file"
                  accept=".csv"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      upload(f);
                      setView("gantt");
                    }
                    e.target.value = "";
                  }}
                />
              </label>
              <a
                className="btn secondary"
                href={API_BASE + "/api/session/sample-csv"}
                download="ornek_ucuslar.csv"
              >
                Örnek CSV indir
              </a>
            </div>

            <h4 style={{ marginBottom: 8 }}>Kapasite ve Pist Politikası</h4>
            <div className="toolbar">
              <label className="field">
                Köprülü kapı sayısı
                <select
                  value={cfg.contact_gates}
                  disabled={busy}
                  onChange={(e) => run("/api/session/policy", { contact_gates: +e.target.value })}
                >
                  {[4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => (
                    <option key={n} value={n}>
                      {n} kapı (G1–G{n})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Temizlik süresi
                <select
                  value={cfg.buffer_min}
                  disabled={busy}
                  onChange={(e) => run("/api/session/policy", { buffer_min: +e.target.value })}
                >
                  {[0, 5, 10, 15, 20, 25, 30].map((n) => (
                    <option key={n} value={n}>
                      {n} dakika
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Pist politikası
                <div className="seg">
                  <button
                    className={cfg.runway_policy === "DP" ? "on" : ""}
                    onClick={() => run("/api/session/policy", { runway_policy: "DP" })}
                  >
                    DP (yüksek öncelik)
                  </button>
                  <button
                    className={cfg.runway_policy === "Greedy" ? "on" : ""}
                    onClick={() => run("/api/session/policy", { runway_policy: "Greedy" })}
                  >
                    Greedy (en çok uçuş)
                  </button>
                </div>
              </label>
              <label
                className="field"
                style={{ flexDirection: "row", alignItems: "center", gap: 8, color: "var(--text)" }}
              >
                <input
                  type="checkbox"
                  checked={cfg.wide_body_first_four}
                  onChange={(e) =>
                    run("/api/session/policy", { wide_body_first_four: e.target.checked })
                  }
                />
                Geniş gövdeli uçaklar (A330, B77W) yalnızca G1–G4 kapılarına yanaşsın
              </label>
            </div>
          </section>
        )}

        {/* Görünüm 2: Operasyon Müdahaleleri + Saatlik Bakım */}
        {view === "ops" && (
          <section className="card">
            <header>
              <div>
                <h3>Operasyon Müdahaleleri</h3>
                <p>Uyguladığınız aksaklığın sonucu kapı çizelgesinde anında görünür</p>
              </div>
            </header>
            <div className="grid2">
              <div className="ops-card">
                <h4>
                  <span className="num">1</span>Temizlik Süresini Uzat
                </h4>
                <p>Seçilen saat aralığındaki uçuşların kapı hazırlık süresi uzar.</p>
                <div className="row">
                  <label className="field">
                    Başlangıç
                    <select value={bufStart} onChange={(e) => setBufStart(+e.target.value)}>
                      {timeOptions(60).map((o) => (
                        <option key={o.v} value={o.v}>
                          {o.t}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    Bitiş
                    <select value={bufEnd} onChange={(e) => setBufEnd(+e.target.value)}>
                      {timeOptions(60).map((o) => (
                        <option key={o.v} value={o.v + 60}>
                          {fmt(o.v + 60)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    Ek süre
                    <select value={bufExtra} onChange={(e) => setBufExtra(+e.target.value)}>
                      <option value={10}>+10 dk</option>
                      <option value={15}>+15 dk</option>
                    </select>
                  </label>
                </div>
                <button
                  className="btn"
                  disabled={busy || bufEnd <= bufStart}
                  onClick={() =>
                    apply("/api/ops/buffer-increase", {
                      start_min: bufStart,
                      end_min: bufEnd,
                      extra_buffer: bufExtra,
                    })
                  }
                >
                  Uygula
                </button>
              </div>

              <div className="ops-card">
                <h4>
                  <span className="num">2</span>30 Dakikalık Yan Rüzgâr
                </h4>
                <p>Seçilen saatten itibaren 30 dakika boyunca iniş ve kalkışlar ertelenir.</p>
                <label className="field">
                  Başlangıç saati
                  <select value={windStart} onChange={(e) => setWindStart(+e.target.value)}>
                    {timeOptions(30, 1410).map((o) => (
                      <option key={o.v} value={o.v}>
                        {o.t}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() =>
                    apply("/api/ops/crosswind", { start_min: windStart, duration_min: 30 })
                  }
                >
                  Uygula
                </button>
              </div>

              <div className="ops-card">
                <h4>
                  <span className="num">3</span>Acil İniş Bildirimi
                </h4>
                <p>Acil uçuş pistte ve köprülü kapıda öncelik alır; çakışan uçuşlar kaydırılır.</p>
                <label className="field">
                  İniş saati
                  <select value={emgStart} onChange={(e) => setEmgStart(+e.target.value)}>
                    {timeOptions(10, 1400).map((o) => (
                      <option key={o.v} value={o.v}>
                        {o.t}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="btn danger"
                  disabled={busy}
                  onClick={() => apply("/api/ops/emergency", { start_min: emgStart })}
                >
                  Acil inişi ekle
                </button>
              </div>

              <div className="ops-card">
                <h4>
                  <span className="num">4</span>Bagaj Arızası (+25 dk)
                </h4>
                <p>Seçilen uçağın kalkışı 25 dk uzar; çakışma doğarsa boş bir kapıya alınır.</p>
                <label className="field">
                  Uçuş seçin
                  <select value={bagCode} onChange={(e) => setBagCode(e.target.value)}>
                    {selectableFlights.map((f) => (
                      <option key={f.code} value={f.code}>
                        {f.code} — {f.route} ({fmt(f.arr)})
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="btn"
                  disabled={busy || !bagCode}
                  onClick={() =>
                    apply("/api/ops/baggage-delay", {
                      code: bagCode,
                      extra_min: 25,
                      auto_move: true,
                    })
                  }
                >
                  Uygula
                </button>
              </div>
            </div>

            {/* Kapı Bakımı */}
            <div className="ops-card" style={{ marginTop: 14 }}>
              <h4>
                <span className="num">5</span>Saatlik Kapı Bakımı
              </h4>
              <p>Seçtiğiniz köprülü kapıyı belirli bir saat aralığında bakıma kapatabilirsiniz.</p>
              <div className="toolbar">
                <label className="field">
                  Kapı
                  <select value={maintGate} onChange={(e) => setMaintGate(+e.target.value)}>
                    {Array.from({ length: cfg.contact_gates }, (_, g) => (
                      <option key={g} value={g}>
                        {gateLabel(g)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Başlangıç
                  <select value={maintStart} onChange={(e) => setMaintStart(+e.target.value)}>
                    {timeOptions(30, 1410).map((o) => (
                      <option key={o.v} value={o.v}>
                        {o.t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Bitiş
                  <select value={maintEnd} onChange={(e) => setMaintEnd(+e.target.value)}>
                    {timeOptions(30, 1440).map((o) => (
                      <option key={o.v} value={o.v + 30}>
                        {fmt(o.v + 30)}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="btn"
                  disabled={busy || maintEnd <= maintStart}
                  onClick={() =>
                    apply("/api/ops/toggle-maintenance", {
                      gate_idx: maintGate,
                      start_min: maintStart,
                      end_min: maintEnd,
                    })
                  }
                >
                  Bakıma al
                </button>
              </div>
              {state.maintenance_windows.length > 0 && (
                <div className="chips">
                  {state.maintenance_windows.map((w, idx) => {
                    const isFull = w.start <= 0 && w.end >= 1440;
                    return (
                      <button
                        key={`${w.gate}-${w.start}-${w.end}-${idx}`}
                        className="chip red"
                        style={{ cursor: "pointer" }}
                        disabled={busy}
                        title="Bakımı kaldırmak için tıklayın"
                        onClick={() =>
                          run(
                            "/api/ops/toggle-maintenance",
                            isFull
                              ? { gate_idx: w.gate }
                              : { gate_idx: w.gate, start_min: w.start, end_min: w.end }
                          )
                        }
                      >
                        {gateLabel(w.gate)}: {isFull ? "Tüm gün" : `${fmt(w.start)}–${fmt(w.end)}`} ×
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Görünüm 3: Kapı Çizelgesi */}
        {view === "gantt" && (
          <section className="card">
            <header>
              <div>
                <h3>Kapı Zaman Çizelgesi</h3>
              </div>
              <label className="small" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="checkbox"
                  checked={showGhost}
                  onChange={(e) => setShowGhost(e.target.checked)}
                />
                Önceki konumları göster
              </label>
            </header>
            <InteractiveGantt
              state={state}
              minute={minute}
              showGhost={showGhost}
              onSelect={setSelFlight}
              onMove={(code, new_arr, target_gate) =>
                run("/api/ops/manual-move", {
                  code,
                  new_arr,
                  target_gate,
                  auto_resolve: false,
                })
              }
              onToggleMaintenance={(gate_idx) =>
                run("/api/ops/toggle-maintenance", { gate_idx })
              }
            />
          </section>
        )}

        {/* Görünüm 4: Kuşbakışı Havalimanı Şeması */}
        {view === "schema" && (
          <section className="card">
            <header>
              <div>
                <h3>Kuşbakışı Havalimanı Şeması</h3>
                <p>Saati kaydırarak o dakikadaki kapı ve pist durumunu izleyin</p>
              </div>
              <div className="row" style={{ alignItems: "center" }}>
                <span className="small muted">
                  Saat: <strong>{fmt(minute)}</strong>
                </span>
                <input
                  type="range"
                  min={0}
                  max={1435}
                  step={5}
                  value={minute}
                  onChange={(e) => setMinute(+e.target.value)}
                />
                <button
                  className="btn secondary small"
                  title={tooltipPeak}
                  onClick={() => setMinute(state.peak.minute)}
                >
                  En yoğun an ({state.peak.time_str})
                </button>
              </div>
            </header>
            <AirportSchematic
              state={state}
              minute={minute}
              onPickFlight={setSelFlight}
              onPickGate={setSelGate}
            />
          </section>
        )}

        {/* Görünüm 5: Pist Çizelgesi */}
        {view === "runway" && (
          <section className="card">
            <header>
              <div>
                <h3>Pist Zaman Çizelgesi</h3>
                <p>
                  Aktif politika: <strong>{cfg.runway_policy}</strong>
                </p>
              </div>
              <div className="row" style={{ alignItems: "center" }}>
                <span className="small muted">Görünüm:</span>
                <div className="seg">
                  {(["Both", "DP", "Greedy"] as const).map((opt) => (
                    <button
                      key={opt}
                      className={mode === opt ? "on" : ""}
                      onClick={() => setMode(opt)}
                    >
                      {opt === "Both" ? "Karşılaştır" : opt}
                    </button>
                  ))}
                </div>
                {trap ? (
                  <button className="btn secondary small" onClick={() => setTrap(null)}>
                    Aktif güne dön
                  </button>
                ) : (
                  <button
                    className="btn secondary small"
                    disabled={busy}
                    onClick={async () => {
                      const data = await api<Runway>("/api/ops/runway-trap");
                      setTrap(data);
                      setMode("Both");
                    }}
                  >
                    Örnek Kıyaslama (DP Farkı)
                  </button>
                )}
              </div>
            </header>
            <RunwayTimeline runway={runway} mode={mode} peakMinute={state.peak.minute} />
          </section>
        )}
      </Split>

      {/* Uçuş Detay Çekmecesi */}
      {sf && (
        <Drawer title={`Uçuş ${sf.code} · ${sf.route}`} onClose={() => setSelFlight(null)}>
          <div className="stack">
            <dl className="kv">
              <dt>Operasyon</dt>
              <dd>{sf.op_type === "INIS" ? "İniş" : "Kalkış"}</dd>
              <dt>Uçak</dt>
              <dd>
                {sf.ac} ({sf.wake === "H" ? "Geniş gövde" : "Dar gövde"})
              </dd>
              <dt>Atanan Kapı</dt>
              <dd>
                {gateName(state.assignments[sf.code], cfg.contact_gates)} (
                {state.assignments[sf.code] < cfg.contact_gates ? "Köprülü kapı" : "Açık park"})
              </dd>
              <dt>Kapı Penceresi</dt>
              <dd>
                {fmt(sf.arr)} – {fmt(sf.gate_out)}
              </dd>
              <dt>Temizlik Bitişi</dt>
              <dd>{fmt(sf.gate_free)}</dd>
              <dt>Pist Slotu</dt>
              <dd>
                {fmt(sf.rw_start)} – {fmt(sf.rw_end)}
              </dd>
              <dt>Gecikme</dt>
              <dd>{sf.delay} dk</dd>
              <dt>Öncelik</dt>
              <dd>{sf.prio} puan</dd>
              <dt>Yolcu</dt>
              <dd>
                {sf.pax} / {sf.capacity}
              </dd>
            </dl>

            {state.ghost_diffs
              .filter((d) => d.code === sf.code)
              .map((d) => (
                <div key={d.code} className="notice">
                  <strong>Son işlemde değişti:</strong> {d.reason}.{" "}
                  {d.gate_changed
                    ? `Kapı ${d.old_gate_label ?? gateName(d.old_gate, cfg.contact_gates)} → ${
                        d.new_gate_label ?? gateName(d.new_gate, cfg.contact_gates)
                      }. `
                    : ""}
                  {d.time_changed ? `Saat ${fmt(d.old_arr)} → ${fmt(d.new_arr)}.` : ""}
                </div>
              ))}

            {!sf.urgent && (
              <button
                className="btn secondary small"
                disabled={busy}
                onClick={() => {
                  run("/api/ops/baggage-delay", {
                    code: sf.code,
                    extra_min: 25,
                    auto_move: true,
                  });
                  setSelFlight(null);
                }}
              >
                Bu uçuşta +25 dk bagaj arızası uygula
              </button>
            )}
          </div>
        </Drawer>
      )}

      {/* Kapı Detay Çekmecesi */}
      {selGate !== null && (
        <Drawer
          title={
            selGate < cfg.contact_gates
              ? `Köprülü Kapı ${gateLabel(selGate)}`
              : `Açık Park R${selGate + 1}`
          }
          onClose={() => setSelGate(null)}
        >
          <div className="stack">
            {state.maintenance_windows
              .filter((w) => w.gate === selGate)
              .map((w, idx) => (
                <div key={idx} className="notice bad">
                  Bakım:{" "}
                  {w.start <= 0 && w.end >= 1440
                    ? "Tüm gün kapalı"
                    : `${fmt(w.start)}–${fmt(w.end)}`}
                </div>
              ))}

            {selGate < cfg.contact_gates && (
              <button
                className="btn secondary small"
                disabled={busy}
                onClick={() => {
                  run("/api/ops/toggle-maintenance", { gate_idx: selGate });
                  setSelGate(null);
                }}
              >
                {state.closed_gates.includes(selGate)
                  ? "Bakımdan çıkar (aç)"
                  : "Tüm gün bakıma kapat"}
              </button>
            )}

            <p className="muted small">Bu kapıdaki uçuşlar:</p>
            <div className="tbl-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Uçuş</th>
                    <th>Giriş</th>
                    <th>Çıkış</th>
                    <th>Müsait</th>
                  </tr>
                </thead>
                <tbody>
                  {gateFlights(selGate).map((f) => (
                    <tr
                      key={f.code}
                      className="click"
                      onClick={() => {
                        setSelGate(null);
                        setSelFlight(f.code);
                      }}
                    >
                      <td>
                        <strong>{f.code}</strong>
                      </td>
                      <td>{fmt(f.arr)}</td>
                      <td>{fmt(f.gate_out)}</td>
                      <td>{fmt(f.gate_free)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Drawer>
      )}
    </>
  );
}
