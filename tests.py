"""Proje çekirdek algoritmaları, veri üreteci ve benchmark doğrulama testleri."""

import ast
import json
import pathlib

import bench
from algos import (
    activity_selection,
    binary_search,
    compute_depth,
    count_gate_conflicts,
    counting_sort,
    flight_gate_start,
    gate_heap,
    gate_heap_sticky,
    gate_linear,
    jump_search,
    linear_search,
    merge_sort,
    new_counter,
    quick_sort,
    quick_sort_3way,
    runway_compare,
    wis_brute_force,
    wis_memoization,
    wis_tabulation,
)
from datagen import (
    flights_to_runway_slots,
    format_minutes,
    generate,
    generate_profile,
    make_greedy_trap_slots,
)
from graph_algos import (
    INF,
    UnionFind,
    build_adjacency,
    build_airport_network,
    dijkstra_array,
    dijkstra_heap,
    floyd_warshall,
    fw_path,
    huffman_build,
    huffman_decode,
    huffman_encode,
    kruskal,
    prim,
    random_connected_graph,
    reachable_nodes,
)


def check_no_forbidden_builtins_in_algos():
    """algos.py ve graph_algos.py içinde sort, sorted, heapq ve bisect kullanılmadığını AST ile doğrular."""
    for filename in ("algos.py", "graph_algos.py"):
        source = pathlib.Path(__file__).with_name(filename).read_text(encoding="utf-8")
        tree = ast.parse(source)

        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    assert alias.name not in ("heapq", "bisect"), f"Yasak import: {alias.name}"
            elif isinstance(node, ast.ImportFrom):
                assert node.module not in ("heapq", "bisect"), f"Yasak import: {node.module}"
            elif isinstance(node, ast.Call):
                if isinstance(node.func, ast.Name):
                    assert node.func.id != "sorted", f"{filename} içinde sorted() kullanılamaz!"
                elif isinstance(node.func, ast.Attribute):
                    assert node.func.attr != "sort", f"{filename} içinde .sort() kullanılamaz!"


def check_sorts():
    """4 sıralama algoritmasının doğruluğu, dinamik Counting Sort ve 50k koruması."""
    for dist in ("normal", "sorted", "reverse", "repeated", "hub"):
        data = generate(1500, dist=dist, seed=1, sort_field="delay")
        ref_delay = [f["delay"] for f in sorted(data, key=lambda x: x["delay"])]
        for fn in (merge_sort, quick_sort, quick_sort_3way, counting_sort):
            out = fn(data, key=lambda x: x["delay"])
            assert [f["delay"] for f in out] == ref_delay, (fn.__name__, dist)

    # Dinamik Counting Sort: 0..300 dışındaki büyük tam sayı aralığı (arr) testi
    multi_day = generate(2000, dist="normal", seed=2, days=10)
    ref_arr = [f["arr"] for f in sorted(multi_day, key=lambda x: x["arr"])]
    assert [f["arr"] for f in counting_sort(multi_day, key=lambda x: x["arr"])] == ref_arr

    # 50.000 kayıtta sıralı ve tekrarlı veride özyineleme / çökme koruması
    for fn in (quick_sort, quick_sort_3way):
        for dist in ("sorted", "repeated"):
            big = generate(50000, dist=dist, seed=3, sort_field="delay")
            res = fn(big, key=lambda x: x["delay"])
            assert len(res) == 50000
            assert all(res[i]["delay"] <= res[i + 1]["delay"] for i in range(len(res) - 1))


def check_stability():
    """Merge Sort ve Counting Sort'un kararlı olduğunu doğrular."""
    data = generate(2500, dist="repeated", seed=2)
    pre_sorted = merge_sort(data, key=lambda f: f["arr"])

    for fn in (merge_sort, counting_sort):
        out = fn(pre_sorted, key=lambda f: f["delay"])
        for i in range(len(out) - 1):
            if out[i]["delay"] == out[i + 1]["delay"]:
                assert out[i]["arr"] <= out[i + 1]["arr"], f"{fn.__name__} kararlılık bozuldu!"


