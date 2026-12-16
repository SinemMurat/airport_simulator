"""IST-SIM Havalimanı Operasyon, Yer Ağı ve Algoritma Planlama API Sunucusu (FastAPI).



algos.py, graph_algos.py, datagen.py ve bench.py çekirdek modüllerini sarar;

React + TypeScript ön yüzü için JSON API sunar.

"""



import copy

import io

import math

import pathlib

import time

from typing import Any, Dict, List, Optional, Set, Tuple



import pandas as pd

from fastapi import Body, FastAPI, File, HTTPException, Query, UploadFile

from fastapi.middleware.cors import CORSMiddleware

from fastapi.responses import PlainTextResponse

from fastapi.staticfiles import StaticFiles

from pydantic import BaseModel, Field



import bench

from algos import (

    binary_search,

    compute_depth,

    flight_gate_free,

    flight_gate_start,

    gate_heap,

    gate_heap_sticky,

    jump_search,

    linear_search,

    merge_sort,

    new_counter,

    runway_compare,

    wis_brute_force,

    wis_memoization,

    wis_tabulation,

)

from datagen import (

    AIRCRAFT_CAPACITIES,

    AIRCRAFT_PROFILES,

    HUB_CODE,

    export_sample_csv,

    flights_to_runway_slots,

    format_minutes,

    generate,

    generate_profile,

    make_greedy_trap_slots,

    parse_uploaded_csv,

)

from graph_algos import (

    INF,

    build_adjacency,

    build_airport_network,

    dijkstra_array,

    dijkstra_heap,

    fixed_length_bits,

    floyd_warshall,

    fw_path,

    huffman_build,

    huffman_decode,

    huffman_encode,

    kruskal,

    prim,

    reachable_nodes,

)



app = FastAPI(

    title="IST-SIM AOCC Operasyon ve Algoritma Planlama API",

    version="2.0.0",

)



app.add_middleware(

    CORSMiddleware,

    allow_origins=["*"],

    allow_credentials=True,

    allow_methods=["*"],

    allow_headers=["*"],

)





# =============================================================================

# İSTEK MODELLERİ (PYDANTIC)

# =============================================================================





class InitSessionRequest(BaseModel):

    n: int = Field(default=100, ge=20, le=500)

    dist: str = Field(default="hub")

    seed: int = Field(default=42, ge=0, le=99999)

    contact_gates: int = Field(default=10, ge=4, le=12)

    buffer_min: int = Field(default=15, ge=0, le=30)

    wide_body_first_four: bool = Field(default=False)

    runway_policy: str = Field(default="DP")  # "DP" veya "Greedy"

    profile: Optional[str] = None  # "sakin", "yogun", "rotarli"





class BufferIncreaseRequest(BaseModel):

    start_min: int = Field(ge=0, le=1410)

    end_min: int = Field(ge=30, le=1440)

    extra_buffer: int = Field(default=15, ge=5, le=30)





class CrosswindRequest(BaseModel):

    start_min: int = Field(ge=0, le=1410)

    duration_min: int = Field(default=30, ge=15, le=60)





class EmergencyRequest(BaseModel):

    start_min: int = Field(ge=0, le=1400)

    code: Optional[str] = None

    origin: str = Field(default="LHR")

    ac: str = Field(default="A330")





class BaggageDelayRequest(BaseModel):

    code: str

    extra_min: int = Field(default=25, ge=5, le=90)

    auto_move: bool = Field(default=True)





class ManualMoveRequest(BaseModel):

    code: str

    new_arr: int = Field(ge=0, le=1430)

    target_gate: int = Field(ge=0, le=40)

    auto_resolve: bool = Field(default=False)





class ResolveConflictsRequest(BaseModel):

    strategy: str = Field(default="min_heap")  # "min_heap" (yapışkan), "classic_min_heap" veya "repair"





class ToggleMaintenanceRequest(BaseModel):

    gate_idx: int = Field(ge=0, le=11)

    start_min: Optional[int] = Field(default=None, ge=0, le=1410)

    end_min: Optional[int] = Field(default=None, ge=30, le=1440)





class PolicyUpdateRequest(BaseModel):

    runway_policy: Optional[str] = None

    wide_body_first_four: Optional[bool] = None

    contact_gates: Optional[int] = Field(default=None, ge=4, le=12)

    buffer_min: Optional[int] = Field(default=None, ge=0, le=30)





class SortRequest(BaseModel):

    algorithm: str = Field(default="Merge Sort")

    field: str = Field(default="arr")  # "shown", "arr", "delay", "prio", "airline"

    descending: bool = Field(default=False)





class BenchGateRequest(BaseModel):

    sizes: List[int] = Field(default=[100, 1000, 5000, 10000])

    dist: str = Field(default="hub")





class BenchRunwayRequest(BaseModel):

    sizes: List[int] = Field(default=[100, 1000, 5000, 10000])





class BenchSortRequest(BaseModel):

    sizes: List[int] = Field(default=[100, 1000, 5000, 10000])

    dist: str = Field(default="normal")

    key_label: str = Field(default="Gecikme (delay)")

    doubling_algorithm: str = Field(default="Merge Sort")





class BenchSearchRequest(BaseModel):

    sizes: List[int] = Field(default=[100, 1000, 5000, 10000, 50000])

    trials: int = Field(default=100, ge=20, le=500)





class RouteRequest(BaseModel):

    from_id: int

    to_id: int





class HuffmanRequest(BaseModel):

    source: str = Field(default="flights")  # "flights" veya "custom"

    text: Optional[str] = None





class BenchGraphRequest(BaseModel):

    sizes: List[int] = Field(default=[250, 500, 1000, 2000, 4000])

    floyd_sizes: List[int] = Field(default=[30, 60, 90, 120])

    huffman_sizes: List[int] = Field(default=[100, 1000, 5000, 10000])





# =============================================================================

# KURAL BAZLI KAPI PLANLAMA, ÇAKIŞMA VE HAYALET İZ (GHOST DIFF) YARDIMCILARI

# =============================================================================





def _gate_name(gate_idx: int, contact_gates: int) -> str:

    """Köprülü kapıları G1..G{contact}, açık parkları R{contact+1}.. biçiminde adlandırır."""

    return f"G{gate_idx + 1}" if gate_idx < contact_gates else f"R{gate_idx + 1}"





def _full_day_closed_gates(maintenance_windows: List[Dict[str, int]]) -> Set[int]:

    """Tüm gün (0..1440) bakıma kapalı olan köprülü kapı indekslerini döndürür."""

    return {

        w["gate"]

        for w in maintenance_windows

        if w["start"] <= 0 and w["end"] >= 1440

    }





def _has_maintenance_overlap(

    gate_idx: int,

    start_min: int,

    free_min: int,

    maintenance_windows: List[Dict[str, int]],

) -> bool:

    """Verilen zaman aralığı kapının herhangi bir bakım penceresiyle çakışıyor mu?"""

    for w in maintenance_windows:

        if w["gate"] != gate_idx:

            continue

        if not (w["end"] <= start_min or free_min <= w["start"]):

            return True

    return False





def _is_gate_eligible(

    flight: Dict[str, Any],

    gate_idx: int,

    contact_gates: int,

    maintenance_windows: List[Dict[str, int]],

    wide_body_first_four: bool,

) -> bool:

    """Uçağın bakım ve geniş gövde kurallarına göre belirtilen kapıya uygunluğunu denetler."""

    if _has_maintenance_overlap(

        gate_idx,

        flight_gate_start(flight),

        flight_gate_free(flight),

        maintenance_windows,

    ):

        return False

    if wide_body_first_four and gate_idx < contact_gates:

        wide_limit = min(4, contact_gates)

        # Geniş gövdeli uçaklar yalnızca G1..G4 körüklerine (veya açık parka) yanaşabilir.

        if flight.get("wake") == "H" and gate_idx >= wide_limit:

            return False

    return True





def _preferred_bridge_order(

    flight: Dict[str, Any],

    contact_gates: int,

    wide_body_first_four: bool,

) -> List[int]:

    """Uçak tipine göre öncelikli köprülü kapı arama sırasını döndürür."""

    if not wide_body_first_four:

        return list(range(contact_gates))

    wide_limit = min(4, contact_gates)

    if flight.get("wake") == "H":

        return list(range(wide_limit))

    # Dar gövdeli uçaklar önce G5+ körüklerini dener; boşsa G1-G4'ü de kullanabilir

    return list(range(wide_limit, contact_gates)) + list(range(wide_limit))





def _find_free_gate_for_flight(

    flights: List[Dict[str, Any]],

    assignments: Dict[str, int],

    target_flight: Dict[str, Any],

    contact_gates: int,

    maintenance_windows: List[Dict[str, int]],

    wide_body_first_four: bool = False,

    prefer_bridge: bool = False,

) -> int:

    """Diğer uçuşları bozmadan hedef uçuş için kurala uygun çakışmasız ilk kapıyı bulur."""

    t_start = flight_gate_start(target_flight)

    t_free = flight_gate_free(target_flight)

    max_g = max(assignments.values(), default=0) + 2

    candidate_limit = max(max_g + 2, contact_gates + 6)



    def _is_gate_free(g_idx: int) -> bool:

        if not _is_gate_eligible(

            target_flight, g_idx, contact_gates, maintenance_windows, wide_body_first_four

        ):

            return False

        for other in flights:

            if other["code"] == target_flight["code"]:

                continue

            if assignments.get(other["code"]) != g_idx:

                continue

            if not (flight_gate_free(other) <= t_start or t_free <= flight_gate_start(other)):

                return False

        return True



    bridge_order = _preferred_bridge_order(

        target_flight, contact_gates, wide_body_first_four

    )



    if prefer_bridge:

        for g in bridge_order:

            if _is_gate_free(g):

                return g

        for g in range(contact_gates, candidate_limit):

            if _is_gate_free(g):

                return g

        return candidate_limit



    for g in bridge_order:

        if _is_gate_free(g):

            return g

    for g in range(contact_gates, candidate_limit):

        if _is_gate_free(g):

            return g

    return candidate_limit





def _detect_all_conflicts(

    flights: List[Dict[str, Any]],

    assignments: Dict[str, int],

    contact_gates: int,

) -> List[Dict[str, Any]]:

    """Tüm kapılardaki çakışan uçuş çiftlerini ve çakışma sürelerini döndürür."""

    by_gate: Dict[int, List[Dict[str, Any]]] = {}

    for f in flights:

        g = assignments.get(f["code"], 0)

        by_gate.setdefault(g, []).append(f)



    conflict_list: List[Dict[str, Any]] = []

    for g_idx, g_flights in by_gate.items():

        ordered = merge_sort(g_flights, key=flight_gate_start)

        for i in range(len(ordered)):

            f1 = ordered[i]

            f1_end = flight_gate_free(f1)

            for j in range(i + 1, len(ordered)):

                f2 = ordered[j]

                f2_start = flight_gate_start(f2)

                if f1_end > f2_start:

                    conflict_list.append(

                        {

                            "gate": g_idx,

                            "gate_label": _gate_name(g_idx, contact_gates),

                            "flight_a": f1["code"],

                            "flight_b": f2["code"],

                            "overlap_min": int(f1_end - f2_start),

                        }

                    )

                else:

                    break

    return conflict_list





def _repair_assignments(

    sorted_fl: List[Dict[str, Any]],

    prev_asg: Dict[str, int],

    contact_gates: int,

    maintenance_windows: List[Dict[str, int]],

    wide_body: bool,

) -> Tuple[Dict[str, int], int]:

    """Minimum bozulmalı onarım: eski kapıda çakışmasız ve kurala uygun kalanlar yerinde durur.



    Faz 1: Her uçuş (başlangıç sırasıyla) eski kapısında kural + çakışma sorunu yoksa tutulur.

    Faz 2: Yalnızca etkilenen/yeni uçuşlar uygun ilk kapıya yerleştirilir (köprü öncelikli).

    """

    per_gate: Dict[int, List[Tuple[int, int]]] = {}



    def fits(g: int, s: int, e: int) -> bool:

        for (os_, oe) in per_gate.get(g, []):

            if not (oe <= s or e <= os_):

                return False

        return True



    assignments: Dict[str, int] = {}

    displaced: List[Dict[str, Any]] = []

    for f in sorted_fl:

        s, e = flight_gate_start(f), flight_gate_free(f)

        pg = prev_asg.get(f["code"])

        if (

            pg is not None

            and _is_gate_eligible(f, pg, contact_gates, maintenance_windows, wide_body)

            and fits(pg, s, e)

        ):

            assignments[f["code"]] = pg

            per_gate.setdefault(pg, []).append((s, e))

        else:

            displaced.append(f)



    for f in displaced:

        s, e = flight_gate_start(f), flight_gate_free(f)

        chosen = -1

        for g in _preferred_bridge_order(f, contact_gates, wide_body):

            if _is_gate_eligible(f, g, contact_gates, maintenance_windows, wide_body) and fits(g, s, e):

                chosen = g

                break

        if chosen == -1:

            g = contact_gates

            while not fits(g, s, e):

                g += 1

            chosen = g

        assignments[f["code"]] = chosen

        per_gate.setdefault(chosen, []).append((s, e))



    max_remote = max(

        [g for g in assignments.values() if g >= contact_gates],

        default=contact_gates - 1,

    )

    return assignments, max_remote + 1





