import { useState } from "react";
import { Group, Menu, Split } from "../components/Split";

const ROWS = [
  ["Kapı Planlama", "Interval Partitioning — Lineer Tarama", "Açgözlü (Greedy)", "O(N log N + N·k)", "O(N + k)", "Performans Laboratuvarı", "Min-Heap"],
  ["Kapı Planlama", "Interval Partitioning — Min-Heap (MinPQ)", "Açgözlü + Öncelik Kuyruğu", "O(N log N + N log k)", "O(N + k)", "Operasyon Masası, Perf. Lab, X-Ray", "Lineer Tarama"],
  ["Pist Zaman Slotu", "Activity Selection (Earliest-Finish)", "Açgözlü (Greedy)", "O(N log N)", "O(N)", "Operasyon Masası (Pist), Perf. Lab", "Weighted Interval Scheduling (DP)"],
  ["Pist Zaman Slotu", "Weighted Interval Scheduling (Tabulation & Memoization)", "Dinamik Programlama", "O(N log N)", "O(N)", "Operasyon Masası (Pist), Perf. Lab, X-Ray", "Activity Selection, Brute-Force O(2^N)"],
  ["Uçuş Arama", "Linear Search", "Doğrudan Tarama", "O(N)", "O(1)", "Yolcu Ekranı, Perf. Lab", "Jump / Binary Search"],
  ["Uçuş Arama", "Jump Search", "Blok Atlama", "O(√N)", "O(1)", "Yolcu Ekranı, Perf. Lab", "Linear / Binary Search"],
  ["Uçuş Arama", "Binary Search", "Böl ve Yönet", "O(log N)", "O(1)", "Yolcu Ekranı, Perf. Lab (Başabaş)", "Linear / Jump Search"],
  ["Uçuş Sıralama", "Merge Sort (Kararlı)", "Böl ve Yönet", "O(N log N)", "O(N)", "Yolcu FIDS, Ön Sıralama, Perf. Lab", "Quick / 3-Way Quick / Counting Sort"],
  ["Uçuş Sıralama", "Quick Sort & 3-Way QuickSort (Knuth + Açık Yığın)", "Böl ve Yönet", "O(N log N) ort. / O(N) tekrarlı", "O(log N)", "Yolcu FIDS, Perf. Lab", "Merge / Counting Sort"],
  ["Uçuş Sıralama", "Counting Sort (Dinamik Aralık, Kararlı)", "Sayarak Sıralama", "O(N + K)", "O(N + K)", "Yolcu FIDS, Perf. Lab", "Merge / Quick Sort"],
  ["Taksi Yolu Rotası", "Dijkstra (Dizi Taramalı)", "Açgözlü (Graf)", "O(V²)", "O(V)", "Ağ ve Sıkıştırma, Perf. Lab", "Dijkstra (Min-Heap), Floyd–Warshall"],
  ["Taksi Yolu Rotası", "Dijkstra (Min-Heap)", "Açgözlü + Öncelik Kuyruğu", "O((V + E) log V)", "O(V + E)", "Ağ ve Sıkıştırma, Perf. Lab", "Dijkstra (Dizi), Floyd–Warshall"],
  ["Taksi Yolu Rotası", "Floyd–Warshall (Tüm Çiftler)", "Dinamik Programlama", "O(V³)", "O(V²)", "Ağ ve Sıkıştırma, Perf. Lab", "V × Dijkstra (Min-Heap)"],
  ["Altyapı / Yakıt Hattı", "Kruskal (+ Path-Halving Union-Find)", "Açgözlü (MST)", "O(E log E)", "O(V + E)", "Ağ ve Sıkıştırma, Perf. Lab", "Prim, Yıldız Topoloji"],
  ["Altyapı / Yakıt Hattı", "Prim (Min-Heap)", "Açgözlü + Öncelik Kuyruğu", "O(E log V)", "O(V + E)", "Ağ ve Sıkıştırma, Perf. Lab", "Kruskal, Yıldız Topoloji"],
  ["Kayıt Sıkıştırma", "Huffman Kodlaması (Önek-Serbest)", "Açgözlü + Öncelik Kuyruğu", "O(n + d log d)", "O(d)", "Ağ ve Sıkıştırma, Perf. Lab", "ASCII (8 bit), Sabit Uzunluklu Kod"],
];

