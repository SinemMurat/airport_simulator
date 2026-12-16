"""Çekirdek algoritmalar modülü.

Tüm sıralama, arama, öncelik kuyruğu, kapı planlama ve pist slotu
algoritmaları saf Python ile sıfırdan yazılmıştır.
"""

import random
import sys


def new_counter():
    """Algoritma maliyet modeli (Cost Model) için yeni işlem sayacı döndürür."""
    return {
        "cmp": 0,      # Karşılaştırma sayısı
        "swap": 0,     # Takas (exchange) sayısı
        "access": 0,   # Dizi okuma/yazma erişimi (Counting / Merge Sort)
        "heap_op": 0,  # Heap push/pop işlem sayısı
        "swim": 0,     # Heap yukarı yükseltme (swim) adımı
        "sink": 0,     # Heap aşağı batırma (sink) adımı
        "step": 0,     # DP tablo hücresi veya özyineleme adımı
    }


def _knuth_shuffle(arr, seed=7):
    """Diziyi yerinde (in-place) Fisher-Yates / Knuth algoritmasıyla karıştırır."""
    rnd = random.Random(seed)
    for i in range(len(arr) - 1, 0, -1):
        j = rnd.randint(0, i)
        arr[i], arr[j] = arr[j], arr[i]


# =============================================================================
# SIRALAMA ALGORİTMALARI
# =============================================================================


def _merge(arr, aux, lo, mid, hi, key, cnt):
    """İki sıralı alt diziyi arr[lo..mid] ve arr[mid+1..hi] kararlı birleştirir."""
    for k in range(lo, hi + 1):
        aux[k] = arr[k]
    if cnt is not None:
        cnt["access"] += 2 * (hi - lo + 1)

    i = lo
    j = mid + 1
    for k in range(lo, hi + 1):
        if i > mid:
            arr[k] = aux[j]
            j += 1
            if cnt is not None:
                cnt["access"] += 2
        elif j > hi:
            arr[k] = aux[i]
            i += 1
            if cnt is not None:
                cnt["access"] += 2
        else:
            left_item = aux[i]
            right_item = aux[j]
            if cnt is not None:
                cnt["cmp"] += 1
                cnt["access"] += 2
            # Sadece sağ eleman kesin küçükse sağdan al -> eşitlikte soldan al (kararlı)
            if key(right_item) < key(left_item):
                arr[k] = right_item
                j += 1
            else:
                arr[k] = left_item
                i += 1
            if cnt is not None:
                cnt["access"] += 1


def _merge_sort_recursive(arr, aux, lo, hi, key, cnt):
    """Top-down Merge Sort özyineleme yardımcısı."""
    if hi <= lo:
        return
    mid = lo + (hi - lo) // 2
    _merge_sort_recursive(arr, aux, lo, mid, key, cnt)
    _merge_sort_recursive(arr, aux, mid + 1, hi, key, cnt)
    _merge(arr, aux, lo, mid, hi, key, cnt)


def merge_sort(items, key, cnt=None):
    """Top-down Merge Sort: O(N log N) garanti, kararlı, O(N) yardımcı dizi."""
    n = len(items)
    arr = items[:]
    if n <= 1:
        return arr
    aux = [None] * n
    _merge_sort_recursive(arr, aux, 0, n - 1, key, cnt)
    return arr


def _push_subarrays_balanced(stack, left_lo, left_hi, right_lo, right_hi):
    """O(log N) yığın derinliği için büyük parçayı alta, küçük parçayı üste ekler."""
    left_size = left_hi - left_lo
    right_size = right_hi - right_lo
    if left_size > right_size:
        if left_lo < left_hi:
            stack.append((left_lo, left_hi))
        if right_lo < right_hi:
            stack.append((right_lo, right_hi))
    else:
        if right_lo < right_hi:
            stack.append((right_lo, right_hi))
        if left_lo < left_hi:
            stack.append((left_lo, left_hi))