def _is_gate_free_in_map(

    flights: List[Dict[str, Any]],

    assignments: Dict[str, int],

    target_flight: Dict[str, Any],

    gate_idx: int,

) -> bool:

    """Verilen kapının mevcut kısmi atama sözlüğünde target_flight ile çakışmadığını kontrol eder."""

    t_start = flight_gate_start(target_flight)

    t_free = flight_gate_free(target_flight)

    for other in flights:

        if other["code"] == target_flight["code"]:

            continue

        if assignments.get(other["code"]) != gate_idx:

            continue

        if not (flight_gate_free(other) <= t_start or t_free <= flight_gate_start(other)):

            return False

    return True





def _assign_gates_with_rules(

    flights: List[Dict[str, Any]],

    contact_gates: int,

    maintenance_windows: List[Dict[str, int]],

    wide_body_first_four: bool,

    prev_asg: Optional[Dict[str, int]] = None,

    mode: str = "min_heap",

) -> Tuple[Dict[str, int], int, Dict[str, Any], Optional[str], str]:

    """Kapı ataması (bakım pencereleri + geniş gövde + acil körük kuralı destekli).



    Modlar:

- mode="min_heap" ve prev_asg=None  -> Klasik algos.gate_heap() (sıfırdan kurulum).
- mode="min_heap" ve prev_asg!=None -> Yapışkan algos.gate_heap_sticky()

        (O(N log k), k = depth optimal ve eski kapıları koruyarak domino etkisini kırar).

- mode="repair"                     -> _repair_assignments() (minimum bozulmalı onarım).

    """

    sorted_fl = merge_sort(flights, key=flight_gate_start)

    full_closed = _full_day_closed_gates(maintenance_windows)

    partial_windows = [

        w for w in maintenance_windows if not (w["start"] <= 0 and w["end"] >= 1440)

    ]

    open_bridges = [g for g in range(contact_gates) if g not in full_closed]

    assignments: Dict[str, int] = {}

    next_remote = contact_gates

    heap_cnt = new_counter()



    use_repair = mode == "repair" and prev_asg is not None

    use_sticky = mode == "min_heap" and prev_asg is not None

    strategy_used = "repair" if use_repair else "min_heap"



    if use_repair:

        assignments, next_remote = _repair_assignments(

            sorted_fl, prev_asg, contact_gates, maintenance_windows, wide_body_first_four

        )

    elif wide_body_first_four:

        wide_limit = min(4, contact_gates)

        wide_bridges = [g for g in range(wide_limit) if g not in full_closed]

        narrow_bridges = [g for g in range(wide_limit, contact_gates) if g not in full_closed]

        wide_fl = [f for f in sorted_fl if f.get("wake") == "H"]

        narrow_fl = [f for f in sorted_fl if f.get("wake") != "H"]



        # Havuz 1: Geniş gövdeli uçuşlar -> G1..G4 körükleri, taşanlar açık park

        if use_sticky:

            w_depth = compute_depth(wide_fl)

            w_phys = list(wide_bridges)

            while len(w_phys) < w_depth:

                w_phys.append(next_remote)

                next_remote += 1

            w_p2v = {p: idx for idx, p in enumerate(w_phys)}

            w_prev_virt = {

                f["code"]: w_p2v[prev_asg[f["code"]]]

                for f in wide_fl

                if f["code"] in prev_asg and prev_asg[f["code"]] in w_p2v

            }

            w_asg, _, _ = gate_heap_sticky(

                wide_fl, prev_assignments=w_prev_virt, cnt=heap_cnt, target_gates=w_depth

            )

            for f in wide_fl:

                v_g = w_asg[f["code"]]

                while v_g >= len(w_phys):

                    w_phys.append(next_remote)

                    next_remote += 1

                assignments[f["code"]] = w_phys[v_g]

        else:

            w_asg, w_k, _ = gate_heap(wide_fl, heap_cnt)

            w_map: Dict[int, int] = {}

            for v_g in range(w_k):

                if v_g < len(wide_bridges):

                    w_map[v_g] = wide_bridges[v_g]

                else:

                    w_map[v_g] = next_remote

                    next_remote += 1

            for f in wide_fl:

                assignments[f["code"]] = w_map[w_asg[f["code"]]]



        # Havuz 2: Dar gövdeli uçuşlar -> Önce G5+ körükleri, taşarsa boş G1..G4 veya açık park

        if use_sticky:

            n_depth = compute_depth(narrow_fl)

            n_p2v = {p: idx for idx, p in enumerate(narrow_bridges)}

            n_prev_virt = {

                f["code"]: n_p2v[prev_asg[f["code"]]]

                for f in narrow_fl

                if f["code"] in prev_asg and prev_asg[f["code"]] in n_p2v

            }

            n_asg, _, _ = gate_heap_sticky(

                narrow_fl, prev_assignments=n_prev_virt, cnt=heap_cnt, target_gates=n_depth

            )

            overflow_narrow: List[Dict[str, Any]] = []

            for f in narrow_fl:

                v_g = n_asg[f["code"]]

                if v_g < len(narrow_bridges):

                    assignments[f["code"]] = narrow_bridges[v_g]

                else:

                    overflow_narrow.append(f)



            for f in overflow_narrow:

                pg = prev_asg.get(f["code"])

                if (

                    pg is not None

                    and _is_gate_eligible(f, pg, contact_gates, maintenance_windows, True)

                    and _is_gate_free_in_map(sorted_fl, assignments, f, pg)

                ):

                    chosen = pg

                else:

                    chosen = _find_free_gate_for_flight(

                        sorted_fl,

                        assignments,

                        f,

                        contact_gates,

                        maintenance_windows,

                        wide_body_first_four=True,

                        prefer_bridge=True,

                    )

                assignments[f["code"]] = chosen

                if chosen >= next_remote:

                    next_remote = chosen + 1

        else:

            n_asg, n_k, _ = gate_heap(narrow_fl, heap_cnt)

            n_map: Dict[int, int] = {}

            for v_g in range(min(n_k, len(narrow_bridges))):

                n_map[v_g] = narrow_bridges[v_g]



            overflow_narrow = []

            for f in narrow_fl:

                v_g = n_asg[f["code"]]

                if v_g in n_map:

                    assignments[f["code"]] = n_map[v_g]

                else:

                    overflow_narrow.append(f)



            for f in overflow_narrow:

                chosen = _find_free_gate_for_flight(

                    sorted_fl,

                    assignments,

                    f,

                    contact_gates,

                    maintenance_windows,

                    wide_body_first_four=True,

                    prefer_bridge=True,

                )

                assignments[f["code"]] = chosen

                if chosen >= next_remote:

                    next_remote = chosen + 1

    else:

        if use_sticky:

            depth = compute_depth(sorted_fl)

            phys_gates = list(open_bridges)

            while len(phys_gates) < depth:

                phys_gates.append(next_remote)

                next_remote += 1

            p2v = {p: idx for idx, p in enumerate(phys_gates)}

            prev_virt = {

                f["code"]: p2v[prev_asg[f["code"]]]

                for f in sorted_fl

                if f["code"] in prev_asg and prev_asg[f["code"]] in p2v

            }

            raw_asg, _, _ = gate_heap_sticky(

                sorted_fl, prev_assignments=prev_virt, cnt=heap_cnt, target_gates=depth

            )

            for f in sorted_fl:

                v_g = raw_asg[f["code"]]

                while v_g >= len(phys_gates):

                    phys_gates.append(next_remote)

                    next_remote += 1

                assignments[f["code"]] = phys_gates[v_g]

        else:

            raw_asg, raw_k, _ = gate_heap(sorted_fl, heap_cnt)

            g_map: Dict[int, int] = {}

            for v_g in range(raw_k):

                if v_g < len(open_bridges):

                    g_map[v_g] = open_bridges[v_g]

                else:

                    g_map[v_g] = next_remote

                    next_remote += 1

            for f in sorted_fl:

                assignments[f["code"]] = g_map[raw_asg[f["code"]]]



    # Min-Heap (klasik veya yapışkan) sonrası saatlik bakım pencereleriyle çakışan uçuşları temiz taşı

    if not use_repair and partial_windows:

        for f in sorted_fl:

            cur_g = assignments[f["code"]]

            if _has_maintenance_overlap(

                cur_g, flight_gate_start(f), flight_gate_free(f), maintenance_windows

            ):

                new_g = _find_free_gate_for_flight(

                    sorted_fl,

                    assignments,

                    f,

                    contact_gates,

                    maintenance_windows,

                    wide_body_first_four=wide_body_first_four,

                    prefer_bridge=True,

                )

                assignments[f["code"]] = new_g



    # Acil uçuşları kurallara (bakım + geniş gövde) uygun bir köprülü kapıya kilitle

    urgent_notes: List[str] = []

    urgent_flights = [f for f in sorted_fl if f.get("urgent")]

    for uf in urgent_flights:

        eligible_bridges = [

            g

            for g in _preferred_bridge_order(uf, contact_gates, wide_body_first_four)

            if _is_gate_eligible(uf, g, contact_gates, maintenance_windows, wide_body_first_four)

        ]

        if not eligible_bridges:

            continue

        cur_g = assignments[uf["code"]]

        if cur_g in eligible_bridges:

            continue



        u_start = flight_gate_start(uf)

        u_free = flight_gate_free(uf)

        best_bridge = None

        best_score = 10**9

        best_displaced: List[Dict[str, Any]] = []



        for b_idx in eligible_bridges:

            displaced = [

                other

                for other in sorted_fl

                if other["code"] != uf["code"]

                and assignments.get(other["code"]) == b_idx

                and not (

                    flight_gate_free(other) <= u_start

                    or u_free <= flight_gate_start(other)

                )

            ]

            if any(o.get("urgent") for o in displaced):

                continue

            score = sum(o["prio"] for o in displaced) + len(displaced) * 20

            if score < best_score:

                best_score = score

                best_bridge = b_idx

                best_displaced = displaced



        if best_bridge is not None:

            assignments[uf["code"]] = best_bridge

            moved_labels = []

            for disp in best_displaced:

                new_g = _find_free_gate_for_flight(

                    sorted_fl,

                    assignments,

                    disp,

                    contact_gates,

                    maintenance_windows,

                    wide_body_first_four=wide_body_first_four,

                    prefer_bridge=False,

                )

                assignments[disp["code"]] = new_g

                moved_labels.append(

                    f"{disp['code']} → {_gate_name(new_g, contact_gates)}"

                )

            note = (

                f"Acil uçuş {uf['code']} köprülü "

                f"{_gate_name(best_bridge, contact_gates)} kapısına kilitlendi."

            )

            if moved_labels:

                note += f" Aktarılanlar: {', '.join(moved_labels)}."

            urgent_notes.append(note)



    used_max = max(assignments.values(), default=0) + 1

    total_gates = max(used_max, contact_gates)

    urgent_note = " ".join(urgent_notes) if urgent_notes else None

    return assignments, total_gates, heap_cnt, urgent_note, strategy_used





def _compute_ghost_diffs(

    prev_flights: List[Dict[str, Any]],

    prev_asg: Dict[str, int],

    curr_flights: List[Dict[str, Any]],

    curr_asg: Dict[str, int],

    contact_gates: int,

    reason: str,

) -> List[Dict[str, Any]]:

    """Önceki ve yeni plan arasındaki saat/kapı değişimlerini Hayalet İz formatında üretir."""

    prev_map = {f["code"]: f for f in prev_flights}

    diffs: List[Dict[str, Any]] = []



    for f in curr_flights:

        code = f["code"]

        if code not in prev_map or code not in prev_asg:

            continue

        pf = prev_map[code]

        old_g = prev_asg[code]

        new_g = curr_asg.get(code, old_g)

        time_changed = (

            pf["arr"] != f["arr"]

            or pf["gate_out"] != f["gate_out"]

            or pf["gate_free"] != f["gate_free"]

        )

        gate_changed = old_g != new_g

        if time_changed or gate_changed:

            diffs.append(

                {

                    "code": code,

                    "old_gate": old_g,

                    "new_gate": new_g,

                    "old_gate_label": _gate_name(old_g, contact_gates),

                    "new_gate_label": _gate_name(new_g, contact_gates),

                    "old_arr": pf["arr"],

                    "old_gate_out": pf["gate_out"],

                    "old_gate_free": pf["gate_free"],

                    "new_arr": f["arr"],

                    "new_gate_out": f["gate_out"],

                    "new_gate_free": f["gate_free"],

                    "gate_changed": gate_changed,

                    "time_changed": time_changed,

                    "reason": reason,

                }

            )

    return diffs





def _compute_runway_bundle(

    flights: List[Dict[str, Any]], trap_mode: bool = False

) -> Dict[str, Any]:

    """Aktif uçuşlar (veya Greedy Tuzak) üzerinden Greedy vs. DP pist planını hesaplar."""

    if trap_mode:

        slots = make_greedy_trap_slots(add_urgent=False)

        res = runway_compare(slots, urgent_lock=False)

    else:

        sorted_fl = merge_sort(flights, key=flight_gate_start)

        has_urgent = any(f.get("urgent") for f in sorted_fl)

        slots = flights_to_runway_slots(

            sorted_fl, limit=len(sorted_fl), seed=42, add_urgent=False

        )

        res = runway_compare(slots, urgent_lock=has_urgent)



    return {

        "trap_mode": trap_mode,

        "total_slots": len(slots),

        "greedy": res["greedy"],

        "dp": res["dp"],

        "greedy_count": res["greedy_count"],

        "dp_count": res["dp_count"],

        "greedy_prio": res["greedy_prio"],

        "dp_prio": res["dp_prio"],

        "deviation_pct": round(res["deviation_pct"], 2),

        "fixed_urgent": res["fixed_urgent"],

        "suspended": res["dropped_by_urgent"],

        "greedy_deferred": res["greedy_deferred"],

        "dp_deferred": res["dp_deferred"],

        "dp_rows": res["dp_rows"],

        "greedy_cnt": res["greedy_cnt"],

        "dp_cnt": res["dp_cnt"],

        "pool": res["pool"],

    }





