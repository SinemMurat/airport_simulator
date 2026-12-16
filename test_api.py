"""FastAPI backend (server.py) uçtan uca işlev, kısıt ve tutarlılık testleri."""



from fastapi.testclient import TestClient



from server import app



client = TestClient(app)





def test_init_and_wide_body_rules():

    # Standart 10 kapıda geniş gövde G1-G4 kuralı

    r = client.post(

        "/api/session/init",

        json={

            "n": 100,

            "dist": "hub",

            "seed": 42,

            "contact_gates": 10,

            "buffer_min": 15,

            "wide_body_first_four": True,

            "runway_policy": "DP",

        },

    )

    assert r.status_code == 200

    data = r.json()

    assert data["metrics"]["flight_count"] == 100

    assert data["metrics"]["conflict_count"] == 0

    for f in data["flights"]:

        g = data["assignments"][f["code"]]

        if f["wake"] == "H":

            assert g < 4 or g >= 10, (f["code"], g)



    # Uç durum: contact_gates=4 + wide_body_first_four=True iken dar gövdeler boş G1-G4'ü kullanabilmeli

    r4 = client.post(

        "/api/session/init",

        json={

            "n": 60,

            "dist": "normal",

            "seed": 11,

            "contact_gates": 4,

            "buffer_min": 15,

            "wide_body_first_four": True,

            "runway_policy": "DP",

        },

    )

    assert r4.status_code == 200

    d4 = r4.json()

    assert d4["metrics"]["conflict_count"] == 0

    narrow_on_bridge = [

        f for f in d4["flights"] if f["wake"] != "H" and d4["assignments"][f["code"]] < 4

    ]

    assert len(narrow_on_bridge) > 0, "4 kapı varken dar gövdeler boş körükleri kullanabilmeli!"





def test_four_interventions_and_undo_redo():

    client.post(

        "/api/session/init",

        json={"n": 100, "dist": "hub", "seed": 42, "wide_body_first_four": True},

    )



    # 1. Temizlik / tampon artışı

    r1 = client.post(

        "/api/ops/buffer-increase",

        json={"start_min": 540, "end_min": 660, "extra_buffer": 15},

    )

    assert r1.status_code == 200 and r1.json()["metrics"]["conflict_count"] == 0



    # 2. 30 dk yan rüzgâr

    r2 = client.post("/api/ops/crosswind", json={"start_min": 570, "duration_min": 30})

    d2 = r2.json()

    assert r2.status_code == 200 and d2["metrics"]["conflict_count"] == 0



    # 3. Kuleden acil iniş (geniş gövde A330 -> G1..G4 körüklü kapı + 0 çakışma)

    r3 = client.post("/api/ops/emergency", json={"start_min": 600, "ac": "A330"})

    d3 = r3.json()

    assert r3.status_code == 200 and d3["metrics"]["conflict_count"] == 0

    urg = next(f for f in d3["flights"] if f["urgent"])

    assert d3["assignments"][urg["code"]] < 4



    # 4. Geniş gövdeli uçuşta bagaj arızası (+25 dk) -> kural bozulmamalı

    wide_code = next(f["code"] for f in d3["flights"] if f["wake"] == "H" and not f["urgent"])

    r4 = client.post(

        "/api/ops/baggage-delay",

        json={"code": wide_code, "extra_min": 25, "auto_move": True},

    )

    d4 = r4.json()

    assert r4.status_code == 200 and d4["metrics"]["conflict_count"] == 0

    g_w = d4["assignments"][wide_code]

    assert g_w < 4 or g_w >= d4["config"]["contact_gates"]



    # Undo & Redo doğrulaması

    cursor_before = d4["cursor"]

    ru = client.post("/api/session/undo").json()

    assert ru["cursor"] == cursor_before - 1 and ru["can_redo"] is True

    rr = client.post("/api/session/redo").json()

    assert rr["cursor"] == cursor_before





