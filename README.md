# Havaalanı Uçuş Planlama Simülatörü

BMT317 Algoritmalar dönem projesi. Havalimanı operasyon kontrol merkezinin (AOCC) kapı, pist ve altyapı
kararlarını algoritmalarla veren ve sonucu hem operatör hem yolcu gözünden gösteren bir karar destek simülatörüdür.
Bir hava trafik kontrol (ATC) sistemi değildir; radar, telsiz ve uçuş fiziği kapsam dışıdır.

## Çalıştırma (Node.js gerekmez)

    pip install -r requirements.txt
    python server.py

Ardından tarayıcıda http://127.0.0.1:8000 adresini açın. Arayüz derlenmiş halde `frontend/dist` içinde gelir.

## Testler

    python tests.py      # 10 grup: algoritma doğruluğu, AST yasağı, 50.000 kayıt koruması, graf, benchmark
    python test_api.py   # 6 grup: API, müdahaleler, Undo/Redo, ağ uç noktaları

## Ekranlar

| Ekran | Ne yapar |
|---|---|
| Operasyon Masası | Gün seç, 4 aksaklık uygula (temizlik süresi, yan rüzgâr, acil iniş, bagaj arızası), kapı çizelgesinde sürükle-bırak, kapı bakımı, Geri al / İleri al, DP ve Greedy pist planı |
| Yolcu Ekranı | Operatör kararlarına bağlı uçuş panosu, uçuş kodu arama, "Uçuşumu Takip Et" kartı (neden değişti?) |
| Ağ ve Sıkıştırma | Dijkstra rota, Kruskal ve Prim ile yakıt hattı, Huffman ile kayıt sıkıştırma |
| Performans Laboratuvarı | 100 – 50.000 kayıt ölçümleri, Doubling analizi, normal ve log-log grafik, başabaş noktası, CSV, X-Ray |
| Algoritma Haritası | Hangi algoritma nerede, hangi tasarım yaklaşımı, karmaşıklık, ders gereksinimleri |

## Algoritmalar (hepsi sıfırdan yazılmıştır)

| Problem | Yöntem 1 | Yöntem 2 |
|---|---|---|
| Kapı planlama | Lineer Tarama O(N·k) | Min-Heap O(N log k) |
| Pist slotu | Activity Selection (Açgözlü) | Weighted Interval Scheduling (DP, Tabulation + Memoization) |
| Arama | Linear Search | Jump Search, Binary Search |
| Sıralama | Merge Sort | Quick Sort, 3-Way Quick Sort, Counting Sort |
| Taksi rotası | Dijkstra (dizi) O(V²) | Dijkstra (Min-Heap), Floyd–Warshall (DP) |
| Altyapı hattı | Kruskal + Union-Find | Prim + Min-Heap |
| Kayıt sıkıştırma | Sabit uzunluklu kod | Huffman |

`algos.py` ve `graph_algos.py` içinde `heapq`, `bisect`, `sorted()` ve `list.sort()` kullanılmaz;
`tests.py` bunu AST ile otomatik denetler.

## Dosya yapısı

    server.py        FastAPI backend (müdahaleler, yolcu takibi, ağ uç noktaları, Undo/Redo)
    algos.py         Sıralama, arama, Min-Heap, kapı ve pist algoritmaları
    graph_algos.py   Dijkstra, Floyd–Warshall, Kruskal, Prim, Union-Find, Huffman
    datagen.py       Tohumlu uçuş verisi, gün profilleri, CSV içe/dışa aktarma
    bench.py         İzole süre, bellek ve işlem sayacı ölçümleri, Doubling analizi
    tests.py, test_api.py
    frontend/        React + TypeScript kaynak kodu (dist/ derlenmiş halidir)

Arayüzü değiştirmek için: `cd frontend && npm install && npm run build`
(geliştirme sunucusu için `npm run dev`, ayrı terminalde `python server.py`).

## CSV biçimi

Operasyon Masası'ndaki "Örnek şablon" bağlantısından örnek dosya indirilebilir.

## Veri hakkında

Gün profilleri (sakin, yoğun yaz, rötarlı) tohumlu gerçekçi sentetik uçuş kayıtlarıdır; gerçek bir havalimanından
alınmış kayıt değildir. Gerçek veri için CSV yükleme özelliği kullanılabilir.
