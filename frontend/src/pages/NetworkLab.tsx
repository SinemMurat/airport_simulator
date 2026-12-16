import { useEffect, useMemo, useState } from "react";
import { State, api } from "../api";
import NetworkMap, { NEdge, NNode } from "../components/NetworkMap";
import { Group, Menu, Split } from "../components/Split";

type View = "route" | "mst" | "huff";

interface MapData {
  nodes: NNode[];
  taxi_edges: NEdge[];
  utility_edges: NEdge[];
  closed_ids: number[];
  gate_ids: number[];
  remote_ids: number[];
  exit_ids: number[];
  runway_ids: number[];
  terminal_id: number;
  fuel_id: number;
}

interface Method {
  name: string;
  approach: string;
  complexity: string;
  distance: number;
  steps: number;
  compares: number;
  time_us: number;
}

interface RouteRes {
  path: number[];
  path_labels: string[];
  distance_m: number;
  minutes: number;
  all_agree: boolean;
  methods: Method[];
}

interface MstSide {
  edges: { u: number; v: number; w: number; u_label: string; v_label: string }[];
  total: number;
  steps: number;
  compares: number;
  time_us: number;
  heap_ops?: number;
}

interface MstRes {
  kruskal: MstSide;
  prim: MstSide;
  same_total: boolean;
  star_total: number;
  saving_pct: number;
  candidate_edges: number;
  node_count: number;
}

interface HuffRes {
  char_count: number;
  distinct: number;
  ascii_bits: number;
  fixed_bits: number;
  fixed_width: number;
  huffman_bits: number;
  saving_vs_ascii_pct: number;
  saving_vs_fixed_pct: number;
  decoded_ok: boolean;
  preview_text: string;
  preview_bits: string;
  table: { char: string; count: number; code: string; bits: number }[];
  heap_ops: number;
}

