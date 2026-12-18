# BMT317 Algoritmalar Dönem Projesi Raporu
## Havaalanı Uçuş Planlama Simülatörü

Ders: BMT317 Algoritmalar, 2026–2027. Ders sorumlusu: Doç. Dr. Adem Tekerek. Dil: Python (arka uç), TypeScript (arayüz).

## 1. Problem ve amaç

Bir havalimanında uçaklar kapılara çakışmadan yerleştirilmeli, tek pistte en değerli uçuşlar seçilmeli, uçuş kayıtları hızlı aranıp sıralanmalı,
yer hizmetleri için en kısa taksi yolu ve en ucuz altyapı hattı bulunmalı ve kayıtlar az yer kaplamalıdır. Proje bu problemleri farklı algoritmalarla çözer,
sonuçları karşılaştırır ve sonucu operatör ile yolcu gözünden gösterir.

Sistem bir ATC kulesi değil, AOCC / A-CDM yaklaşımıyla kapı, park pozisyonu ve pist zaman çizelgesi kararlarını destekleyen bir karar destek simülatörüdür.

## 2. Algoritmalar, tasarım yaklaşımları ve karmaşıklık

| Problem | Algoritma | Yaklaşım | Zaman | Bellek |
|---|---|---|---|---|
| Kapı planlama | Lineer Tarama (Interval Partitioning) | Açgözlü | O(N log N + N·k) | O(N + k) |
| Kapı planlama | Min-Heap (Interval Partitioning) | Açgözlü + Öncelik Kuyruğu | O(N log N + N log k) | O(N + k) |
| Pist slotu | Activity Selection | Açgözlü | O(N log N) | O(N) |
| Pist slotu | Weighted Interval Scheduling | Dinamik Programlama | O(N log N) | O(N) |
| Arama | Linear / Jump / Binary Search | Tarama / Blok / Böl ve Yönet | O(N) / O(√N) / O(log N) | O(1) |
| Sıralama | Merge Sort | Böl ve Yönet | O(N log N) | O(N) |
| Sıralama | Quick Sort, 3-Way Quick Sort | Böl ve Yönet | O(N log N) ortalama | O(log N) |
| Sıralama | Counting Sort | Sayarak sıralama | O(N + K) | O(N + K) |
| Taksi rotası | Dijkstra (dizi) | Açgözlü | O(V²) | O(V) |
| Taksi rotası | Dijkstra (Min-Heap) | Açgözlü + Öncelik Kuyruğu | O((V+E) log V) | O(V+E) |
| Taksi rotası | Floyd–Warshall | Dinamik Programlama | O(V³) | O(V²) |
| Altyapı hattı | Kruskal + Union-Find | Açgözlü | O(E log E) | O(V+E) |
| Altyapı hattı | Prim + Min-Heap | Açgözlü + Öncelik Kuyruğu | O(E log V) | O(V+E) |
| Sıkıştırma | Huffman Kodlaması | Açgözlü + Öncelik Kuyruğu | O(n + d log d) | O(d) |

Kullanılan tasarım yaklaşımları: Açgözlü, Dinamik Programlama, Böl ve Yönet ve graf algoritmaları (en az 2 yaklaşım şartı karşılanmıştır).

### Aynı alt problemin iki yöntemle çözümü

- Kapı sayısı ve atama: Lineer Tarama ile Min-Heap aynı kapı sayısını bulur; fark hızdadır.
- Pist: Greedy en çok uçuşu, DP en yüksek toplam öncelik puanını seçer. "Greedy tuzak" senaryosunda DP, Greedy'nin %50'den fazla üstündedir.
- Rota: Dijkstra (dizi), Dijkstra (Min-Heap) ve Floyd–Warshall aynı mesafeyi bulur (test edilir).
- Altyapı: Kruskal ve Prim aynı toplam uzunluğu bulur (test edilir).
- Arama ve sıralama: 3 arama ve 4 sıralama algoritması aynı veriyle karşılaştırılır.

### Tasarım kararları

- Her müdahaleden sonra gün sıfırdan planlanmaz; çakışmayan uçuşlar kapısında kalır, yalnızca etkilenenler yeniden yerleştirilir (gerçek operasyondaki "minimum bozulma" ilkesi). Örnek: 5 uçuşluk yan rüzgâr ertelemesinde yaklaşık 1 uçuşun kapısı değişir.
- Acil uçak puan yarışına sokulmaz; pist ve köprülü kapıya kilitlenir.
- Hava girdabı gibi değişken bekleme süreleri Greedy/DP optimalliğini bozacağı için kapsam dışı bırakılmıştır.

## 3. Yazılım mühendisliği ve doğrulama

- Algoritmalar öğrenciler tarafından sıfırdan kodlanmıştır; `heapq`, `bisect`, `sorted()` ve `list.sort()` yasağı `tests.py` içindeki AST testiyle denetlenir.
- Quick Sort ve 3-Way Quick Sort, Knuth karıştırma ve açık yığınla çalışır; sıralı, ters sıralı ve tekrarlı 50.000 kayıtta özyineleme hatası vermez.
- Süre (`perf_counter`), tepe bellek (`tracemalloc`) ve işlem sayacı üç ayrı koşuda ve taze veri kopyalarında ölçülür.
- `tests.py` 10 grup, `test_api.py` 6 grup içerir; hepsi geçer.