def quick_sort(items, key, cnt=None, seed=7):
    """Knuth Shuffle + Hoare Partition + iteratif O(log N) yığınlı Quick Sort.

    Eşit anahtarlarda taramayı durdurur (ders notlarındaki önerilen sürüm).
    """
    arr = items[:]
    n = len(arr)
    if n <= 1:
        return arr

    _knuth_shuffle(arr, seed=seed)
    stack = [(0, n - 1)]

    while stack:
        lo, hi = stack.pop()
        if lo >= hi:
            continue

        pivot = key(arr[lo])
        i = lo
        j = hi + 1

        while True:
            while True:
                i += 1
                if cnt is not None:
                    cnt["cmp"] += 1
                if not (key(arr[i]) < pivot) or i == hi:
                    break

            while True:
                j -= 1
                if cnt is not None:
                    cnt["cmp"] += 1
                if not (pivot < key(arr[j])) or j == lo:
                    break

            if i >= j:
                break

            arr[i], arr[j] = arr[j], arr[i]
            if cnt is not None:
                cnt["swap"] += 1

        arr[lo], arr[j] = arr[j], arr[lo]
        if cnt is not None:
            cnt["swap"] += 1

        _push_subarrays_balanced(stack, lo, j - 1, j + 1, hi)

    return arr


def quick_sort_3way(items, key, cnt=None, seed=7):
    """Dijkstra 3-Way QuickSort: Çok tekrarlı anahtarlarda doğrusal O(N) davranış."""
    arr = items[:]
    n = len(arr)
    if n <= 1:
        return arr

    _knuth_shuffle(arr, seed=seed)
    stack = [(0, n - 1)]

    while stack:
        lo, hi = stack.pop()
        if lo >= hi:
            continue

        lt = lo
        i = lo + 1
        gt = hi
        pivot = key(arr[lo])

        while i <= gt:
            curr_val = key(arr[i])
            if cnt is not None:
                cnt["cmp"] += 1
            if curr_val < pivot:
                arr[lt], arr[i] = arr[i], arr[lt]
                lt += 1
                i += 1
                if cnt is not None:
                    cnt["swap"] += 1
            elif curr_val > pivot:
                arr[i], arr[gt] = arr[gt], arr[i]
                gt -= 1
                if cnt is not None:
                    cnt["swap"] += 1
            else:
                i += 1

        _push_subarrays_balanced(stack, lo, lt - 1, gt + 1, hi)

    return arr


def counting_sort(items, key, cnt=None):
    """Dinamik aralıklı Counting Sort: Tam sayı anahtarlarda O(N + K), kararlı."""
    n = len(items)
    if n <= 1:
        return items[:]

    first_val = key(items[0])
    if not isinstance(first_val, int):
        raise TypeError("Counting Sort yalnızca tam sayı (int) anahtarlarda çalışır.")

    min_val = first_val
    max_val = first_val
    if cnt is not None:
        cnt["access"] += 1

    for idx in range(1, n):
        val = key(items[idx])
        if cnt is not None:
            cnt["access"] += 1
        if val < min_val:
            min_val = val
        elif val > max_val:
            max_val = val

    span = max_val - min_val + 1
    counts = [0] * (span + 1)

    for item in items:
        counts[key(item) - min_val + 1] += 1
    if cnt is not None:
        cnt["access"] += 2 * n

    for idx in range(span):
        counts[idx + 1] += counts[idx]
    if cnt is not None:
        cnt["access"] += 2 * span

    output = [None] * n
    for item in items:
        offset = key(item) - min_val
        pos = counts[offset]
        output[pos] = item
        counts[offset] = pos + 1
    if cnt is not None:
        cnt["access"] += 3 * n

    return output


# =============================================================================
# ARAMA ALGORİTMALARI
# =============================================================================


def linear_search(codes, target, cnt=None):
    """Doğrusal arama (Linear Search): O(N), sıralama gerektirmez."""
    for idx, code in enumerate(codes):
        if cnt is not None:
            cnt["cmp"] += 1
        if code == target:
            return idx
    return -1