def _find_peak_bottleneck(flights: List[Dict[str, Any]]) -> Dict[str, Any]:

    """Günün en sıkışık dakikasını (Peak Depth) döndürür."""

    if not flights:

        return {"minute": 0, "time_str": "00:00", "depth": 0, "codes": []}

    events = []

    for f in flights:

        events.append((flight_gate_start(f), 1))

        events.append((flight_gate_free(f), -1))

    ordered = merge_sort(events, key=lambda e: (e[0], e[1]))

    cur = best = peak_t = 0

    for t_val, delta in ordered:

        cur += delta

        if cur > best:

            best = cur

            peak_t = t_val

    codes = [

        f["code"] for f in flights if flight_gate_start(f) <= peak_t < flight_gate_free(f)

    ]

    return {

        "minute": peak_t,

        "time_str": format_minutes(peak_t),

        "depth": best,

        "codes": codes,

    }





# =============================================================================

# OTURUM VE UNDO / REDO KARAR GEÇMİŞİ YÖNETİCİSİ

# =============================================================================





class OperationsSession:

    """Aktif havalimanı gününü ve Undo/Redo karar geçmişini bellekte yönetir."""



    def __init__(self) -> None:

        self.history: List[Dict[str, Any]] = []

        self.cursor: int = -1

        self.urgent_seq: int = 1

        self.init_day(

            n=100,

            dist="hub",

            seed=42,

            contact_gates=10,

            buffer_min=15,

            wide_body_first_four=False,

            runway_policy="DP",

        )



    def _build_snapshot(

        self,

        label: str,

        summary: Dict[str, Any],

        flights: List[Dict[str, Any]],

        assignments: Dict[str, int],

        total_gates: int,

        config: Dict[str, Any],

        maintenance_windows: List[Dict[str, int]],

        ghost_diffs: List[Dict[str, Any]],

        shifted_times: List[Dict[str, Any]],

        active_window: Optional[Dict[str, Any]] = None,

    ) -> Dict[str, Any]:

        contact = config["contact_gates"]

        conflicts = _detect_all_conflicts(flights, assignments, contact)

        rw_bundle = _compute_runway_bundle(flights, trap_mode=False)

        peak = _find_peak_bottleneck(flights)

        remote_count = sum(1 for f in flights if assignments.get(f["code"], 0) >= contact)

        used_gates = len(set(assignments.values()))

        closed_gates = sorted(_full_day_closed_gates(maintenance_windows))



        return {

            "label": label,

            "summary": summary,

            "flights": copy.deepcopy(flights),

            "assignments": dict(assignments),

            "total_gates": total_gates,

            "used_gates": used_gates,

            "depth": compute_depth(flights),

            "remote_flights": remote_count,

            "bridge_flights": len(flights) - remote_count,

            "conflicts": conflicts,

            "config": dict(config),

            "closed_gates": closed_gates,

            "maintenance_windows": copy.deepcopy(maintenance_windows),

            "ghost_diffs": ghost_diffs,

            "shifted_times": shifted_times,

            "runway": rw_bundle,

            "peak": peak,

            "active_window": active_window,

        }



    def _push(self, snapshot: Dict[str, Any]) -> Dict[str, Any]:

        if self.cursor < len(self.history) - 1:

            self.history = self.history[: self.cursor + 1]

        self.history.append(snapshot)

        self.cursor = len(self.history) - 1

        return self.export_state()



    @property

    def current(self) -> Dict[str, Any]:

        return self.history[self.cursor]



    def init_day(

        self,

        n: int,

        dist: str,

        seed: int,

        contact_gates: int,

        buffer_min: int,

        wide_body_first_four: bool,

        runway_policy: str,

        custom_flights: Optional[List[Dict[str, Any]]] = None,

        source_label: Optional[str] = None,

    ) -> Dict[str, Any]:

        flights = (

            copy.deepcopy(custom_flights)

            if custom_flights is not None

            else generate(n, dist=dist, seed=seed, buf=buffer_min, days=1)

        )

        config = {

            "n": len(flights),

            "dist": dist if custom_flights is None else "csv",

            "seed": seed,

            "contact_gates": contact_gates,

            "buffer_min": buffer_min,

            "wide_body_first_four": wide_body_first_four,

            "runway_policy": runway_policy,

        }

        maint: List[Dict[str, int]] = []

        asg, total_g, heap_cnt, _, _ = _assign_gates_with_rules(

            flights,

            contact_gates,

            maint,

            wide_body_first_four,

            prev_asg=None,

            mode="min_heap",

        )

        label = source_label or (

            f"Başlangıç Planı ({len(flights)} uçuş, "

            f"{'Yoğun Dalga' if dist == 'hub' else 'Normal Gün'})"

        )

        summary = {

            "title": label,

            "detail": (

                f"Min-Heap (O(N log k)) {len(set(asg.values()))} kapı ile 0 çakışmalı "

                f"başlangıç planı oluşturdu ({heap_cnt['heap_op']} heap işlemi, "

                f"{heap_cnt['cmp']} karşılaştırma)."

            ),

            "strategy": "min_heap",

            "gates_before": len(set(asg.values())),

            "gates_after": len(set(asg.values())),

            "gate_changes": 0,

            "time_shifts": 0,

            "suspended_count": 0,

            "remote_delta": 0,

        }

        snap = self._build_snapshot(

            label=label,

            summary=summary,

            flights=flights,

            assignments=asg,

            total_gates=total_g,

            config=config,

            maintenance_windows=maint,

            ghost_diffs=[],

            shifted_times=[],

        )

        self.history = [snap]

        self.cursor = 0

        self.urgent_seq = 1

        return self.export_state()



    def export_state(self) -> Dict[str, Any]:

        snap = self.current

        runway_public = {k: v for k, v in snap["runway"].items() if k != "pool"}

        return {

            "cursor": self.cursor,

            "can_undo": self.cursor > 0,

            "can_redo": self.cursor < len(self.history) - 1,

            "history_steps": [

                {"index": idx, "label": item["label"]}

                for idx, item in enumerate(self.history)

            ],

            "config": snap["config"],

            "closed_gates": snap["closed_gates"],

            "maintenance_windows": snap["maintenance_windows"],

            "summary": snap["summary"],

            "metrics": {

                "flight_count": len(snap["flights"]),

                "used_gates": snap["used_gates"],

                "total_gates": snap["total_gates"],

                "depth": snap["depth"],

                "bridge_flights": snap["bridge_flights"],

                "remote_flights": snap["remote_flights"],

                "conflict_count": len(snap["conflicts"]),

            },

            "peak": snap["peak"],

            "active_window": snap["active_window"],

            "flights": snap["flights"],

            "assignments": snap["assignments"],

            "conflicts": snap["conflicts"],

            "ghost_diffs": snap["ghost_diffs"],

            "shifted_times": snap["shifted_times"],

            "runway": runway_public,

        }





SESSION = OperationsSession()





# =============================================================================

# 1. OTURUM, CSV, RAPOR VE UNDO/REDO ENDPOINT'LERİ

# =============================================================================





@app.get("/api/session/state")

def get_state() -> Dict[str, Any]:

    return SESSION.export_state()





@app.post("/api/session/init")

def init_session(req: InitSessionRequest) -> Dict[str, Any]:

    if req.profile:

        try:

            flights, spec = generate_profile(req.profile, buf=req.buffer_min)

        except ValueError as exc:

            raise HTTPException(status_code=400, detail=str(exc)) from exc

        return SESSION.init_day(

            n=spec["n"],

            dist=spec["dist"],

            seed=spec["seed"],

            contact_gates=req.contact_gates,

            buffer_min=req.buffer_min,

            wide_body_first_four=req.wide_body_first_four,

            runway_policy=req.runway_policy,

            custom_flights=flights,

            source_label=spec["label"],

        )

    return SESSION.init_day(

        n=req.n,

        dist=req.dist,

        seed=req.seed,

        contact_gates=req.contact_gates,

        buffer_min=req.buffer_min,

        wide_body_first_four=req.wide_body_first_four,

        runway_policy=req.runway_policy,

    )





@app.post("/api/session/upload-csv")

async def upload_csv(

    file: UploadFile = File(...),

    contact_gates: int = Query(default=10, ge=4, le=12),

    buffer_min: int = Query(default=15, ge=0, le=30),

    wide_body_first_four: bool = Query(default=False),

    runway_policy: str = Query(default="DP"),

) -> Dict[str, Any]:

    try:

        content = await file.read()

        raw_df = pd.read_csv(io.BytesIO(content))

        parsed = parse_uploaded_csv(raw_df, default_buf=buffer_min)

    except Exception as exc:

        raise HTTPException(status_code=400, detail=f"CSV okunamadı: {exc}") from exc



    return SESSION.init_day(

        n=len(parsed),

        dist="csv",

        seed=42,

        contact_gates=contact_gates,

        buffer_min=buffer_min,

        wide_body_first_four=wide_body_first_four,

        runway_policy=runway_policy,

        custom_flights=parsed,

        source_label=f"CSV Planı: {file.filename} ({len(parsed)} uçuş)",

    )





@app.get("/api/session/sample-csv", response_class=PlainTextResponse)

def download_sample_csv() -> str:

    return export_sample_csv(n=45, seed=42, buf=SESSION.current["config"]["buffer_min"])





@app.get("/api/session/report", response_class=PlainTextResponse)

def download_summary_report() -> str:

    """Aktif günün özet operasyon ve algoritma karar raporunu Markdown/metin olarak üretir."""

    snap = SESSION.current

    cfg = snap["config"]

    rw = snap["runway"]

    contact = cfg["contact_gates"]



    lines = [

        "# AOCC Gün Sonu Operasyon ve Karar Özet Raporu",

        "",

        f"- **Aktif Senaryo / Durum:** {snap['summary']['title']}",

        f"- **Toplam Uçuş:** {len(snap['flights'])}",

        f"- **Köprülü Kapı Sayısı:** {contact} | **Varsayılan Tampon:** {cfg['buffer_min']} dk",

        f"- **Geniş Gövde G1–G4 Kuralı:** {'Aktif' if cfg['wide_body_first_four'] else 'Kapalı'}",

        f"- **Pist Politikası:** {cfg['runway_policy']}",

        "",

        "## Kapı ve Kapasite Özeti",

        f"- Kullanılan Toplam Kapı: **{snap['used_gates']}** (Maksimum Eşzamanlı Yoğunluk / Depth: **{snap['depth']}**)",

        f"- En Yoğun Dakika: **{snap['peak']['time_str']}** ({snap['peak']['depth']} eşzamanlı uçak)",

        f"- Köprülü Kapıda Kalan Uçuş: **{snap['bridge_flights']}** | Açık Parka Taşan Uçuş: **{snap['remote_flights']}**",

        f"- Aktif Çakışma Sayısı: **{len(snap['conflicts'])}**",

        "",

        "## Pist Zaman Çizelgesi (DP vs. Greedy)",

        f"- **DP (Weighted Interval Scheduling):** {rw['dp_count']} uçuş, toplam **{rw['dp_prio']}** öncelik puanı",

        f"- **Greedy (Activity Selection):** {rw['greedy_count']} uçuş, toplam **{rw['greedy_prio']}** öncelik puanı",

        f"- **Greedy Optimalden Sapma:** %{rw['deviation_pct']}",

        f"- **Acil İniş Nedeniyle Askıda Uçuş:** {len(rw['suspended'])}",

        "",

        "## Karar ve Müdahale Geçmişi",

    ]

    for idx, step in enumerate(SESSION.history[: SESSION.cursor + 1]):

        lines.append(f"{idx + 1}. **{step['label']}** — {step['summary']['detail']}")



    if snap["ghost_diffs"]:

        lines.extend(["", "## Son İşlemde Değişen Uçuşlar (Önce → Sonra)"])

        for d in snap["ghost_diffs"]:

            parts = []

            if d["gate_changed"]:

                parts.append(f"Kapı {d['old_gate_label']} → {d['new_gate_label']}")

            if d["time_changed"]:

                parts.append(

                    f"Saat {format_minutes(d['old_arr'])} → {format_minutes(d['new_arr'])}"

                )

            lines.append(f"- **{d['code']}**: {', '.join(parts)} ({d['reason']})")



    return "\n".join(lines) + "\n"





@app.post("/api/session/policy")