def check_search():
    """Linear, Jump ve Binary Search sonuç eşitliği (uç ve bulunmayan değerler dahil)."""
    data = generate(3000, dist="normal", seed=5)
    codes = merge_sort([f["code"] for f in data], key=lambda c: c)
    targets = [codes[0], codes[1], codes[1500], codes[-2], codes[-1], "ZZ99999", "AA00000"]

    for target in targets:
        expected = codes.index(target) if target in codes else -1
        assert linear_search(codes, target) == expected
        assert jump_search(codes, target) == expected
        assert binary_search(codes, target) == expected


def check_gates():
    """Gate Planlama: k_linear == k_heap == depth, 0 çakışma, swim/sink sayaç ve sınır testi."""
    for dist in ("normal", "hub"):
        flights = generate(1500, dist=dist, seed=9, days=1)
        ordered = merge_sort(flights, key=flight_gate_start)
        asg_lin, k_lin, _ = gate_linear(ordered)
        heap_cnt = new_counter()
        asg_heap, k_heap, _ = gate_heap(ordered, heap_cnt)
        d = compute_depth(flights)

        assert k_lin == k_heap == d, (k_lin, k_heap, d)
        assert count_gate_conflicts(flights, asg_lin) == 0
        assert count_gate_conflicts(flights, asg_heap) == 0
        assert heap_cnt["heap_op"] > 0 and (heap_cnt["swim"] + heap_cnt["sink"]) > 0

    # Bitiş == Başlangıç çakışma sayılmamalı (hem Linear hem Min-Heap)
    edge = [
        {"code": "A100", "arr": 0, "turn": 30, "buf": 15},
        {"code": "B200", "arr": 45, "turn": 30, "buf": 15},
    ]
    assert gate_linear(edge)[1] == 1
    assert gate_heap(edge)[1] == 1
    assert compute_depth(edge) == 1

    # Tek gün sabit yoğunlukta N büyüdükçe k'nın gerçekten büyüdüğünü doğrula
    k_small = bench.bench_gate(200, dist="hub", single_day=True, measure_mem=False)["Min-Heap Kapı (k)"]
    k_large = bench.bench_gate(1000, dist="hub", single_day=True, measure_mem=False)["Min-Heap Kapı (k)"]
    assert k_large > k_small * 2, (k_small, k_large)

    # Yapışkan Min-Heap: k == depth optimal, 0 çakışma ve tek uçuş kaymasında kelebek etkisini kırar
    day_flights = generate(100, dist="hub", seed=42, days=1)
    ordered_day = merge_sort(day_flights, key=flight_gate_start)
    base_asg, base_k, _ = gate_heap(ordered_day)

    # Sabahki tek bir uçuşu +25 dk kaydır
    perturbed = [dict(f) for f in ordered_day]
    target_idx = 20
    perturbed[target_idx]["arr"] += 25
    perturbed[target_idx]["gate_out"] += 25
    perturbed[target_idx]["gate_free"] += 25
    perturbed_sorted = merge_sort(perturbed, key=flight_gate_start)

    new_depth = compute_depth(perturbed_sorted)
    classic_asg, k_classic, _ = gate_heap(perturbed_sorted)
    sticky_cnt = new_counter()
    sticky_asg, k_sticky, _ = gate_heap_sticky(
        perturbed_sorted, prev_assignments=base_asg, cnt=sticky_cnt
    )
    assert k_sticky == k_classic == new_depth
    assert count_gate_conflicts(perturbed_sorted, sticky_asg) == 0
    assert sticky_cnt["heap_op"] > 0

    classic_changes = sum(1 for f in perturbed_sorted if classic_asg[f["code"]] != base_asg[f["code"]])
    sticky_changes = sum(1 for f in perturbed_sorted if sticky_asg[f["code"]] != base_asg[f["code"]])
    assert sticky_changes <= classic_changes and sticky_changes <= 15, (
        classic_changes,
        sticky_changes,
    )