def binary_search(codes, target, cnt=None):
    """İkili arama (Binary Search): O(log N), artan sıralı dizi gerektirir."""
    lo = 0
    hi = len(codes) - 1
    while lo <= hi:
        mid = lo + (hi - lo) // 2
        if cnt is not None:
            cnt["cmp"] += 1
        if codes[mid] == target:
            return mid
        if codes[mid] < target:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1


def jump_search(codes, target, cnt=None):
    """Blok atlamalı arama (Jump Search): O(sqrt(N)), artan sıralı dizi gerektirir."""
    n = len(codes)
    if n == 0:
        return -1

    step_size = int(n ** 0.5)
    if step_size < 1:
        step_size = 1

    prev = 0
    step = step_size

    while prev < n:
        bound_idx = min(step, n) - 1
        if cnt is not None:
            cnt["cmp"] += 1
        if codes[bound_idx] < target:
            prev = step
            step += step_size
            if prev >= n:
                return -1
        else:
            break

    limit = min(step, n)
    for idx in range(prev, limit):
        if cnt is not None:
            cnt["cmp"] += 1
        if codes[idx] == target:
            return idx
        if codes[idx] > target:
            return -1

    return -1


# =============================================================================
# ÖNCELİK KUYRUĞU (1-İNDEKSLİ BINARY MIN-HEAP)
# =============================================================================