def update_policy(req: PolicyUpdateRequest) -> Dict[str, Any]:

    prev = SESSION.current

    cfg = dict(prev["config"])

    flights = copy.deepcopy(prev["flights"])

    maint = copy.deepcopy(prev["maintenance_windows"])

    notes = []



    if req.runway_policy in ("DP", "Greedy"):

        cfg["runway_policy"] = req.runway_policy

        notes.append(f"Pist politikası: {req.runway_policy}")

    if req.wide_body_first_four is not None:

        cfg["wide_body_first_four"] = req.wide_body_first_four

        notes.append(

            "Geniş gövde ilk 4 körük kuralı: "

            + ("Aktif" if req.wide_body_first_four else "Kapalı")

        )

    if req.contact_gates is not None:

        cfg["contact_gates"] = req.contact_gates

        maint = [w for w in maint if w["gate"] < req.contact_gates]

        notes.append(f"Köprülü kapı: {req.contact_gates}")

    if req.buffer_min is not None:

        cfg["buffer_min"] = req.buffer_min

        for f in flights:

            f["buf"] = req.buffer_min

            f["gate_free"] = f["gate_out"] + req.buffer_min

        notes.append(f"Varsayılan tampon: {req.buffer_min} dk")



    # Kapasite veya geniş gövde kuralı değiştiğinde Yapışkan Min-Heap ile optimal yeniden planla

    replan_full = (

        req.wide_body_first_four is not None or req.contact_gates is not None

    )

    asg, total_g, _, _, strategy = _assign_gates_with_rules(

        flights,

        cfg["contact_gates"],

        maint,

        cfg["wide_body_first_four"],

        prev_asg=prev["assignments"],

        mode="min_heap" if replan_full else "repair",

    )

    diffs = _compute_ghost_diffs(

        prev["flights"],

        prev["assignments"],

        flights,

        asg,

        cfg["contact_gates"],

        "Kural güncellemesi",

    )

    remote_after = sum(1 for f in flights if asg[f["code"]] >= cfg["contact_gates"])

    summary = {

        "title": "Planlama Kuralı Güncellendi",

        "detail": " | ".join(notes) or "Kural güncellendi.",

        "strategy": strategy,

        "gates_before": prev["used_gates"],

        "gates_after": len(set(asg.values())),

        "gate_changes": sum(1 for d in diffs if d["gate_changed"]),

        "time_shifts": sum(1 for d in diffs if d["time_changed"]),

        "suspended_count": len(prev["runway"]["suspended"]),

        "remote_delta": remote_after - prev["remote_flights"],

    }

    snap = SESSION._build_snapshot(

        label="Kural Güncellemesi",

        summary=summary,

        flights=flights,

        assignments=asg,

        total_gates=total_g,

        config=cfg,

        maintenance_windows=maint,

        ghost_diffs=diffs,

        shifted_times=[],

    )

    return SESSION._push(snap)





@app.post("/api/session/undo")

def undo_step() -> Dict[str, Any]:

    if SESSION.cursor > 0:

        SESSION.cursor -= 1

    return SESSION.export_state()





@app.post("/api/session/redo")

def redo_step() -> Dict[str, Any]:

    if SESSION.cursor < len(SESSION.history) - 1:

        SESSION.cursor += 1

    return SESSION.export_state()





@app.post("/api/session/jump/{step_idx}")

def jump_step(step_idx: int) -> Dict[str, Any]:

    if step_idx < 0 or step_idx >= len(SESSION.history):

        raise HTTPException(status_code=400, detail="Geçersiz geçmiş adımı.")

    SESSION.cursor = step_idx

    return SESSION.export_state()





# =============================================================================

# 2. DÖRT GERÇEKÇİ OPERASYON MÜDAHALESİ + SÜRÜKLE-BIRAK & SAATLİK BAKIM

# =============================================================================





@app.post("/api/ops/buffer-increase")

def op_buffer_increase(req: BufferIncreaseRequest) -> Dict[str, Any]:

    """Müdahale 1: Seçilen saat diliminde temizlik / tampon süresini artırır."""

    if req.end_min <= req.start_min:

        raise HTTPException(status_code=400, detail="Bitiş saati başlangıçtan büyük olmalıdır.")



    prev = SESSION.current

    cfg = dict(prev["config"])

    maint = copy.deepcopy(prev["maintenance_windows"])

    flights = copy.deepcopy(prev["flights"])



    affected_codes = []

    for f in flights:

        if req.start_min <= f["gate_out"] < req.end_min or req.start_min <= f["arr"] < req.end_min:

            f["buf"] = int(f["buf"]) + req.extra_buffer

            f["gate_free"] = f["gate_out"] + f["buf"]

            affected_codes.append(f["code"])



    asg, total_g, _, _, strategy = _assign_gates_with_rules(

        flights,

        cfg["contact_gates"],

        maint,

        cfg["wide_body_first_four"],

        prev_asg=prev["assignments"],

        mode="repair",

    )

    reason = f"Tampon artışı (+{req.extra_buffer} dk, {format_minutes(req.start_min)}-{format_minutes(req.end_min)})"

    diffs = _compute_ghost_diffs(

        prev["flights"], prev["assignments"], flights, asg, cfg["contact_gates"], reason

    )

    remote_after = sum(1 for f in flights if asg[f["code"]] >= cfg["contact_gates"])

    remote_delta = remote_after - prev["remote_flights"]

    used_after = len(set(asg.values()))

    gate_changes = sum(1 for d in diffs if d["gate_changed"])



    summary = {

        "title": f"Temizlik / Tampon Artışı (+{req.extra_buffer} dk)",

        "detail": (

            f"{format_minutes(req.start_min)}–{format_minutes(req.end_min)} aralığında "

            f"{len(affected_codes)} uçuşun kapı boşalma süresi uzadı. "

            f"Minimum bozulmalı onarım ile çakışmalar giderildi: gerekli kapı "

            f"{prev['used_gates']} → {used_after}, {gate_changes} uçuşun kapısı değişti, "

            f"açık park değişimi: {remote_delta:+d}."

        ),

        "strategy": strategy,

        "gates_before": prev["used_gates"],

        "gates_after": used_after,

        "gate_changes": gate_changes,

        "time_shifts": len(affected_codes),

        "suspended_count": 0,

        "remote_delta": remote_delta,

    }

    snap = SESSION._build_snapshot(

        label=f"Tampon +{req.extra_buffer} dk ({format_minutes(req.start_min)}–{format_minutes(req.end_min)})",

        summary=summary,

        flights=flights,

        assignments=asg,

        total_gates=total_g,

        config=cfg,

        maintenance_windows=maint,

        ghost_diffs=diffs,

        shifted_times=[],

        active_window={"type": "buffer", "start": req.start_min, "end": req.end_min},

    )

    return SESSION._push(snap)





@app.post("/api/ops/crosswind")

def op_crosswind(req: CrosswindRequest) -> Dict[str, Any]:

    """Müdahale 2: 30 dk yan rüzgâr bildirimi (iniş vs. kalkış domino ayrımıyla)."""

    prev = SESSION.current

    cfg = dict(prev["config"])

    maint = copy.deepcopy(prev["maintenance_windows"])

    flights = copy.deepcopy(prev["flights"])



    w_start = req.start_min

    w_end = req.start_min + req.duration_min

    shift = req.duration_min

    shifted_times: List[Dict[str, Any]] = []



    for f in flights:

        in_wind = not (f["rw_end"] <= w_start or f["rw_start"] >= w_end)

        if not in_wind:

            continue



        old_rw_s = f["rw_start"]

        old_arr = f["arr"]

        old_out = f["gate_out"]



        if f["op_type"] == "INIS":

            f["rw_start"] += shift

            f["rw_end"] += shift

            f["arr"] += shift

            f["gate_out"] = f["arr"] + f["turn"]

            f["gate_free"] = f["gate_out"] + f["buf"]

            effect_type = "İniş ve kapı giriş-çıkışı ötelendi"

        else:

            f["rw_start"] += shift

            f["rw_end"] += shift

            if f["arr"] < w_start:

                f["turn"] += shift

                f["gate_out"] = f["arr"] + f["turn"]

                f["gate_free"] = f["gate_out"] + f["buf"]

                effect_type = "Kapıda kalış ve kalkış süresi uzadı"

            else:

                f["arr"] += shift

                f["gate_out"] = f["arr"] + f["turn"]

                f["gate_free"] = f["gate_out"] + f["buf"]

                effect_type = "Kapı ve kalkış saati ötelendi"



        f["delay"] += shift

        if not f.get("urgent"):

            f["status"] = "Gecikmeli"



        shifted_times.append(

            {

                "code": f["code"],

                "op_type": f["op_type"],

                "old_time": format_minutes(old_rw_s),

                "new_time": format_minutes(f["rw_start"]),

                "old_gate_window": f"{format_minutes(old_arr)}–{format_minutes(old_out)}",

                "new_gate_window": f"{format_minutes(f['arr'])}–{format_minutes(f['gate_out'])}",

                "effect": effect_type,

            }

        )



    asg, total_g, _, _, strategy = _assign_gates_with_rules(

        flights,

        cfg["contact_gates"],

        maint,

        cfg["wide_body_first_four"],

        prev_asg=prev["assignments"],

        mode="repair",

    )

    reason = f"Yan rüzgâr (+{shift} dk, {format_minutes(w_start)}-{format_minutes(w_end)})"

    diffs = _compute_ghost_diffs(

        prev["flights"], prev["assignments"], flights, asg, cfg["contact_gates"], reason

    )

    used_after = len(set(asg.values()))

    gate_changes = sum(1 for d in diffs if d["gate_changed"])

    remote_after = sum(1 for f in flights if asg[f["code"]] >= cfg["contact_gates"])



    summary = {

        "title": f"{shift} dk Yan Rüzgâr Bildirimi ({format_minutes(w_start)}–{format_minutes(w_end)})",

        "detail": (

            f"{len(shifted_times)} uçuşun saati +{shift} dk ötelendi. "

            f"Minimum bozulmalı onarım ile yalnızca etkilenen uçuşlar taşındı "

            f"({gate_changes} kapı değişti, gerekli kapı {prev['used_gates']} → {used_after})."

        ),

        "strategy": strategy,

        "gates_before": prev["used_gates"],

        "gates_after": used_after,

        "gate_changes": gate_changes,

        "time_shifts": len(shifted_times),

        "suspended_count": 0,

        "remote_delta": remote_after - prev["remote_flights"],

    }

    snap = SESSION._build_snapshot(

        label=f"Yan Rüzgâr ({format_minutes(w_start)}–{format_minutes(w_end)})",

        summary=summary,

        flights=flights,

        assignments=asg,

        total_gates=total_g,

        config=cfg,

        maintenance_windows=maint,

        ghost_diffs=diffs,

        shifted_times=shifted_times,

        active_window={"type": "crosswind", "start": w_start, "end": w_end},

    )

    return SESSION._push(snap)





@app.post("/api/ops/emergency")

def op_emergency(req: EmergencyRequest) -> Dict[str, Any]:

    """Müdahale 3: Kuleden acil iniş bildirimi (pist + uygun köprülü kapı kilidi)."""

    prev = SESSION.current

    cfg = dict(prev["config"])

    maint = copy.deepcopy(prev["maintenance_windows"])

    flights = [copy.deepcopy(f) for f in prev["flights"] if not f.get("urgent")]



    ac_type = req.ac if req.ac in AIRCRAFT_PROFILES else "A330"

    turn, wake, rw_dur = AIRCRAFT_PROFILES[ac_type]

    cap = AIRCRAFT_CAPACITIES[ac_type]

    em_code = req.code or f"TK{9900 + SESSION.urgent_seq}-ACIL"

    SESSION.urgent_seq += 1



    em_rw_start = req.start_min

    em_rw_end = em_rw_start + max(5, rw_dur)

    em_arr = em_rw_end + 2

    em_out = em_arr + turn

    em_free = em_out + cfg["buffer_min"]



    em_flight = {

        "code": em_code,

        "airline": em_code[:2],

        "origin": req.origin.upper(),

        "destination": HUB_CODE,

        "route": f"{req.origin.upper()} → {HUB_CODE}",

        "ac": ac_type,

        "wake": wake,

        "capacity": cap,

        "pax": int(cap * 0.92),

        "op_type": "INIS",

        "arr": em_arr,

        "turn": turn,

        "buf": cfg["buffer_min"],

        "gate_out": em_out,

        "gate_free": em_free,

        "rw_start": em_rw_start,

        "rw_end": em_rw_end,

        "delay": 0,

        "prio": 100,

        "urgent": True,

        "status": "Acil",

    }

    flights.append(em_flight)



    asg, total_g, _, urgent_note, strategy = _assign_gates_with_rules(

        flights,

        cfg["contact_gates"],

        maint,

        cfg["wide_body_first_four"],

        prev_asg=prev["assignments"],

        mode="repair",

    )

    diffs = _compute_ghost_diffs(

        prev["flights"],

        prev["assignments"],

        flights,

        asg,

        cfg["contact_gates"],

        f"Acil iniş ({em_code})",

    )

    rw_check = _compute_runway_bundle(flights, trap_mode=False)

    suspended_cnt = len(rw_check["suspended"])

    used_after = len(set(asg.values()))

    gate_changes = sum(1 for d in diffs if d["gate_changed"])

    remote_after = sum(1 for f in flights if asg[f["code"]] >= cfg["contact_gates"])



    em_gate_label = _gate_name(asg[em_code], cfg["contact_gates"])

    summary = {

        "title": f"Acil İniş Bildirimi: {em_code} ({format_minutes(em_rw_start)})",

        "detail": (

            f"Pist {format_minutes(em_rw_start)}–{format_minutes(em_rw_end)} aralığında "

            f"{em_code} için kilitlendi; çakışan {suspended_cnt} uçuş askıya alındı. "

            f"Acil uçuş {em_gate_label} kapısına atandı"

            + (f" ({urgent_note})" if urgent_note else ".")

        ),

        "strategy": strategy,

        "gates_before": prev["used_gates"],

        "gates_after": used_after,

        "gate_changes": gate_changes,

        "time_shifts": 0,

        "suspended_count": suspended_cnt,

        "remote_delta": remote_after - prev["remote_flights"],

    }

    snap = SESSION._build_snapshot(

        label=f"Acil İniş: {em_code} ({format_minutes(em_rw_start)})",

        summary=summary,

        flights=flights,

        assignments=asg,

        total_gates=total_g,

        config=cfg,

        maintenance_windows=maint,

        ghost_diffs=diffs,

        shifted_times=[],

        active_window={"type": "emergency", "start": em_rw_start, "end": em_rw_end, "code": em_code},

    )

    return SESSION._push(snap)





