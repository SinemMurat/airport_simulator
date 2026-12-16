"""Deneysel performans ölçümü (süre/bellek/sayaç ayrı koşularda) ve Doubling Analizi."""

import math
import random
import time
import tracemalloc

from algos import (
    activity_selection,
    binary_search,
    counting_sort,
    flight_gate_start,
    gate_heap,
    gate_linear,
    jump_search,
    linear_search,
    merge_sort,
    new_counter,
    quick_sort,
    quick_sort_3way,
    wis_memoization,
    wis_tabulation,
)
from datagen import flights_to_runway_slots, generate
from graph_algos import (
    build_adjacency,
    dijkstra_array,
    dijkstra_heap,
    fixed_length_bits,
    floyd_warshall,
    huffman_build,
    huffman_encode,
    kruskal,
    prim,
    random_connected_graph,
)

SORT_ALGORITHMS = {
    "Merge Sort": merge_sort,
    "Quick Sort": quick_sort,
    "3-Way QuickSort": quick_sort_3way,
    "Counting Sort": counting_sort,
}

SORT_KEYS = {
    "Gecikme (delay)": ("delay", lambda f: f["delay"]),
    "Varış Saati (arr)": ("arr", lambda f: f["arr"]),
    "Öncelik Puanı (prio)": ("prio", lambda f: f["prio"]),
}


def _measure_isolated(run_fn, copy_fn, measure_mem=True):
    """Süre ve bellek ölçümünü kesinlikle ayrı koşularda ve taze kopyayla yapar.

    Not: Ölçülmeyen bellek için JSON-uyumlu `None` döndürür (NaN üretmez).
    """
    # 1. Koşu: Yalnızca yüksek hassasiyetli süre ölçümü (tracemalloc kapalı)
    data_for_time = copy_fn()
    t0 = time.perf_counter()
    run_fn(data_for_time)
    elapsed_sec = time.perf_counter() - t0

    # 2. Koşu: Yalnızca tepe bellek (peak memory) ölçümü
    peak_kb = None
    if measure_mem:
        data_for_mem = copy_fn()
        tracemalloc.start()
        try:
            run_fn(data_for_mem)
            _, peak_bytes = tracemalloc.get_traced_memory()
        finally:
            tracemalloc.stop()
        peak_kb = round(peak_bytes / 1024.0, 2)

    return elapsed_sec, peak_kb


def bench_sort(
    name,
    n,
    dist="normal",
    key_label="Gecikme (delay)",
    seed=42,
    measure_mem=True,
):
    """Seçilen sıralama algoritmasını izole süre, bellek ve işlem sayaçlarıyla ölçer."""
    sort_fn = SORT_ALGORITHMS[name]
    field_name, key_fn = SORT_KEYS[key_label]

    # Veri üretimi kronometrenin tamamen dışındadır!
    base_data = generate(n, dist=dist, seed=seed, sort_field=field_name)

    elapsed_sec, peak_kb = _measure_isolated(
        run_fn=lambda arr: sort_fn(arr, key_fn, None),
        copy_fn=lambda: base_data[:],
        measure_mem=measure_mem,
    )

    # 3. Koşu: Maliyet modeli sayaçları (süreyi kirletmeden ayrı koşuda)
    cnt = new_counter()
    sort_fn(base_data[:], key_fn, cnt)

    return {
        "Algoritma": name,
        "N": n,
        "Dağılım": dist,
        "Anahtar": field_name,
        "Süre (s)": elapsed_sec,
        "Tepe Bellek (KB)": peak_kb,
        "Karşılaştırma": cnt["cmp"],
        "Takas": cnt["swap"],
        "Dizi Erişimi": cnt["access"],
    }