export default function NetworkLab({ state }: { state: State }) {
  const [map, setMap] = useState<MapData | null>(null);
  const [from, setFrom] = useState<number | null>(null);
  const [to, setTo] = useState<number | null>(null);
  const [route, setRoute] = useState<RouteRes | null>(null);
  const [routeErr, setRouteErr] = useState<string | null>(null);
  const [mst, setMst] = useState<MstRes | null>(null);
  const [mstWho, setMstWho] = useState<"kruskal" | "prim">("kruskal");
  const [src, setSrc] = useState<"flights" | "custom">("flights");
  const [text, setText] = useState(
    "TK2101;IST-ESB;A320;INIS;07:15\nTK2102;ESB-IST;A320;KALKIS;08:40"
  );
  const [huff, setHuff] = useState<HuffRes | null>(null);
  const [huffErr, setHuffErr] = useState<string | null>(null);
  const [view, setView] = useState<View>("route");

  const dep = state.config.contact_gates + "|" + state.closed_gates.join(",");

  useEffect(() => {
    api<MapData>("/api/network/map").then((m) => {
      setMap(m);
      setFrom((f) => f ?? m.exit_ids[1]);
      setTo((t) =>
        t !== null &&
        !m.closed_ids.includes(t) &&
        m.nodes.some((n) => n.id === t && (n.kind === "gate" || n.kind === "remote"))
          ? t
          : m.gate_ids.find((gid) => !m.closed_ids.includes(gid)) ?? m.gate_ids[0]
      );
    });
    api<MstRes>("/api/network/mst").then(setMst);
  }, [dep]);

  useEffect(() => {
    if (from === null || to === null) return;
    setRouteErr(null);
    api<RouteRes>("/api/network/route", { from_id: from, to_id: to })
      .then(setRoute)
      .catch((e) => {
        setRoute(null);
        setRouteErr(e.message);
      });
  }, [from, to, dep]);

  const runHuff = async () => {
    setHuffErr(null);
    try {
      setHuff(await api<HuffRes>("/api/network/huffman", { source: src, text }));
    } catch (e: any) {
      setHuffErr(e.message);
      setHuff(null);
    }
  };

  useEffect(() => {
    if (src === "flights") runHuff();
  }, [src, state.cursor, state.summary.title]);

  const label = (id: number) => map?.nodes.find((n) => n.id === id)?.label ?? "";
  const starts = useMemo(() => (map ? [...map.runway_ids, ...map.exit_ids] : []), [map]);
  const ends = useMemo(
    () => (map ? [...map.gate_ids, ...map.remote_ids].filter((i) => !map.closed_ids.includes(i)) : []),
    [map]
  );

  const pathEdges = route ? route.path.slice(1).map((v, i) => ({ u: route.path[i], v })) : [];
  const mstEdges = mst ? mst[mstWho].edges : [];
  const maxBits = huff ? huff.ascii_bits : 1;

  const Bar = ({ name, bits, hl }: { name: string; bits: number; hl?: boolean }) => (
    <div className="bar-row">
      <span>{name}</span>
      <div className="bar-track">
        <div className={"bar-fill" + (hl ? " hl" : "")} style={{ width: `${(bits / maxBits) * 100}%` }} />
      </div>
      <span className="muted small">%{Math.round((bits / maxBits) * 100)}</span>
    </div>
  );

  return (
    <Split
      side={
        <>
          <Group title="Yer Operasyonları & Altyapı">
            <Menu<View>
              value={view}
              onChange={setView}
              items={[
                { id: "route", name: "Taksi Yolu Rotası", note: "Dijkstra & Floyd-Warshall" },
                { id: "mst", name: "Altyapı / Yakıt Hattı (MST)", note: "Kruskal & Prim" },
                { id: "huff", name: "Uçuş Kayıt Sıkıştırma", note: "Huffman Kodlaması" },
              ]}
            />
          </Group>

          {view === "route" && (
            <Group title="Rota Seçimi">
              <div className="toolbar">
                <label className="field">
                  Çıkış noktası (Pist)
                  <select value={from ?? ""} onChange={(e) => setFrom(+e.target.value)}>
                    {starts.map((i) => (
                      <option key={i} value={i}>
                        {label(i)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Hedef kapı / açık park
                  <select value={to ?? ""} onChange={(e) => setTo(+e.target.value)}>
                    {ends.map((i) => (
                      <option key={i} value={i}>
                        {label(i)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </Group>
          )}

          {view === "mst" && (
            <Group title="Gösterilen MST Algoritması">
              <div className="seg col" style={{ width: "100%" }}>
                {(["kruskal", "prim"] as const).map((k) => (
                  <button key={k} className={mstWho === k ? "on" : ""} onClick={() => setMstWho(k)}>
                    {k === "kruskal" ? "Kruskal (Union-Find)" : "Prim (Min-Heap)"}
                  </button>
                ))}
              </div>
            </Group>
          )}

          {view === "huff" && (
            <Group title="Sıkıştırılacak Veri">
              <div className="seg col" style={{ width: "100%" }}>
                <button className={src === "flights" ? "on" : ""} onClick={() => setSrc("flights")}>
                  Aktif günün uçuş kayıtları
                </button>
                <button className={src === "custom" ? "on" : ""} onClick={() => setSrc("custom")}>
                  Özel metin girişi
                </button>
              </div>
              {src === "custom" && (
                <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                  <textarea
                    rows={5}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    aria-label="Sıkıştırılacak metin"
                  />
                  <button className="btn" onClick={runHuff}>
                    Huffman ile sıkıştır
                  </button>
                </div>
              )}
            </Group>
          )}

          <p className="muted small">
            Operasyon Masası’nda tüm gün bakıma alınan kapılar taksi rotasında ve altyapı ağında
            otomatik olarak devre dışı bırakılır.
          </p>
        </>
      }
    >      {view === "route" && (
        <section className="card">
          <header>
            <div>
              <h3>Pistten Kapıya En Kısa Taksi Rotası</h3>
              <p>Dijkstra (Dizi & Min-Heap) ve Floyd–Warshall (DP) doğrulamalı yer yönlendirme</p>
            </div>
          </header>
          {routeErr && (
            <div className="notice bad" style={{ marginBottom: 10 }}>
              {routeErr}
            </div>
          )}
          {route && (
            <div className="notice ok" style={{ marginBottom: 10 }}>
              <strong>{route.path_labels.join(" → ")}</strong> · {route.distance_m} metre, yaklaşık{" "}
              {String(route.minutes).replace(".", ",")} dakika taksi süresi
            </div>
          )}
          {map && (
            <NetworkMap
              nodes={map.nodes}
              baseEdges={map.taxi_edges}
              hiEdges={pathEdges}
              hiNodes={route?.path ?? []}
              closed={map.closed_ids}
              hide={["terminal", "fuel"]}
              showWeights
            />
          )}
          {route && (
            <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
              <p className="small" style={{ color: route.all_agree ? "var(--green)" : "var(--red)" }}>
                {route.all_agree
                  ? "Doğrulama başarılı: Üç farklı yöntem (Dijkstra Dizi, Dijkstra Min-Heap, Floyd–Warshall) birebir aynı en kısa mesafeyi buldu."
                  : "Uyarı: Yöntem sonuçları uyuşmuyor!"}
              </p>
              <details open>
                <summary>3 Yöntemin Karşılaştırması</summary>
                <table>
                  <thead>
                    <tr>
                      <th>Yöntem</th>
                      <th>Yaklaşım</th>
                      <th>Karmaşıklık</th>
                      <th className="num">Karşılaştırma</th>
                      <th className="num">Adım</th>
                      <th className="num">Süre (µs)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {route.methods.map((m) => (
                      <tr key={m.name}>
                        <td>
                          <strong>{m.name}</strong>
                        </td>
                        <td>{m.approach}</td>
                        <td>{m.complexity}</td>
                        <td className="num">{m.compares.toLocaleString("tr-TR")}</td>
                        <td className="num">{m.steps.toLocaleString("tr-TR")}</td>
                        <td className="num">{m.time_us}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </div>
          )}
        </section>
      )}

      {view === "mst" && mst && (
        <section className="card">
          <header>
            <div>
              <h3>Apron Altyapı / Yakıt Hattı Optimizasyonu (MST)</h3>
              <p>
                Minimum Kapsayan Ağaç: Kruskal (Union-Find) ve Prim (Min-Heap) karşılaştırması
              </p>
            </div>
          </header>
          <div className="notice ok" style={{ marginBottom: 10 }}>
            <strong>{mst[mstWho].total} metre</strong> toplam hat uzunluğu ile {mst.node_count}{" "}
            aktif nokta bağlanıyor. Her noktayı terminale ayrı bağlamak (yıldız topoloji){" "}
            {mst.star_total} m tutardı: <strong>%{mst.saving_pct} hat tasarrufu</strong>.
          </div>
          {map && (
            <NetworkMap
              nodes={map.nodes}
              baseEdges={map.utility_edges}
              hiEdges={mstEdges}
              closed={map.closed_ids}
              hide={["taxi", "exit", "runway"]}
              showWeights={false}
              color="#1e7a4c"
            />
          )}
          <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
            <p className="small" style={{ color: mst.same_total ? "var(--green)" : "var(--red)" }}>
              {mst.same_total
                ? "Doğrulama başarılı: Kruskal ve Prim farklı veri yapılarıyla birebir aynı minimum toplam uzunluğu buldu."
                : "Uyarı: Kruskal ve Prim toplamları farklı!"}
            </p>
            <details open>
              <summary>Kruskal vs. Prim Karşılaştırması</summary>
              <table>
                <thead>
                  <tr>
                    <th>Algoritma</th>
                    <th>Veri Yapısı & Karmaşıklık</th>
                    <th className="num">Toplam Uzunluk</th>
                    <th className="num">Adım</th>
                    <th className="num">Süre (µs)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <strong>Kruskal</strong>
                    </td>
                    <td>Merge Sort + Union-Find · O(E log E)</td>
                    <td className="num">{mst.kruskal.total} m</td>
                    <td className="num">{mst.kruskal.steps}</td>
                    <td className="num">{mst.kruskal.time_us}</td>
                  </tr>
                  <tr>
                    <td>
                      <strong>Prim</strong>
                    </td>
                    <td>Min-Heap · O(E log V)</td>
                    <td className="num">{mst.prim.total} m</td>
                    <td className="num">{mst.prim.steps}</td>
                    <td className="num">{mst.prim.time_us}</td>
                  </tr>
                </tbody>
              </table>
            </details>
            <details>
              <summary>Seçilen Hat Bağlantıları ({mst[mstWho].edges.length} kenar)</summary>
              <div className="tbl-wrap" style={{ maxHeight: 200 }}>
                <table>
                  <tbody>
                    {mst[mstWho].edges.map((e, i) => (
                      <tr key={i}>
                        <td>
                          {e.u_label} – {e.v_label}
                        </td>
                        <td className="num">{e.w} m</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </div>
        </section>
      )}

      {view === "huff" && (
        <section className="card">
          <header>
            <div>
              <h3>AOCC Uçuş Kayıt Sıkıştırma (Huffman Kodlaması)</h3>
              <p>
                Sık geçen karakterlere kısa, seyrek geçenlere uzun önek-serbest (prefix-free) bit
                kodları atanır
              </p>
            </div>
          </header>
          {huffErr && <div className="notice bad">{huffErr}</div>}
          {huff && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div className="bars">
                <Bar name={`ASCII (8 bit/karakter)`} bits={huff.ascii_bits} />
                <Bar name={`Sabit kod (${huff.fixed_width} bit/karakter)`} bits={huff.fixed_bits} />
                <Bar name="Huffman (değişken bit)" bits={huff.huffman_bits} hl />
              </div>
              <div className="notice ok">
                Huffman, ASCII’ye göre <strong>%{huff.saving_vs_ascii_pct}</strong>, sabit uzunluklu
                koda göre <strong>%{huff.saving_vs_fixed_pct}</strong> daha az bit kullanır (
                {huff.ascii_bits.toLocaleString("tr-TR")} →{" "}
                {huff.huffman_bits.toLocaleString("tr-TR")} bit).
                {huff.decoded_ok
                  ? " Kayıpsız geri açma (decode) doğrulaması %100 başarılı."
                  : " Uyarı: Geri açma uyuşmazlığı!"}
              </div>
              <details open>
                <summary>En Sık Geçen 12 Karakter ve Önek-Serbest Kod Tablosu</summary>
                <div className="tbl-wrap" style={{ maxHeight: 260 }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Karakter</th>
                        <th className="num">Frekans</th>
                        <th className="num">Bit</th>
                        <th>Huffman Kodu</th>
                      </tr>
                    </thead>
                    <tbody>
                      {huff.table.map((r, i) => (
                        <tr key={i}>
                          <td>{r.char}</td>
                          <td className="num">{r.count}</td>
                          <td className="num">{r.bits}</td>
                          <td className="mono">{r.code}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
              <details>
                <summary>Örnek Bit Akışı (İlk 60 Karakter)</summary>
                <p className="small muted">Orijinal metin:</p>
                <p className="mono">{huff.preview_text.replace(/\n/g, " [NL] ")}</p>
                <p className="small muted" style={{ marginTop: 6 }}>
                  Kodlanmış bit dizisi (ilk 96 bit):
                </p>
                <p className="mono">{huff.preview_bits}</p>
              </details>
            </div>
          )}
        </section>
      )}
    </Split>
  );
}