@app.post("/api/ops/baggage-delay")

def op_baggage_delay(req: BaggageDelayRequest) -> Dict[str, Any]:

    """Müdahale 4: Tek uçuşta +25 dk bagaj arızası — önce yerel kapı çakışma kontrolü."""

    prev = SESSION.current

    cfg = dict(prev["config"])

    contact = cfg["contact_gates"]

    maint = copy.deepcopy(prev["maintenance_windows"])

    flights = copy.deepcopy(prev["flights"])

    asg = dict(prev["assignments"])



    target = next((f for f in flights if f["code"] == req.code), None)

    if target is None:

        raise HTTPException(status_code=404, detail=f"Uçuş bulunamadı: {req.code}")



    old_gate = asg[req.code]

    old_gate_lbl = _gate_name(old_gate, contact)

    old_out = target["gate_out"]

    target["turn"] += req.extra_min

    target["gate_out"] = target["arr"] + target["turn"]

    target["gate_free"] = target["gate_out"] + target["buf"]

    target["delay"] += req.extra_min

    if target["op_type"] == "KALKIS":

        target["rw_start"] += req.extra_min

        target["rw_end"] += req.extra_min

    if not target.get("urgent"):

        target["status"] = "Gecikmeli"



    # Adım 1: Mevcut kapısındaki bir sonraki uçuş veya saatlik bakım penceresiyle çakışma var mı?

    same_gate_conflicts = [

        c

        for c in _detect_all_conflicts(flights, asg, contact)

        if c["gate"] == old_gate and (c["flight_a"] == req.code or c["flight_b"] == req.code)

    ]

    maint_hit = _has_maintenance_overlap(

        old_gate, flight_gate_start(target), flight_gate_free(target), maint

    )



    if not same_gate_conflicts and not maint_hit:

        detail = (

            f"{req.code} uçuşunun kalkışı +{req.extra_min} dk uzadı "

            f"({format_minutes(old_out)} → {format_minutes(target['gate_out'])}). "

            f"Mevcut {old_gate_lbl} kapısında sıradaki uçuşla çakışma yok; yerinde kalabilir."

        )

        total_g = prev["total_gates"]

    else:

        if same_gate_conflicts:

            first_c = same_gate_conflicts[0]

            other_code = (

                first_c["flight_b"] if first_c["flight_a"] == req.code else first_c["flight_a"]

            )

            cause_txt = (

                f"{old_gate_lbl} kapısında {other_code} ile {first_c['overlap_min']} dk çakıştı"

            )

        else:

            cause_txt = f"{old_gate_lbl} kapısındaki bakım penceresiyle çakıştı"



        if req.auto_move:

            new_g = _find_free_gate_for_flight(

                flights,

                asg,

                target,

                contact,

                maint,

                wide_body_first_four=cfg["wide_body_first_four"],

                prefer_bridge=True,

            )

            asg[req.code] = new_g

            total_g = max(prev["total_gates"], new_g + 1)

            detail = (

                f"Çakışma tespit edildi: {cause_txt}. {req.code} kurala uygun boş "

                f"{_gate_name(new_g, contact)} kapısına aktarıldı."

            )

        else:

            total_g = prev["total_gates"]

            detail = f"Çakışma uyarısı: {cause_txt} (otomatik aktarım kapalı)."



    diffs = _compute_ghost_diffs(

        prev["flights"],

        prev["assignments"],

        flights,

        asg,

        contact,

        f"Bagaj arızası (+{req.extra_min} dk)",

    )

    shifted = [

        {

            "code": req.code,

            "op_type": target["op_type"],

            "old_time": format_minutes(old_out),

            "new_time": format_minutes(target["gate_out"]),

            "old_gate_window": f"{format_minutes(target['arr'])}–{format_minutes(old_out)}",

            "new_gate_window": f"{format_minutes(target['arr'])}–{format_minutes(target['gate_out'])}",

            "effect": "Bagaj arızası nedeniyle kapıda kalış uzadı",

        }

    ]

    used_after = len(set(asg.values()))

    remote_after = sum(1 for f in flights if asg[f["code"]] >= contact)



    summary = {

        "title": f"Bagaj Arızası: {req.code} (+{req.extra_min} dk)",

        "detail": detail,

        "strategy": "local_check",

        "gates_before": prev["used_gates"],

        "gates_after": used_after,

        "gate_changes": sum(1 for d in diffs if d["gate_changed"]),

        "time_shifts": 1,

        "suspended_count": 0,

        "remote_delta": remote_after - prev["remote_flights"],

    }

    snap = SESSION._build_snapshot(

        label=f"Bagaj Arızası: {req.code} (+{req.extra_min} dk)",

        summary=summary,

        flights=flights,

        assignments=asg,

        total_gates=total_g,

        config=cfg,

        maintenance_windows=maint,

        ghost_diffs=diffs,

        shifted_times=shifted,

        active_window={"type": "baggage", "start": target["arr"], "end": target["gate_free"], "code": req.code},

    )

    return SESSION._push(snap)





@app.post("/api/ops/manual-move")

def op_manual_move(req: ManualMoveRequest) -> Dict[str, Any]:

    """Gantt üzerinden fareyle sürükle-bırak saat/kapı değişikliği."""

    prev = SESSION.current

    cfg = dict(prev["config"])

    contact = cfg["contact_gates"]

    maint = copy.deepcopy(prev["maintenance_windows"])

    flights = copy.deepcopy(prev["flights"])

    asg = dict(prev["assignments"])



    target = next((f for f in flights if f["code"] == req.code), None)

    if target is None:

        raise HTTPException(status_code=404, detail=f"Uçuş bulunamadı: {req.code}")



    new_arr = req.new_arr

    new_gate_out = new_arr + target["turn"]

    new_gate_free = new_gate_out + target["buf"]



    if _has_maintenance_overlap(req.target_gate, new_arr, new_gate_free, maint):

        raise HTTPException(

            status_code=400,

            detail=f"{_gate_name(req.target_gate, contact)} seçilen saatte bakımda olduğu için atama yapılamaz.",

        )



    if (

        cfg["wide_body_first_four"]

        and target.get("wake") == "H"

        and min(4, contact) <= req.target_gate < contact

    ):

        raise HTTPException(

            status_code=400,

            detail=(

                f"Geniş gövdeli {target['ac']} ({req.code}) yalnızca G1–G{min(4, contact)} "

                f"veya açık park pozisyonlarına atanabilir."

            ),

        )



    delta_min = new_arr - target["arr"]

    old_arr = target["arr"]

    old_gate = asg[req.code]

    old_rw_dur = max(4, target["rw_end"] - target["rw_start"])



    target["arr"] = new_arr

    target["gate_out"] = new_gate_out

    target["gate_free"] = new_gate_free

    target["rw_start"] = max(0, target["rw_start"] + delta_min)

    target["rw_end"] = target["rw_start"] + old_rw_dur



    if delta_min != 0:

        target["delay"] = max(0, target["delay"] + delta_min)

        if not target.get("urgent"):

            target["status"] = "Gecikmeli" if target["delay"] >= 15 else "Zamanında"



    asg[req.code] = req.target_gate

    old_lbl = _gate_name(old_gate, contact)

    new_lbl = _gate_name(req.target_gate, contact)



    if req.auto_resolve:

        asg, total_g, _, _, strategy = _assign_gates_with_rules(

            flights,

            contact,

            maint,

            cfg["wide_body_first_four"],

            prev_asg=asg,

            mode="repair",

        )

        detail = (

            f"{req.code} manuel taşındı ve minimum bozulmalı onarım ile çakışmalar giderildi."

        )

    else:

        strategy = "manual"

        total_g = max(prev["total_gates"], req.target_gate + 1)

        confs = _detect_all_conflicts(flights, asg, contact)

        if confs:

            detail = (

                f"{req.code} {old_lbl} ({format_minutes(old_arr)}) → "

                f"{new_lbl} ({format_minutes(new_arr)}) taşındı. "

                f"{len(confs)} çakışma oluştu — 'Planı Çöz (Min-Heap)' ile giderebilirsiniz."

            )

        else:

            detail = (

                f"{req.code} {old_lbl} ({format_minutes(old_arr)}) → "

                f"{new_lbl} ({format_minutes(new_arr)}) çakışmasız taşındı."

            )



    diffs = _compute_ghost_diffs(

        prev["flights"], prev["assignments"], flights, asg, contact, "Manuel sürükle-bırak"

    )

    used_after = len(set(asg.values()))

    remote_after = sum(1 for f in flights if asg[f["code"]] >= contact)

    summary = {

        "title": f"Manuel Taşıma: {req.code}",

        "detail": detail,

        "strategy": strategy,

        "gates_before": prev["used_gates"],

        "gates_after": used_after,

        "gate_changes": sum(1 for d in diffs if d["gate_changed"]),

        "time_shifts": 1 if delta_min != 0 else 0,

        "suspended_count": 0,

        "remote_delta": remote_after - prev["remote_flights"],

    }

    snap = SESSION._build_snapshot(

        label=f"Manuel: {req.code} → {new_lbl} ({format_minutes(new_arr)})",

        summary=summary,

        flights=flights,

        assignments=asg,

        total_gates=total_g,

        config=cfg,

        maintenance_windows=maint,

        ghost_diffs=diffs,

        shifted_times=[],

    )

    return SESSION._push(snap)





@app.post("/api/ops/resolve-conflicts")

def op_resolve_conflicts(

    req: Optional[ResolveConflictsRequest] = Body(default=None),

) -> Dict[str, Any]:

    """Çakışmaları çözer: varsayılan 'min_heap' Yapışkan Min-Heap (gate_heap_sticky) çalıştırır."""

    prev = SESSION.current

    cfg = dict(prev["config"])

    contact = cfg["contact_gates"]

    maint = copy.deepcopy(prev["maintenance_windows"])

    flights = copy.deepcopy(prev["flights"])



    strategy_req = req.strategy if req is not None else "min_heap"

    use_repair = strategy_req == "repair"

    use_classic = strategy_req == "classic_min_heap"



    asg, total_g, heap_cnt, _, strategy = _assign_gates_with_rules(

        flights,

        contact,

        maint,

        cfg["wide_body_first_four"],

        prev_asg=None if use_classic else prev["assignments"],

        mode="repair" if use_repair else "min_heap",

    )

    reason = (

        "Minimum bozulmalı onarım"

        if use_repair

        else (

            "Klasik Min-Heap (O(N log k)) sıfırdan planlama"

            if use_classic

            else "Yapışkan Min-Heap (O(N log k)) optimal yeniden planlama"

        )

    )

    diffs = _compute_ghost_diffs(

        prev["flights"], prev["assignments"], flights, asg, contact, reason

    )

    used_after = len(set(asg.values()))

    remote_after = sum(1 for f in flights if asg[f["code"]] >= contact)

    gate_changes = sum(1 for d in diffs if d["gate_changed"])



    if use_repair:

        title = "Plan Minimum Bozulmalı Onarımla Çözüldü"

        detail = (

            f"Önceki {len(prev['conflicts'])} çakışma 0'a indirildi. "

            f"Yalnızca etkilenen {gate_changes} uçuş yeni kapısına aktarıldı."

        )

        step_label = "Planı Onar (Minimum Değişiklik)"

    elif use_classic:

        title = "Plan Klasik Min-Heap (O(N log k)) ile Sıfırdan Çözüldü"

        detail = (

            f"Önceki {len(prev['conflicts'])} çakışma algos.gate_heap() ile 0'a indirildi "

            f"({heap_cnt['heap_op']} heap işlemi, {heap_cnt['swim']} swim, {heap_cnt['sink']} sink). "

            f"{gate_changes} uçuşun kapısı değişti."

        )

        step_label = "Planı Çöz (Klasik Min-Heap)"

    else:

        title = "Plan Yapışkan Min-Heap (O(N log k)) ile Çözüldü"

        detail = (

            f"Önceki {len(prev['conflicts'])} çakışma algos.gate_heap_sticky() ile 0'a indirildi "

            f"({heap_cnt['heap_op']} heap işlemi, {heap_cnt['swim']} swim, {heap_cnt['sink']} sink). "

            f"Optimal kapı sayısı korunarak yalnızca {gate_changes} uçuşun kapısı değişti."

        )

        step_label = "Planı Çöz (Yapışkan Min-Heap)"



    summary = {

        "title": title,

        "detail": detail,

        "strategy": strategy,

        "gates_before": prev["used_gates"],

        "gates_after": used_after,

        "gate_changes": gate_changes,

        "time_shifts": 0,

        "suspended_count": 0,

        "remote_delta": remote_after - prev["remote_flights"],

    }

    snap = SESSION._build_snapshot(

        label=step_label,

        summary=summary,

        flights=flights,

        assignments=asg,

        total_gates=total_g,

        config=cfg,

        maintenance_windows=maint,

        ghost_diffs=diffs,

        shifted_times=[],

    )

    return SESSION._push(snap)





@app.post("/api/ops/toggle-maintenance")