def bench_gate(
    n,
    dist="hub",
    seed=42,
    buf=15,
    single_day=True,
    measure_mem=True,
    skip_linear_above=15000,
):
    """Gate Planlama: Ön sıralama, Linear Scan ve Min-Heap kıyaslaması.

    Tek gün sabit yoğunlukta (single_day=True) çok büyük N değerlerinde
    O(N * k) lineer tarama sunucuyu dondurmaması için skip_linear_above
    eşiğinin üzerinde atlanır ve yalnızca Min-Heap ölçülür.
    """
    days = 1 if single_day else None
    flights = generate(n, dist=dist, seed=seed, buf=buf, days=days)

    t0 = time.perf_counter()
    sorted_flights = merge_sort(flights, flight_gate_start)
    presort_sec = time.perf_counter() - t0

    row = {
        "N": n,
        "Dağılım": dist,
        "Ön Sıralama (s)": presort_sec,
    }

    skip_linear = (
        single_day
        and skip_linear_above is not None
        and n > skip_linear_above
    )

    if skip_linear:
        row["Linear Atama (s)"] = None
        row["Linear Toplam (s)"] = None
        row["Linear Kapı (k)"] = None
        row["Linear Karşılaştırma"] = None
        row["Linear Bellek (KB)"] = None
    else:
        lin_sec, lin_kb = _measure_isolated(
            run_fn=lambda arr: gate_linear(arr, None),
            copy_fn=lambda: sorted_flights,
            measure_mem=measure_mem,
        )
        lin_cnt = new_counter()
        _, lin_k, _ = gate_linear(sorted_flights, lin_cnt)
        row["Linear Atama (s)"] = lin_sec
        row["Linear Toplam (s)"] = lin_sec + presort_sec
        row["Linear Kapı (k)"] = lin_k
        row["Linear Karşılaştırma"] = lin_cnt["cmp"]
        row["Linear Bellek (KB)"] = lin_kb

    heap_sec, heap_kb = _measure_isolated(
        run_fn=lambda arr: gate_heap(arr, None),
        copy_fn=lambda: sorted_flights,
        measure_mem=measure_mem,
    )
    heap_cnt = new_counter()
    _, heap_k, _ = gate_heap(sorted_flights, heap_cnt)

    row["Min-Heap Atama (s)"] = heap_sec
    row["Min-Heap Toplam (s)"] = heap_sec + presort_sec
    row["Min-Heap Kapı (k)"] = heap_k
    row["Min-Heap Karşılaştırma"] = heap_cnt["cmp"]
    row["Min-Heap İşlem"] = heap_cnt["heap_op"]
    row["Min-Heap Swim"] = heap_cnt["swim"]
    row["Min-Heap Sink"] = heap_cnt["sink"]
    row["Min-Heap Bellek (KB)"] = heap_kb

    if row["Linear Atama (s)"] is not None and heap_sec > 0:
        row["Atama Hızlanması (x)"] = round(row["Linear Atama (s)"] / heap_sec, 2)
    else:
        row["Atama Hızlanması (x)"] = None

    return row


def bench_runway(n, seed=42, measure_mem=True):
    """Pist Planlama: Greedy vs. DP Tabulation vs. DP Memoization kıyaslaması."""
    flights = generate(n, dist="hub", seed=seed, days=1)
    slots = flights_to_runway_slots(flights, limit=n, seed=seed, add_urgent=False)

    methods = [
        ("Activity Selection (Greedy)", activity_selection),
        ("WIS - DP Tabulation", wis_tabulation),
    ]
    # Windows C-stack derinlik güvenliği için özyinelemeli memoization n <= 1500 ile sınırlıdır
    if n <= 1500:
        methods.append(("WIS - DP Memoization", wis_memoization))

    rows = []
    dp_reference_prio = None

    for label, fn in methods:
        elapsed_sec, peak_kb = _measure_isolated(
            run_fn=lambda data, alg=fn: alg(data, None),
            copy_fn=lambda: slots[:],
            measure_mem=measure_mem,
        )
        cnt = new_counter()
        res = fn(slots[:], cnt)

        if label.startswith("Activity"):
            selected = res[0]
            total_prio = sum(item["prio"] for item in selected)
        else:
            total_prio = res[0]
            selected = res[1]
            if dp_reference_prio is None:
                dp_reference_prio = total_prio

        rows.append(
            {
                "Algoritma": label,
                "N (Slot)": n,
                "Süre (s)": elapsed_sec,
                "Tepe Bellek (KB)": peak_kb,
                "Seçilen Uçuş": len(selected),
                "Toplam Puan": total_prio,
                "Karşılaştırma": cnt["cmp"],
                "Adım": cnt["step"],
            }
        )

    for row in rows:
        if dp_reference_prio and dp_reference_prio > 0:
            row["Optimalden Sapma (%)"] = round(
                (dp_reference_prio - row["Toplam Puan"]) / dp_reference_prio * 100.0,
                2,
            )
        else:
            row["Optimalden Sapma (%)"] = 0.0

    return rows