def test_drag_drop_hourly_maintenance_xray_and_search():

    st_data = client.post("/api/session/init", json={"n": 60, "dist": "hub"}).json()

    f0 = st_data["flights"][0]

    f1 = st_data["flights"][1]



    # Sürükle-bırak 00:00 yakınına çekilince pist süresi (rw_end - rw_start) bozulmamalı

    orig_rw_dur = f0["rw_end"] - f0["rw_start"]

    rm0 = client.post(

        "/api/ops/manual-move",

        json={"code": f0["code"], "new_arr": 0, "target_gate": 0, "auto_resolve": False},

    ).json()

    moved_f0 = next(f for f in rm0["flights"] if f["code"] == f0["code"])

    assert (moved_f0["rw_end"] - moved_f0["rw_start"]) == max(4, orig_rw_dur)



    # Sürükle-bırak çakışma yarat -> sonra Yapışkan Min-Heap ile Planı Çöz (domino etkisi olmadan optimal)

    g1 = st_data["assignments"][f1["code"]]

    rm = client.post(

        "/api/ops/manual-move",

        json={

            "code": f0["code"],

            "new_arr": f1["arr"],

            "target_gate": g1,

            "auto_resolve": False,

        },

    ).json()

    assert rm["metrics"]["conflict_count"] >= 1

    rs = client.post("/api/ops/resolve-conflicts", json={"strategy": "min_heap"}).json()

    assert rs["metrics"]["conflict_count"] == 0

    assert rs["summary"]["strategy"] == "min_heap"

    assert rs["metrics"]["used_gates"] == rs["metrics"]["depth"]

    assert 1 <= rs["summary"]["gate_changes"] <= 15, rs["summary"]["gate_changes"]

    assert len(rs["ghost_diffs"]) >= 1



    # Saatlik kapı bakımı (G2: 09:00-11:00 = 540..660)

    hm = client.post(

        "/api/ops/toggle-maintenance",

        json={"gate_idx": 1, "start_min": 540, "end_min": 660},

    ).json()

    assert hm["metrics"]["conflict_count"] == 0

    assert any(

        w["gate"] == 1 and w["start"] == 540 and w["end"] == 660

        for w in hm["maintenance_windows"]

    )

    for f in hm["flights"]:

        if hm["assignments"][f["code"]] == 1:

            assert f["gate_free"] <= 540 or f["arr"] >= 660



    # Tüm gün kapı bakıma kapatma (G1 = indeks 0)

    mt = client.post("/api/ops/toggle-maintenance", json={"gate_idx": 0}).json()

    assert 0 in mt["closed_gates"]

    assert all(g != 0 for g in mt["assignments"].values())



    # Arama, Kararlılık ve X-Ray

    sr = client.get(f"/api/flights/search?code={f0['code']}").json()

    assert sr["found"] is True and len(sr["traces"]["binary"]) >= 1 and len(sr["traces"]["jump"]) >= 1



    stb = client.get("/api/flights/stability").json()

    assert any(a["algorithm"] == "Merge Sort" and a["stable"] for a in stb["algorithms"])



    xh = client.get("/api/xray/heap?limit=8").json()

    assert xh["total_frames"] > 0



    xd = client.get("/api/xray/dp?mode=trap").json()

    assert xd["optimal_value"] == xd["memo_value"] and len(xd["traceback_edges"]) > 0





def test_minimal_disruption_track_and_report():

    """Müdahale sonrası minimum bozulma, tekilleştirilmiş yolcu takip kaydı ve özet rapor."""

    for prof in ("sakin", "yogun", "rotarli"):

        st = client.post("/api/session/init", json={"profile": prof}).json()

        assert st["metrics"]["conflict_count"] == 0



    st = client.post("/api/session/init", json={"profile": "yogun", "contact_gates": 6}).json()

    w = st["peak"]["minute"] // 30 * 30

    st = client.post("/api/ops/crosswind", json={"start_min": w, "duration_min": 30}).json()

    assert st["metrics"]["conflict_count"] == 0

    assert st["summary"]["gate_changes"] <= max(10, 2 * st["summary"]["time_shifts"])



    # Yan rüzgârda kayan bir uçuş için track_flight duplike madde üretmemeli

    if st["shifted_times"]:

        shifted_code = st["shifted_times"][0]["code"]

        tr = client.get(f"/api/flights/track?code={shifted_code}").json()

        assert len(tr["changes"]) == 1, tr["changes"]



    # Açık parktaki bir uçuşun kapı adı 'R...' ile başlamalı

    remote_f = next(

        (f for f in st["flights"] if st["assignments"][f["code"]] >= 6),

        None,

    )

    if remote_f is not None:

        tr_r = client.get(f"/api/flights/track?code={remote_f['code']}").json()

        assert tr_r["current_gate"].startswith("R"), tr_r["current_gate"]



    # Özet rapor endpoint'i

    rep = client.get("/api/session/report")

    assert rep.status_code == 200 and "AOCC Gün Sonu Operasyon" in rep.text