def op_toggle_maintenance(req: ToggleMaintenanceRequest) -> Dict[str, Any]:

    """Köprülü kapıyı tüm gün veya seçilen saat aralığında (saatlik) bakıma açar/kapatır."""

    prev = SESSION.current

    cfg = dict(prev["config"])

    contact = cfg["contact_gates"]

    if req.gate_idx >= contact:

        raise HTTPException(status_code=400, detail="Yalnızca köprülü kapılar bakıma alınabilir.")



    maint = copy.deepcopy(prev["maintenance_windows"])

    gate_lbl = _gate_name(req.gate_idx, contact)



    if req.start_min is None or req.end_min is None:

        # Tüm gün aç/kapa

        existing_for_gate = [w for w in maint if w["gate"] == req.gate_idx]

        if existing_for_gate:

            maint = [w for w in maint if w["gate"] != req.gate_idx]

            action_txt = f"{gate_lbl} bakımdan çıkarılıp açıldı"

        else:

            full_closed = _full_day_closed_gates(maint)

            if len(full_closed) >= contact - 1:

                raise HTTPException(status_code=400, detail="En az 1 köprülü kapı açık kalmalıdır.")

            maint.append({"gate": req.gate_idx, "start": 0, "end": 1440})

            action_txt = f"{gate_lbl} tüm gün bakıma kapatıldı"

    else:

        # Saatlik bakım penceresi ekle / kaldır

        if req.end_min <= req.start_min:

            raise HTTPException(

                status_code=400, detail="Bakım bitiş saati başlangıçtan büyük olmalıdır."

            )

        exact = [

            w

            for w in maint

            if w["gate"] == req.gate_idx

            and w["start"] == req.start_min

            and w["end"] == req.end_min

        ]

        if exact:

            maint = [w for w in maint if w not in exact]

            action_txt = (

                f"{gate_lbl} saatlik bakımı kaldırıldı "

                f"({format_minutes(req.start_min)}–{format_minutes(req.end_min)})"

            )

        else:

            if req.start_min <= 0 and req.end_min >= 1440:

                full_closed = _full_day_closed_gates(maint)

                if req.gate_idx not in full_closed and len(full_closed) >= contact - 1:

                    raise HTTPException(

                        status_code=400, detail="En az 1 köprülü kapı açık kalmalıdır."

                    )

            maint.append(

                {"gate": req.gate_idx, "start": req.start_min, "end": req.end_min}

            )

            action_txt = (

                f"{gate_lbl} saatlik bakıma alındı "

                f"({format_minutes(req.start_min)}–{format_minutes(req.end_min)})"

            )



    flights = copy.deepcopy(prev["flights"])

    asg, total_g, _, _, strategy = _assign_gates_with_rules(

        flights,

        contact,

        maint,

        cfg["wide_body_first_four"],

        prev_asg=prev["assignments"],

        mode="repair",

    )

    diffs = _compute_ghost_diffs(

        prev["flights"], prev["assignments"], flights, asg, contact, action_txt

    )

    gate_changes = sum(1 for d in diffs if d["gate_changed"])

    used_after = len(set(asg.values()))

    remote_after = sum(1 for f in flights if asg[f["code"]] >= contact)



    summary = {

        "title": f"Kapı Bakım Durumu: {action_txt}",

        "detail": (

            f"{action_txt}. Minimum bozulmalı onarım ile {gate_changes} uçuş yeniden dağıtıldı "

            f"(Açık park değişimi: {remote_after - prev['remote_flights']:+d})."

        ),

        "strategy": strategy,

        "gates_before": prev["used_gates"],

        "gates_after": used_after,

        "gate_changes": gate_changes,

        "time_shifts": 0,

        "suspended_count": 0,

        "remote_delta": remote_after - prev["remote_flights"],

    }

    snap = SESSION._build_snapshot(

        label=action_txt,

        summary=summary,

        flights=flights,

        assignments=asg,

        total_gates=total_g,

        config=cfg,

        maintenance_windows=maint,

        ghost_diffs=diffs,

        shifted_times=[],

    )

    return SESSION._push(snap)





@app.get("/api/ops/runway-trap")

def get_runway_trap() -> Dict[str, Any]:

    """Hazır Greedy Tuzak Senaryosu (Activity Selection vs. DP fark kanıtı)."""

    return _compute_runway_bundle([], trap_mode=True)





# =============================================================================

# 3. EKRAN 2: YOLCU & TERMİNAL (ARAMA İZ ŞERİDİ, SIRALAMA & KARARLILIK KANITI)

# =============================================================================





@app.get("/api/flights/search")

def search_flight(code: str = Query(..., min_length=1)) -> Dict[str, Any]:

    """Linear, Jump ve Binary Search sonuçları ile bakılan indeks/kod izini döner."""

    snap = SESSION.current

    flights = snap["flights"]

    contact = snap["config"]["contact_gates"]

    query = code.strip().upper()



    unsorted_codes = [f["code"] for f in flights]

    sorted_codes = merge_sort(unsorted_codes, key=lambda c: c)

    code_map = {f["code"]: f for f in flights}



    c_lin, c_jmp, c_bin = new_counter(), new_counter(), new_counter()

    t0 = time.perf_counter()

    idx_lin = linear_search(unsorted_codes, query, c_lin)

    t_lin_us = (time.perf_counter() - t0) * 1e6



    t0 = time.perf_counter()

    idx_jmp = jump_search(sorted_codes, query, c_jmp)

    t_jmp_us = (time.perf_counter() - t0) * 1e6



    t0 = time.perf_counter()

    idx_bin = binary_search(sorted_codes, query, c_bin)

    t_bin_us = (time.perf_counter() - t0) * 1e6



    # Görsel indeks şeridi için tam adım izleri

    bin_steps = []

    lo, hi = 0, len(sorted_codes) - 1

    while lo <= hi:

        mid = lo + (hi - lo) // 2

        bin_steps.append({"idx": mid, "code": sorted_codes[mid], "lo": lo, "hi": hi})

        if sorted_codes[mid] == query:

            break

        if sorted_codes[mid] < query:

            lo = mid + 1

        else:

            hi = mid - 1



    jump_steps = []

    n = len(sorted_codes)

    step_sz = max(1, int(n ** 0.5))

    prev_i, step_i = 0, step_sz

    while prev_i < n:

        b_i = min(step_i, n) - 1

        jump_steps.append({"idx": b_i, "code": sorted_codes[b_i], "phase": "block"})

        if sorted_codes[b_i] < query:

            prev_i = step_i

            step_i += step_sz

        else:

            break

    if prev_i < n:

        for i in range(prev_i, min(step_i, n)):

            jump_steps.append({"idx": i, "code": sorted_codes[i], "phase": "linear"})

            if sorted_codes[i] >= query:

                break



    found_flight = code_map.get(query)

    assigned_idx = snap["assignments"].get(query) if found_flight else None

    return {

        "query": query,

        "found": idx_bin >= 0,

        "flight": found_flight,

        "assigned_gate": assigned_idx,

        "assigned_gate_label": (

            _gate_name(assigned_idx, contact) if assigned_idx is not None else None

        ),

        "sorted_codes": sorted_codes,

        "algorithms": [

            {

                "name": "Linear Search",

                "complexity": "O(N)",

                "index": idx_lin,

                "compares": c_lin["cmp"],

                "time_us": round(t_lin_us, 2),

            },

            {

                "name": "Jump Search",

                "complexity": "O(sqrt(N))",

                "index": idx_jmp,

                "compares": c_jmp["cmp"],

                "time_us": round(t_jmp_us, 2),

            },

            {

                "name": "Binary Search",

                "complexity": "O(log N)",

                "index": idx_bin,

                "compares": c_bin["cmp"],

                "time_us": round(t_bin_us, 2),

            },

        ],

        "traces": {

            "binary": bin_steps,

            "jump": jump_steps,

            "linear_checked": (idx_lin + 1) if idx_lin >= 0 else len(unsorted_codes),

        },

    }





@app.get("/api/flights/track")

def track_flight(code: str = Query(..., min_length=1)) -> Dict[str, Any]:

    """Yolcu takip kartı: planlanan ve güncel saat/kapı ile değişikliklerin açık nedenleri."""

    query = code.strip().upper()

    steps = SESSION.history[: SESSION.cursor + 1]

    first, last = steps[0], steps[-1]

    f0 = next((f for f in first["flights"] if f["code"] == query), None)

    f1 = next((f for f in last["flights"] if f["code"] == query), None)

    if f1 is None:

        raise HTTPException(status_code=404, detail=f"Uçuş bulunamadı: {query}")



    first_contact = first["config"]["contact_gates"]

    contact = last["config"]["contact_gates"]

    g_now = last["assignments"].get(query)

    g_plan = first["assignments"].get(query)



    def shown_time(f: Dict[str, Any]) -> int:

        return f["arr"] if f["op_type"] == "INIS" else f["gate_out"]



    changes: List[Dict[str, Any]] = []

    for snap in steps[1:]:

        snap_contact = snap["config"]["contact_gates"]

        diff_item = next((d for d in snap["ghost_diffs"] if d["code"] == query), None)

        shift_item = next((s for s in snap["shifted_times"] if s["code"] == query), None)



        if diff_item is None and shift_item is None:

            continue



        parts: List[str] = []

        if diff_item is not None:

            old_t = diff_item["old_arr"] if f1["op_type"] == "INIS" else diff_item["old_gate_out"]

            new_t = diff_item["new_arr"] if f1["op_type"] == "INIS" else diff_item["new_gate_out"]

            if old_t != new_t:

                parts.append(f"saat {format_minutes(old_t)} → {format_minutes(new_t)}")

            if diff_item["gate_changed"]:

                old_lbl = diff_item.get("old_gate_label") or _gate_name(

                    diff_item["old_gate"], snap_contact

                )

                new_lbl = diff_item.get("new_gate_label") or _gate_name(

                    diff_item["new_gate"], snap_contact

                )

                parts.append(f"kapı {old_lbl} → {new_lbl}")



        reason = (

            diff_item["reason"]

            if diff_item is not None

            else (shift_item["effect"] if shift_item is not None else snap["label"])

        )

        if shift_item is not None and shift_item["effect"] not in reason:

            reason = f"{reason} ({shift_item['effect']})"



        if parts or shift_item is not None:

            changes.append(

                {

                    "step": snap["label"],

                    "reason": reason,

                    "what": ", ".join(parts),

                }

            )



    return {

        "flight": f1,

        "planned_time": format_minutes(shown_time(f0)) if f0 else None,

        "current_time": format_minutes(shown_time(f1)),

        "planned_gate": _gate_name(g_plan, first_contact) if g_plan is not None else None,

        "current_gate": _gate_name(g_now, contact) if g_now is not None else None,

        "boarding": (

            "Köprülü kapı" if (g_now is not None and g_now < contact) else "Otobüsle biniş"

        ),

        "is_remote": bool(g_now is not None and g_now >= contact),

        "suspended": any(sl["code"] == query for sl in last["runway"]["suspended"]),

        "changes": changes,

    }





@app.post("/api/flights/sort")

def sort_flights(req: SortRequest) -> Dict[str, Any]:

    """Seçilen algoritma ve alana göre uçuş listesini sıralar."""

    if req.algorithm not in bench.SORT_ALGORITHMS:

        raise HTTPException(status_code=400, detail="Geçersiz sıralama algoritması.")



    field_keys = {

        "shown": (lambda f: f["arr"] if f["op_type"] == "INIS" else f["gate_out"], True),

        "arr": (lambda f: f["arr"], True),

        "delay": (lambda f: f["delay"], True),

        "prio": (lambda f: f["prio"], True),

        "airline": (lambda f: f["airline"], False),

    }

    if req.field not in field_keys:

        raise HTTPException(status_code=400, detail="Geçersiz sıralama alanı.")



    key_fn, is_int = field_keys[req.field]

    if req.algorithm == "Counting Sort" and not is_int:

        raise HTTPException(

            status_code=400, detail="Counting Sort yalnızca tam sayı alanlarda çalışır."

        )



    snap = SESSION.current

    fn = bench.SORT_ALGORITHMS[req.algorithm]

    cnt = new_counter()



    # Azalan tam sayı sıralamada negatif anahtar kullanarak eşitlik sırasını (kararlılığı) koru

    effective_key = (lambda f: -key_fn(f)) if (req.descending and is_int) else key_fn



    t0 = time.perf_counter()

    result = fn(snap["flights"][:], effective_key, cnt)

    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    if req.descending and not is_int:

        result.reverse()



    return {

        "algorithm": req.algorithm,

        "field": req.field,

        "descending": req.descending,

        "elapsed_ms": round(elapsed_ms, 3),

        "counters": cnt,

        "flights": result,

    }





@app.get("/api/flights/stability")

