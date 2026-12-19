
import math
import random

from algos import MinHeap, merge_sort

INF = float("inf")


# =============================================================================
# HAVALİMANI TAKSİ AĞI (GRAF) ÜRETİCİSİ VE YARDIMCILAR
# =============================================================================


def _dist(a, b):
    """İki düğüm arasındaki yaklaşık gerçek mesafe (metre)."""
    return int(round(math.hypot(a["x"] - b["x"], a["y"] - b["y"]) * 1.5))


def build_airport_network(contact_gates=10, remote_stands=4):
    """Temsili havalimanı taksi yolu ağını üretir.

    Dönüş:
      nodes     : düğüm listesi (id, label, kind, x, y)
      taxi_edges: taksi yolu bağlantıları (Dijkstra / Floyd-Warshall için)
    """
    nodes = []

    def add(label, kind, x, y):
        nodes.append({"id": len(nodes), "label": label, "kind": kind, "x": x, "y": y})
        return len(nodes) - 1

    # Pist ve hızlı çıkış düğümleri
    rwy_w = add("RWY-W", "runway", 40, 450)
    exits = [add(f"X{i + 1}", "exit", x, 450) for i, x in enumerate((230, 500, 770))]
    rwy_e = add("RWY-E", "runway", 960, 450)

    # Ana taksi yolu düğümleri
    taxi = [add(f"T{i + 1}", "taxi", 60 + i * (880 / 6), 260) for i in range(7)]

    # Köprülü kapılar
    gates = []
    for i in range(contact_gates):
        span = 820.0 / max(1, contact_gates - 1)
        gates.append(add(f"G{i + 1}", "gate", 90 + i * span, 150))

    # Açık park pozisyonları
    remotes = []
    for i in range(remote_stands):
        x = 150 + i * (700 / max(1, remote_stands - 1))
        remotes.append(add(f"R{contact_gates + i + 1}", "remote", x, 355))

    term = add("TERM", "terminal", 500, 60)

    taxi_edges = []
    seen = set()

    def link(a, b):
        key = (min(a, b), max(a, b))
        if key in seen:
            return
        seen.add(key)
        taxi_edges.append({"u": a, "v": b, "w": _dist(nodes[a], nodes[b])})

    chain = [rwy_w] + exits + [rwy_e]
    for a, b in zip(chain, chain[1:]):
        link(a, b)
    for a, b in zip(taxi, taxi[1:]):
        link(a, b)
    for ex in exits:
        nearest = sorted_by_distance(nodes, ex, taxi)[0]
        link(ex, nearest)
    for g in gates:
        for t in sorted_by_distance(nodes, g, taxi)[:2]:
            link(g, t)
    for r in remotes:
        for t in sorted_by_distance(nodes, r, taxi)[:2]:
            link(r, t)

    return {
        "nodes": nodes,
        "taxi_edges": taxi_edges,
        "gate_ids": gates,
        "remote_ids": remotes,
        "exit_ids": exits,
        "runway_ids": [rwy_w, rwy_e],
        "terminal_id": term,
    }


def sorted_by_distance(nodes, src, candidates):
    """Adayları src düğümüne uzaklığa göre sıralar (kendi Merge Sort'umuzla)."""
    return [
        c
        for c in merge_sort(
            candidates, key=lambda c: _dist(nodes[src], nodes[c])
        )
    ]


def build_adjacency(n, edges):
    """Kenar listesinden komşuluk listesi üretir: adj[u] = [(v, w), ...]."""
    adj = [[] for _ in range(n)]
    for e in edges:
        adj[e["u"]].append((e["v"], e["w"]))
        adj[e["v"]].append((e["u"], e["w"]))
    return adj


def random_connected_graph(n, extra_per_node=3, seed=1):
    """Benchmark için rastgele bağlantılı, ağırlıklı graf üretir (halka + rastgele kirişler)."""
    rnd = random.Random(seed)
    edges = []
    seen = set()
    for i in range(n):
        j = (i + 1) % n
        key = (min(i, j), max(i, j))
        if key not in seen:
            seen.add(key)
            edges.append({"u": i, "v": j, "w": rnd.randint(5, 500)})
    for _ in range(n * extra_per_node):
        a = rnd.randrange(n)
        b = rnd.randrange(n)
        if a == b:
            continue
        key = (min(a, b), max(a, b))
        if key in seen:
            continue
        seen.add(key)
        edges.append({"u": a, "v": b, "w": rnd.randint(5, 500)})
    return edges