def test_network_endpoints():

    """Dijkstra / Floyd-Warshall / Kruskal / Prim / Huffman ve çoklu bakım MST tutarlılığı."""

    client.post("/api/session/init", json={"profile": "yogun", "contact_gates": 8})

    m = client.get("/api/network/map").json()

    r = client.post(

        "/api/network/route",

        json={"from_id": m["exit_ids"][0], "to_id": m["gate_ids"][-1]},

    ).json()

    assert r["all_agree"] is True and r["path"][0] == m["exit_ids"][0] and r["path"][-1] == m["gate_ids"][-1]



    mst = client.get("/api/network/mst").json()

    assert mst["same_total"] is True and mst["saving_pct"] > 0



    h = client.post("/api/network/huffman", json={"source": "flights"}).json()

    assert h["decoded_ok"] is True and h["huffman_bits"] < h["ascii_bits"]

    h2 = client.post("/api/network/huffman", json={"source": "custom", "text": "aaabbc"}).json()

    assert h2["decoded_ok"] is True

    bad = client.post("/api/network/huffman", json={"source": "custom", "text": "  "})

    assert bad.status_code == 400



    # 6 kapıyı birden bakıma al -> bakımdaki kapıya rota 400, MST'de Kruskal == Prim korunmalı!

    for g_idx in range(6):

        client.post("/api/ops/toggle-maintenance", json={"gate_idx": g_idx})

    m2 = client.get("/api/network/map").json()

    resp = client.post(

        "/api/network/route",

        json={"from_id": m2["exit_ids"][0], "to_id": m2["gate_ids"][2]},

    )

    assert resp.status_code == 400

    mst2 = client.get("/api/network/mst").json()

    assert mst2["same_total"] is True





def test_benchmark_endpoints():

    """Benchmark API uç noktalarının geçerli JSON döndürdüğünü hızlı boyutlarla doğrular."""

    bg = client.post("/api/bench/gate", json={"sizes": [100, 300], "dist": "hub"})

    assert bg.status_code == 200 and bg.json()["speedup_summary"] is not None



    br = client.post("/api/bench/runway", json={"sizes": [100, 250]})

    assert br.status_code == 200 and len(br.json()["doubling_dp"]) == 2



    bs = client.post(

        "/api/bench/sort",

        json={

            "sizes": [100, 300],

            "dist": "normal",

            "key_label": "Gecikme (delay)",

            "doubling_algorithm": "Merge Sort",

        },

    )

    assert bs.status_code == 200 and len(bs.json()["rows"]) == 8



    bsr = client.post("/api/bench/search", json={"sizes": [100, 500], "trials": 20})

    assert bsr.status_code == 200 and bsr.json()["break_even"]["n"] == 500



    bgr = client.post(

        "/api/bench/graph",

        json={"sizes": [50, 100], "floyd_sizes": [20], "huffman_sizes": [100]},

    )

    assert bgr.status_code == 200 and bgr.json()["floyd"][0]["Eşit"] is True





if __name__ == "__main__":

    test_init_and_wide_body_rules()

    print("OK   test_init_and_wide_body_rules")

    test_four_interventions_and_undo_redo()

    print("OK   test_four_interventions_and_undo_redo")

    test_drag_drop_hourly_maintenance_xray_and_search()

    print("OK   test_drag_drop_hourly_maintenance_xray_and_search")

    test_minimal_disruption_track_and_report()

    print("OK   test_minimal_disruption_track_and_report")

    test_network_endpoints()

    print("OK   test_network_endpoints")

    test_benchmark_endpoints()

    print("OK   test_benchmark_endpoints")

    print("\nBackend API testlerinin tamamı (6 grup) başarıyla geçti.")