def check_stability_proof() -> Dict[str, Any]:

    """Önce varış saatine, sonra 30 dk gecikme dilimine göre 4 algoritmanın kararlılık kanıtı."""

    snap = SESSION.current

    pre_sorted = merge_sort(snap["flights"], key=lambda f: f["arr"])

    bucket_key = lambda f: (f["delay"] // 30) * 30



    results = []

    outputs: Dict[str, List[Dict[str, Any]]] = {}

    for alg_name, fn in bench.SORT_ALGORITHMS.items():

        cnt = new_counter()

        out = fn(pre_sorted, bucket_key, cnt)

        outputs[alg_name] = out

        violations = sum(

            1

            for i in range(len(out) - 1)

            if bucket_key(out[i]) == bucket_key(out[i + 1]) and out[i]["arr"] > out[i + 1]["arr"]

        )

        results.append(

            {

                "algorithm": alg_name,

                "stable": violations == 0,

                "violations": violations,

                "compares": cnt["cmp"],

                "swaps": cnt["swap"],

                "accesses": cnt["access"],

            }

        )



    q_out = outputs["Quick Sort"]

    m_out = outputs["Merge Sort"]

    sample_bucket = None

    for i in range(len(q_out) - 1):

        if bucket_key(q_out[i]) == bucket_key(q_out[i + 1]) and q_out[i]["arr"] > q_out[i + 1]["arr"]:

            sample_bucket = bucket_key(q_out[i])

            break

    if sample_bucket is None and m_out:

        sample_bucket = bucket_key(m_out[0])



    stable_sample = [

        {"code": f["code"], "arr": f["arr"], "time": format_minutes(f["arr"]), "delay": f["delay"]}

        for f in m_out

        if bucket_key(f) == sample_bucket

    ][:4]

    unstable_sample = [

        {"code": f["code"], "arr": f["arr"], "time": format_minutes(f["arr"]), "delay": f["delay"]}

        for f in q_out

        if bucket_key(f) == sample_bucket

    ][:4]



    return {

        "bucket_range": f"{sample_bucket}–{sample_bucket + 29} dk",

        "algorithms": results,

        "stable_example": stable_sample,

        "unstable_example": unstable_sample,

    }





# =============================================================================

# 4. ALGORİTMA X-RAY PANELLERİ (MİN-HEAP AĞACI + DP GERİ İZLEME OKLARI)

# =============================================================================





@app.get("/api/xray/heap")

def xray_min_heap(limit: int = Query(default=14, ge=4, le=25)) -> Dict[str, Any]:

    """İlk `limit` uçuşun Min-Heap'e yerleşimindeki swim/sink adımlarını ağaç dizisiyle döner."""

    snap = SESSION.current

    contact = snap["config"]["contact_gates"]

    ordered = merge_sort(snap["flights"], key=flight_gate_start)[:limit]



    heap_arr: List[Optional[Dict[str, Any]]] = [None]

    gate_count = 0

    frames: List[Dict[str, Any]] = []



    def _snapshot_tree(

        step_title: str,

        flight_code: str,

        op_type: str,

        highlight: List[int],

        detail: str,

    ) -> None:

        frames.append(

            {

                "title": step_title,

                "flight": flight_code,

                "op": op_type,

                "highlight": list(highlight),

                "detail": detail,

                "nodes": [

                    None if item is None else dict(item) for item in heap_arr[1:]

                ],

            }

        )



    for fl in ordered:

        s_t = flight_gate_start(fl)

        e_t = flight_gate_free(fl)

        reused = False



        if len(heap_arr) > 1 and heap_arr[1]["free"] <= s_t:

            top = heap_arr[1]

            chosen_gate = top["gate"]

            chosen_lbl = _gate_name(chosen_gate, contact)

            reused = True

            _snapshot_tree(

                f"{fl['code']} ({format_minutes(s_t)}) geldi — Kök kontrolü",

                fl["code"],

                "PEEK_REUSE",

                [1],

                f"Kök {chosen_lbl} ({format_minutes(top['free'])}) uygun <= {format_minutes(s_t)}. Çıkarılıp yeniden kullanılacak.",

            )

            last_idx = len(heap_arr) - 1

            if last_idx > 1:

                heap_arr[1], heap_arr[last_idx] = heap_arr[last_idx], heap_arr[1]

            heap_arr.pop()

            k = 1

            size = len(heap_arr) - 1

            while 2 * k <= size:

                child = 2 * k

                if child < size and heap_arr[child + 1]["free"] < heap_arr[child]["free"]:

                    child += 1

                if heap_arr[child]["free"] >= heap_arr[k]["free"]:

                    break

                heap_arr[k], heap_arr[child] = heap_arr[child], heap_arr[k]

                _snapshot_tree(

                    f"Sink (Aşağı batırma): indeks {k} ↔ {child}",

                    fl["code"],

                    "SINK",

                    [k, child],

                    f"{heap_arr[k]['gate_label']} ({format_minutes(heap_arr[k]['free'])}) yukarı çıktı.",

                )

                k = child

        else:

            chosen_gate = gate_count

            gate_count += 1



        chosen_lbl = _gate_name(chosen_gate, contact)

        new_node = {

            "free": e_t,

            "free_str": format_minutes(e_t),

            "gate": chosen_gate,

            "gate_label": chosen_lbl,

            "code": fl["code"],

        }

        heap_arr.append(new_node)

        k = len(heap_arr) - 1

        _snapshot_tree(

            f"{fl['code']} → {chosen_lbl} ({'Yeniden kullanım' if reused else 'Yeni kapı'})",

            fl["code"],

            "PUSH",

            [k],

            f"{chosen_lbl} yeni boşalma saati {format_minutes(e_t)} ile sona eklendi.",

        )

        while k > 1 and heap_arr[k]["free"] < heap_arr[k // 2]["free"]:

            parent = k // 2

            heap_arr[k], heap_arr[parent] = heap_arr[parent], heap_arr[k]

            _snapshot_tree(

                f"Swim (Yukarı yükseltme): indeks {k} ↔ {parent}",

                fl["code"],

                "SWIM",

                [parent, k],

                f"Daha erken boşalan {heap_arr[parent]['gate_label']} ({heap_arr[parent]['free_str']}) yukarı taşındı.",

            )

            k = parent



    return {"flight_count": len(ordered), "total_frames": len(frames), "frames": frames}





@app.get("/api/xray/dp")

def xray_dp(mode: str = Query(default="trap")) -> Dict[str, Any]:

    """DP Tabulation tablosu (M[j], p(j)) ve Find-Solution geri izleme oklarını döner."""

    if mode == "trap":

        slots = make_greedy_trap_slots(add_urgent=False)

    else:

        snap = SESSION.current

        peak_min = snap["peak"]["minute"]

        slots = [

            s

            for s in flights_to_runway_slots(snap["flights"], limit=len(snap["flights"]))

            if (peak_min - 45) <= s["start"] <= (peak_min + 45)

        ][:16]

        if len(slots) < 4:

            slots = flights_to_runway_slots(snap["flights"], limit=14)



    tab_val, selected, dp_rows, tab_cnt = wis_tabulation(slots, new_counter())

    memo_val, _, memo_cnt = wis_memoization(slots, new_counter())

    brute_info = None

    if len(slots) <= 20:

        bf_cnt = new_counter()

        bf_val, _, _ = wis_brute_force(slots, bf_cnt)

        brute_info = {"value": bf_val, "steps": bf_cnt["step"]}



    traceback_edges = []

    j = len(dp_rows)

    while j > 0:

        row = dp_rows[j - 1]

        if row["Karar"] == "Seçildi":

            traceback_edges.append(

                {

                    "from_j": j,

                    "to_j": row["p(j)"],

                    "action": "SEÇ (w_j + M[p(j)])",

                    "code": row["Uçuş"],

                    "prio": row["Puan (w_j)"],

                }

            )

            j = row["p(j)"]

        else:

            traceback_edges.append(

                {

                    "from_j": j,

                    "to_j": j - 1,

                    "action": "ATLA (M[j-1])",

                    "code": row["Uçuş"],

                    "prio": row["Puan (w_j)"],

                }

            )

            j -= 1



    enriched_rows = [

        {

            **r,

            "start_str": format_minutes(r["Başlangıç (dk)"]),

            "end_str": format_minutes(r["Bitiş (dk)"]),

        }

        for r in dp_rows

    ]



    return {

        "mode": mode,

        "optimal_value": tab_val,

        "memo_value": memo_val,

        "tab_steps": tab_cnt["step"],

        "memo_steps": memo_cnt["step"],

        "brute": brute_info,

        "selected_codes": [s["code"] for s in selected],

        "rows": enriched_rows,

        "traceback_edges": traceback_edges,

    }





# =============================================================================

# 5. EKRAN 4: ALGORİTMA PERFORMANS LABORATUVARI (BENCHMARK & DOUBLING)

# =============================================================================





@app.post("/api/bench/gate")

def api_bench_gate(req: BenchGateRequest) -> Dict[str, Any]:

    sizes = sorted(set(req.sizes))

    rows = [

        bench.bench_gate(

            sz,

            dist=req.dist,

            single_day=True,

            measure_mem=sz <= 10000,

            skip_linear_above=15000,

        )

        for sz in sizes

    ]

    lin_pairs = [

        (r["N"], r["Linear Atama (s)"])

        for r in rows

        if r["Linear Atama (s)"] is not None

    ]

    heap_pairs = [(r["N"], r["Min-Heap Atama (s)"]) for r in rows]

    dbl_lin = bench._build_doubling_table(lin_pairs)

    dbl_heap = bench._build_doubling_table(heap_pairs)



    b_lin = next(

        (

            r["Ampirik Üs (b = log2 oran)"]

            for r in reversed(dbl_lin)

            if r["Ampirik Üs (b = log2 oran)"] is not None

        ),

        None,

    )

    b_heap = next(

        (

            r["Ampirik Üs (b = log2 oran)"]

            for r in reversed(dbl_heap)

            if r["Ampirik Üs (b = log2 oran)"] is not None

        ),

        None,

    )



    compared_rows = [r for r in rows if r["Atama Hızlanması (x)"] is not None]

    last_compared = compared_rows[-1] if compared_rows else None

    max_row = rows[-1] if rows else None



    return {

        "rows": rows,

        "doubling_linear": dbl_lin,

        "doubling_heap": dbl_heap,

        "speedup_summary": (

            {

                "compared_n": last_compared["N"],

                "linear_k": last_compared["Linear Kapı (k)"],

                "heap_k": last_compared["Min-Heap Kapı (k)"],

                "speedup_x": last_compared["Atama Hızlanması (x)"],

                "max_n": max_row["N"] if max_row else last_compared["N"],

                "max_heap_k": max_row["Min-Heap Kapı (k)"] if max_row else None,

                "max_heap_sec": round(max_row["Min-Heap Atama (s)"], 4) if max_row else None,

                "linear_skipped_large": any(r["Linear Atama (s)"] is None for r in rows),

            }

            if last_compared is not None

            else None

        ),

        "report_card": [

            {

                "algorithm": "Lineer Tarama",

                "theoretical": "O(N · k) ≈ O(N²)",

                "expected_b": "~2.0",

                "measured_b": b_lin,

            },

            {

                "algorithm": "Min-Heap (MinPQ)",

                "theoretical": "O(N log k)",

                "expected_b": "~1.0 - 1.15",

                "measured_b": b_heap,

            },

        ],

    }





@app.post("/api/bench/runway")

def api_bench_runway(req: BenchRunwayRequest) -> Dict[str, Any]:

    sizes = sorted(set(req.sizes))

    rows: List[Dict[str, Any]] = []

    for sz in sizes:

        rows.extend(bench.bench_runway(sz, measure_mem=sz <= 10000))



    # Mevcut ölçümlerden doğrudan Doubling tablosu üret (50.000 testini ikinci kez koşma!)

    dp_pairs = [

        (r["N (Slot)"], r["Süre (s)"])

        for r in rows

        if r["Algoritma"] == "WIS - DP Tabulation"

    ]

    dbl_dp = bench._build_doubling_table(dp_pairs)

    b_dp = next(

        (

            r["Ampirik Üs (b = log2 oran)"]

            for r in reversed(dbl_dp)

            if r["Ampirik Üs (b = log2 oran)"] is not None

        ),

        None,

    )

    g_devs = [r["Optimalden Sapma (%)"] for r in rows if r["Algoritma"].startswith("Activity")]

    avg_dev = round(sum(g_devs) / len(g_devs), 2) if g_devs else 0.0

    return {

        "rows": rows,

        "doubling_dp": dbl_dp,

        "avg_greedy_deviation_pct": avg_dev,

        "report_card": [

            {

                "algorithm": "WIS — DP Tabulation",

                "theoretical": "O(N log N)",

                "expected_b": "~1.0 - 1.15",

                "measured_b": b_dp,

            },

        ],

    }





@app.post("/api/bench/sort")

def api_bench_sort(req: BenchSortRequest) -> Dict[str, Any]:

    if req.key_label not in bench.SORT_KEYS:

        raise HTTPException(status_code=400, detail="Geçersiz sıralama anahtarı.")

    if req.doubling_algorithm not in bench.SORT_ALGORITHMS:

        raise HTTPException(status_code=400, detail="Geçersiz Doubling algoritması.")



    sizes = sorted(set(req.sizes))

    rows = [

        bench.bench_sort(

            alg,

            sz,

            dist=req.dist,

            key_label=req.key_label,

            measure_mem=sz <= 10000,

        )

        for alg in bench.SORT_ALGORITHMS.keys()

        for sz in sizes

    ]

    dbl = bench.doubling_sort(

        req.doubling_algorithm,

        dist=req.dist,

        key_label=req.key_label,

    )

    b_val = next(

        (

            r["Ampirik Üs (b = log2 oran)"]

            for r in reversed(dbl)

            if r["Ampirik Üs (b = log2 oran)"] is not None

        ),

        None,

    )

    expected = (

        "O(N + K), b ≈ 1.0"

        if req.doubling_algorithm == "Counting Sort"

        else (

            "O(N), b ≈ 1.0"

            if (req.doubling_algorithm == "3-Way QuickSort" and req.dist == "repeated")

            else "O(N log N), b ≈ 1.0 - 1.15"

        )

    )

    return {

        "rows": rows,

        "doubling_algorithm": req.doubling_algorithm,

        "doubling": dbl,

        "report_card": [

            {

                "algorithm": req.doubling_algorithm,

                "theoretical": expected,

                "expected_b": expected,

                "measured_b": b_val,

            }

        ],

    }





@app.post("/api/bench/search")

def api_bench_search(req: BenchSearchRequest) -> Dict[str, Any]:

    sizes = sorted(set(req.sizes))

    rows: List[Dict[str, Any]] = []

    for sz in sizes:

        rows.extend(

            bench.bench_search(sz, trials=req.trials, measure_mem=sz <= 10000)

        )



    big_n = max(sizes)

    sub = [r for r in rows if r["N"] == big_n]

    lin_r = next(r for r in sub if r["Algoritma"] == "Linear Search")

    bin_r = next(r for r in sub if r["Algoritma"] == "Binary Search")



    t_lin_ms = lin_r["Ort. Arama (µs)"] / 1000.0

    t_bin_ms = bin_r["Ort. Arama (µs)"] / 1000.0

    t_pre_ms = bin_r["Ön Sıralama (ms)"]

    diff_per_q = max(1e-9, t_lin_ms - t_bin_ms)

    break_even_q = max(1, int(math.ceil(t_pre_ms / diff_per_q)))



    return {

        "rows": rows,

        "break_even": {

            "n": big_n,

            "break_even_q": break_even_q,

            "presort_ms": round(t_pre_ms, 3),

            "linear_us": round(lin_r["Ort. Arama (µs)"], 2),

            "binary_us": round(bin_r["Ort. Arama (µs)"], 2),

            "linear_cmp": round(lin_r["Ort. Karşılaştırma"], 1),

            "binary_cmp": round(bin_r["Ort. Karşılaştırma"], 1),

        },

    }





# =============================================================================

# 6. EKRAN 3: AĞ VE SIKIŞTIRMA (DIJKSTRA, FLOYD-WARSHALL, KRUSKAL, PRIM, HUFFMAN)

# =============================================================================





def _current_network() -> Dict[str, Any]:

    snap = SESSION.current

    contact = snap["config"]["contact_gates"]

    net = build_airport_network(contact_gates=contact, remote_stands=4)

    closed_ids = [

        net["gate_ids"][g] for g in snap["closed_gates"] if g < len(net["gate_ids"])

    ]

    net["closed_ids"] = closed_ids

    return net





@app.get("/api/network/map")

def network_map() -> Dict[str, Any]:

    """Havalimanı ağının düğüm ve kenarlarını döner (taksi yolu + altyapı hattı adayları)."""

    net = _current_network()

    return {

        "nodes": net["nodes"],

        "taxi_edges": net["taxi_edges"],

        "utility_edges": net["utility_edges"],

        "closed_ids": net["closed_ids"],

        "gate_ids": net["gate_ids"],

        "remote_ids": net["remote_ids"],

        "exit_ids": net["exit_ids"],

        "runway_ids": net["runway_ids"],

        "terminal_id": net["terminal_id"],

        "fuel_id": net["fuel_id"],

    }





@app.post("/api/network/route")

def network_route(req: RouteRequest) -> Dict[str, Any]:

    """İki nokta arasındaki en kısa taksi yolunu 3 yöntemle hesaplar ve karşılaştırır."""

    net = _current_network()

    n = len(net["nodes"])

    if not (0 <= req.from_id < n and 0 <= req.to_id < n):

        raise HTTPException(status_code=400, detail="Geçersiz düğüm.")

    blocked = set(net["closed_ids"])

    if req.from_id in blocked or req.to_id in blocked:

        raise HTTPException(

            status_code=400, detail="Seçilen kapı bakımda olduğu için kullanılamaz."

        )

    adj = build_adjacency(n, net["taxi_edges"])



    c_arr, c_heap, c_fw = new_counter(), new_counter(), new_counter()

    t0 = time.perf_counter()

    d_arr, _, p_arr = dijkstra_array(adj, req.from_id, req.to_id, blocked, c_arr)

    t_arr = (time.perf_counter() - t0) * 1e6



    t0 = time.perf_counter()

    d_heap, _, p_heap = dijkstra_heap(adj, req.from_id, req.to_id, blocked, c_heap)

    t_heap = (time.perf_counter() - t0) * 1e6



    t0 = time.perf_counter()

    fw_dist, fw_next = floyd_warshall(n, net["taxi_edges"], blocked, c_fw)

    t_fw = (time.perf_counter() - t0) * 1e6



    dist_arr = d_arr[req.to_id]

    dist_heap = d_heap[req.to_id]

    dist_fw = fw_dist[req.from_id][req.to_id]

    if dist_heap == INF:

        raise HTTPException(

            status_code=400, detail="Bu iki nokta taksi yoluyla bağlı değil."

        )



    labels = [net["nodes"][i]["label"] for i in p_heap]

    return {

        "path": p_heap,

        "path_labels": labels,

        "distance_m": dist_heap,

        "minutes": round(dist_heap / 450.0, 1),

        "all_agree": dist_arr == dist_heap == dist_fw,

        "methods": [

            {

                "name": "Dijkstra (Dizi)",

                "approach": "Açgözlü",

                "complexity": "O(V²)",

                "distance": dist_arr,

                "steps": c_arr["step"],

                "compares": c_arr["cmp"],

                "time_us": round(t_arr, 1),

            },

            {

                "name": "Dijkstra (Min-Heap)",

                "approach": "Açgözlü + Öncelik Kuyruğu",

                "complexity": "O((V+E) log V)",

                "distance": dist_heap,

                "steps": c_heap["step"],

                "compares": c_heap["cmp"],

                "time_us": round(t_heap, 1),

            },

            {

                "name": "Floyd–Warshall",

                "approach": "Dinamik Programlama",

                "complexity": "O(V³)",

                "distance": dist_fw,

                "steps": c_fw["step"],

                "compares": c_fw["cmp"],

                "time_us": round(t_fw, 1),

            },

        ],

        "fw_path_labels": [

            net["nodes"][i]["label"] for i in fw_path(fw_next, req.from_id, req.to_id)

        ],

    }





@app.get("/api/network/mst")

def network_mst() -> Dict[str, Any]:

    """Tüm aktif kapı/park/terminal/yakıt noktalarını en az hat uzunluğuyla bağlar (Kruskal vs Prim)."""

    net = _current_network()

    n = len(net["nodes"])

    term_id = net["terminal_id"]

    closed = set(net["closed_ids"])



    # Yalnızca terminalden ulaşılabilen aktif bileşendeki kenarlar üzerinden MST hesapla

    active_edges = [

        e for e in net["utility_edges"] if e["u"] not in closed and e["v"] not in closed

    ]

    reachable = reachable_nodes(n, active_edges, term_id, blocked=closed)

    edges = [

        e for e in active_edges if e["u"] in reachable and e["v"] in reachable

    ]



    c_k, c_p = new_counter(), new_counter()

    t0 = time.perf_counter()

    k_edges, k_total = kruskal(n, edges, c_k)

    t_k = (time.perf_counter() - t0) * 1e6



    t0 = time.perf_counter()

    p_edges, p_total = prim(n, edges, term_id, c_p)

    t_p = (time.perf_counter() - t0) * 1e6



    nodes = net["nodes"]

    star_total = 0

    for node_id in reachable:

        if node_id == term_id:

            continue

        a, b = nodes[node_id], nodes[term_id]

        star_total += int(round(math.hypot(a["x"] - b["x"], a["y"] - b["y"]) * 1.5))



    def fmt(es):

        return [

            {

                "u": e["u"],

                "v": e["v"],

                "w": e["w"],

                "u_label": nodes[e["u"]]["label"],

                "v_label": nodes[e["v"]]["label"],

            }

            for e in es

        ]



    return {

        "kruskal": {

            "edges": fmt(k_edges),

            "total": k_total,

            "steps": c_k["step"],

            "compares": c_k["cmp"],

            "time_us": round(t_k, 1),

        },

        "prim": {

            "edges": fmt(p_edges),

            "total": p_total,

            "steps": c_p["step"],

            "compares": c_p["cmp"],

            "heap_ops": c_p["heap_op"],

            "time_us": round(t_p, 1),

        },

        "same_total": k_total == p_total,

        "star_total": star_total,

        "saving_pct": round((1 - k_total / star_total) * 100, 1) if star_total else 0.0,

        "candidate_edges": len(edges),

        "node_count": len(reachable),

    }





def _display_char(ch: str) -> str:

    return {"\n": "satır sonu", ";": "noktalı virgül", " ": "boşluk", "-": "tire"}.get(ch, ch)





@app.post("/api/network/huffman")

def network_huffman(req: HuffmanRequest) -> Dict[str, Any]:

    """Uçuş kayıtlarını (veya yazılan metni) Huffman ile sıkıştırır."""

    if req.source == "custom":

        text = (req.text or "").strip()

        if not text:

            raise HTTPException(status_code=400, detail="Sıkıştırılacak metin boş olamaz.")

        text = text[:20000]

    else:

        flights = SESSION.current["flights"]

        ordered = merge_sort(flights, key=lambda f: f["arr"])

        text = "\n".join(

            f"{f['code']};{f['origin']}-{f['destination']};{f['ac']};{f['op_type']};{format_minutes(f['arr'])}"

            for f in ordered

        )



    cnt = new_counter()

    t0 = time.perf_counter()

    codes, freq = huffman_build(text, cnt)

    bits = huffman_encode(text, codes)

    t_us = (time.perf_counter() - t0) * 1e6

    decoded_ok = huffman_decode(bits, codes) == text

    fixed_bits, width = fixed_length_bits(text)

    ascii_bits = len(text) * 8



    ranked = merge_sort(list(freq.keys()), key=lambda c: -freq[c])

    table = [

        {"char": _display_char(c), "count": freq[c], "code": codes[c], "bits": len(codes[c])}

        for c in ranked[:12]

    ]

    return {

        "source": req.source,

        "char_count": len(text),

        "distinct": len(freq),

        "ascii_bits": ascii_bits,

        "fixed_bits": fixed_bits,

        "fixed_width": width,

        "huffman_bits": len(bits),

        "saving_vs_ascii_pct": round((1 - len(bits) / ascii_bits) * 100, 1),

        "saving_vs_fixed_pct": round((1 - len(bits) / fixed_bits) * 100, 1) if fixed_bits else 0.0,

        "decoded_ok": decoded_ok,

        "table": table,

        "preview_text": text[:60],

        "preview_bits": bits[:96],

        "time_us": round(t_us, 1),

        "heap_ops": cnt["heap_op"],

    }





@app.post("/api/bench/graph")

def api_bench_graph(req: BenchGraphRequest) -> Dict[str, Any]:

    sizes = sorted(set(s for s in req.sizes if 20 <= s <= 6000))

    fsizes = sorted(set(s for s in req.floyd_sizes if 10 <= s <= 200))

    hsizes = sorted(set(s for s in req.huffman_sizes if 10 <= s <= 50000))

    if not sizes:

        raise HTTPException(status_code=400, detail="Geçerli graf boyutu girin (20–6000).")



    rows: List[Dict[str, Any]] = []

    for sz in sizes:

        rows.extend(bench.bench_graph(sz, measure_mem=sz <= 2000))

    doubling = {

        m: bench._build_doubling_table(

            [(r["V"], r["Süre (s)"]) for r in rows if r["Algoritma"] == m]

        )

        for m in bench.GRAPH_METHODS

    }



    def last_b(tbl):

        return next(

            (

                r["Ampirik Üs (b = log2 oran)"]

                for r in reversed(tbl)

                if r["Ampirik Üs (b = log2 oran)"] is not None

            ),

            None,

        )



    expected = {

        "Dijkstra (Dizi)": ("O(V²)", "~2.0"),

        "Dijkstra (Min-Heap)": ("O((V+E) log V)", "~1.0 - 1.2"),

        "Kruskal": ("O(E log E)", "~1.0 - 1.2"),

        "Prim": ("O(E log V)", "~1.0 - 1.2"),

    }

    return {

        "rows": rows,

        "doubling": doubling,

        "report_card": [

            {

                "algorithm": m,

                "theoretical": expected[m][0],

                "expected_b": expected[m][1],

                "measured_b": last_b(doubling[m]),

            }

            for m in bench.GRAPH_METHODS

        ],

        "floyd": [bench.bench_floyd(sz, measure_mem=True) for sz in fsizes],

        "huffman": [bench.bench_huffman(sz, measure_mem=sz <= 10000) for sz in hsizes],

    }





# Üretim (build) sonrası React ön yüzünü doğrudan FastAPI üzerinden sunma desteği

_DIST_DIR = pathlib.Path(__file__).parent / "frontend" / "dist"





class NoCacheStaticFiles(StaticFiles):

    """Arayüz dosyalarını tarayıcı önbelleğine koydurmaz; en güncel tasarım görünür."""



    async def get_response(self, path, scope):

        response = await super().get_response(path, scope)

        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"

        response.headers["Pragma"] = "no-cache"

        return response





if (_DIST_DIR / "index.html").exists():

    app.mount("/", NoCacheStaticFiles(directory=str(_DIST_DIR), html=True), name="frontend")





if __name__ == "__main__":

    import uvicorn



    index = _DIST_DIR / "index.html"

    print("=" * 64)

    if index.exists():

        stamp = time.strftime("%d.%m.%Y %H:%M", time.localtime(index.stat().st_mtime))

        print(f"Arayüz dosyası : {index}")

        print(f"Arayüz tarihi  : {stamp}")

    else:

        print("UYARI: frontend/dist/index.html bulunamadı! Arayüz klasörünü kontrol edin.")

    print("Adres          : [http://127.0.0.1:8000](http://127.0.0.1:8000/)  (durdurmak için Ctrl+C)")

    print("Tarayıcıda eski görünüm çıkarsa Ctrl+F5 ile sayfayı yenileyin.")

    print("=" * 64)

    uvicorn.run(app, host="127.0.0.1", port=8000)