def bench_search(n, trials=100, seed=42, measure_mem=True):
    """Arama Benchmark'ı: Linear, Jump, Binary, bellek ve ön sıralama amortisman analizi."""
    flights = generate(n, dist="normal", seed=seed)
    unsorted_codes = [f["code"] for f in flights]

    presort_sec, presort_kb = _measure_isolated(
        run_fn=lambda data: merge_sort(data, key=lambda c: c),
        copy_fn=lambda: unsorted_codes[:],
        measure_mem=measure_mem,
    )
    sorted_codes = merge_sort(unsorted_codes, key=lambda c: c)

    rnd = random.Random(seed)
    # Sorguların %80'i mevcut uçuşlar, %20'si bulunmayan kodlar
    targets = []
    for i in range(trials):
        if i % 5 == 0:
            targets.append(f"ZZ9999{i}")
        else:
            targets.append(sorted_codes[rnd.randrange(n)])

    rows = []
    for label, fn, requires_sorted in (
        ("Linear Search", linear_search, False),
        ("Jump Search", jump_search, True),
        ("Binary Search", binary_search, True),
    ):
        arr = sorted_codes if requires_sorted else unsorted_codes

        total_search_sec, search_kb = _measure_isolated(
            run_fn=lambda data, alg=fn: [alg(data, t, None) for t in targets],
            copy_fn=lambda: arr,
            measure_mem=measure_mem,
        )

        cnt = new_counter()
        for target in targets:
            fn(arr, target, cnt)

        avg_us = (total_search_sec / trials) * 1e6
        presort_cost = presort_sec if requires_sorted else 0.0
        rows.append(
            {
                "Algoritma": label,
                "N": n,
                "Sorgu Adedi (Q)": trials,
                "Ort. Arama (µs)": avg_us,
                "Ort. Karşılaştırma": cnt["cmp"] / trials,
                "Ön Sıralama (ms)": presort_cost * 1000.0,
                "Tepe Bellek (KB)": presort_kb if requires_sorted else search_kb,
                "Q Sorgu + Ön Sıralama (ms)": (total_search_sec + presort_cost) * 1000.0,
            }
        )

    return rows


def _build_doubling_table(pairs):
    """(N, T(N)) çiftlerinden Doubling Hypothesis tablosu üretir.

    Ampirik üs b = log(T2/T1) / log(N2/N1). Boyut tam iki katına çıkıyorsa
    bu değer klasik b = log2(T(2N)/T(N)) formülüne eşittir; boyut farklı oranda
    artıyorsa (örn. 10.000 -> 50.000) oran doğru biçimde normalize edilir.
    """
    rows = []
    prev_time = None
    prev_size = None
    for size, elapsed in pairs:
        size_ratio = (size / prev_size) if (prev_size and prev_size > 0) else None
        ratio = (elapsed / prev_time) if (prev_time and prev_time > 0) else None
        exponent_b = None
        if ratio and ratio > 0 and prev_size and size > prev_size:
            exponent_b = math.log(ratio) / math.log(size / prev_size)
        rows.append(
            {
                "N": size,
                "Boyut Oranı": round(size_ratio, 2) if size_ratio is not None else None,
                "T(N) (s)": elapsed,
                "Oran T(2N)/T(N)": round(ratio, 3) if ratio is not None else None,
                "Ampirik Üs (b = log2 oran)": (
                    round(exponent_b, 3) if exponent_b is not None else None
                ),
            }
        )
        prev_time = elapsed
        prev_size = size
    return rows


def doubling_sort(
    name,
    sizes=(1000, 2000, 4000, 8000, 16000),
    dist="normal",
    key_label="Gecikme (delay)",
):
    """Sıralama algoritmaları için Doubling Hypothesis tablosu."""
    pairs = []
    for size in sizes:
        res = bench_sort(
            name,
            size,
            dist=dist,
            key_label=key_label,
            measure_mem=False,
        )
        pairs.append((size, res["Süre (s)"]))
    return _build_doubling_table(pairs)


def doubling_gate(
    method="Min-Heap",
    sizes=(250, 500, 1000, 2000, 4000),
    dist="hub",
    single_day=True,
):
    """Gate saf atama aşaması (O(nk) vs O(n log k)) için Doubling tablosu."""
    col = "Linear Atama (s)" if method == "Linear" else "Min-Heap Atama (s)"
    pairs = []
    for size in sizes:
        res = bench_gate(
            size,
            dist=dist,
            single_day=single_day,
            measure_mem=False,
            skip_linear_above=None,
        )
        pairs.append((size, res[col]))
    return _build_doubling_table(pairs)


def doubling_runway(
    method="WIS - DP Tabulation",
    sizes=(250, 500, 1000, 2000, 4000),
):
    """Pist slot planlama algoritmaları için Doubling tablosu."""
    pairs = []
    for size in sizes:
        rows = bench_runway(size, measure_mem=False)
        matched = [r for r in rows if r["Algoritma"] == method]
        if matched:
            pairs.append((size, matched[0]["Süre (s)"]))
    return _build_doubling_table(pairs)


# =============================================================================
# GRAF / MST / HUFFMAN BENCHMARK (Dijkstra, Prim, Kruskal, Floyd-Warshall, Huffman)
# =============================================================================

GRAPH_METHODS = ("Dijkstra (Dizi)", "Dijkstra (Min-Heap)", "Kruskal", "Prim")


