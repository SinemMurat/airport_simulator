import { useEffect, useMemo, useRef, useState } from "react";
import { Flight, State, api, fmt, gateName, shownTime } from "../api";
import { Group, Menu, Split } from "../components/Split";

type View = "board" | "track" | "tech";

interface Track {
  flight: Flight;
  planned_time: string | null;
  current_time: string;
  planned_gate: string | null;
  current_gate: string | null;
  boarding: string;
  is_remote: boolean;
  suspended: boolean;
  changes: { step: string; reason: string; what: string }[];
}

interface SearchRes {
  query: string;
  found: boolean;
  sorted_codes: string[];
  algorithms: { name: string; complexity: string; index: number; compares: number; time_us: number }[];
  traces: {
    binary: { idx: number; code: string; lo: number; hi: number }[];
    jump: { idx: number; code: string; phase: "block" | "linear" }[];
    linear_checked: number;
  };
}

interface SortRes {
  algorithm: string;
  elapsed_ms: number;
  counters: Record<string, number>;
  flights: Flight[];
}

interface Stab {
  bucket_range: string;
  algorithms: { algorithm: string; stable: boolean; violations: number }[];
  stable_example: { code: string; time: string; delay: number }[];
  unstable_example: { code: string; time: string; delay: number }[];
}

const SORTS = ["Merge Sort", "Quick Sort", "3-Way QuickSort", "Counting Sort"];

