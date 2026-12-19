import { ReactNode, useState } from "react";
import { api, downloadText, toCsv } from "../api";
import LineChart, { Series } from "../components/LineChart";
import AlgorithmXRay from "../components/AlgorithmXRay";
import { Group, Menu, Split } from "../components/Split";

type Tab = "gate" | "runway" | "sort" | "search" | "graph" | "xray";
type Metric = "time" | "mem" | "cmp";

const TABS: { id: Tab; name: string; note: string }[] = [
  { id: "gate", name: "Kapı planlama", note: "Lineer vs. Min-Heap" },
  { id: "runway", name: "Pist planlama", note: "Greedy vs. DP" },
  { id: "sort", name: "Sıralama", note: "4 algoritma" },
  { id: "search", name: "Arama", note: "Başabaş noktası" },
  { id: "graph", name: "Taksi Rotası (Graf)", note: "Dijkstra & Floyd-Warshall" },
  { id: "xray", name: "Adım Adım Çalışma", note: "Min-Heap & DP" },
];

const PRESETS: Record<string, number[]> = {
  "Hızlı (100 – 5.000)": [100, 1000, 5000],
  "Standart (100 – 10.000)": [100, 1000, 5000, 10000],
  "Tam Ölçek (100 – 50.000)": [100, 1000, 5000, 10000, 50000],
};

const GRAPH_PRESETS: Record<string, number[]> = {
  "Hızlı (250 – 1.000)": [250, 500, 1000],
  "Standart (250 – 4.000)": [250, 500, 1000, 2000, 4000],
  "Geniş (250 – 6.000)": [250, 500, 1000, 2000, 4000, 6000],
};

const C = ["#3b9cf5", "#d12465", "#10b981", "#f59e0b", "#6366f1", "#64748b"];
interface Card {
  algorithm: string;
  theoretical: string;
  expected_b?: string;
  measured_b: number | null;
}

function verdict(c: Card): { text: string; cls: string } {
  if (c.measured_b === null || c.measured_b === undefined) {
    return { text: "Ölçüm yok", cls: "gray" };
  }
  const src = `${c.expected_b ?? ""} ${c.theoretical}`;
  const nums = (
    src.match(/b\s*≈\s*([\d.]+)(?:\s*-\s*([\d.]+))?|~\s*([\d.]+)(?:\s*-\s*([\d.]+))?/) ?? []
  )
    .slice(1)
    .filter(Boolean)
    .map(Number);
  if (!nums.length) return { text: "Karşılaştırın", cls: "gray" };
  const lo = Math.min(...nums);
  const hi = Math.max(...nums);
  return c.measured_b >= lo - 0.4 && c.measured_b <= hi + 0.4
    ? { text: "Teoriyle uyumlu", cls: "green" }
    : { text: "Sapma var (küçük N gürültüsü)", cls: "amber" };
}

