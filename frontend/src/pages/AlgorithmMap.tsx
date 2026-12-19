
const ROWS = [
  ["Kapı Planlama", "Lineer Tarama (Interval Partitioning)", "Açgözlü", "O(N log N + N·k)", "O(N + k)", "Performans Laboratuvarı"],
  ["Kapı Planlama", "Klasik & Kapı-Korumalı Min-Heap", "Açgözlü + Öncelik Kuyruğu", "O(N log N + N log k)", "O(N + k)", "Operasyon Masası, Performans Lab."],
  ["Pist Zaman Slotu", "Activity Selection", "Açgözlü", "O(N log N)", "O(N)", "Operasyon Masası, Performans Lab."],
  ["Pist Zaman Slotu", "Weighted Interval Scheduling (Tablo & Özyineleme)", "Dinamik Programlama", "O(N log N)", "O(N)", "Operasyon Masası, Performans Lab."],
  ["Uçuş Arama", "Linear Search", "Doğrudan Tarama", "O(N)", "O(1)", "Terminal Panosu, Performans Lab."],
  ["Uçuş Arama", "Jump Search", "Blok Atlama", "O(√N)", "O(1)", "Terminal Panosu, Performans Lab."],
  ["Uçuş Arama", "Binary Search", "Böl ve Yönet", "O(log N)", "O(1)", "Terminal Panosu, Performans Lab."],
  ["Uçuş Sıralama", "Merge Sort (Kararlı)", "Böl ve Yönet", "O(N log N)", "O(N)", "Terminal Panosu, Ön Sıralama"],
  ["Uçuş Sıralama", "Quick Sort", "Böl ve Yönet", "O(N log N) ort.", "O(log N)", "Terminal Panosu, Performans Lab."],
  ["Uçuş Sıralama", "3-Way QuickSort", "Böl ve Yönet", "O(N log N) / O(N) tekrarlı", "O(log N)", "Terminal Panosu, Performans Lab."],
  ["Uçuş Sıralama", "Counting Sort (Dinamik Aralık, Kararlı)", "Sayarak Sıralama", "O(N + K)", "O(N + K)", "Terminal Panosu, Performans Lab."],
  ["Taksi Rotası", "Dijkstra (Dizi Taramalı & Min-Heap)", "Açgözlü (Graf)", "O(V²) / O((V+E) log V)", "O(V + E)", "Taksi Rotası, Performans Lab."],
  ["Taksi Rotası", "Floyd–Warshall (Tüm Çiftler)", "Dinamik Programlama", "O(V³)", "O(V²)", "Taksi Rotası, Performans Lab."],
];

export default function AlgorithmMap() {
  return (
    <main className="page-single">
      <section className="card">
        <header>
          <div>
            <h3>Algoritmalar ve Karmaşıklık Tablosu (13 Algoritma)</h3>
            <p>
              Projede sıfırdan kodlanan tüm algoritmalar, tasarım yaklaşımları, zaman/bellek
              karmaşıklıkları ve kullanıldıkları ekranlar
            </p>
          </div>
        </header>
        <div className="tbl-wrap" style={{ maxHeight: "none" }}>
          <table>
            <thead>
              <tr>
                <th>Problem</th>
                <th>Algoritma</th>
                <th>Yaklaşım</th>
                <th>Zaman</th>
                <th>Bellek</th>
                <th>Kullanıldığı Yer</th>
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
    </main>
  );
}