def check_runway():
    """Pist Planlama: Brute == Memo == Tab, Greedy <= DP, Tuzak > %50 ve ayrık küme tutarlılığı."""
    for seed in range(5):
        flights = generate(40, dist="hub", seed=seed, days=1)
        slots = flights_to_runway_slots(flights, limit=16, seed=seed, add_urgent=False)

        bf_val, bf_sel, _ = wis_brute_force(slots)
        memo_val, memo_sel, _ = wis_memoization(slots)
        tab_val, tab_sel, dp_rows, _ = wis_tabulation(slots)

        assert bf_val == memo_val == tab_val, (bf_val, memo_val, tab_val)
        assert sum(s["prio"] for s in bf_sel) == bf_val
        assert sum(s["prio"] for s in memo_sel) == memo_val
        assert sum(s["prio"] for s in tab_sel) == tab_val
        assert dp_rows[-1]["M[j]"] == tab_val

        g_sel, _ = activity_selection(slots)
        assert sum(s["prio"] for s in g_sel) <= tab_val
        for sel in (g_sel, tab_sel, memo_sel):
            for i in range(len(sel) - 1):
                assert sel[i]["end"] <= sel[i + 1]["start"]

    # Greedy Tuzak senaryosu: hem acilsiz hem acil kilitliyken sapma > %50 olmalı
    trap_plain = make_greedy_trap_slots(add_urgent=False)
    res_plain = runway_compare(trap_plain, urgent_lock=False)
    assert res_plain["deviation_pct"] > 50.0, res_plain["deviation_pct"]

    trap_urgent = make_greedy_trap_slots(add_urgent=True)
    res_urgent = runway_compare(trap_urgent, urgent_lock=True)
    assert res_urgent["deviation_pct"] > 50.0, res_urgent["deviation_pct"]
    assert res_urgent["fixed_urgent"] in res_urgent["greedy"]
    assert res_urgent["fixed_urgent"] in res_urgent["dp"]
    assert len(res_urgent["dropped_by_urgent"]) > 0
    assert res_urgent["dp_rows"][-1]["M[j]"] == res_urgent["dp_pool_val"]

    # Ayrık bölümleme doğrulaması: greedy + greedy_deferred + dropped_by_urgent == tüm slotlar
    g_codes = {s["code"] for s in res_urgent["greedy"]}
    def_codes = {s["code"] for s in res_urgent["greedy_deferred"]}
    drop_codes = {s["code"] for s in res_urgent["dropped_by_urgent"]}
    all_codes = {s["code"] for s in trap_urgent}
    assert g_codes.isdisjoint(def_codes) and g_codes.isdisjoint(drop_codes) and def_codes.isdisjoint(drop_codes)
    assert (g_codes | def_codes | drop_codes) == all_codes

    # Çoklu acil uçuş kilitleme testi
    multi_urgent = trap_urgent + [
        {
            "code": "TK8888-ACIL",
            "airline": "TK",
            "route": "FRA → IST",
            "ac": "A320",
            "op_type": "INIS",
            "start": 620,
            "end": 635,
            "prio": 30,
            "urgent": True,
        }
    ]
    res_multi = runway_compare(multi_urgent, urgent_lock=True)
    assert len(res_multi["fixed_urgents"]) == 2

    for sel in (res_urgent["greedy"], res_urgent["dp"], res_multi["dp"]):
        ordered = merge_sort(sel, key=lambda x: x["start"])
        for i in range(len(ordered) - 1):
            assert ordered[i]["end"] <= ordered[i + 1]["start"]


