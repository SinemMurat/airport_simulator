# Havaalanı Uçuş Planlama Simülatörü

**Gazi Üniversitesi Teknoloji Fakültesi Bilgisayar Mühendisliği Bölümü**  
**BMT317 Algoritmalar Dersi Dönem Projesi (2026–2027)**

Yoğun bir havalimanı operasyon kontrol merkezinin (**AOCC**) kapı/park yeri atama, tek pist zaman slotu seçimi, uçuş kaydı arama/sıralama ve pist–kapı arası yer yönlendirme (taksi rotası) kararlarını doğrudan geliştirilen çekirdek algoritmalarla destekleyen etkileşimli karar destek simülatörüdür.

> **Kapsam Notu:** Bu yazılım A-CDM (Airport Collaborative Decision Making) yaklaşımından esinlenen bir yer operasyonları karar destek ve algoritma karşılaştırma platformudur; gerçek zamanlı radar izleme veya hava trafik kontrol (ATC) sistemi değildir.

---

## Proje Ekibi

- **Sinem Murat** (`24181616015`)
- **Sude Aksu** (`24181616037`)
- **Ders Sorumlusu:** Doç. Dr. Adem Tekerek

---

## Uygulama Ekranları

| Ekran | İşlevsel Kapsam |
|---|---|
| **Operasyon Masası** | Hazır gün profilleri (Sakin, Yoğun Yaz, Rötarlı) veya harici CSV yükleme; 5 aksaklık müdahalesi (temizlik süresi artışı, 30 dk yan rüzgâr, acil iniş, bagaj arızası, saatlik/tüm gün kapı bakımı); sürükle-bırak Gantt çizelgesi; Kapı-Korumalı Min-Heap ile çakışma çözümü; Geri Al / İleri Al geçmişi; kuşbakışı havalimanı şeması; Greedy vs. DP pist çizelgesi; CSV ve Markdown rapor dışa aktarımı |
| **Terminal Panosu (FIDS)** | Operasyon kararlarının uçuş bilgi panosuna anlık yansıması; Pano Duyuru Önizlemesi ve değişiklik geçmişi; canlı Linear/Jump/Binary Search izleme adımları; 4 sıralama algoritmasının somut sıra kararlılığı (stability) testi |
| **Taksi Rotası** | Pist çıkışları ile kapı/açık park düğümleri arasında en kısa taksi yolu hesabı; bakımdaki kapıların otomatik dışlanması; Dizi Dijkstra, Min-Heap Dijkstra ve Floyd–Warshall yöntemlerinin canlı karşılaştırması |
| **Performans Laboratuvarı** | 5 alt problem için 100 – 50.000 kayıt (graf modülünde 250 – 6.000 düğüm) ölçeklerinde izole süre, tepe bellek ve işlem sayacı ölçümleri; normal/log-log grafikler; Doubling büyüme üssü karnesi; arama başabaş noktası ($Q^*$); Min-Heap ve DP **Adım Adım Çalışma (X-Ray)** görselleştirmesi; CSV dışa aktarımı |
| **Algoritmalar** | Projede geliştirilen tüm çekirdek algoritmaların tasarım yaklaşımı, zaman/bellek karmaşıklığı ve uygulama içi kullanım haritası |

---

## Çözülen Alt Problemler ve Algoritmalar

Tüm çekirdek algoritmalar (`algos.py` ve `graph_algos.py`) harici sıralama, arama veya öncelik kuyruğu kütüphaneleri kullanılmadan saf Python ile geliştirilmiştir.

| Alt Problem | Algoritma | Tasarım Yaklaşımı | Zaman Karmaşıklığı | Ek Bellek |
|---|---|---|---|---|
| **Kapı / Stand Planlama** | Lineer Tarama (Interval Partitioning) | Açgözlü | $O(N \log N + N \cdot k)$ | $O(N + k)$ |
| **Kapı / Stand Planlama** | Klasik & Kapı-Korumalı (Sticky) Min-Heap | Açgözlü + Öncelik Kuyruğu | $O(N \log N)$ *(saf: $O(N \log k)$)* | $O(N + k)$ |
| **Tek Pist Zaman Slotu** | Activity Selection | Açgözlü | $O(N \log N)$ | $O(N)$ |
| **Tek Pist Zaman Slotu** | Weighted Interval Scheduling (Tabulation & Memoization) | Dinamik Programlama | $O(N \log N)$ | $O(N)$ |
| **Tek Pist Zaman Slotu** | WIS Brute-Force *(küçük ölçek doğrulama, $N \le 22$)* | Kaba Kuvvet | $O(2^N)$ | $O(N)$ |
| **Uçuş Kodu Arama** | Linear Search | Doğrudan Tarama | $O(N)$ | $O(1)$ |
| **Uçuş Kodu Arama** | Jump Search | Blok Atlama | $O(\sqrt{N})$ | $O(1)$ |
| **Uçuş Kodu Arama** | Binary Search | Böl ve Yönet | $O(\log N)$ | $O(1)$ |
| **Uçuş Sıralama** | Merge Sort *(kararlı)* | Böl ve Yönet | $\Theta(N \log N)$ | $O(N)$ |
| **Uçuş Sıralama** | Quick Sort *(Knuth + İteratif Hoare)* | Böl ve Yönet | $O(N \log N)$ ort. | $O(\log N)$ yığın |
| **Uçuş Sıralama** | 3-Way QuickSort *(Dijkstra 3-Yollu)* | Böl ve Yönet | $O(N \log N)$ / tekrarlı $O(N)$ | $O(\log N)$ yığın |
| **Uçuş Sıralama** | Counting Sort *(dinamik aralıklı, kararlı)* | Karşılaştırmasız Sayarak | $\Theta(N + K)$ | $O(N + K)$ |
| **Taksi Rotası (Graf)** | Dijkstra — Dizi Taramalı | Açgözlü (Graf) | $O(V^2)$ | $O(V)$ |
| **Taksi Rotası (Graf)** | Dijkstra — Min-Heap *(Lazy Deletion)* | Açgözlü + Öncelik Kuyruğu | $O((V + E)\log V)$ | $O(V + E)$ |
| **Taksi Rotası (Graf)** | Floyd–Warshall *(Tüm Çiftler)* | Dinamik Programlama | $\Theta(V^3)$ | $\Theta(V^2)$ |

---

## Kurulum ve Çalıştırma

### Gereksinimler
- Python 3.10+
- *(Derlenmiş arayüz `frontend/dist` içinde sunulduğu için uygulamayı çalıştırmak amacıyla Node.js kurulumu gerekmez.)*

### 1. Bağımlılıkları Kurun ve Sunucuyu Başlatın

```bash
pip install -r requirements.txt
python server.py