function ReportCard({ cards }: { cards: Card[] }) {
  return (
    <div>
      <h4>Büyüme Hızı Karşılaştırması (Doubling)</h4>
      <p className="muted small">
        Veri büyüdükçe sürenin ne kadar arttığını gösterir (b ≈ 1 doğrusal, b ≈ 2 karesel).
      </p>
      <table style={{ marginTop: 6 }}>
        <thead>
          <tr>
            <th>Algoritma</th>
            <th>Teorik</th>
            <th>Beklenen b</th>
            <th className="num">Ölçülen b</th>
            <th>Sonuç</th>
          </tr>
        </thead>
        <tbody>
          {cards.map((c) => {
            const v = verdict(c);
            return (
              <tr key={c.algorithm}>
                <td>
                  <strong>{c.algorithm}</strong>
                </td>
                <td>{c.theoretical}</td>
                <td>{c.expected_b ?? "-"}</td>
                <td className="num">{c.measured_b ?? "-"}</td>
                <td>
                  <span className={"chip " + v.cls}>{v.text}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ChartPanel({
  metric,
  setMetric,
  scaleMode,
  setScaleMode,
  allowCmp,
  timeSeries,
  memSeries,
  cmpSeries,
  xTitle = "Kayıt sayısı (N)",
  timeYTitle,
}: {
  metric: Metric;
  setMetric: (m: Metric) => void;
  scaleMode: "linear" | "log";
  setScaleMode: (s: "linear" | "log") => void;
  allowCmp?: boolean;
  timeSeries: Series[];
  memSeries: Series[];
  cmpSeries?: Series[];
  xTitle?: string;
  timeYTitle: string;
}) {
  const hasMem = memSeries.some((s) => s.pts.some((p) => typeof p[1] === "number" && p[1] > 0));
  const activeSeries =
    metric === "mem" ? memSeries : metric === "cmp" && cmpSeries ? cmpSeries : timeSeries;
  const activeY =
    metric === "mem"
      ? "Tepe Bellek (KB)"
      : metric === "cmp"
      ? "Ortalama karşılaştırma"
      : timeYTitle;

  return (
    <div>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <div className="seg" aria-label="Metrik seçimi">
          <button className={metric === "time" ? "on" : ""} onClick={() => setMetric("time")}>
            Süre
          </button>
          {hasMem && (
            <button className={metric === "mem" ? "on" : ""} onClick={() => setMetric("mem")}>
              Bellek (KB)
            </button>
          )}
          {allowCmp && (
            <button className={metric === "cmp" ? "on" : ""} onClick={() => setMetric("cmp")}>
              Karşılaştırma
            </button>
          )}
        </div>
        <div className="seg" aria-label="Ölçek seçimi">
          <button
            className={scaleMode === "linear" ? "on" : ""}
            onClick={() => setScaleMode("linear")}
          >
            Normal
          </button>
          <button className={scaleMode === "log" ? "on" : ""} onClick={() => setScaleMode("log")}>
            Log-Log
          </button>
        </div>
      </div>

      <LineChart
        series={activeSeries}
        log={scaleMode === "log"}
        xTitle={scaleMode === "log" ? xTitle + " (log)" : xTitle}
        yTitle={scaleMode === "log" ? activeY + " (log)" : activeY}
      />
    </div>
  );
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section className="card" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <header>
        <div>
          <h3>{title}</h3>
          {hint && <p>{hint}</p>}
        </div>
      </header>
      {children}
    </section>
  );
}

function RawTable({ rows, name }: { rows: Record<string, any>[]; name: string }) {
  if (!rows?.length) return null;
  const cols = Object.keys(rows[0]);
  const cell = (v: any) =>
    v === null || v === undefined
      ? "-"
      : typeof v === "number"
      ? Math.abs(v) < 0.01 && v !== 0
        ? v.toExponential(2)
        : Number.isInteger(v)
        ? v.toLocaleString("tr-TR")
        : +v.toFixed(4)
      : String(v);
  return (
    <details>
      <summary>Ham Ölçüm Tablosu ve CSV</summary>
      <div className="row" style={{ marginBottom: 8 }}>
        <button className="btn secondary small" onClick={() => downloadText(name + ".csv", toCsv(rows))}>
          CSV indir
        </button>
      </div>
      <div className="tbl-wrap">
        <table>
          <thead>
            <tr>
              {cols.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {cols.map((c) => (
                  <td key={c} className={typeof r[c] === "number" ? "num" : ""}>
                    {cell(r[c])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export default function BenchmarkLab() {
  const [tab, setTab] = useState<Tab>("gate");
  const [metric, setMetric] = useState<Metric>("time");
  const [scaleMode, setScaleMode] = useState<"linear" | "log">("linear");
  const [preset, setPreset] = useState("Standart (100 – 10.000)");
  const [gpreset, setGpreset] = useState("Standart (250 – 4.000)");
  const [sortDist, setSortDist] = useState("normal");
  const [sortKey, setSortKey] = useState("Gecikme (delay)");
  const [dblAlgo, setDblAlgo] = useState("Merge Sort");
  const [data, setData] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async (kind: Tab, path: string, body: unknown) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api(path, body);
      setData((prev) => ({ ...prev, [kind]: r }));
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const sizes = PRESETS[preset];
  const d = data[tab];

  const bySeries = (rows: any[], nameKey: string, xKey: string, yKey: string): Series[] => {
    const names = Array.from(new Set(rows.map((r) => r[nameKey])));
    return names.map((n, i) => ({
      name: String(n),
      color: C[i % C.length],
      pts: rows
        .filter((r) => r[nameKey] === n)
        .map((r) => [r[xKey], r[yKey]] as [number, number | null]),
    }));
  };

  return (
    <Split
      side={
        <>
          <Group title="Ölçüm Seçimi">
            <Menu<Tab>
              value={tab}
              onChange={(t) => {
                setTab(t);
                setMetric("time");
                setErr(null);
              }}
              items={TABS}
            />
          </Group>

          <Group title="Ayarlar">
            {tab !== "graph" && tab !== "xray" && (
              <div className="card toolbar">
                <label className="field">
                  Veri Büyüklüğü
                  <select value={preset} onChange={(e) => setPreset(e.target.value)}>
                    {Object.keys(PRESETS).map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>

                {tab === "sort" && (
                  <>
                    <label className="field">
                      Veri Dağılımı
                      <select value={sortDist} onChange={(e) => setSortDist(e.target.value)}>
                        <option value="normal">Rastgele</option>
                        <option value="hub">Yoğun dalga</option>
                        <option value="sorted">Zaten sıralı</option>
                        <option value="reverse">Ters sıralı</option>
                        <option value="repeated">Çok tekrarlı</option>
                      </select>
                    </label>
                    <label className="field">
                      Sıralama Alanı
                      <select value={sortKey} onChange={(e) => setSortKey(e.target.value)}>
                        <option>Gecikme (delay)</option>
                        <option>Varış Saati (arr)</option>
                        <option>Öncelik Puanı (prio)</option>
                      </select>
                    </label>
                    <label className="field">
                      Büyüme Analizi (Doubling)
                      <select value={dblAlgo} onChange={(e) => setDblAlgo(e.target.value)}>
                        <option>Merge Sort</option>
                        <option>Quick Sort</option>
                        <option>3-Way QuickSort</option>
                        <option>Counting Sort</option>
                      </select>
                    </label>
                  </>
                )}

                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => {
                    if (tab === "gate") run("gate", "/api/bench/gate", { sizes, dist: "hub" });
                    if (tab === "runway") run("runway", "/api/bench/runway", { sizes });
                    if (tab === "sort")
                      run("sort", "/api/bench/sort", {
                        sizes,
                        dist: sortDist,
                        key_label: sortKey,
                        doubling_algorithm: dblAlgo,
                      });
                    if (tab === "search")
                      run("search", "/api/bench/search", { sizes, trials: 100 });
                  }}
                >
                  {busy ? "Ölçülüyor..." : "Ölçümü Başlat"}
                </button>
                {busy && <span className="spinner small">Büyük boyutlar birkaç saniye sürebilir.</span>}
              </div>
            )}

            {tab === "graph" && (
              <div className="card toolbar">
                <label className="field">
                  Graf Boyutu (Düğüm)
                  <select value={gpreset} onChange={(e) => setGpreset(e.target.value)}>
                    {Object.keys(GRAPH_PRESETS).map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() =>
                    run("graph", "/api/bench/graph", {
                      sizes: GRAPH_PRESETS[gpreset],
                      floyd_sizes: [30, 60, 90, 120],
                    })
                  }
                >
                  {busy ? "Ölçülüyor..." : "Ölçümü Başlat"}
                </button>
              </div>
            )}

            {tab === "xray" && (
              <p className="muted small">
                Min-Heap ve DP algoritmalarının adım adım çalışmasını sağ panelde inceleyebilirsiniz.
              </p>
            )}
          </Group>

          <p className="muted small">
            Süre, bellek ve işlem sayısı birbirini etkilememesi için ayrı koşularda ölçülür.
          </p>
        </>
      }
    >
      {err && (
        <div className="banner err">
          <h4>Ölçüm Hatası</h4>
          <p className="small">{err}</p>
        </div>
      )}

      {tab === "gate" && (
        <Section
          title="Kapı Planlama: Lineer Tarama vs. Min-Heap"
          hint="Uçuş sayısı arttıkça gereken kapı sayısı büyür ve Min-Heap’in hız avantajı ortaya çıkar."
        >
          {!d ? (
            <p className="muted">Sol panelden "Ölçümü Başlat" butonuna basın.</p>
          ) : (
            <>
              {d.speedup_summary && (
                <>
                  <div className="chips" style={{ marginTop: 0 }}>
                    <span className="chip">
                      N = {d.speedup_summary.compared_n.toLocaleString("tr-TR")}: İkisi de{" "}
                      {d.speedup_summary.heap_k} kapı buldu
                    </span>
                    <span className="chip green">
                      Min-Heap {d.speedup_summary.speedup_x} kat daha hızlı
                    </span>
                  </div>
                  {d.speedup_summary.linear_skipped_large && (
                    <div className="notice info">
                      N = {d.speedup_summary.max_n.toLocaleString("tr-TR")} boyutunda Min-Heap{" "}
                      <strong>{d.speedup_summary.max_heap_sec} s</strong> sürede tamamlandı (
                      {d.speedup_summary.max_heap_k} kapı). Lineer tarama çok uzun sürdüğü için
                      15.000 üzerinde çalıştırılmadı.
                    </div>
                  )}
                </>
              )}

              <ChartPanel
                metric={metric}
                setMetric={setMetric}
                scaleMode={scaleMode}
                setScaleMode={setScaleMode}
                timeYTitle="Saf atama süresi (s)"
                timeSeries={[
                  {
                    name: "Lineer Tarama O(N·k)",
                    color: C[1],
                    pts: d.rows.map((r: any) => [r.N, r["Linear Atama (s)"]]),
                  },
                  {
                    name: "Min-Heap O(N log k)",
                    color: C[0],
                    pts: d.rows.map((r: any) => [r.N, r["Min-Heap Atama (s)"]]),
                  },
                ]}
                memSeries={[
                  {
                    name: "Lineer Tarama",
                    color: C[1],
                    pts: d.rows.map((r: any) => [r.N, r["Linear Bellek (KB)"]]),
                  },
                  {
                    name: "Min-Heap",
                    color: C[0],
                    pts: d.rows.map((r: any) => [r.N, r["Min-Heap Bellek (KB)"]]),
                  },
                ]}
              />

              <ReportCard cards={d.report_card} />
              <RawTable rows={d.rows} name="kapi_planlama_benchmark" />
            </>
          )}
        </Section>
      )}

      {tab === "runway" && (
        <Section
          title="Pist Planlama: Greedy vs. Dinamik Programlama"
          hint="Greedy hızlıdır ancak en yüksek toplam puanı garanti etmez; DP en iyi çözümü bulur."
        >
          {!d ? (
            <p className="muted">Sol panelden "Ölçümü Başlat" butonuna basın.</p>
          ) : (
            <>
              <div className="chips" style={{ marginTop: 0 }}>
                <span className="chip amber">
                  Greedy, en iyi puandan ortalama %{d.avg_greedy_deviation_pct} geride
                </span>
              </div>
              <ChartPanel
                metric={metric}
                setMetric={setMetric}
                scaleMode={scaleMode}
                setScaleMode={setScaleMode}
                xTitle="Slot sayısı (N)"
                timeYTitle="Çalışma süresi (s)"
                timeSeries={bySeries(d.rows, "Algoritma", "N (Slot)", "Süre (s)")}
                memSeries={bySeries(d.rows, "Algoritma", "N (Slot)", "Tepe Bellek (KB)")}
              />
              <ReportCard cards={d.report_card} />
              <RawTable rows={d.rows} name="pist_planlama_benchmark" />
            </>
          )}
        </Section>
      )}

      {tab === "sort" && (
        <Section
          title="Sıralama Algoritmaları: Merge, Quick, 3-Way Quick ve Counting Sort"
          hint="Farklı veri dağılımlarında süre ve bellek karşılaştırması."
        >
          {!d ? (
            <p className="muted">Sol panelden "Ölçümü Başlat" butonuna basın.</p>
          ) : (
            <>
              <ChartPanel
                metric={metric}
                setMetric={setMetric}
                scaleMode={scaleMode}
                setScaleMode={setScaleMode}
                timeYTitle="Sıralama süresi (s)"
                timeSeries={bySeries(d.rows, "Algoritma", "N", "Süre (s)")}
                memSeries={bySeries(d.rows, "Algoritma", "N", "Tepe Bellek (KB)")}
              />
              <ReportCard cards={d.report_card} />
              <RawTable rows={d.rows} name="siralama_benchmark" />
            </>
          )}
        </Section>
      )}

      {tab === "search" && (
        <Section
          title="Arama Algoritmaları ve Başabaş Noktası"
          hint="Ön sıralama maliyeti dahil edildiğinde Binary Search kaçıncı sorguda öne geçer?"
        >
          {!d ? (
            <p className="muted">Sol panelden "Ölçümü Başlat" butonuna basın.</p>
          ) : (
            <>
              <div className="notice ok">
                N = {d.break_even.n.toLocaleString("tr-TR")} uçuşta Binary Search’ün ön sıralama
                süresini ({d.break_even.presort_ms} ms) telafi etmesi için en az{" "}
                <strong>{d.break_even.break_even_q} sorgu</strong> gerekir (tek arama: Linear{" "}
                {d.break_even.linear_us} µs, Binary {d.break_even.binary_us} µs).
              </div>
              <ChartPanel
                metric={metric}
                setMetric={setMetric}
                scaleMode={scaleMode}
                setScaleMode={setScaleMode}
                allowCmp
                timeYTitle="Ortalama arama süresi (µs)"
                timeSeries={bySeries(d.rows, "Algoritma", "N", "Ort. Arama (µs)")}
                memSeries={bySeries(d.rows, "Algoritma", "N", "Tepe Bellek (KB)")}
                cmpSeries={bySeries(d.rows, "Algoritma", "N", "Ort. Karşılaştırma")}
              />
              <RawTable rows={d.rows} name="arama_benchmark" />
            </>
          )}
        </Section>
      )}

      {tab === "graph" && (
        <Section
          title="Taksi Rotası (Graf): Dijkstra ve Floyd–Warshall Ölçümleri"
          hint="Dizi taramalı O(V²) ve Min-Heap’li O((V+E) log V) Dijkstra ile tüm-çiftler Floyd–Warshall karşılaştırması."
        >
          {!d ? (
            <p className="muted">Sol panelden "Ölçümü Başlat" butonuna basın.</p>
          ) : (
            <>
              <ChartPanel
                metric={metric}
                setMetric={setMetric}
                scaleMode={scaleMode}
                setScaleMode={setScaleMode}
                xTitle="Düğüm sayısı (V)"
                timeYTitle="Çalışma süresi (s)"
                timeSeries={bySeries(d.rows, "Algoritma", "V", "Süre (s)")}
                memSeries={bySeries(d.rows, "Algoritma", "V", "Tepe Bellek (KB)")}
              />
              <ReportCard cards={d.report_card} />

              <div>
                <h4>Tüm Çiftler: Floyd–Warshall O(V³) vs. V × Dijkstra (Min-Heap)</h4>
                <table style={{ marginTop: 6 }}>
                  <thead>
                    <tr>
                      <th className="num">Düğüm (V)</th>
                      <th className="num">Kenar (E)</th>
                      <th className="num">Floyd–Warshall (s)</th>
                      <th className="num">FW Bellek (KB)</th>
                      <th className="num">Dijkstra × V (s)</th>
                      <th>Sonuçlar Eşit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.floyd.map((r: any) => (
                      <tr key={r.V}>
                        <td className="num">{r.V}</td>
                        <td className="num">{r.E}</td>
                        <td className="num">{r["Floyd-Warshall (s)"].toFixed(4)}</td>
                        <td className="num">{r["Floyd-Warshall Bellek (KB)"] ?? "-"}</td>
                        <td className="num">{r["Dijkstra x V (s)"].toFixed(4)}</td>
                        <td>{r["Eşit"] ? "Evet" : "Hayır"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <RawTable rows={d.rows} name="taksi_rotasi_benchmark" />
            </>
          )}
        </Section>
      )}

      {tab === "xray" && (
        <Section
          title="Adım Adım Çalışma (X-Ray)"
          hint="Min-Heap kapı ataması ve DP pist planının iç adımlarını görsel olarak takip edin."
        >
          <AlgorithmXRay />
        </Section>
      )}
    </Split>
  );
}