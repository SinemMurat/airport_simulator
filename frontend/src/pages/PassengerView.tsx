import { useEffect, useMemo, useRef, useState } from "react";
import { Flight, State, api, fmt, gateName, shownTime } from "../api";
import Drawer from "../components/Drawer";
import { Group, Menu, Split } from "../components/Split";

type View = "board" | "tech";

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
          if (viewRef.current === "board") setSel(r.query);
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
    if (suspended.has(f.code)) return { label: "Askıda", cls: "bad" };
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

  const jumpBlocks = search?.traces.jump.filter((s) => s.phase === "block") ?? [];
  const jumpLinear = search?.traces.jump.filter((s) => s.phase === "linear") ?? [];

  return (
    <>
      <Split
        side={
          <>
            <Group title="Görünüm">
              <Menu<View>
                value={view}
                onChange={setView}
                items={[
                  { id: "board", name: "Yayın Panosu", note: "terminale yansıyan liste" },
                  { id: "tech", name: "Arama ve Sıralama Testi", note: "algoritma adımları" },
                ]}
              />
            </Group>

            <Group title="Uçuş Kodu Ara">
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

            {view === "board" && (
              <>
                <Group title="Listele">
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

                <Group title="Sırala">
                  <div className="seg col" style={{ width: "100%" }}>
                    {(
                      [
                        ["shown", "Saate göre"],
                        ["delay", "Gecikmeye göre"],
                        ["airline", "Havayoluna göre"],
                      ] as const
                    ).map(([k, t]) => (
                      <button key={k} className={field === k ? "on" : ""} onClick={() => setField(k)}>
                        {t}
                      </button>
                    ))}
                  </div>
                </Group>
              </>
            )}
          </>
        }
      >
        {view === "board" && (
          <section className="card" style={{ minHeight: 0 }}>
            <header>
              <div>
                <h3>Terminal Yayın Panosu (FIDS Önizlemesi)</h3>
                <p>
                  Operasyon Masası’ndaki kararların terminal ekranlarına anlık yansıması · Duyuru
                  önizlemesi için bir uçuşa tıklayın
                </p>
              </div>
            </header>
            <div className="fids-light">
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
                          onClick={() => setSel(f.code)}
                        >
                          <td className="mono">{fmt(shownTime(f))}</td>
                          <td>
                            <strong>{f.code}</strong>
                            {changed.has(f.code) && (
                              <span className="badge info" style={{ marginLeft: 6 }}>
                                Güncellendi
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
                  Daha fazla göster ({rows.length - limit} uçuş)
                </button>
              </div>
            )}
          </section>
        )}

        {view === "tech" && (
          <section className="card" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <header>
              <div>
                <h3>Arama ve Sıralama Testi</h3>
                <p>Pano verisi üzerinde 3 arama ve 4 sıralama algoritmasının canlı analizi</p>
              </div>
            </header>

            <div>
              <h4>Sıralama Algoritması</h4>
              <div className="row" style={{ marginTop: 6 }}>
                <select value={algo} onChange={(e) => setAlgo(e.target.value)}>
                  {SORTS.map((s2) => (
                    <option
                      key={s2}
                      value={s2}
                      disabled={s2 === "Counting Sort" && field === "airline"}
                    >
                      {s2}
                    </option>
                  ))}
                </select>
              </div>
              {sorted && (
                <p className="muted small" style={{ marginTop: 6 }}>
                  <strong>{sorted.algorithm}</strong>: {sorted.flights.length} uçuş{" "}
                  <strong>{sorted.elapsed_ms} ms</strong> içinde sıralandı ({sorted.counters.cmp}{" "}
                  karşılaştırma, {sorted.counters.swap} takas).
                </p>
              )}
            </div>

            {search ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <h4>
                  Arama Sonucu: {search.query}{" "}
                  <span className={"badge " + (search.found ? "ok" : "bad")}>
                    {search.found ? "Bulundu" : "Bulunamadı"}
                  </span>
                </h4>
                <table>
                  <thead>
                    <tr>
                      <th>Algoritma</th>
                      <th>Karmaşıklık</th>
                      <th className="num">Bakılan Kayıt</th>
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
                    <strong>Linear Search:</strong> Baştan sona{" "}
                    <strong>{search.traces.linear_checked}</strong> kayıt kontrol edildi.
                  </div>
                  <div className="small" style={{ marginTop: 6 }}>
                    <strong>Jump Search:</strong> Blok atlama:{" "}
                    <span className="mono">{jumpBlocks.map((s) => s.code).join(" → ")}</span>
                    {jumpLinear.length > 0 && (
                      <>
                        {" · "}Blok içi:{" "}
                        <span className="mono">{jumpLinear.map((s) => s.code).join(" → ")}</span>
                      </>
                    )}
                  </div>
                  <div className="small" style={{ marginTop: 6 }}>
                    <strong>Binary Search:</strong>{" "}
                    <span className="mono">
                      {search.traces.binary.map((s) => s.code).join(" → ")}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="notice info">
                Arama adımlarını görmek için sol kutuya bir uçuş kodu yazın (ör.{" "}
                <strong>{state.flights[0]?.code}</strong>).
              </div>
            )}

            <div>
              <h4>Kararlılık Kanıtı</h4>
              <p className="muted small">
                Aynı gecikme dilimindeki uçuşların saat sırası korunuyor mu?
              </p>
              <button className="btn secondary small" style={{ marginTop: 8 }} onClick={loadStab}>
                Testi çalıştır
              </button>
              {stab && (
                <div style={{ marginTop: 10 }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Algoritma</th>
                        <th>Sonuç</th>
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
                        <strong>Merge Sort ({stab.bucket_range}) — Sıra korunur:</strong>
                      </div>
                      <p className="mono" style={{ marginTop: 4 }}>
                        {stab.stable_example.map((x) => `${x.code} (${x.time})`).join(" | ")}
                      </p>
                    </div>
                    <div className="notice bad">
                      <div className="small">
                        <strong>Quick Sort ({stab.bucket_range}) — Sıra bozulur:</strong>
                      </div>
                      <p className="mono" style={{ marginTop: 4 }}>
                        {stab.unstable_example.map((x) => `${x.code} (${x.time})`).join(" | ")}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}
      </Split>

      {/* Sağ Çekmece: Pano Duyuru Önizlemesi (Operatör Görünümü) */}
      {track && (
        <Drawer title={`Pano Duyuru Önizlemesi · ${track.flight.code}`} onClose={() => setSel(null)}>
          <div className="preview-box">
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div className="big">{track.flight.code}</div>
                <div className="muted small">
                  {track.flight.route} · {track.flight.ac} ·{" "}
                  {track.flight.op_type === "INIS" ? "İniş" : "Kalkış"}
                </div>
              </div>
              <span className={"badge " + statusOf(track.flight).cls}>
                {statusOf(track.flight).label}
              </span>
            </div>

            <div className="grid2" style={{ gap: 12 }}>
              <div>
                <div className="muted small">
                  {track.flight.op_type === "INIS" ? "İniş Saati" : "Kalkış Saati"}
                </div>
                <div style={{ fontSize: 22, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                  {track.current_time}
                </div>
                {track.planned_time && track.planned_time !== track.current_time && (
                  <div className="muted small">
                    İlk plan: <s>{track.planned_time}</s>
                  </div>
                )}
              </div>
              <div>
                <div className="muted small">Yayınlanan Kapı</div>
                <div style={{ fontSize: 22, fontWeight: 700 }}>{track.current_gate ?? "-"}</div>
                {track.planned_gate && track.planned_gate !== track.current_gate && (
                  <div className="muted small">
                    İlk plan: <s>{track.planned_gate}</s>
                  </div>
                )}
              </div>
            </div>
          </div>

          {track.suspended && (
            <div className="notice bad">
              Acil iniş nedeniyle pist sırası ertelendi — panoda "Askıda" uyarısı gösterilir.
            </div>
          )}

          {track.is_remote ? (
            <div className="notice">
              <strong>Otobüsle Biniş ({track.current_gate}):</strong> Panoda "Açık park — kapıya 15
              dk erken gidin" uyarısı yayınlanır.
            </div>
          ) : (
            <div className="notice ok">
              <strong>Köprülü Kapı ({track.current_gate}):</strong> Normal biniş bilgisi yayınlanır.
            </div>
          )}

          <div>
            <h4>Değişiklik Geçmişi</h4>
            {track.changes.length === 0 ? (
              <p className="muted small" style={{ marginTop: 4 }}>
                Başlangıç planına göre bir değişiklik yok.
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
        </Drawer>
      )}
    </>
  );
}