export default function PassengerView({ state }: { state: State }) {
  const [filter, setFilter] = useState<"ALL" | "KALKIS" | "INIS">("ALL");
  const [field, setField] = useState<"shown" | "delay" | "airline">("shown");
  const [algo, setAlgo] = useState("Merge Sort");
  const [sorted, setSorted] = useState<SortRes | null>(null);
  const [query, setQuery] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [track, setTrack] = useState<Track | null>(null);
  const [search, setSearch] = useState<SearchRes | null>(null);
  const [stab, setStab] = useState<Stab | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [limit, setLimit] = useState(30);
  const [view, setView] = useState<View>("board");
  const timer = useRef<number | undefined>(undefined);
  const viewRef = useRef<View>(view);
  viewRef.current = view;

  const contact = state.config.contact_gates;
  const shifted = useMemo(() => new Set(state.shifted_times.map((s) => s.code)), [state.shifted_times]);
  const suspended = useMemo(() => new Set(state.runway.suspended.map((s) => s.code)), [state.runway.suspended]);
  const changed = useMemo(() => new Set(state.ghost_diffs.map((d) => d.code)), [state.ghost_diffs]);

  const effAlgo = field === "airline" && algo === "Counting Sort" ? "Merge Sort" : algo;

  useEffect(() => {
    api<SortRes>("/api/flights/sort", {
      algorithm: effAlgo,
      field,
      descending: field === "delay",
    })
      .then(setSorted)
      .catch((e) => setMsg(e.message));
  }, [state.cursor, state.flights.length, field, effAlgo, state.summary.title]);

  useEffect(() => {
    if (!sel) {
      setTrack(null);
      return;
    }
    api<Track>("/api/flights/track?code=" + encodeURIComponent(sel))
      .then(setTrack)
      .catch((e) => setMsg(e.message));
  }, [sel, state.cursor, state.summary.title]);

  const onQuery = (v: string) => {
    const q = v.toUpperCase();
    setQuery(q);
    setMsg(null);
    window.clearTimeout(timer.current);
    if (!q.trim()) {
      setSearch(null);
      return;
    }
    timer.current = window.setTimeout(async () => {
      try {
        const r = await api<SearchRes>("/api/flights/search?code=" + encodeURIComponent(q.trim()));
        setSearch(r);
        if (r.found) {
          setSel(r.query);
          // Kullanıcı Teknik Ayrıntı sekmesindeyse sekmeden atma!
          if (viewRef.current !== "tech") {
            setView("track");
          }
        } else {
          setMsg(`"${q.trim()}" kodlu bir uçuş bulunamadı.`);
        }
      } catch (e: any) {
        setMsg(e.message);
      }
    }, 280);
  };

  const rows = (sorted?.flights ?? state.flights).filter(
    (f) => filter === "ALL" || f.op_type === filter
  );

  const statusOf = (f: Flight): { label: string; cls: string } => {
    if (suspended.has(f.code)) return { label: "Askıya alındı", cls: "bad" };
    if (f.urgent) return { label: "Acil", cls: "bad" };
    if (shifted.has(f.code)) return { label: "Ertelendi", cls: "late" };
    if (f.delay >= 15) return { label: "Gecikmeli", cls: "late" };
    return { label: "Zamanında", cls: "ok" };
  };

  const gateText = (code: string) => {
    const g = state.assignments[code];
    return g === undefined ? "-" : gateName(g, contact);
  };

  const loadStab = async () => setStab(await api<Stab>("/api/flights/stability"));

  const trackCard = track ? (
    <div className="track">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <div className="big">{track.flight.code}</div>
          <div className="muted">
            {track.flight.route} · {track.flight.ac} ·{" "}
            {track.flight.op_type === "INIS" ? "İniş" : "Kalkış"}
          </div>
        </div>
        <span className={"badge " + statusOf(track.flight).cls} style={{ fontSize: 13 }}>
          {statusOf(track.flight).label}
        </span>
      </div>

      <div className="grid2" style={{ gap: 14 }}>
        <div>
          <div className="muted small">
            {track.flight.op_type === "INIS" ? "İniş saati" : "Kalkış saati"}
          </div>
          <div style={{ fontSize: 28, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
            {track.current_time}
          </div>
          {track.planned_time && track.planned_time !== track.current_time && (
            <div className="muted small">
              Planlanan: <s>{track.planned_time}</s>
            </div>
          )}
        </div>
        <div>
          <div className="muted small">Atanan Kapı</div>
          <div style={{ fontSize: 28, fontWeight: 700 }}>{track.current_gate ?? "-"}</div>
          {track.planned_gate && track.planned_gate !== track.current_gate && (
            <div className="muted small">
              Planlanan: <s>{track.planned_gate}</s>
            </div>
          )}
        </div>
      </div>

      {track.suspended && (
        <div className="notice bad">
          Bu uçuş, acil iniş ön-rezervasyonu nedeniyle pist slotunu kaybetti. Yeni kalkış/iniş
          saati için havayolu danışma masasıyla görüşün.
        </div>
      )}

      {track.is_remote ? (
        <div className="notice">
          <strong>Otobüsle biniş ({track.current_gate}):</strong> Uçağınız açık park pozisyonunda.
          Lütfen biniş kapısına 15 dakika erken gidin.
        </div>
      ) : (
        <div className="notice ok">
          <strong>Köprülü kapıdan biniş ({track.current_gate}):</strong> Doğrudan yolcu köprüsüyle
          biniş yapılacaktır.
        </div>
      )}

      <div>
        <h4>Operasyonel Değişiklik Gerekçesi</h4>
        {track.changes.length === 0 ? (
          <p className="muted small" style={{ marginTop: 4 }}>
            Bu uçuşta başlangıç planına göre herhangi bir değişiklik bulunmuyor.
          </p>
        ) : (
          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
            {track.changes.map((c, i) => (
              <li key={i} className="small" style={{ marginBottom: 4 }}>
                <strong>{c.reason}</strong>
                {c.what ? ` — ${c.what}` : ""}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  ) : (
    <section className="card">
      <header>
        <div>
          <h3>Kişisel "Uçuşumu Takip Et" Kartı</h3>
        </div>      </header>
      <p className="muted">
        Sol kutuya uçuş kodunuzu yazın veya "Genel Uçuş Panosu (FIDS)" ekranından bir satıra
        tıklayın. Planlanan ve güncel saat, kapı, biniş tipi ve değişikliğin nedeni burada
        gösterilir.
      </p>
    </section>
  );

  return (
    <Split
      side={
        <>
          <Group title="Ekran">
            <Menu<View>
              value={view}
              onChange={setView}
              items={[
                { id: "board", name: "Genel Uçuş Panosu (FIDS)", note: "terminal ekranı" },
                { id: "track", name: "Uçuşumu Takip Et", note: "kişisel uçuş kartı" },
                { id: "tech", name: "Teknik Detay (Modül 3)", note: "arama izi & kararlılık" },
              ]}
            />
          </Group>

          <Group title="Uçuş Kodu Arama">
            <input
              type="text"
              style={{ width: "100%" }}
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              placeholder="Örn. TK2101"
            />
            {msg && (
              <div className="notice bad" style={{ marginTop: 8 }}>
                {msg}
              </div>
            )}
          </Group>

          <Group title="İniş / Kalkış Filtresi">
            <div className="seg col" style={{ width: "100%" }}>
              {(
                [
                  ["ALL", "Tüm uçuşlar"],
                  ["KALKIS", "Yalnızca kalkışlar"],
                  ["INIS", "Yalnızca inişler"],
                ] as const
              ).map(([k, t]) => (
                <button
                  key={k}
                  className={filter === k ? "on" : ""}
                  onClick={() => {
                    setFilter(k);
                    setLimit(30);
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
          </Group>

          <Group title="Sıralama Ölçütü">
            <div className="seg col" style={{ width: "100%" }}>
              {(
                [
                  ["shown", "Saate göre (artan)"],
                  ["delay", "Gecikmeye göre (azalan)"],
                  ["airline", "Havayoluna göre (A–Z)"],
                ] as const
              ).map(([k, t]) => (
                <button key={k} className={field === k ? "on" : ""} onClick={() => setField(k)}>
                  {t}
                </button>
              ))}
            </div>
          </Group>
        </>
      }
    >
      {view === "board" && (
        <section className="card" style={{ minHeight: 0 }}>
          <header>
            <div>
              <h3>Genel Uçuş Bilgi Panosu (FIDS)</h3>
              <p>
                Operasyon Masası’ndaki her müdahale, kapı değişimi ve rüzgâr ötelemesi anlık yansır
              </p>
            </div>
          </header>
          <div className="fids">
            <div className="tbl-wrap" style={{ border: 0, maxHeight: "none" }}>
              <table>
                <thead>
                  <tr>
                    <th>Saat</th>
                    <th>Uçuş</th>
                    <th>Rota</th>
                    <th>İşlem</th>
                    <th>Kapı</th>
                    <th>Durum</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, limit).map((f) => {
                    const st = statusOf(f);
                    const remote = state.assignments[f.code] >= contact;
                    return (
                      <tr
                        key={f.code}
                        className={"click" + (sel === f.code ? " sel" : "")}
                        onClick={() => {
                          setSel(f.code);
                          setQuery(f.code);
                          setView("track");
                        }}
                      >
                        <td className="mono">{fmt(shownTime(f))}</td>
                        <td>
                          <strong>{f.code}</strong>
                          {changed.has(f.code) && (
                            <span className="badge info" style={{ marginLeft: 6 }}>
                              Değişti
                            </span>
                          )}
                        </td>
                        <td>{f.route}</td>
                        <td>{f.op_type === "INIS" ? "İniş" : "Kalkış"}</td>
                        <td>
                          <strong>{gateText(f.code)}</strong>
                          {remote && (
                            <span className="badge" style={{ marginLeft: 6 }}>
                              Açık park
                            </span>
                          )}
                        </td>
                        <td>
                          <span className={"badge " + st.cls}>{st.label}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          {rows.length > limit && (
            <div style={{ marginTop: 10 }}>
              <button className="btn secondary small" onClick={() => setLimit(limit + 40)}>
                Daha fazla göster ({rows.length - limit} uçuş daha)
              </button>
            </div>
          )}
        </section>
      )}

      {view === "track" && trackCard}

      {view === "tech" && (
        <section className="card" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <header>
            <div>
              <h3>Teknik Detay Çekmecesi (Modül 3: Arama ve Sıralama)</h3>
              <p>
                Panodaki canlı veri üzerinde 3 arama ve 4 sıralama algoritmasının çalışma izi ve
                kararlılık kanıtı
              </p>
            </div>
          </header>

          {/* Aktif Sıralama Algoritması */}
          <div>
            <h4>Sıralama Algoritması Seçimi</h4>
            <div className="row" style={{ marginTop: 6 }}>
              <select value={algo} onChange={(e) => setAlgo(e.target.value)}>
                {SORTS.map((s2) => (
                  <option key={s2} value={s2} disabled={s2 === "Counting Sort" && field === "airline"}>
                    {s2}
                  </option>
                ))}
              </select>
            </div>
            {sorted && (
              <p className="muted small" style={{ marginTop: 6 }}>
                <strong>{sorted.algorithm}</strong> ile {sorted.flights.length} uçuş{" "}
                <strong>{sorted.elapsed_ms} ms</strong> içinde sıralandı (karşılaştırma:{" "}
                {sorted.counters.cmp}, takas: {sorted.counters.swap}, dizi erişimi:{" "}
                {sorted.counters.access}).
              </p>
            )}
          </div>          {/* 3 Arama Algoritması İz Zinciri */}
          {search ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <h4>
                Arama İz Zinciri: {search.query}{" "}
                <span className={"badge " + (search.found ? "ok" : "bad")}>
                  {search.found ? "Bulundu" : "Bulunamadı"}
                </span>
              </h4>
              <table>
                <thead>
                  <tr>
                    <th>Algoritma</th>
                    <th>Karmaşıklık</th>
                    <th className="num">Karşılaştırma</th>
                    <th className="num">Süre (µs)</th>
                  </tr>
                </thead>
                <tbody>
                  {search.algorithms.map((a2) => (
                    <tr key={a2.name}>
                      <td>{a2.name}</td>
                      <td>{a2.complexity}</td>
                      <td className="num">{a2.compares}</td>
                      <td className="num">{a2.time_us}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="notice info">
                <div className="small">
                  <strong>1) Linear Search:</strong> Sıralanmamış listede baştan sona{" "}
                  <strong>{search.traces.linear_checked}</strong> kayıt tarandı.
                </div>
                <div className="small" style={{ marginTop: 6 }}>
                  <strong>2) Jump Search (√N blok atlama → blok içi tarama):</strong>
                  <div className="mono" style={{ marginTop: 3 }}>
                    {search.traces.jump
                      .map((s2) => `${s2.code}[${s2.phase === "block" ? "blok" : "tara"}]`)
                      .join(" → ")}
                  </div>
                </div>
                <div className="small" style={{ marginTop: 6 }}>
                  <strong>3) Binary Search (sıralı listede ikiye bölme):</strong>
                  <div className="mono" style={{ marginTop: 3 }}>
                    {search.traces.binary.map((s2) => `${s2.code}[#${s2.idx}]`).join(" → ")}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="notice info">
              Linear, Jump ve Binary Search algoritmalarının baktığı kod zincirini görmek için sol
              kutuya bir uçuş kodu yazın (ör. <strong>{state.flights[0]?.code}</strong>).
            </div>
          )}

          {/* Kararlılık (Stability) Kanıtı */}
          <div>
            <h4>Kararlılık (Stability) Kanıtı</h4>
            <p className="muted small">
              Önce varış saatine, ardından 30 dakikalık gecikme dilimine göre sıralandığında aynı
              gecikme dilimindeki uçuşların saat sırasının korunup korunmadığı test edilir.
            </p>
            <button className="btn secondary small" style={{ marginTop: 8 }} onClick={loadStab}>
              Kararlılık testini çalıştır
            </button>
            {stab && (
              <div style={{ marginTop: 10 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Algoritma</th>
                      <th>Kararlı mı?</th>
                      <th className="num">Bozulan Sıra</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stab.algorithms.map((a2) => (
                      <tr key={a2.algorithm}>
                        <td>{a2.algorithm}</td>
                        <td>
                          <span className={"badge " + (a2.stable ? "ok" : "bad")}>
                            {a2.stable ? "Kararlı" : "Kararsız"}
                          </span>
                        </td>
                        <td className="num">{a2.violations}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="grid2" style={{ marginTop: 10, gap: 10 }}>
                  <div className="notice ok">
                    <div className="small">
                      <strong>Merge Sort ({stab.bucket_range}) — Saat sırası korunur:</strong>
                    </div>
                    <p className="mono" style={{ marginTop: 4 }}>
                      {stab.stable_example.map((x) => `${x.code} (${x.time})`).join("  |  ")}
                    </p>
                  </div>
                  <div className="notice bad">
                    <div className="small">
                      <strong>Quick Sort ({stab.bucket_range}) — Saat sırası bozulur:</strong>
                    </div>
                    <p className="mono" style={{ marginTop: 4 }}>
                      {stab.unstable_example.map((x) => `${x.code} (${x.time})`).join("  |  ")}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </Split>
  );
}