def bench_graph(n, seed=42, measure_mem=True):
    """Aynı rastgele graf üzerinde Dijkstra (iki yöntem) ve Kruskal/Prim (iki yöntem) ölçümü."""
    edges = random_connected_graph(n, extra_per_node=3, seed=seed)
    adj = build_adjacency(n, edges)
    runs = {
        "Dijkstra (Dizi)": lambda _: dijkstra_array(adj, 0),
        "Dijkstra (Min-Heap)": lambda _: dijkstra_heap(adj, 0),
        "Kruskal": lambda _: kruskal(n, edges),
        "Prim": lambda _: prim(n, edges),
    }
    rows = []
    results = {}
    for name, fn in runs.items():
        elapsed, peak_kb = _measure_isolated(fn, lambda: None, measure_mem=measure_mem)
        cnt = new_counter()
        if name == "Dijkstra (Dizi)":
            res = dijkstra_array(adj, 0, cnt=cnt)
            results[name] = sum(d for d in res[0] if d < float("inf"))
        elif name == "Dijkstra (Min-Heap)":
            res = dijkstra_heap(adj, 0, cnt=cnt)
            results[name] = sum(d for d in res[0] if d < float("inf"))
        elif name == "Kruskal":
            res = kruskal(n, edges, cnt=cnt)
            results[name] = res[1]
        else:
            res = prim(n, edges, cnt=cnt)
            results[name] = res[1]
        rows.append(
            {
                "Algoritma": name,
                "V": n,
                "E": len(edges),
                "Süre (s)": elapsed,
                "Tepe Bellek (KB)": peak_kb,
                "Karşılaştırma": cnt["cmp"],
                "Heap İşlem": cnt["heap_op"],
                "Adım": cnt["step"],
                "Sonuç": results[name],
            }
        )
    return rows


def bench_floyd(n, seed=42, measure_mem=True):
    """Floyd-Warshall (DP, O(V^3)) ile her kaynaktan Dijkstra (Min-Heap) karşılaştırması."""
    edges = random_connected_graph(n, extra_per_node=3, seed=seed)
    adj = build_adjacency(n, edges)

    fw_sec, fw_kb = _measure_isolated(
        run_fn=lambda _: floyd_warshall(n, edges),
        copy_fn=lambda: None,
        measure_mem=measure_mem,
    )
    dist, _ = floyd_warshall(n, edges)

    dj_sec, dj_kb = _measure_isolated(
        run_fn=lambda _: [dijkstra_heap(adj, src)[0] for src in range(n)],
        copy_fn=lambda: None,
        measure_mem=measure_mem,
    )

    ok = True
    for src in range(n):
        d, _, _ = dijkstra_heap(adj, src)
        if d != dist[src]:
            ok = False
            break

    return {
        "V": n,
        "E": len(edges),
        "Floyd-Warshall (s)": fw_sec,
        "Floyd-Warshall Bellek (KB)": fw_kb,
        "Dijkstra x V (s)": dj_sec,
        "Dijkstra x V Bellek (KB)": dj_kb,
        "Eşit": ok,
    }


def _record_text(n, seed=42):
    flights = generate(n, dist="normal", seed=seed, days=max(1, n // 250))
    lines = [
        f"{f['code']};{f['origin']}-{f['destination']};{f['ac']};{f['op_type']};{f['arr']}"
        for f in flights
    ]
    return "\n".join(lines)


def bench_huffman(n, seed=42, measure_mem=True):
    """Uçuş kayıtlarının Huffman ile sıkıştırılması: süre, bellek, bit sayısı ve oran."""
    text = _record_text(n, seed)

    def _run_huff(payload):
        codes, _ = huffman_build(payload)
        return huffman_encode(payload, codes)

    elapsed, peak_kb = _measure_isolated(
        run_fn=_run_huff,
        copy_fn=lambda: text,
        measure_mem=measure_mem,
    )
    codes, _ = huffman_build(text)
    bits = huffman_encode(text, codes)
    fixed_bits, _ = fixed_length_bits(text)

    return {
        "Kayıt": n,
        "Karakter": len(text),
        "ASCII (bit)": len(text) * 8,
        "Sabit Uzunluk (bit)": fixed_bits,
        "Huffman (bit)": len(bits),
        "Süre (s)": elapsed,
        "Tepe Bellek (KB)": peak_kb,
        "Kazanç (%)": round((1 - len(bits) / (len(text) * 8)) * 100, 2),
    }


def doubling_graph(method="Dijkstra (Min-Heap)", sizes=(500, 1000, 2000, 4000)):
    """Graf algoritmaları için Doubling Hypothesis tablosu."""
    pairs = []
    for size in sizes:
        rows = bench_graph(size, measure_mem=False)
        matched = [r for r in rows if r["Algoritma"] == method]
        pairs.append((size, matched[0]["Süre (s)"]))
    return _build_doubling_table(pairs)