## 4. Deney koşulları

Veriler tohumlu (seed=42) üretecle oluşturulur; böylece sonuçlar tekrarlanabilir. Boyutlar 100, 1.000, 5.000, 10.000 ve 50.000 kayıttır.
Üstel karmaşıklıklı yöntemler küçük örneklerde denenir (kaba kuvvet pist çözümü en çok 22 slot). Floyd–Warshall 30–120 düğümde karşılaştırılır.
Dağılımlar: rastgele, yoğun dalga (hub), sıralı, ters sıralı, tekrarlı. Ölçümler makineye bağlıdır; aşağıdaki değerler geliştirme ortamında alınmıştır.
Ampirik büyüme üssü b = log(T₂/T₁) / log(N₂/N₁) ile hesaplanır (boyut iki katına çıktığında Doubling Hypothesis'e eşittir).

## 5. Sonuçlar

### Kapı planlama (tüm uçuşlar tek günde, N = uçuş sayısı, k = gereken kapı)

| N | k | Lineer (s) | Min-Heap (s) |
|---|---|---|---|
| 100 | 22 | 0,0001 | 0,0002 |
| 1.000 | 167 | 0,0013 | 0,0022 |
| 5.000 | 771 | 0,0323 | 0,0178 |
| 10.000 | 1.569 | 0,1382 | 0,0410 |
| 50.000 | 7.532 | 3,6976 | 0,2274 |

Ölçülen b: Lineer 2,04 (teori ≈ 2), Min-Heap 1,06 (teori ≈ 1 – 1,15). N = 50.000'de Min-Heap yaklaşık 16 kat hızlıdır.
Önemli not: k küçükken (az kapılı gün) Lineer Tarama da yeterince hızlıdır, hatta N = 100 – 1.000'de biraz öndedir; Min-Heap'in avantajı kapı sayısı büyüdükçe ortaya çıkar.

### Pist planlama

Greedy, rastgele günlerde optimalden ortalama %22 daha düşük toplam puan bulmuştur. DP Tabulation için ölçülen b = 1,18 (teori O(N log N)).

### Arama

N = 50.000'de tek arama: Linear 936 µs (31.473 karşılaştırma), Binary 1,9 µs (15 karşılaştırma). Binary Search'ün ön sıralama maliyetini (116 ms) çıkarması için
yaklaşık 125 sorgu gerekir (başabaş noktası).

### Sıralama (N = 10.000, gecikme anahtarı)

Merge Sort 23,5 ms, Quick Sort 20,5 ms, 3-Way Quick Sort 15,1 ms, Counting Sort 2,2 ms. Merge Sort ve Counting Sort kararlıdır; Quick Sort kararlı değildir
(arayüzde somut örnekle gösterilir).

### Graf algoritmaları (rastgele bağlantılı graf, V = 4.000)

| Algoritma | Süre (s) | Ölçülen b | Teori |
|---|---|---|---|
| Dijkstra (dizi) | 0,529 | 1,97 | O(V²) |
| Dijkstra (Min-Heap) | 0,035 | 1,07 | O(E log V) |
| Kruskal | 0,059 | 1,16 | O(E log E) |
| Prim | 0,091 | 1,18 | O(E log V) |

Dijkstra'nın iki sürümü ve Kruskal ile Prim her boyutta aynı sonucu (toplam mesafe / toplam ağırlık) vermiştir.
Havalimanı ağında Kruskal ve Prim, her noktayı terminale ayrı bağlamaya göre yaklaşık %59 daha kısa hat bulur.

### Huffman

Uçuş kayıtlarında Huffman, standart 8 bitlik kodlamaya göre yaklaşık %41, sabit uzunluklu koda göre yaklaşık %22 daha az bit kullanır; sıkıştırılan veri geri açıldığında birebir aynıdır.

## 6. Kısıtlar ve sınırlamalar

- Gün profilleri gerçek kayıt değil, gerçekçi sentetik veridir; gerçek veri CSV ile yüklenebilir.
- Havalimanı ağı (taksi yolları, altyapı) temsilidir; gerçek bir havalimanının haritası değildir.
- Python'da mutlak süreler küçük N'de ölçüm gürültüsü içerir; sonuçlar büyüme eğilimi (b) ile yorumlanmalıdır.
- Pist modeli tek pist ve sabit aralıklıdır; değişken ayrım süreleri modele dahil edilmemiştir.
- Benzerlik gibi sonuçlar karar destek amaçlıdır; nihai operasyonel karar insana aittir.

## 7. Teslim edilenler

Çalışan uygulama (`python server.py`), kaynak kod (bu depo), rapor (bu belge) ve test paketleri (`tests.py`, `test_api.py`).
