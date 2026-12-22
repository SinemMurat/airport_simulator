"""BMT317 Raporu için tek seferlik gerçek performans ve doğrulama ölçüm betiği."""

import ctypes
import json
import math
import platform
import subprocess
import sys
import time

import bench
from algos import (
    compute_depth,
    count_gate_conflicts,
    flight_gate_start,
    gate_heap,
    gate_heap_sticky,
    merge_sort,
    new_counter,
    runway_compare,
    wis_brute_force,
    wis_memoization,
    wis_tabulation,
)
from datagen import (
    flights_to_runway_slots,
    generate,
    make_greedy_trap_slots,
)
from graph_algos import (
    build_adjacency,
    build_airport_network,
    dijkstra_array,
    dijkstra_heap,
    floyd_warshall,
)


def get_ram_gb():
    try:
        class MEMORYSTATUSEX(ctypes.Structure):
            _fields_ = [
                ("dwLength", ctypes.c_ulong),
                ("dwMemoryLoad", ctypes.c_ulong),
                ("ullTotalPhys", ctypes.c_ulonglong),
                ("ullAvailPhys", ctypes.c_ulonglong),
                ("ullTotalPageFile", ctypes.c_ulonglong),
                ("ullAvailPageFile", ctypes.c_ulonglong),
                ("ullTotalVirtual", ctypes.c_ulonglong),
                ("ullAvailVirtual", ctypes.c_ulonglong),
                ("ullAvailExtendedVirtual", ctypes.c_ulonglong),
            ]
        stat = MEMORYSTATUSEX()
        stat.dwLength = ctypes.sizeof(stat)
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(stat))
        return round(stat.ullTotalPhys / (1024 ** 3), 1)
    except Exception:
        return None