# =============================================================================
# DIJKSTRA (EN KISA YOL) - İKİ YÖNTEM
# =============================================================================


def _rebuild_path(prev, target):
    path = []
    cur = target
    while cur != -1:
        path.append(cur)
        cur = prev[cur]
    path.reverse()
    return path


def dijkstra_array(adj, source, target=None, blocked=None, cnt=None):
    """Dijkstra - dizi taramalı sürüm: her adımda en küçük mesafeli düğüm doğrusal aranır.

    Zaman: O(V^2), Bellek: O(V). Yoğun graflarda ve küçük V için yeterlidir.
    blocked: geçilemeyen (bakımda vb.) düğüm kümesi.
    """
    n = len(adj)
    blocked = blocked or set()
    dist = [INF] * n
    prev = [-1] * n
    done = [False] * n
    if source in blocked:
        return dist, prev, []
    dist[source] = 0

    for _ in range(n):
        best = -1
        best_d = INF
        for v in range(n):
            if cnt is not None:
                cnt["cmp"] += 1
            if not done[v] and dist[v] < best_d:
                best_d = dist[v]
                best = v
        if best == -1:
            break
        done[best] = True
        if cnt is not None:
            cnt["step"] += 1
        if target is not None and best == target:
            break
        for (v, w) in adj[best]:
            if v in blocked:
                continue
            if cnt is not None:
                cnt["cmp"] += 1
            if dist[best] + w < dist[v]:
                dist[v] = dist[best] + w
                prev[v] = best

    path = _rebuild_path(prev, target) if target is not None and dist[target] < INF else []
    return dist, prev, path


def dijkstra_heap(adj, source, target=None, blocked=None, cnt=None):
    """Dijkstra - Min-Heap (öncelik kuyruğu) sürümü.

    Zaman: O((V + E) log V), Bellek: O(V + E). Seyrek graflarda çok daha hızlıdır.
    """
    n = len(adj)
    blocked = blocked or set()
    dist = [INF] * n
    prev = [-1] * n
    if source in blocked:
        return dist, prev, []
    dist[source] = 0
    heap = MinHeap(cnt)
    heap.push((0, source))

    while not heap.is_empty():
        d, u = heap.pop()
        if cnt is not None:
            cnt["step"] += 1
        if d > dist[u]:
            continue  # eskimiş kayıt (lazy deletion)
        if target is not None and u == target:
            break
        for (v, w) in adj[u]:
            if v in blocked:
                continue
            if cnt is not None:
                cnt["cmp"] += 1
            if d + w < dist[v]:
                dist[v] = d + w
                prev[v] = u
                heap.push((dist[v], v))

    path = _rebuild_path(prev, target) if target is not None and dist[target] < INF else []
    return dist, prev, path


# =============================================================================
# FLOYD-WARSHALL (DİNAMİK PROGRAMLAMA) - TÜM ÇİFTLER EN KISA YOL
# =============================================================================


def floyd_warshall(n, edges, blocked=None, cnt=None):
    """Floyd-Warshall: D_k[i][j] = min(D_{k-1}[i][j], D_{k-1}[i][k] + D_{k-1}[k][j]).

    Zaman: O(V^3), Bellek: O(V^2). Yol geri izleme için nxt matrisi tutulur.
    """
    blocked = blocked or set()
    dist = [[INF] * n for _ in range(n)]
    nxt = [[-1] * n for _ in range(n)]
    for i in range(n):
        if i not in blocked:
            dist[i][i] = 0
            nxt[i][i] = i
    for e in edges:
        u, v, w = e["u"], e["v"], e["w"]
        if u in blocked or v in blocked:
            continue
        if w < dist[u][v]:
            dist[u][v] = w
            dist[v][u] = w
            nxt[u][v] = v
            nxt[v][u] = u

    for k in range(n):
        if k in blocked:
            continue
        dk = dist[k]
        for i in range(n):
            dik = dist[i][k]
            if dik == INF:
                continue
            di = dist[i]
            for j in range(n):
                if cnt is not None:
                    cnt["cmp"] += 1
                    cnt["step"] += 1
                alt = dik + dk[j]
                if alt < di[j]:
                    di[j] = alt
                    nxt[i][j] = nxt[i][k]
    return dist, nxt


def fw_path(nxt, i, j):
    """Floyd-Warshall nxt matrisinden i -> j yolunu üretir."""
    if nxt[i][j] == -1:
        return []
    path = [i]
    guard = 0
    while i != j and guard < 10000:
        i = nxt[i][j]
        path.append(i)
        guard += 1
    return path