class MinHeap:
    """Ders notlarıyla uyumlu 1-indeksli Binary Min-Heap (MinPQ) uygulaması.

    Düğüm k'nın ebeveyni k // 2, çocukları 2*k ve 2*k + 1 indisindedir.
    """

    def __init__(self, cnt=None):
        self._data = [None]
        self._cnt = cnt

    def __len__(self):
        return len(self._data) - 1

    def is_empty(self):
        return len(self._data) == 1

    def peek(self):
        if self.is_empty():
            raise IndexError("Boş MinHeap üzerinde peek çağrıldı.")
        return self._data[1]

    def _less(self, i, j):
        if self._cnt is not None:
            self._cnt["cmp"] += 1
        return self._data[i] < self._data[j]

    def _swap(self, i, j):
        self._data[i], self._data[j] = self._data[j], self._data[i]
        if self._cnt is not None:
            self._cnt["swap"] += 1

    def _swim(self, k):
        while k > 1 and self._less(k, k // 2):
            self._swap(k, k // 2)
            if self._cnt is not None:
                self._cnt["swim"] += 1
            k //= 2

    def _sink(self, k):
        size = len(self)
        while 2 * k <= size:
            child = 2 * k
            if child < size and self._less(child + 1, child):
                child += 1
            if not self._less(child, k):
                break
            self._swap(k, child)
            if self._cnt is not None:
                self._cnt["sink"] += 1
            k = child

    def push(self, item):
        self._data.append(item)
        if self._cnt is not None:
            self._cnt["heap_op"] += 1
        self._swim(len(self))

    def pop(self):
        if self.is_empty():
            raise IndexError("Boş MinHeap üzerinde pop çağrıldı.")
        root = self._data[1]
        last_idx = len(self)
        if last_idx > 1:
            self._swap(1, last_idx)
        self._data.pop()
        if self._cnt is not None:
            self._cnt["heap_op"] += 1
        if len(self) > 1:
            self._sink(1)
        return root


# =============================================================================
# MODÜL 1: GATE / STAND PLANLAMA (INTERVAL PARTITIONING)
# =============================================================================


def flight_gate_start(flight):
    """Uçağın park pozisyonuna giriş zamanı (dakika)."""
    return flight["arr"]


def flight_gate_free(flight):
    """Uçağın parktan çıkışı + kapı hazırlık tamponu sonrası boşalma zamanı."""
    return flight["arr"] + flight["turn"] + flight["buf"]


def gate_linear(sorted_flights, cnt=None):
    """Lineer Tarama ile Gate/Stand ataması.

    Girdi: Başlangıç zamanına göre artan sıralı uçuş listesi.
    Karmaşıklık: Saf atama O(N * k), toplam (ön sıralama dahil) O(N log N + N * k).
    """
    gate_free_times = []
    assignments = {}

    for flight in sorted_flights:
        start_time = flight_gate_start(flight)
        free_time = flight_gate_free(flight)
        chosen_gate = -1

        for gate_idx in range(len(gate_free_times)):
            if cnt is not None:
                cnt["cmp"] += 1
            if gate_free_times[gate_idx] <= start_time:
                chosen_gate = gate_idx
                break

        if chosen_gate == -1:
            gate_free_times.append(free_time)
            chosen_gate = len(gate_free_times) - 1
        else:
            gate_free_times[chosen_gate] = free_time

        assignments[flight["code"]] = chosen_gate

    return assignments, len(gate_free_times), cnt


def gate_heap(sorted_flights, cnt=None):
    """Min-Heap (MinPQ) ile Earliest-Start-Time-First Gate/Stand ataması.

    Girdi: Başlangıç zamanına göre artan sıralı uçuş listesi.
    Karmaşıklık: Saf atama O(N log k), toplam (ön sıralama dahil) O(N log N).
    """
    heap = MinHeap(cnt)
    gate_count = 0
    assignments = {}

    for flight in sorted_flights:
        start_time = flight_gate_start(flight)
        free_time = flight_gate_free(flight)

        reused = False
        if not heap.is_empty():
            if cnt is not None:
                cnt["cmp"] += 1
            if heap.peek()[0] <= start_time:
                _, chosen_gate = heap.pop()
                reused = True

        if not reused:
            chosen_gate = gate_count
            gate_count += 1

        heap.push((free_time, chosen_gate))
        assignments[flight["code"]] = chosen_gate

    return assignments, gate_count, cnt


def compute_depth(flights):
    """Bağımsız olay süpürme (sweep-line) ile maksimum eşzamanlı çakışma (depth)."""
    if not flights:
        return 0

    events = []
    for flight in flights:
        events.append((flight_gate_start(flight), 1))
        events.append((flight_gate_free(flight), -1))

    # Eşit zamanda bitiş (-1) başlangıçtan (+1) önce işlenir -> end == start çakışmaz
    sorted_events = merge_sort(
        events,
        key=lambda ev: (ev[0], ev[1]),
    )

    current = 0
    max_depth = 0
    for _, delta in sorted_events:
        current += delta
        if current > max_depth:
            max_depth = current
    return max_depth

def gate_heap_sticky(sorted_flights, prev_assignments=None, cnt=None, target_gates=None):
    """İki-Kuyruklu Yapışkan (Sticky) Min-Heap ile Gate/Stand ataması.

    Kleinberg-Tardos Interval Partitioning teoremine dayanır: Herhangi bir
    uygun boş kapının (free_time <= start_time) seçilmesi toplam kapı
    sayısının k = depth optimalliğini bozmaz.

    Çalışma mantığı:
      1. busy_heap (MinHeap): (free_time, gate_idx) meşgul kapıları tutar.
      2. free_gates (set) + free_heap (MinHeap): boşalmış kapıları tutar.
      3. Yeni uçuş geldiğinde free_time <= start_time olan tüm kapılar
         busy_heap'ten çıkarılıp serbest havuza aktarılır.
      4. Uçağın önceki kapısı (prev_assignments) serbest havuzdaysa O(1)
         sürede kendi kapısını geri alır (kelebek etkisi kırılır); değilse
         free_heap'ten en küçük indeksli (köprü öncelikli) boş kapı alınır.

    Karmaşıklık: Saf atama amortize O(N log k), kapı sayısı k = depth optimal.
    """
    if not sorted_flights:
        return {}, 0, cnt

    prev_assignments = prev_assignments or {}
    gate_count = (
        target_gates if target_gates is not None else compute_depth(sorted_flights)
    )

    busy_heap = MinHeap(cnt)
    free_heap = MinHeap(cnt)
    free_gates = set()

    for g in range(gate_count):
        free_gates.add(g)
        free_heap.push(g)

    assignments = {}

    for flight in sorted_flights:
        start_time = flight_gate_start(flight)
        free_time = flight_gate_free(flight)

        # 1) Şu ana kadar boşalmış tüm kapıları serbest havuza aktar
        while not busy_heap.is_empty():
            if cnt is not None:
                cnt["cmp"] += 1
            if busy_heap.peek()[0] <= start_time:
                _, freed_gate = busy_heap.pop()
                if freed_gate not in free_gates:
                    free_gates.add(freed_gate)
                    free_heap.push(freed_gate)
            else:
                break

        # 2) Önce uçağın kendi eski kapısı boşsa O(1) sürede onu seç (yapışkan kural)
        chosen_gate = -1
        prev_gate = prev_assignments.get(flight["code"])
        if prev_gate is not None and prev_gate in free_gates:
            free_gates.remove(prev_gate)
            chosen_gate = prev_gate
        else:
            # Eski kapı dolu/yoksa en küçük indeksli (köprü öncelikli) boş kapıyı al
            while not free_heap.is_empty():
                cand = free_heap.pop()
                if cand in free_gates:
                    free_gates.remove(cand)
                    chosen_gate = cand
                    break

        # 3) Dejenere (sıfır süreli) aralık koruması: hiç boş kapı kalmadıysa yeni kapı aç
        if chosen_gate == -1:
            chosen_gate = gate_count
            gate_count += 1

        busy_heap.push((free_time, chosen_gate))
        assignments[flight["code"]] = chosen_gate

    used_count = len(set(assignments.values()))
    return assignments, used_count, cnt


def count_gate_conflicts(flights, assignments):
    """Atanan kapılarda herhangi bir zaman çakışması olup olmadığını doğrular."""
    by_gate = {}
    for flight in flights:
        gate_idx = assignments[flight["code"]]
        by_gate.setdefault(gate_idx, []).append(flight)

    conflicts = 0
    for gate_flights in by_gate.values():
        ordered = merge_sort(gate_flights, key=flight_gate_start)
        for idx in range(len(ordered) - 1):
            if flight_gate_free(ordered[idx]) > flight_gate_start(ordered[idx + 1]):
                conflicts += 1
    return conflicts


# =============================================================================
# MODÜL 2: BASİTLEŞTİRİLMİŞ PİST ZAMAN SLOTU PLANLAMA
# =============================================================================


def activity_selection(slots, cnt=None):
    """Greedy (Earliest-Finish-Time-First): Çakışmayan maksimum uçuş sayısını seçer."""
    if not slots:
        return [], cnt

    ordered = merge_sort(slots, key=lambda x: x["end"], cnt=cnt)
    selected = []
    last_end = -10**9

    for slot in ordered:
        if cnt is not None:
            cnt["cmp"] += 1
            cnt["step"] += 1
        if slot["start"] >= last_end:
            selected.append(slot)
            last_end = slot["end"]

    return selected, cnt


def _find_last_compatible(ends, start_time, high_exclusive, cnt=None):
    """ends[0:high_exclusive] içinde end <= start_time olan en büyük 1-tabanlı indeks."""
    lo = 0
    hi = high_exclusive
    while lo < hi:
        mid = lo + (hi - lo) // 2
        if cnt is not None:
            cnt["cmp"] += 1
        if ends[mid] <= start_time:
            lo = mid + 1
        else:
            hi = mid
    return lo


def wis_tabulation(slots, cnt=None):
    """Bottom-Up Dynamic Programming (Weighted Interval Scheduling).

    Toplam öncelik puanını maksimize eden çakışmayan uçuş grubunu bulur.
    Dönüş: (en_iyi_puan, secilen_slotlar, dp_tablo_satirlari, cnt)
    """
    n = len(slots)
    if n == 0:
        return 0, [], [], cnt

    ordered = merge_sort(slots, key=lambda x: x["end"], cnt=cnt)
    ends = [slot["end"] for slot in ordered]
    p_indices = [0] * (n + 1)
    dp = [0] * (n + 1)

    for j in range(1, n + 1):
        slot = ordered[j - 1]
        p_j = _find_last_compatible(ends, slot["start"], j - 1, cnt)
        p_indices[j] = p_j

        take_val = slot["prio"] + dp[p_j]
        skip_val = dp[j - 1]
        if cnt is not None:
            cnt["cmp"] += 1
            cnt["step"] += 1
        dp[j] = take_val if take_val >= skip_val else skip_val

    # Geri izleme (Find-Solution / Traceback)
    selected_indices = set()
    j = n
    while j > 0:
        slot = ordered[j - 1]
        if slot["prio"] + dp[p_indices[j]] >= dp[j - 1]:
            selected_indices.add(j)
            j = p_indices[j]
        else:
            j -= 1

    selected = [ordered[j - 1] for j in range(1, n + 1) if j in selected_indices]
    dp_rows = []
    for j in range(1, n + 1):
        slot = ordered[j - 1]
        dp_rows.append(
            {
                "j": j,
                "Uçuş": slot["code"],
                "Başlangıç (dk)": slot["start"],
                "Bitiş (dk)": slot["end"],
                "Puan (w_j)": slot["prio"],
                "p(j)": p_indices[j],
                "M[j]": dp[j],
                "Karar": "Seçildi" if j in selected_indices else "Atlandı",
            }
        )

    return dp[n], selected, dp_rows, cnt


def wis_memoization(slots, cnt=None):
    """Top-Down Dynamic Programming (Memoization) + geri izleme (Find-Solution).

    Dönüş: (en_iyi_puan, secilen_slotlar, cnt)
    """
    n = len(slots)
    if n == 0:
        return 0, [], cnt

    # Özyineleme derinliği koruması
    needed_limit = n + 500
    if sys.getrecursionlimit() < needed_limit:
        sys.setrecursionlimit(min(needed_limit, 10000))

    ordered = merge_sort(slots, key=lambda x: x["end"], cnt=cnt)
    ends = [slot["end"] for slot in ordered]
    p_indices = [0] + [
        _find_last_compatible(ends, ordered[j - 1]["start"], j - 1, cnt)
        for j in range(1, n + 1)
    ]

    memo = {0: 0}

    def compute_opt(j):
        if cnt is not None:
            cnt["step"] += 1
        if j in memo:
            return memo[j]
        take_val = ordered[j - 1]["prio"] + compute_opt(p_indices[j])
        skip_val = compute_opt(j - 1)
        if cnt is not None:
            cnt["cmp"] += 1
        memo[j] = take_val if take_val >= skip_val else skip_val
        return memo[j]

    best_value = compute_opt(n)

    # Geri izleme
    selected = []
    j = n
    while j > 0:
        slot = ordered[j - 1]
        if slot["prio"] + memo[p_indices[j]] >= memo[j - 1]:
            selected.append(slot)
            j = p_indices[j]
        else:
            j -= 1
    selected.reverse()

    return best_value, selected, cnt


def wis_brute_force(slots, cnt=None):
    """Kaba kuvvet (Brute-Force) özyinelemeli çözüm: O(2^N), yalnızca n <= 22 için."""
    n = len(slots)
    if n > 22:
        raise ValueError("Brute-Force yalnızca n <= 22 için çalıştırılabilir.")
    if n == 0:
        return 0, [], cnt

    ordered = merge_sort(slots, key=lambda x: x["start"], cnt=cnt)

    def recurse(idx, last_end):
        if cnt is not None:
            cnt["step"] += 1
        if idx == n:
            return 0, []

        skip_val, skip_list = recurse(idx + 1, last_end)
        best_val = skip_val
        best_list = skip_list

        slot = ordered[idx]
        if cnt is not None:
            cnt["cmp"] += 1
        if slot["start"] >= last_end:
            sub_val, sub_list = recurse(idx + 1, slot["end"])
            take_val = slot["prio"] + sub_val
            if take_val > best_val:
                best_val = take_val
                best_list = [slot] + sub_list

        return best_val, best_list

    best_value, selected = recurse(0, -10**9)
    return best_value, selected, cnt


def runway_compare(slots, urgent_lock=False):
    """Greedy (Activity Selection) ve DP (WIS Tabulation) sonuçlarını kıyaslar.

    urgent_lock=True ise çakışmayan acil uçuşlar ön-rezervasyonla sabitlenir;
    onlarla çakışan uçuşlar askıya alınır (dropped_by_urgent) ve algoritmalar
    kalan havuz (pool) üzerinde çalıştırılır.

    Dönen kümeler ayrık bölümlenmiştir:
      greedy ∪ greedy_deferred ∪ dropped_by_urgent == slots
      dp     ∪ dp_deferred     ∪ dropped_by_urgent == slots
    """
    locked_urgents = []
    dropped_by_urgent = []
    pool = list(slots)

    if urgent_lock:
        urgent_candidates = merge_sort(
            [slot for slot in slots if slot.get("urgent")],
            key=lambda x: (x["start"], x["end"]),
        )
        if urgent_candidates:
            dropped_ids = set()
            for cand in urgent_candidates:
                if not locked_urgents or cand["start"] >= locked_urgents[-1]["end"]:
                    locked_urgents.append(cand)
                else:
                    dropped_by_urgent.append(cand)
                    dropped_ids.add(id(cand))

            locked_ids = {id(u) for u in locked_urgents}
            pool = []
            for slot in slots:
                if id(slot) in locked_ids or id(slot) in dropped_ids:
                    continue
                overlaps_urgent = any(
                    not (slot["end"] <= u["start"] or slot["start"] >= u["end"])
                    for u in locked_urgents
                )
                if overlaps_urgent:
                    dropped_by_urgent.append(slot)
                else:
                    pool.append(slot)

    fixed_urgent = locked_urgents[0] if locked_urgents else None

    greedy_cnt = new_counter()
    greedy_pool_sel, _ = activity_selection(pool, greedy_cnt)

    dp_cnt = new_counter()
    dp_pool_val, dp_pool_sel, dp_rows, _ = wis_tabulation(pool, dp_cnt)

    if locked_urgents:
        greedy_selected = merge_sort(
            locked_urgents + greedy_pool_sel,
            key=lambda x: x["start"],
        )
        dp_selected = merge_sort(
            locked_urgents + dp_pool_sel,
            key=lambda x: x["start"],
        )
    else:
        greedy_selected = greedy_pool_sel
        dp_selected = dp_pool_sel

    greedy_prio = sum(slot["prio"] for slot in greedy_selected)
    dp_prio = sum(slot["prio"] for slot in dp_selected)
    deviation_pct = ((dp_prio - greedy_prio) / dp_prio * 100.0) if dp_prio > 0 else 0.0

    greedy_pool_codes = {slot["code"] for slot in greedy_pool_sel}
    dp_pool_codes = {slot["code"] for slot in dp_pool_sel}

    return {
        "greedy": greedy_selected,
        "dp": dp_selected,
        "greedy_count": len(greedy_selected),
        "dp_count": len(dp_selected),
        "greedy_prio": greedy_prio,
        "dp_prio": dp_prio,
        "dp_pool_val": dp_pool_val,
        "deviation_pct": deviation_pct,
        "fixed_urgent": fixed_urgent,
        "fixed_urgents": locked_urgents,
        "dropped_by_urgent": dropped_by_urgent,
        "greedy_deferred": [s for s in pool if s["code"] not in greedy_pool_codes],
        "dp_deferred": [s for s in pool if s["code"] not in dp_pool_codes],
        "dp_rows": dp_rows,
        "greedy_cnt": greedy_cnt,
        "dp_cnt": dp_cnt,
        "pool": pool,
    }