def main():
    results = {
        "system": {
            "os": f"{platform.system()} {platform.release()} ({platform.version()})",
            "machine": platform.machine(),
            "processor": platform.processor(),
            "python_version": sys.version.split()[0],
            "ram_gb": get_ram_gb(),
            "measured_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        }
    }

    sizes_std = [100, 1000, 5000, 10000, 50000]

    # 1. KAPI PLANLAMA (Lineer vs Min-Heap + Sticky Min-Heap Kelebek Etkisi)
    print("1/6 Kapı planlama ölçümleri alınıyor (100 - 50.000)...")
    gate_rows = []
    for sz in sizes_std:
        row = bench.bench_gate(
            sz,
            dist="hub",
            seed=42,
            single_day=True,
            measure_mem=(sz <= 10000),
            skip_linear_above=None,
        )
        gate_rows.append(row)
        print(f"    N={sz}: k={row['Min-Heap Kapı (k)']}, Linear={row['Linear Atama (s)']:.4f}s, Heap={row['Min-Heap Atama (s)']:.4f}s")

    gate_dbl_lin = bench._build_doubling_table([(r["N"], r["Linear Atama (s)"]) for r in gate_rows])
    gate_dbl_heap = bench._build_doubling_table([(r["N"], r["Min-Heap Atama (s)"]) for r in gate_rows])

    # Sticky Min-Heap vs Klasik Min-Heap (100 uçuşluk günde +25 dk gecikme deneyi)
    day_fl = merge_sort(generate(100, dist="hub", seed=42, days=1), key=flight_gate_start)
    base_asg, base_k, _ = gate_heap(day_fl)
    pert = [dict(f) for f in day_fl]
    pert[20]["arr"] += 25
    pert[20]["gate_out"] += 25
    pert[20]["gate_free"] += 25
    pert_sorted = merge_sort(pert, key=flight_gate_start)
    new_depth = compute_depth(pert_sorted)
    classic_asg, classic_k, _ = gate_heap(pert_sorted)
    sticky_asg, sticky_k, _ = gate_heap_sticky(pert_sorted, prev_assignments=base_asg)
    results["gate"] = {
        "rows": gate_rows,
        "doubling_linear": gate_dbl_lin,
        "doubling_heap": gate_dbl_heap,
        "sticky_comparison": {
            "flight_count": 100,
            "perturbed_flight": pert[20]["code"],
            "depth": new_depth,
            "classic_gates": classic_k,
            "sticky_gates": sticky_k,
            "classic_gate_changes": sum(1 for f in pert_sorted if classic_asg[f["code"]] != base_asg[f["code"]]),
            "sticky_gate_changes": sum(1 for f in pert_sorted if sticky_asg[f["code"]] != base_asg[f["code"]]),
            "classic_conflicts": count_gate_conflicts(pert_sorted, classic_asg),
            "sticky_conflicts": count_gate_conflicts(pert_sorted, sticky_asg),
        },
    }

    # 2. PİST PLANLAMA (Greedy vs DP + Brute Force + Greedy Tuzak)
    print("2/6 Pist planlama ölçümleri alınıyor (100 - 50.000 + Brute-Force)...")
    runway_rows = []
    for sz in sizes_std:
        runway_rows.extend(bench.bench_runway(sz, seed=42, measure_mem=(sz <= 10000)))
    dp_pairs = [(r["N (Slot)"], r["Süre (s)"]) for r in runway_rows if r["Algoritma"] == "WIS - DP Tabulation"]
    runway_dbl_dp = bench._build_doubling_table(dp_pairs)

    bf_rows = []
    bf_base = generate(40, dist="hub", seed=42, days=1)
    for sz in (10, 14, 18, 20):
        slots = flights_to_runway_slots(bf_base, limit=sz, seed=42, add_urgent=False)
        c_bf, c_tab, c_mem = new_counter(), new_counter(), new_counter()
        t0 = time.perf_counter()
        bf_val, _, _ = wis_brute_force(slots, c_bf)
        t_bf = time.perf_counter() - t0
        t0 = time.perf_counter()
        tab_val, _, _, _ = wis_tabulation(slots, c_tab)
        t_tab = time.perf_counter() - t0
        t0 = time.perf_counter()
        mem_val, _, _ = wis_memoization(slots, c_mem)
        t_mem = time.perf_counter() - t0
        bf_rows.append({
            "N": sz,
            "optimal_value": tab_val,
            "all_equal": (bf_val == tab_val == mem_val),
            "brute_sec": round(t_bf, 6),
            "brute_steps": c_bf["step"],
            "tab_sec": round(t_tab, 6),
            "tab_steps": c_tab["step"],
            "memo_sec": round(t_mem, 6),
            "memo_steps": c_mem["step"],
        })

    trap_res = runway_compare(make_greedy_trap_slots(add_urgent=False), urgent_lock=False)
    results["runway"] = {
        "rows": runway_rows,
        "doubling_dp": runway_dbl_dp,
        "brute_force": bf_rows,
        "greedy_trap": {
            "total_slots": len(trap_res["pool"]),
            "greedy_count": trap_res["greedy_count"],
            "greedy_prio": trap_res["greedy_prio"],
            "dp_count": trap_res["dp_count"],
            "dp_prio": trap_res["dp_prio"],
            "deviation_pct": round(trap_res["deviation_pct"], 2),
        },
    }

    # 3. SIRALAMA (4 Algoritma, 100 - 50.000, 5 Dağılım, Doubling ve Kararlılık)
    print("3/6 Sıralama ölçümleri alınıyor (100 - 50.000 + 5 dağılım + Doubling)...")
    sort_rows = []
    for alg in bench.SORT_ALGORITHMS.keys():
        for sz in sizes_std:
            sort_rows.append(
                bench.bench_sort(alg, sz, dist="normal", key_label="Gecikme (delay)", seed=42, measure_mem=(sz <= 10000))
            )

    sort_dist_rows = []
    for dist in ("normal", "hub", "sorted", "reverse", "repeated"):
        for alg in bench.SORT_ALGORITHMS.keys():
            sort_dist_rows.append(
                bench.bench_sort(alg, 10000, dist=dist, key_label="Gecikme (delay)", seed=42, measure_mem=False)
            )

    sort_doubling = {
        alg: bench.doubling_sort(alg, sizes=(1000, 2000, 4000, 8000, 16000), dist="normal", key_label="Gecikme (delay)")
        for alg in bench.SORT_ALGORITHMS.keys()
    }
    sort_doubling["3-Way QuickSort (repeated)"] = bench.doubling_sort(
        "3-Way QuickSort", sizes=(1000, 2000, 4000, 8000, 16000), dist="repeated", key_label="Gecikme (delay)"
    )

    pre_sorted = merge_sort(generate(100, dist="hub", seed=42, days=1), key=lambda f: f["arr"])
    bucket_key = lambda f: (f["delay"] // 30) * 30
    stability_rows = []
    for alg_name, fn in bench.SORT_ALGORITHMS.items():
        out = fn(pre_sorted, bucket_key)
        violations = sum(
            1 for i in range(len(out) - 1)
            if bucket_key(out[i]) == bucket_key(out[i + 1]) and out[i]["arr"] > out[i + 1]["arr"]
        )
        stability_rows.append({"algorithm": alg_name, "stable": violations == 0, "violations": violations})

    results["sort"] = {
        "rows_normal": sort_rows,
        "rows_distributions_10k": sort_dist_rows,
        "doubling": sort_doubling,
        "stability": stability_rows,
    }

    # 4. ARAMA (Linear, Jump, Binary + Başabaş Noktası)
    print("4/6 Arama ölçümleri alınıyor (100 - 50.000)...")
    search_rows = []
    break_evens = []
    for sz in sizes_std:
        sub = bench.bench_search(sz, trials=100, seed=42, measure_mem=(sz <= 10000))
        search_rows.extend(sub)
        lin_r = next(r for r in sub if r["Algoritma"] == "Linear Search")
        bin_r = next(r for r in sub if r["Algoritma"] == "Binary Search")
        diff_ms = max(1e-9, (lin_r["Ort. Arama (µs)"] - bin_r["Ort. Arama (µs)"]) / 1000.0)
        q_star = max(1, int(math.ceil(bin_r["Ön Sıralama (ms)"] / diff_ms)))
        break_evens.append({
            "N": sz,
            "presort_ms": round(bin_r["Ön Sıralama (ms)"], 3),
            "linear_us": round(lin_r["Ort. Arama (µs)"], 2),
            "binary_us": round(bin_r["Ort. Arama (µs)"], 2),
            "break_even_q": q_star,
        })
    results["search"] = {"rows": search_rows, "break_evens": break_evens}

    # 5. GRAF / TAKSİ ROTASI (Dijkstra Dizi vs Min-Heap + Floyd-Warshall + Temsili Havalimanı)
    print("5/6 Graf ölçümleri alınıyor (Dijkstra 250 - 4.000 + Floyd-Warshall 30 - 120)...")
    graph_sizes = [250, 500, 1000, 2000, 4000]
    graph_rows = []
    for sz in graph_sizes:
        graph_rows.extend(bench.bench_graph(sz, seed=42, measure_mem=(sz <= 2000)))
    graph_doubling = {
        m: bench._build_doubling_table([(r["V"], r["Süre (s)"]) for r in graph_rows if r["Algoritma"] == m])
        for m in bench.GRAPH_METHODS
    }
    floyd_rows = [bench.bench_floyd(sz, seed=42, measure_mem=True) for sz in (30, 60, 90, 120)]

    net = build_airport_network(contact_gates=10, remote_stands=4)
    n_net = len(net["nodes"])
    adj_net = build_adjacency(n_net, net["taxi_edges"])
    src_id, dst_id = net["exit_ids"][1], net["gate_ids"][-1]
    ca, ch, cf = new_counter(), new_counter(), new_counter()
    t0 = time.perf_counter()
    da, _, pa = dijkstra_array(adj_net, src_id, dst_id, cnt=ca)
    ta = (time.perf_counter() - t0) * 1e6
    t0 = time.perf_counter()
    dh, _, ph = dijkstra_heap(adj_net, src_id, dst_id, cnt=ch)
    th = (time.perf_counter() - t0) * 1e6
    t0 = time.perf_counter()
    dfw, _ = floyd_warshall(n_net, net["taxi_edges"], cnt=cf)
    tfw = (time.perf_counter() - t0) * 1e6

    results["graph"] = {
        "dijkstra_rows": graph_rows,
        "doubling": graph_doubling,
        "floyd_rows": floyd_rows,
        "airport_sample_route": {
            "nodes": n_net,
            "edges": len(net["taxi_edges"]),
            "from": net["nodes"][src_id]["label"],
            "to": net["nodes"][dst_id]["label"],
            "path": [net["nodes"][i]["label"] for i in ph],
            "distance_m": dh[dst_id],
            "all_agree": (da[dst_id] == dh[dst_id] == dfw[src_id][dst_id]),
            "dijkstra_array": {"cmp": ca["cmp"], "step": ca["step"], "time_us": round(ta, 1)},
            "dijkstra_heap": {"cmp": ch["cmp"], "step": ch["step"], "heap_op": ch["heap_op"], "time_us": round(th, 1)},
            "floyd_warshall": {"cmp": cf["cmp"], "step": cf["step"], "time_us": round(tfw, 1)},
        },
    }

    # 6. OTOMATİK DOĞRULAMA TESTLERİ
    print("6/6 Otomatik doğrulama testleri çalıştırılıyor (tests.py ve test_api.py)...")
    test_outputs = {}
    for script_name in ("tests.py", "test_api.py"):
        t0 = time.perf_counter()
        proc = subprocess.run([sys.executable, script_name], capture_output=True, text=True)
        test_outputs[script_name] = {
            "returncode": proc.returncode,
            "elapsed_sec": round(time.perf_counter() - t0, 2),
            "stdout": proc.stdout.strip(),
            "stderr": proc.stderr.strip(),
        }
    results["tests"] = test_outputs

    out_path = "rapor_olcum_sonuclari.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False, indent=2)
    print(f"\nTAMAMLANDI! Tüm sonuçlar '{out_path}' dosyasına kaydedildi.")


if __name__ == "__main__":
    main()