def check_datagen_consistency():
    """sorted/reverse alan tutarlılığı, hazır profiller ve uçuş-pist alanı doğruluğu."""
    for field in ("delay", "arr", "prio"):
        inc = generate(500, dist="sorted", seed=11, sort_field=field)
        dec = generate(500, dist="reverse", seed=11, sort_field=field)
        assert all(inc[i][field] <= inc[i + 1][field] for i in range(len(inc) - 1))
        assert all(dec[i][field] >= dec[i + 1][field] for i in range(len(dec) - 1))

    for prof in ("sakin", "yogun", "rotarli"):
        fl, spec = generate_profile(prof)
        assert len(fl) == spec["n"]

    sample = generate(100, dist="normal", seed=7)
    for f in sample:
        assert f["airline"] == f["code"][:2]
        assert f["gate_out"] == f["arr"] + f["turn"]
        assert f["gate_free"] == f["gate_out"] + f["buf"]
        assert f["rw_start"] < f["rw_end"]
    assert format_minutes(0) == "00:00"
    assert format_minutes(485) == "08:05"
    assert format_minutes(1500) == "G2 01:00"


def check_benchmarks():
    """Tüm benchmark ve doubling fonksiyonlarının hatasız ve JSON-uyumlu çalıştığını doğrular."""
    s_row = bench.bench_sort("Merge Sort", 500, dist="sorted", key_label="Gecikme (delay)")
    assert s_row["Süre (s)"] > 0 and s_row["Karşılaştırma"] > 0 and s_row["Tepe Bellek (KB)"] >= 0

    g_row = bench.bench_gate(400, dist="hub", single_day=True)
    assert g_row["Linear Kapı (k)"] == g_row["Min-Heap Kapı (k)"]
    assert g_row["Min-Heap Bellek (KB)"] >= 0

    # skip_linear_above tetiklendiğinde NaN yerine geçerli JSON (None) üretmeli
    g_skip = bench.bench_gate(300, dist="hub", single_day=True, measure_mem=False, skip_linear_above=100)
    assert g_skip["Linear Atama (s)"] is None and g_skip["Atama Hızlanması (x)"] is None
    json.dumps(g_skip, allow_nan=False)

    rw_rows = bench.bench_runway(300)
    assert len(rw_rows) == 3
    json.dumps(rw_rows, allow_nan=False)

    srch_rows = bench.bench_search(1000, trials=20)
    assert len(srch_rows) == 3 and all(r["Tepe Bellek (KB)"] is not None for r in srch_rows)
    json.dumps(srch_rows, allow_nan=False)

    dbl = bench.doubling_sort("Quick Sort", sizes=(250, 500, 1000))
    assert len(dbl) == 3 and dbl[1]["Oran T(2N)/T(N)"] is not None


