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
  { id: "gantt", name: "Kapı çizelgesi", note: "sürükle-bırak & Ghost Diff" },
  { id: "ops", name: "Operasyon müdahaleleri", note: "4 aksaklık + saatlik bakım" },
  { id: "schema", name: "Havalimanı şeması", note: "üstten bakış SVG" },
  { id: "runway", name: "Pist çizelgesi", note: "DP vs. Greedy" },
  { id: "setup", name: "Gün kurulumu & CSV", note: "profiller, kapı, politika" },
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

  // 4 Müdahale + Saatlik Bakım form durumları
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
  const codes = useMemo(
    () => state.flights.map((f) => f.code).filter((c) => !flightByCode.get(c)?.urgent),
    [state.flights, flightByCode]
  );

  const sf = selFlight ? flightByCode.get(selFlight) : undefined;
  const sum = state.summary;
  const runway = trap ?? state.runway;
  const changedGates = useMemo(
    () => state.ghost_diffs.filter((d) => d.gate_changed),
    [state.ghost_diffs]
  );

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
      kapi_bos: fmt(f.gate_free),
      gecikme_dk: f.delay,
      oncelik: f.prio,
    }));
    downloadText("gun_sonu_plani.csv", toCsv(rows));
  };

  const tooltipPeak = `${state.peak.time_str} saatinde ${state.peak.depth} uçak aynı anda kapı talep ediyor`;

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
            <Group title="Çalışma Görünümü">
              <Menu items={VIEWS} value={view} onChange={setView} />
            </Group>

            <Group title="Karar Geçmişi & Dışa Aktarım">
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
              <div className="row" style={{ marginTop: 10 }}>
                <button className="btn secondary small" onClick={exportPlan}>
                  Planı indir (CSV)
                </button>
                <a
                  className="btn secondary small"
                  href={API_BASE + "/api/session/report"}
                  download="aocc_ozet_rapor.md"
                >
                  Özet rapor (.md)
                </a>
              </div>
            </Group>
          </>
        }
      >
        {/* KPI Metrik Şeridi */}
        <div className="kpi-row">
          <div className="kpi" title={tooltipPeak}>
            <div className="lbl">Toplam Uçuş</div>
            <div className="val">{m.flight_count}</div>
            <div className="sub">
              En yoğun an: {state.peak.time_str} ({state.peak.depth} uçak)
            </div>
          </div>
          <div className="kpi">
            <div className="lbl">Kullanılan Kapı / Depth</div>
            <div className="val">
              {m.used_gates} <span className="small muted">/ {m.depth}</span>
            </div>
            <div className="sub">
              {cfg.contact_gates} köprülü · {state.maintenance_windows.length} bakım kaydı
            </div>
          </div>
          <div className="kpi">
            <div className="lbl">Köprülü / Açık Park</div>
            <div className="val">
              {m.bridge_flights} <span className="small muted">/ {m.remote_flights}</span>
            </div>
            <div className="sub">
              {m.remote_flights > 0
                ? `${m.remote_flights} uçuş otobüsle binişte`
                : "Tüm uçuşlar körükte"}
            </div>
          </div>
          <div className="kpi">
            <div className="lbl">Pist Politikası ({cfg.runway_policy})</div>
            <div className="val">
              {state.runway.dp_prio} <span className="small muted">puan</span>
            </div>
            <div className="sub">
              Greedy sapması: %{state.runway.deviation_pct}
            </div>
          </div>
        </div>

        {/* Önce -> Sonra Operasyon Özet Şeridi */}
        <div className={"strip" + (m.conflict_count > 0 ? " conflict" : "")}>
          <div style={{ flex: 1, minWidth: 260 }}>
            <strong>{sum.title}</strong>
            <p>{sum.detail}</p>
            <div className="chips" style={{ marginTop: 6 }}>
              {sum.gate_changes > 0 && (
                <span className="chip amber">{sum.gate_changes} kapı değişti</span>
              )}
              {sum.time_shifts > 0 && (
                <span className="chip amber">{sum.time_shifts} uçuş saati etkilendi</span>
              )}
              {sum.suspended_count > 0 && (
                <span className="chip red">{sum.suspended_count} uçuş askıya alındı</span>
              )}
              {sum.remote_delta !== 0 && (
                <span className={sum.remote_delta > 0 ? "chip amber" : "chip green"}>
                  Açık park değişimi: {sum.remote_delta > 0 ? `+${sum.remote_delta}` : sum.remote_delta}
                </span>
              )}
            </div>
          </div>
          <div className="row" style={{ alignItems: "center" }}>
            <span className={"badge " + (m.conflict_count ? "bad" : "ok")}>
              {m.conflict_count ? `${m.conflict_count} Çakışma` : "0 Çakışma"}
            </span>
            {m.conflict_count > 0 ? (
              <>
                <button
                  className="btn danger small"
                  disabled={busy}
                  onClick={() => run("/api/ops/resolve-conflicts", { strategy: "min_heap" })}
                >
                  Planı Çöz (Min-Heap)
                </button>
                <button
                  className="btn secondary small"
                  disabled={busy}
                  onClick={() => run("/api/ops/resolve-conflicts", { strategy: "repair" })}
                >
                  Yalnızca Onar
                </button>
              </>
            ) : (
              m.used_gates > m.depth && (
                <button
                  className="btn secondary small"
                  disabled={busy}
                  title="Tüm günü algos.gate_heap() ile sıfırdan yeniden dağıtır"
                  onClick={() => run("/api/ops/resolve-conflicts", { strategy: "min_heap" })}
                >
                  Min-Heap ile Yeniden Optimize Et
                </button>
              )
            )}
          </div>
        </div>

        {/* Değişen Kapılar & Kayan Saatler Özeti */}
        {(changedGates.length > 0 || state.shifted_times.length > 0) && (
          <details>
            <summary>
              Önce → Sonra Değişiklik Listesi ({changedGates.length} kapı değişikliği,{" "}
              {state.shifted_times.length} saat ötelemesi)
            </summary>
            {changedGates.length > 0 && (
              <div style={{ marginBottom: state.shifted_times.length > 0 ? 10 : 0 }}>
                <div className="small muted" style={{ marginBottom: 4 }}>
                  Kapısı değişen uçuşlar:
                </div>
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
                      <th>Pist Saati</th>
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
                <p>Hazır bir gün profili seçin veya kendi CSV uçuş listenizi yükleyin</p>
              </div>
            </header>
            <h4 style={{ marginBottom: 8 }}>Hazır Gün Profilleri (Tohumlu Gerçekçi Veri)</h4>
            <div className="grid3" style={{ marginBottom: 18 }}>
              {resetBtn("sakin", "Sakin gün", "60 uçuş · dengeli dağılım")}
              {resetBtn("yogun", "Yoğun yaz günü", "100 uçuş · Hub Wave aktarma dalgaları")}
              {resetBtn("rotarli", "Rötarlı gün", "110 uçuş · yüksek gecikme yoğunluğu")}
            </div>

            <h4 style={{ marginBottom: 8 }}>Dışarıdan CSV Yükleme</h4>
            <div className="row" style={{ marginBottom: 18 }}>
              <label className="btn secondary" style={{ cursor: "pointer" }}>
                CSV dosyası yükle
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
                Örnek CSV şablonu indir
              </a>
            </div>

            <h4 style={{ marginBottom: 8 }}>Fiziksel Kapasite ve Pist Politikası</h4>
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
                Varsayılan tampon süresi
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
                    DP (maksimum öncelik puanı)
                  </button>
                  <button
                    className={cfg.runway_policy === "Greedy" ? "on" : ""}
                    onClick={() => run("/api/session/policy", { runway_policy: "Greedy" })}
                  >
                    Greedy (maksimum uçuş sayısı)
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
                Geniş gövdeli uçaklar (A330, B77W) yalnızca G1–G4 köprülü kapılarına yanaşsın
              </label>
            </div>
          </section>
        )}

        {/* Görünüm 2: 4 Operasyon Müdahalesi + Saatlik Kapı Bakımı */}
        {view === "ops" && (
          <section className="card">
            <header>
              <div>
                <h3>Operasyon Müdahaleleri ve Saatlik Bakım</h3>
                <p>Bir müdahale uyguladığınızda etki Kapı Çizelgesi’nde Ghost Diff ile açılır</p>
              </div>
            </header>
            <div className="grid2">
              <div className="ops-card">
                <h4>
                  <span className="num">1</span>Saatlik Temizlik / Tampon Artışı
                </h4>
                <p>
                  Seçilen saat dilimindeki uçuşların hazırlık tamponu uzar (gate_free ileri kayar).
                </p>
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
                  Tampon artışını uygula
                </button>
              </div>

              <div className="ops-card">
                <h4>
                  <span className="num">2</span>30 Dakikalık Yan Rüzgâr Bildirimi
                </h4>
                <p>
                  [W, W+30) penceresindeki inişler ve kalkışlar 30 dk ötelenir; inişlerde kapı
                  girişi kayar, kalkışlarda kapıda kalış uzar.
                </p>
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
                  Yan rüzgârı uygula
                </button>
              </div>

              <div className="ops-card">
                <h4>
                  <span className="num">3</span>Kuleden Acil İniş Bildirimi
                </h4>
                <p>
                  Acil uçak puan yarışına sokulmaz; piste ve uygun bir köprülü kapıya kilitlenir,
                  çakışan uçuşlar askıya alınır veya kaydırılır.
                </p>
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
                  <span className="num">4</span>Tek Uçuşta Bagaj Arızası (+25 dk)
                </h4>
                <p>
                  Seçilen uçağın kalkışı 25 dk uzar; yalnızca mevcut kapısında çakışma doğarsa
                  uygun boş kapıya aktarılır.
                </p>
                <label className="field">
                  Uçuş kodu
                  <input
                    type="text"
                    list="codes"
                    placeholder="Örn. TK2101"
                    value={bagCode}
                    onChange={(e) => setBagCode(e.target.value.toUpperCase())}
                  />
                  <datalist id="codes">
                    {codes.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </label>
                <button
                  className="btn"
                  disabled={busy || !flightByCode.has(bagCode)}
                  onClick={() =>
                    apply("/api/ops/baggage-delay", {
                      code: bagCode,
                      extra_min: 25,
                      auto_move: true,
                    })
                  }
                >
                  Bagaj arızasını uygula
                </button>
              </div>
            </div>

            {/* Saatlik Kapı Bakımı */}
            <div className="ops-card" style={{ marginTop: 16 }}>
              <h4>
                <span className="num">5</span>Saatlik Kapı Bakım Penceresi
              </h4>
              <p>
                Seçtiğiniz köprülü kapıyı yalnızca belirli bir saat aralığında bakıma kapatabilir
                veya mevcut bakım penceresini kaldırabilirsiniz.
              </p>
              <div className="toolbar">
                <label className="field">
                  Köprülü kapı
                  <select value={maintGate} onChange={(e) => setMaintGate(+e.target.value)}>
                    {Array.from({ length: cfg.contact_gates }, (_, g) => (
                      <option key={g} value={g}>
                        {gateLabel(g)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Bakım başlangıç
                  <select value={maintStart} onChange={(e) => setMaintStart(+e.target.value)}>
                    {timeOptions(30, 1410).map((o) => (
                      <option key={o.v} value={o.v}>
                        {o.t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Bakım bitiş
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
                  Saatlik bakımı uygula
                </button>
              </div>
              {state.maintenance_windows.length > 0 && (
                <div className="chips" style={{ marginTop: 10 }}>
                  {state.maintenance_windows.map((w, idx) => (
                    <button
                      key={`${w.gate}-${w.start}-${w.end}-${idx}`}
                      className="chip amber"
                      style={{ cursor: "pointer" }}
                      disabled={busy}
                      title="Kaldırmak için tıklayın"
                      onClick={() =>
                        run("/api/ops/toggle-maintenance", {
                          gate_idx: w.gate,
                          start_min: w.start,
                          end_min: w.end,
                        })
                      }
                    >
                      {gateLabel(w.gate)}: {fmt(w.start)}–{fmt(w.end)} ×
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Görünüm 3: Kapı Çizelgesi (Gantt) */}
        {view === "gantt" && (
          <section className="card">
            <header>
              <div>
                <h3>Kapı Zaman Çizelgesi (Gantt)</h3>
                <p>
                  Uçuşları fareyle başka saat veya kapıya sürükleyebilir, kapı adına tıklayarak
                  tüm gün bakıma alabilirsiniz
                </p>
              </div>
              <div className="row">
                <label className="small" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={showGhost}
                    onChange={(e) => setShowGhost(e.target.checked)}
                  />
                  Önceki konum izi (Ghost Diff)
                </label>
              </div>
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

        {/* Görünüm 4: Havalimanı Şeması */}
        {view === "schema" && (
          <section className="card">
            <header>
              <div>
                <h3>Üstten Bakış Havalimanı Şeması</h3>
                <p>Seçilen dakikada hangi uçakların kapılarda ve açık parklarda olduğunu görün</p>
              </div>
              <div className="row" style={{ alignItems: "center" }}>
                <span className="small muted">Saat: <strong>{fmt(minute)}</strong></span>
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
                <h3>Pist Zaman Çizelgesi (DP vs. Greedy)</h3>
                <p>
                  Weighted Interval Scheduling (DP) ile Activity Selection (Greedy) karşılaştırması
                </p>
              </div>
              <div className="row">
                <div className="seg">
                  {(["Both", "DP", "Greedy"] as const).map((opt) => (
                    <button
                      key={opt}
                      className={mode === opt ? "on" : ""}
                      onClick={() => setMode(opt)}
                    >
                      {opt === "Both" ? "İkisi birlikte" : opt}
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
                    }}
                  >
                    Greedy Tuzak Senaryosu
                  </button>
                )}
              </div>
            </header>
            <RunwayTimeline runway={runway} mode={mode} />
          </section>
        )}
      </Split>

      {/* Uçuş Detay Çekmecesi */}
      {sf && (
        <Drawer
          title={`${sf.code} · ${sf.route}`}
          onClose={() => setSelFlight(null)}
        >
          <div className="stack">
            <p>
              <strong>Kapı:</strong>{" "}
              {gateName(state.assignments[sf.code], cfg.contact_gates)}
            </p>
            <p>
              <strong>Uçak / Tip:</strong> {sf.ac} ({sf.wake === "H" ? "Geniş gövde" : "Dar gövde"}) ·{" "}
              {sf.op_type === "INIS" ? "İniş" : "Kalkış"}
            </p>
            <p>
              <strong>Kapı Penceresi:</strong> {fmt(sf.arr)} – {fmt(sf.gate_out)} (Boşalma:{" "}
              {fmt(sf.gate_free)})
            </p>
            <p>
              <strong>Pist Slotu:</strong> {fmt(sf.rw_start)} – {fmt(sf.rw_end)}
            </p>
            <p>
              <strong>Gecikme / Öncelik:</strong> {sf.delay} dk · {sf.prio} puan
            </p>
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
          title={gateName(selGate, cfg.contact_gates)}
          onClose={() => setSelGate(null)}
        >
          <div className="stack">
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
            <div className="tbl-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Uçuş</th>
                    <th>Saat</th>
                    <th>Uçak</th>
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
                      <td>
                        {fmt(f.arr)}–{fmt(f.gate_out)}
                      </td>
                      <td>{f.ac}</td>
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