const REQS = [
  ["Gerçek yaşam / endüstriyel problem", "Havalimanı Operasyon Kontrol Merkezi (AOCC / A-CDM) + Yer Operasyonları ve Altyapı Karar Destek Simülatörü."],
  ["En az 3 algoritma ve 2 tasarım yaklaşımı", "Sıfırdan yazılmış 16 algoritma; Açgözlü (Greedy), Dinamik Programlama (DP), Böl ve Yönet, Graf (Shortest Path & MST) ve Sayarak Sıralama yaklaşımları."],
  ["Aynı alt problem en az 2 farklı yöntemle", "Kapı: Lineer vs. Min-Heap. Pist: Activity Selection vs. WIS DP. Rota: Dijkstra Dizi vs. Min-Heap vs. Floyd–Warshall. Altyapı: Kruskal vs. Prim. Arama: Linear vs. Jump vs. Binary. Sıralama: 4 algoritma. Sıkıştırma: Huffman vs. Sabit Kod."],
  ["Big-O zaman ve bellek karmaşıklığı", "Bu harita tablosu, kaynak kod açıklamaları ve proje raporunda hem zaman hem bellek karmaşıklığı belgelenir."],
  ["Doğruluk, süre, bellek, kalite ve ölçeklenebilirlik", "10 gruplu çekirdek test (tests.py), 6 gruplu API testi (test_api.py) ve 100 – 50.000 ölçekli izole süre/bellek/Doubling laboratuvarı."],
  ["Algoritmaların öğrencilerce sıfırdan kodlanması", "algos.py ve graph_algos.py içinde Python'un yerleşik sort(), sorted(), heapq ve bisect yapıları kesinlikle kullanılmaz (AST testi ile otomatik denetlenir)."],
  ["Test verisi ve deney koşullarının belgelenmesi", "Tohumlu (seed) üretici (datagen.py), CSV içe/dışa aktarma, CSV benchmark çıktısı ve özet rapor indirme desteklenir."],
];

type V = "table" | "reqs" | "limits";

export default function AlgorithmMap() {
  const [v, setV] = useState<V>("table");
  return (
    <Split
      side={
        <Group title="Bölümler">
          <Menu<V>
            value={v}
            onChange={setV}
            items={[
              { id: "table", name: "16 Algoritma Haritası", note: "karmaşıklık & konum" },
              { id: "reqs", name: "BMT317 Şartları", note: "yönerge karşılaştırması" },
              { id: "limits", name: "Sistem Kimliği & Sınırları", note: "ATC değil, AOCC" },
            ]}
          />
        </Group>
      }
    >
      {v === "table" && (
        <section className="card">
          <header>
            <div>
              <h3>Algoritma ve Karmaşıklık Haritası (16 Algoritma)</h3>
              <p>Hangi algoritma hangi problemde kullanıldı, hangi yaklaşıma ait ve neyle kıyaslandı</p>
            </div>
          </header>
          <div className="tbl-wrap" style={{ maxHeight: "none" }}>
            <table>
              <thead>
                <tr>
                  <th>Alt Problem</th>
                  <th>Algoritma</th>
                  <th>Tasarım Yaklaşımı</th>
                  <th>Zaman</th>
                  <th>Bellek</th>
                  <th>Kullanıldığı Yer</th>
                  <th>Karşılaştırıldığı</th>
                </tr>
              </thead>
              <tbody>
                {ROWS.map((r, i) => (
                  <tr key={i}>
                    {r.map((c, j) => (
                      <td key={j}>{j === 1 ? <strong>{c}</strong> : c}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {v === "reqs" && (
        <section className="card">
          <header>
            <div>
              <h3>BMT317 Zorunlu Proje Şartlarının Karşılanması</h3>
            </div>
          </header>
          <table>
            <tbody>
              {REQS.map(([a, b]) => (
                <tr key={a}>
                  <td style={{ width: 290 }}>
                    <strong>{a}</strong>
                  </td>
                  <td>{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {v === "limits" && (
        <section className="card">
          <header>
            <div>
              <h3>Sistem Kimliği ve Kapsam Sınırları</h3>
            </div>
          </header>
          <p>
            Bu yazılım bir <strong>Hava Trafik Kontrol (ATC)</strong> kulesi veya uçuş radarı
            değildir. Pilot telsiz iletişimi, hava sahası radarı, kargo/bagaj sırt çantası
            (Knapsack), check-in kuyruk simülasyonu ve aerodinamik uçuş fiziği kapsam dışındadır.
          </p>
          <p style={{ marginTop: 10 }}>
            Sistem; modern havalimanlarındaki{" "}
            <strong>AOCC (Havalimanı Operasyon Kontrol Merkezi)</strong> birimlerinin{" "}
            <strong>A-CDM</strong> yaklaşımıyla kapı/park ataması, pist zaman çizelgesi, terminal
            FIDS bilgilendirmesi, apron taksi rotalama, altyapı hattı planlama ve uçuş kayıt
            arşivleme (sıkıştırma) kararlarını destekleyen bir karar destek simülatörüdür.
          </p>
          <p style={{ marginTop: 10 }}>
            Hava girdabı (wake turbulence) kategorileri yalnızca bilgi etiketi ve geniş gövde körük
            uyumu için tutulur; uçak çiftine bağlı değişken ayırma süreleri sabit aralıklı Greedy/DP
            algoritmalarının O(N log N) optimalliğini bozacağı için pist slot süresine dahil
            edilmez.
          </p>
        </section>
      )}
    </Split>
  );
}