def check_graph_algorithms():
    """Dijkstra (2 yöntem), Floyd-Warshall, Kruskal, Prim ve Huffman doğruluk testleri."""
    for gates in (4, 6, 8, 10, 12):
        net = build_airport_network(contact_gates=gates, remote_stands=4)
        n = len(net["nodes"])
        adj = build_adjacency(n, net["taxi_edges"])
        fw, nxt = floyd_warshall(n, net["taxi_edges"])
        for src in net["exit_ids"] + net["runway_ids"]:
            d_arr, _, _ = dijkstra_array(adj, src)
            d_heap, _, _ = dijkstra_heap(adj, src)
            assert d_arr == d_heap == fw[src], (gates, src)

        a, b = net["exit_ids"][0], net["gate_ids"][-1]
        path = fw_path(nxt, a, b)
        length = 0
        weights = {(e["u"], e["v"]): e["w"] for e in net["taxi_edges"]}
        weights.update({(e["v"], e["u"]): e["w"] for e in net["taxi_edges"]})
        for u, v in zip(path, path[1:]):
            length += weights[(u, v)]
        assert length == fw[a][b]

        util = len(net["gate_ids"]) + len(net["remote_ids"]) + 2
        k_edges, k_total = kruskal(n, net["utility_edges"])
        p_edges, p_total = prim(n, net["utility_edges"], start=net["terminal_id"])
        assert k_total == p_total, (gates, k_total, p_total)
        assert len(k_edges) == len(p_edges) == util - 1

        uf = UnionFind(n)
        for e in k_edges:
            assert uf.union(e["u"], e["v"]), "Kruskal sonucunda döngü var!"

    # Bakımdaki (kapalı) düğüm engellenince rota onu kullanamaz ve source engelliyse boş döner
    net = build_airport_network(10, 4)
    n = len(net["nodes"])
    adj = build_adjacency(n, net["taxi_edges"])
    blocked = {net["gate_ids"][2]}
    _, _, p = dijkstra_heap(adj, net["exit_ids"][1], net["gate_ids"][5], blocked)
    assert p and net["gate_ids"][2] not in p
    d_blk, _, p_blk = dijkstra_heap(adj, net["gate_ids"][2], net["gate_ids"][5], blocked)
    assert d_blk[net["gate_ids"][5]] == INF and p_blk == []

    # Çok sayıda kapı kapatılsa dahi kalan altyapı düğümleri bağlantılı ve Kruskal == Prim
    many_closed = set(net["gate_ids"][:7])
    active_edges = [e for e in net["utility_edges"] if e["u"] not in many_closed and e["v"] not in many_closed]
    reach = reachable_nodes(n, active_edges, net["terminal_id"], blocked=many_closed)
    assert net["fuel_id"] in reach and all(r in reach for r in net["remote_ids"])
    assert kruskal(n, active_edges)[1] == prim(n, active_edges, start=net["terminal_id"])[1]

    # Rastgele graflarda iki Dijkstra ve Kruskal/Prim eşitliği
    for size in (50, 300, 800):
        edges = random_connected_graph(size, seed=size)
        adj = build_adjacency(size, edges)
        d1, _, _ = dijkstra_array(adj, 0)
        d2, _, _ = dijkstra_heap(adj, 0)
        assert d1 == d2 and all(x < INF for x in d1)
        assert kruskal(size, edges)[1] == prim(size, edges)[1]

    small = random_connected_graph(40, seed=5)
    fw40, _ = floyd_warshall(40, small)
    adj40 = build_adjacency(40, small)
    for src in range(40):
        assert dijkstra_heap(adj40, src)[0] == fw40[src]

    # Huffman: gidiş-dönüş, önek özelliği ve sıkıştırma kazancı
    flights = generate(200, dist="normal", seed=4, days=1)
    text = "\n".join(f"{f['code']};{f['origin']}-{f['destination']};{f['ac']}" for f in flights)
    codes, _ = huffman_build(text)
    bits = huffman_encode(text, codes)
    assert huffman_decode(bits, codes) == text
    assert len(bits) < len(text) * 8
    code_list = list(codes.values())
    for i, c1 in enumerate(code_list):
        for j, c2 in enumerate(code_list):
            if i != j:
                assert not c2.startswith(c1), "Önek özelliği bozuldu!"
    one_codes, _ = huffman_build("aaaa")
    assert huffman_decode(huffman_encode("aaaa", one_codes), one_codes) == "aaaa"


def check_graph_benchmarks():
    rows = bench.bench_graph(300)
    assert len(rows) == 4
    results = {r["Algoritma"]: r["Sonuç"] for r in rows}
    assert results["Dijkstra (Dizi)"] == results["Dijkstra (Min-Heap)"]
    assert results["Kruskal"] == results["Prim"]
    fl = bench.bench_floyd(30)
    assert fl["Eşit"] is True and fl["Floyd-Warshall Bellek (KB)"] >= 0
    hf = bench.bench_huffman(200)
    assert hf["Huffman (bit)"] < hf["ASCII (bit)"] and hf["Tepe Bellek (KB)"] >= 0
    json.dumps({"rows": rows, "fl": fl, "hf": hf}, allow_nan=False)


if __name__ == "__main__":
    test_functions = [
        check_no_forbidden_builtins_in_algos,
        check_sorts,
        check_stability,
        check_search,
        check_gates,
        check_runway,
        check_datagen_consistency,
        check_benchmarks,
        check_graph_algorithms,
        check_graph_benchmarks,
    ]
    for test_fn in test_functions:
        test_fn()
        print(f"OK  {test_fn.__name__}")
    print("\nTüm 10 doğrulama test grubu başarıyla geçti.")
