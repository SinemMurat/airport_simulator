import { ReactNode, useState } from "react";
import { api, downloadText, toCsv } from "../api";
import LineChart, { Series } from "../components/LineChart";
import AlgorithmXRay from "../components/AlgorithmXRay";
import { Group, Menu, Split } from "../components/Split";

type Tab = "gate" | "runway" | "sort" | "search" | "graph" | "xray";

const TABS: { id: Tab; name: string; note: string }[] = [
  { id: "gate", name: "Kapı planlama", note: "Lineer vs. Min-Heap" },
  { id: "runway", name: "Pist planlama", note: "Greedy vs. DP" },
  { id: "sort", name: "Sıralama", note: "4 algoritma & dağılımlar" },
  { id: "search", name: "Arama", note: "Başabaş (Break-Even)" },
  { id: "graph", name: "Graf & Huffman", note: "Dijkstra, MST, Floyd, Huffman" },
  { id: "xray", name: "Algoritma X-Ray", note: "Min-Heap & DP geri izleme" },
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

const C = ["#0f2b4c", "#c0392b", "#b45309", "#1e7a4c", "#6c7a91", "#6b3fa0"];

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
    : { text: "Sapma var (küçük N gürültüsü olabilir)", cls: "amber" };
}

function ReportCard({ cards }: { cards: Card[] }) {
  return (
    <div>
      <h4>Doubling Hypothesis Eğim Karnesi (Teorik vs. Ölçülen b)</h4>
      <p className="muted small">
        Ampirik büyüme üssü b = log(T₂/T₁) / log(N₂/N₁): b ≈ 1 doğrusal/N log N, b ≈ 2 karesel
        büyümeyi gösterir.
      </p>
      <table style={{ marginTop: 6 }}>
        <thead>
          <tr>
            <th>Algoritma</th>
            <th>Teorik Karmaşıklık</th>
            <th>Beklenen b</th>
            <th className="num">Ölçülen b</th>
            <th>Değerlendirme</th>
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

function Charts({
  series,
  yTitle,
  xTitle = "Kayıt sayısı (N)",
}: {
  series: Series[];
  yTitle: string;
  xTitle?: string;
}) {
  return (
    <div className="grid2">
      <div>
        <h4>Standart Ölçek</h4>
        <LineChart series={series} log={false} xTitle={xTitle} yTitle={yTitle} />
      </div>
      <div>
        <h4>Log-Log Ölçek</h4>
        <p className="muted small">Doğrunun eğimi ampirik büyüme üssü b’yi verir.</p>
        <LineChart series={series} log xTitle={xTitle + " (log)"} yTitle={yTitle + " (log)"} />
      </div>
    </div>
  );
}

function MemoryChart({
  series,
  xTitle = "Kayıt sayısı (N)",
}: {
  series: Series[];
  xTitle?: string;
}) {
  const hasAny = series.some((s) => s.pts.some((p) => typeof p[1] === "number" && p[1] > 0));
  if (!hasAny) return null;
  return (
    <div>
      <h4>Tepe Bellek Kullanımı (İzole tracemalloc Ölçümü)</h4>
      <p className="muted small">
        Süre ölçümünden tamamen ayrı koşuda, taze veri kopyaları üzerinde ölçülen tepe bellek (KB).
      </p>
      <div style={{ maxWidth: 640, marginTop: 6 }}>
        <LineChart series={series} log={false} xTitle={xTitle} yTitle="Tepe Bellek (KB)" />
      </div>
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
      <summary>Ham Ölçüm Tablosu ve CSV Dışa Aktarma</summary>
      <div className="row" style={{ marginBottom: 8 }}>
        <button className="btn secondary small" onClick={() => downloadText(name + ".csv", toCsv(rows))}>
          CSV olarak indir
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
  const [preset, setPreset] = useState("Standart (100 – 10.000)");
  const [gpreset, setGpreset] = useState("Standart (250 – 4.000)");
  const [sortDist, setSortDist] = useState("normal");
  const [sortKey, setSortKey] = useState("Gecikme (delay)");
  const [dblAlgo, setDblAlgo] = useState("Merge Sort");  const [data, setData] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async (kind: Tab, path: string, body: unknown) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api(path, body);
      setData((d) => ({ ...d, [kind]: r }));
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
          <Group title="Deney Modülü">
            <Menu<Tab>
              value={tab}
              onChange={(t) => {
                setTab(t);
                setErr(null);
              }}
              items={TABS}
            />
          </Group>

          <Group title="Deney Koşulları">
            {tab !== "graph" && tab !== "xray" && (
              <div className="card toolbar">
                <label className="field">
                  Veri Büyüklüğü (N)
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
                        <option value="normal">Normal (Rastgele)</option>
                        <option value="hub">Hub Wave (Yoğun Dalga)</option>
                        <option value="sorted">Sıralı</option>
                        <option value="reverse">Ters Sıralı</option>
                        <option value="repeated">Çok Tekrarlı</option>
                      </select>
                    </label>
                    <label className="field">
                      Sıralama Anahtarı
                      <select value={sortKey} onChange={(e) => setSortKey(e.target.value)}>
                        <option>Gecikme (delay)</option>
                        <option>Varış Saati (arr)</option>
                        <option>Öncelik Puanı (prio)</option>
                      </select>
                    </label>
                    <label className="field">
                      Doubling Algoritması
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
                  {busy ? "Ölçülüyor..." : "Deneyi Çalıştır"}
                </button>
                {busy && (
                  <span className="spinner small">
                    Büyük veri boyutlarında izole süre/bellek koşuları birkaç saniye sürebilir.
                  </span>
                )}
              </div>
            )}

            {tab === "graph" && (
              <div className="card toolbar">
                <label className="field">
                  Graf Düğüm Sayısı (V)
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
                      huffman_sizes: [100, 1000, 5000, 10000],
                    })
                  }
                >
                  {busy ? "Ölçülüyor..." : "Graf Deneyini Çalıştır"}
                </button>
              </div>
            )}

            {tab === "xray" && (
              <p className="muted small">
                Aktif oturumdaki uçuşlar üzerinde Min-Heap swim/sink adımlarını ve DP geri izleme
                oklarını sağ panelden inceleyebilirsiniz.
              </p>
            )}
          </Group>

          <p className="muted small">
            Ölçüm Protokolü: Süre (perf_counter), tepe bellek (tracemalloc) ve işlem sayacı
            (OperationCounter) birbirini etkilememesi için 3 ayrı izole koşuda ölçülür.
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

      {/* 1. Kapı Planlama */}
      {tab === "gate" && (
        <Section
          title="Modül 1 — Kapı Planlama: Lineer Tarama O(N·k) vs. Min-Heap O(N log k)"
          hint="Tek gün sabit yoğunlukta (Hub Wave) N arttıkça eşzamanlı kapı sayısı k büyür ve veri yapısı farkı açılır."
        >
          {!d ? (
            <p className="muted">Deneyi başlatmak için sol panelden "Deneyi Çalıştır" butonuna basın.</p>
          ) : (
            <>
              {d.speedup_summary && (
                <div className="chips" style={{ marginTop: 0 }}>
                  <span className="chip">
                    N = {d.speedup_summary.compared_n.toLocaleString("tr-TR")}: Lineer{" "}
                    {d.speedup_summary.linear_k} kapı = Min-Heap {d.speedup_summary.heap_k} kapı
                    (0 çakışma)
                  </span>
                  <span className="chip green">
                    Saf atama hızlanması: {d.speedup_summary.speedup_x}x
                  </span>
                  {d.speedup_summary.linear_skipped_large && (
                    <span className="chip amber">
                      N = {d.speedup_summary.max_n.toLocaleString("tr-TR")}: Min-Heap{" "}
                      {d.speedup_summary.max_heap_sec} s ({d.speedup_summary.max_heap_k} kapı) ·
                      Lineer O(N·k) 15.000 üstünde zaman aşımı korumasıyla atlandı
                    </span>
                  )}
                </div>
              )}

              <Charts
                yTitle="Saf atama süresi (s)"
                series={[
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
              />              <MemoryChart
                series={[
                  {
                    name: "Lineer Tarama Bellek",
                    color: C[1],
                    pts: d.rows.map((r: any) => [r.N, r["Linear Bellek (KB)"]]),
                  },
                  {
                    name: "Min-Heap Bellek",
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

      {/* 2. Pist Planlama */}
      {tab === "runway" && (
        <Section
          title="Modül 2 — Pist Slotu: Activity Selection (Greedy) vs. WIS (DP)"
          hint="Greedy O(N log N) hızla en çok uçuşu seçer; DP (Tabulation / Memoization) maksimum toplam öncelik puanını garanti eder."
        >
          {!d ? (
            <p className="muted">Deneyi başlatmak için sol panelden "Deneyi Çalıştır" butonuna basın.</p>
          ) : (
            <>
              <div className="chips" style={{ marginTop: 0 }}>
                <span className="chip amber">
                  Greedy ortalama optimalden sapma: %{d.avg_greedy_deviation_pct}
                </span>
              </div>
              <Charts
                yTitle="Çalışma süresi (s)"
                xTitle="Slot sayısı (N)"
                series={bySeries(d.rows, "Algoritma", "N (Slot)", "Süre (s)")}
              />
              <MemoryChart
                xTitle="Slot sayısı (N)"
                series={bySeries(d.rows, "Algoritma", "N (Slot)", "Tepe Bellek (KB)")}
              />
              <ReportCard cards={d.report_card} />
              <RawTable rows={d.rows} name="pist_planlama_benchmark" />
            </>
          )}
        </Section>
      )}

      {/* 3. Sıralama */}
      {tab === "sort" && (
        <Section
          title="Modül 3 — Sıralama: Merge, Quick, 3-Way Quick ve Counting Sort"
          hint="Farklı veri dağılımlarında (Normal, Hub, Sıralı, Ters Sıralı, Tekrarlı) zaman ve bellek karşılaştırması."
        >
          {!d ? (
            <p className="muted">Deneyi başlatmak için sol panelden "Deneyi Çalıştır" butonuna basın.</p>
          ) : (
            <>
              <Charts
                yTitle="Sıralama süresi (s)"
                series={bySeries(d.rows, "Algoritma", "N", "Süre (s)")}
              />
              <MemoryChart series={bySeries(d.rows, "Algoritma", "N", "Tepe Bellek (KB)")} />
              <ReportCard cards={d.report_card} />
              <RawTable rows={d.rows} name="siralama_benchmark" />
            </>
          )}
        </Section>
      )}

      {/* 4. Arama */}
      {tab === "search" && (
        <Section
          title="Modül 3 — Arama: Linear, Jump ve Binary Search + Başabaş (Break-Even) Analizi"
          hint="Ön sıralama maliyeti dahil edildiğinde Binary Search kaçıncı sorgudan sonra Linear Search’ü geçer?"
        >
          {!d ? (
            <p className="muted">Deneyi başlatmak için sol panelden "Deneyi Çalıştır" butonuna basın.</p>
          ) : (
            <>
              <div className="notice ok">
                N = {d.break_even.n.toLocaleString("tr-TR")} uçuşta ön sıralama maliyeti (
                {d.break_even.presort_ms} ms) dahil edildiğinde, Binary Search’ün Linear Search’ü
                toplam sürede geçmesi için en az{" "}
                <strong>{d.break_even.break_even_q} sorgu</strong> gerekir (tek sorgu ortalaması:
                Linear {d.break_even.linear_us} µs / {d.break_even.linear_cmp} karşılaştırma vs.
                Binary {d.break_even.binary_us} µs / {d.break_even.binary_cmp} karşılaştırma).
              </div>
              <Charts
                yTitle="Ortalama arama süresi (µs)"
                series={bySeries(d.rows, "Algoritma", "N", "Ort. Arama (µs)")}
              />
              <Charts
                yTitle="Ortalama karşılaştırma sayısı"
                series={bySeries(d.rows, "Algoritma", "N", "Ort. Karşılaştırma")}
              />
              <MemoryChart series={bySeries(d.rows, "Algoritma", "N", "Tepe Bellek (KB)")} />
              <RawTable rows={d.rows} name="arama_benchmark" />
            </>
          )}
        </Section>
      )}

      {/* 5. Graf ve Huffman */}
      {tab === "graph" && (
        <Section
          title="Modül 5 — Graf (Dijkstra, Floyd–Warshall, Kruskal, Prim) ve Huffman Benchmark"
          hint="Aynı rastgele bağlantılı graflar üzerinde süre, bellek ve sonuç eşitliği karşılaştırması."
        >
          {!d ? (
            <p className="muted">
              Deneyi başlatmak için sol panelden "Graf Deneyini Çalıştır" butonuna basın.
            </p>
          ) : (
            <>
              <Charts
                xTitle="Düğüm sayısı (V)"
                yTitle="Çalışma süresi (s)"
                series={bySeries(d.rows, "Algoritma", "V", "Süre (s)")}
              />
              <MemoryChart
                xTitle="Düğüm sayısı (V)"
                series={bySeries(d.rows, "Algoritma", "V", "Tepe Bellek (KB)")}
              />
              <ReportCard cards={d.report_card} />

              <div className="grid2">
                <div>
                  <h4>Floyd–Warshall O(V³) vs. V × Dijkstra (Min-Heap)</h4>
                  <table style={{ marginTop: 6 }}>
                    <thead>
                      <tr>
                        <th className="num">V</th>
                        <th className="num">FW (s)</th>
                        <th className="num">FW Bellek (KB)</th>
                        <th className="num">Dj×V (s)</th>
                        <th>Eşit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.floyd.map((r: any) => (
                        <tr key={r.V}>
                          <td className="num">{r.V}</td>
                          <td className="num">{r["Floyd-Warshall (s)"].toFixed(4)}</td>
                          <td className="num">{r["Floyd-Warshall Bellek (KB)"] ?? "-"}</td>
                          <td className="num">{r["Dijkstra x V (s)"].toFixed(4)}</td>
                          <td>{r["Eşit"] ? "Evet" : "Hayır"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div>
                  <h4>Huffman Sıkıştırma Ölçek Testi</h4>
                  <table style={{ marginTop: 6 }}>
                    <thead>
                      <tr>
                        <th className="num">Kayıt</th>
                        <th className="num">ASCII (bit)</th>
                        <th className="num">Huffman (bit)</th>
                        <th className="num">Kazanç</th>
                        <th className="num">Bellek (KB)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.huffman.map((r: any) => (
                        <tr key={r["Kayıt"]}>
                          <td className="num">{r["Kayıt"].toLocaleString("tr-TR")}</td>
                          <td className="num">{r["ASCII (bit)"].toLocaleString("tr-TR")}</td>
                          <td className="num">{r["Huffman (bit)"].toLocaleString("tr-TR")}</td>
                          <td className="num">%{r["Kazanç (%)"]}</td>
                          <td className="num">{r["Tepe Bellek (KB)"] ?? "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <RawTable rows={d.rows} name="graf_benchmark" />
            </>
          )}
        </Section>
      )}

      {/* 6. Algoritma X-Ray */}
      {tab === "xray" && (
        <Section
          title="Algoritma X-Ray Çekmecesi"
          hint="Min-Heap ağaç düğümlerinin adım adım swim/sink hareketleri ve DP M[j]/p(j) geri izleme yolu."
        >
          <AlgorithmXRay />
        </Section>
      )}
    </Split>
  );
}