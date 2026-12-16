"""Tohumlu gerçekçi uçuş verisi, hazır gün profilleri ve CSV içe/dışa aktarıcı."""

import math
import random

import pandas as pd

HUB_CODE = "IST"

AIRLINES = ["TK", "PC", "XQ", "LH", "BA", "AF", "QR", "EK"]

# Havayoluna özel gerçekçi destinasyon havuzları
AIRLINE_DESTINATIONS = {
    "TK": ["ESB", "AYT", "ADB", "LHR", "FRA", "AMS", "DXB", "CDG"],
    "PC": ["ESB", "AYT", "ADB", "TZX", "GZT", "FRA", "AMS", "LHR"],
    "XQ": ["AYT", "ADB", "GZT", "FRA", "AMS", "TZX"],
    "LH": ["FRA", "MUC", "BER"],
    "BA": ["LHR", "LGW"],
    "AF": ["CDG", "ORY"],
    "QR": ["DOH"],
    "EK": ["DXB"],
}

# Havayoluna özel gerçekçi uçuş numarası başlangıç ofsetleri
AIRLINE_BASE_NUMBERS = {
    "TK": 2100,
    "PC": 2600,
    "XQ": 1700,
    "LH": 1300,
    "BA": 1670,
    "AF": 1590,
    "QR": 1240,
    "EK": 1120,
}

# Uçak tipi: (örnek turnaround süresi [dk], wake kategorisi, sabit pist slot süresi [dk])
AIRCRAFT_PROFILES = {
    "E190": (35, "M", 4),
    "A320": (45, "M", 4),
    "B738": (50, "M", 4),
    "A330": (85, "H", 5),
    "B77W": (100, "H", 5),
}

AIRCRAFT_CAPACITIES = {
    "E190": 100,
    "A320": 180,
    "B738": 189,
    "A330": 290,
    "B77W": 349,
}

# Hub Wave (yoğun aktarma dalgası) merkez dakikaları
HUB_PEAKS = [360, 600, 840, 1080, 1260]

# Hazır gün profilleri (tekrarlanabilir tohumlu gerçekçi profiller)
DAY_PROFILES = {
    "sakin": {
        "n": 60,
        "dist": "normal",
        "seed": 11,
        "extra_delay": 0,
        "label": "Sakin gün (60 uçuş)",
    },
    "yogun": {
        "n": 100,
        "dist": "hub",
        "seed": 42,
        "extra_delay": 0,
        "label": "Yoğun yaz günü (100 uçuş)",
    },
    "rotarli": {
        "n": 110,
        "dist": "hub",
        "seed": 7,
        "extra_delay": 60,
        "label": "Rötarlı gün (110 uçuş)",
    },
}


def format_minutes(total_minutes):
    """Dakika değerini okunaklı saat biçimine (HH:MM veya G2 HH:MM) çevirir."""
    total_minutes = int(total_minutes)
    day = total_minutes // 1440
    rem = total_minutes % 1440
    hour = rem // 60
    minute = rem % 60
    if day == 0:
        return f"{hour:02d}:{minute:02d}"
    return f"G{day + 1} {hour:02d}:{minute:02d}"


def parse_time_to_minutes(value):
    """'08:30', 'G2 08:30' veya tam sayı dakika değerini dakikaya çevirir."""
    if isinstance(value, (int, float)) and not pd.isna(value):
        return max(0, int(round(value)))
    text = str(value).strip().upper()
    day_offset = 0
    if text.startswith("G") and " " in text:
        day_part, text = text.split(" ", 1)
        day_offset = (int(day_part[1:]) - 1) * 1440
    if ":" in text:
        hh, mm = text.split(":", 1)
        return max(0, day_offset + int(hh) * 60 + int(mm))
    return max(0, int(float(text)))


def generate(n, dist="normal", seed=42, buf=15, days=None, sort_field="arr"):
    """Belirtilen dağılımda N adet gerçekçi ve tutarlı uçuş kaydı üretir.

    Parametreler:
        n: Uçuş sayısı.
        dist: 'normal', 'hub', 'sorted', 'reverse', 'repeated'.
        seed: Tekrarlanabilirlik tohumu.
        buf: Kapı hazırlık tampon süresi (dk).
        days: Zaman ufku (gün). None ise ölçeğe göre otomatik belirlenir.
        sort_field: 'sorted' veya 'reverse' dağılımında sıralanacak alan.
    """
    rnd = random.Random(seed)
    day_count = days if days is not None else max(1, math.ceil(n / 250))
    horizon = day_count * 1440
    aircraft_names = list(AIRCRAFT_PROFILES.keys())

    # Gerçekçi 4 haneli kod üretimi; yüksek N değerlerinde benzersizliği garanti eder
    next_num = dict(AIRLINE_BASE_NUMBERS)
    small_scale = n <= 2000

    flights = []
    for i in range(n):
        if dist == "hub":
            peak = rnd.choice(HUB_PEAKS) + 1440 * rnd.randrange(day_count)
            arr = int(min(horizon - 120, max(15, rnd.gauss(peak, 30))))
        else:
            arr = (
                rnd.randrange(15, max(16, horizon - 120))
                if horizon > 200
                else rnd.randrange(horizon)
            )

        airline = AIRLINES[i % 3] if dist == "repeated" else rnd.choice(AIRLINES)
        step = rnd.randint(1, 3) if small_scale else 1
        flight_no = next_num[airline]
        next_num[airline] = flight_no + step
        code = f"{airline}{flight_no}"

        ac_type = rnd.choice(aircraft_names)
        turnaround, wake, rw_duration = AIRCRAFT_PROFILES[ac_type]
        capacity = AIRCRAFT_CAPACITIES[ac_type]
        pax = int(capacity * rnd.uniform(0.68, 0.98))
        op_type = "INIS" if i % 2 == 0 else "KALKIS"

        partner_city = rnd.choice(AIRLINE_DESTINATIONS[airline])
        if op_type == "INIS":
            origin, destination = partner_city, HUB_CODE
        else:
            origin, destination = HUB_CODE, partner_city

        if dist == "repeated":
            delay = rnd.choice([0, 15, 30, 60])
            prio = rnd.choice([10, 30, 50, 90])
        else:
            # Gerçekçi gecikme: uçuşların çoğu zamanında, bir kısmı 15–300 dk rötarlı
            delay = rnd.randint(0, 14) if rnd.random() < 0.65 else rnd.randint(15, 300)
            prio = rnd.randint(10, 100)

        gate_out = arr + turnaround
        gate_free = gate_out + buf

        if op_type == "INIS":
            rw_start = max(0, arr - 6)
        else:
            rw_start = gate_out + 4
        rw_end = rw_start + rw_duration

        base_status = "Gecikmeli" if delay >= 15 else "Zamanında"

        flights.append(
            {
                "code": code,
                "airline": airline,
                "origin": origin,
                "destination": destination,
                "route": f"{origin} → {destination}",
                "ac": ac_type,
                "wake": wake,
                "capacity": capacity,
                "pax": pax,
                "op_type": op_type,
                "arr": arr,
                "turn": turnaround,
                "buf": buf,
                "gate_out": gate_out,
                "gate_free": gate_free,
                "rw_start": rw_start,
                "rw_end": rw_end,
                "delay": delay,
                "prio": prio,
                "urgent": False,
                "status": base_status,
            }
        )

    # Not: Bu sıralama yalnızca sentetik test verisi üretiminin parçasıdır.
    if dist in ("sorted", "reverse"):
        is_reverse = dist == "reverse"
        flights.sort(key=lambda f: f[sort_field], reverse=is_reverse)

    return flights


def generate_profile(profile_name, buf=15):
    """Hazır gün profillerinden ('sakin', 'yogun', 'rotarli') tutarlı uçuş listesi üretir."""
    if profile_name not in DAY_PROFILES:
        raise ValueError(f"Geçersiz gün profili: {profile_name}")
    spec = DAY_PROFILES[profile_name]
    flights = generate(
        spec["n"],
        dist=spec["dist"],
        seed=spec["seed"],
        buf=buf,
        days=1,
    )
    extra_delay = spec["extra_delay"]
    if extra_delay:
        for f in flights:
            f["delay"] = min(300, f["delay"] + extra_delay)
            if f["delay"] >= 15:
                f["status"] = "Gecikmeli"
    return flights, spec


def flights_to_runway_slots(flights, limit=60, seed=42, add_urgent=False):
    """Aktif uçuş listesinden Modül 2 için sabit pist zaman slotları çıkarır."""
    subset = flights[: min(limit, len(flights))]
    slots = []
    for flight in subset:
        slots.append(
            {
                "code": flight["code"],
                "airline": flight["airline"],
                "route": flight.get("route", "IST → ESB"),
                "ac": flight.get("ac", "A320"),
                "op_type": flight.get("op_type", "KALKIS"),
                "start": flight["rw_start"],
                "end": flight["rw_end"],
                "prio": flight["prio"],
                "urgent": bool(flight.get("urgent", False)),
            }
        )

    if add_urgent and slots and not any(s["urgent"] for s in slots):
        rnd = random.Random(seed)
        chosen_idx = rnd.randrange(len(slots))
        slots[chosen_idx]["urgent"] = True
        slots[chosen_idx]["code"] = f"{slots[chosen_idx]['code']}-ACIL"

    return slots


def make_greedy_trap_slots(add_urgent=False):
    """Greedy'nin düşük puan aldığı, DP'nin >%50 fark attığı klasik senaryo."""
    slots = [
        {
            "code": "TK2001",
            "airline": "TK",
            "route": "IST → LHR",
            "ac": "B77W",
            "op_type": "KALKIS",
            "start": 480,
            "end": 580,
            "prio": 150,
            "urgent": False,
        }
    ]
    short_cities = ["ESB", "AYT", "ADB", "TZX", "GZT", "ESB", "AYT", "ADB", "TZX", "GZT"]
    for i in range(10):
        start_min = 480 + i * 10
        slots.append(
            {
                "code": f"PC{2610 + i}",
                "airline": "PC",
                "route": f"{short_cities[i]} → IST",
                "ac": "A320",
                "op_type": "INIS",
                "start": start_min,
                "end": start_min + 10,
                "prio": 4,
                "urgent": False,
            }
        )

    if add_urgent:
        slots.extend(
            [
                {
                    "code": "XQ1711",
                    "airline": "XQ",
                    "route": "AYT → IST",
                    "ac": "B738",
                    "op_type": "INIS",
                    "start": 580,
                    "end": 595,
                    "prio": 12,
                    "urgent": False,
                },
                {
                    "code": "LH1312",
                    "airline": "LH",
                    "route": "IST → FRA",
                    "ac": "A320",
                    "op_type": "KALKIS",
                    "start": 595,
                    "end": 610,
                    "prio": 12,
                    "urgent": False,
                },
                {
                    "code": "TK9999-ACIL",
                    "airline": "TK",
                    "route": "LHR → IST",
                    "ac": "A330",
                    "op_type": "INIS",
                    "start": 585,
                    "end": 600,
                    "prio": 25,
                    "urgent": True,
                },
            ]
        )

    return slots


def export_sample_csv(n=40, seed=42, buf=15):
    """Kullanıcıların indirip düzenleyebileceği örnek CSV şablonunu döndürür."""
    sample = generate(n, dist="hub", seed=seed, buf=buf, days=1)
    rows = []
    for f in sample:
        rows.append(
            {
                "code": f["code"],
                "origin": f["origin"],
                "destination": f["destination"],
                "ac": f["ac"],
                "op_type": f["op_type"],
                "arr": format_minutes(f["arr"]),
                "turn": f["turn"],
                "buf": f["buf"],
                "delay": f["delay"],
                "prio": f["prio"],
                "pax": f["pax"],
                "urgent": f["urgent"],
            }
        )
    return pd.DataFrame(rows).to_csv(index=False)


def parse_uploaded_csv(df, default_buf=15):
    """Dışarıdan yüklenen CSV DataFrame'ini sistemin uçuş sözlük formatına dönüştürür."""
    rename_map = {
        "uçuş kodu": "code",
        "ucus_kodu": "code",
        "flight_code": "code",
        "havayolu": "airline",
        "kalkış": "origin",
        "kalkis": "origin",
        "varış": "destination",
        "varis": "destination",
        "uçak": "ac",
        "ucak": "ac",
        "aircraft": "ac",
        "operasyon": "op_type",
        "parka giriş": "arr",
        "parka_giris": "arr",
        "arrival": "arr",
        "turnaround (dk)": "turn",
        "turnaround": "turn",
        "buffer (dk)": "buf",
        "buffer": "buf",
        "gecikme (dk)": "delay",
        "gecikme": "delay",
        "öncelik": "prio",
        "oncelik": "prio",
        "priority": "prio",
        "yolcu": "pax",
        "acil": "urgent",
    }

    normalized_cols = {}
    for col in df.columns:
        low = str(col).strip().lower()
        normalized_cols[col] = rename_map.get(low, low)
    work = df.rename(columns=normalized_cols).dropna(how="all")

    if "code" not in work.columns or "arr" not in work.columns:
        raise ValueError(
            "CSV dosyasında en azından 'code' (Uçuş Kodu) ve 'arr' (Parka Giriş) sütunları olmalıdır."
        )

    flights = []
    seen_codes = set()
    for idx, row in work.iterrows():
        if pd.isna(row["arr"]):
            continue
        raw_code = str(row["code"]).strip().upper()
        if not raw_code or raw_code == "NAN":
            raw_code = f"TK{3000 + idx}"
        code = raw_code
        suffix = 1
        while code in seen_codes:
            code = f"{raw_code}_{suffix}"
            suffix += 1
        seen_codes.add(code)

        airline = (
            str(row["airline"]).strip().upper()[:2]
            if "airline" in work.columns and not pd.isna(row["airline"])
            else code[:2]
        )
        ac_type = (
            str(row["ac"]).strip().upper()
            if "ac" in work.columns and not pd.isna(row["ac"])
            else "A320"
        )
        if ac_type not in AIRCRAFT_PROFILES:
            ac_type = "A320"

        default_turn, wake, rw_dur = AIRCRAFT_PROFILES[ac_type]
        capacity = AIRCRAFT_CAPACITIES[ac_type]

        op_raw = (
            str(row["op_type"]).strip().upper()
            if "op_type" in work.columns and not pd.isna(row["op_type"])
            else ("INIS" if idx % 2 == 0 else "KALKIS")
        )
        op_type = "INIS" if op_raw in ("INIS", "İNİŞ", "ARR", "ARRIVAL") else "KALKIS"

        origin = (
            str(row["origin"]).strip().upper()
            if "origin" in work.columns and not pd.isna(row["origin"])
            else ("ESB" if op_type == "INIS" else HUB_CODE)
        )
        destination = (
            str(row["destination"]).strip().upper()
            if "destination" in work.columns and not pd.isna(row["destination"])
            else (HUB_CODE if op_type == "INIS" else "LHR")
        )

        arr = parse_time_to_minutes(row["arr"])
        turn = (
            max(10, int(float(row["turn"])))
            if "turn" in work.columns and not pd.isna(row["turn"])
            else default_turn
        )
        buf = (
            max(0, int(float(row["buf"])))
            if "buf" in work.columns and not pd.isna(row["buf"])
            else int(default_buf)
        )
        delay = (
            max(0, int(float(row["delay"])))
            if "delay" in work.columns and not pd.isna(row["delay"])
            else 0
        )
        prio = (
            max(1, int(float(row["prio"])))
            if "prio" in work.columns and not pd.isna(row["prio"])
            else 50
        )
        pax = (
            max(1, min(capacity, int(float(row["pax"]))))
            if "pax" in work.columns and not pd.isna(row["pax"])
            else int(capacity * 0.85)
        )
        urgent = False
        if "urgent" in work.columns and not pd.isna(row["urgent"]):
            urgent = str(row["urgent"]).strip().lower() in ("true", "1", "evet", "yes")

        gate_out = arr + turn
        gate_free = gate_out + buf
        rw_start = max(0, arr - 6) if op_type == "INIS" else gate_out + 4
        rw_end = rw_start + rw_dur

        flights.append(
            {
                "code": code,
                "airline": airline,
                "origin": origin,
                "destination": destination,
                "route": f"{origin} → {destination}",
                "ac": ac_type,
                "wake": wake,
                "capacity": capacity,
                "pax": pax,
                "op_type": op_type,
                "arr": arr,
                "turn": turn,
                "buf": buf,
                "gate_out": gate_out,
                "gate_free": gate_free,
                "rw_start": rw_start,
                "rw_end": rw_end,
                "delay": delay,
                "prio": prio,
                "urgent": urgent,
                "status": "Acil" if urgent else ("Gecikmeli" if delay >= 15 else "Zamanında"),
            }
        )

    if not flights:
        raise ValueError("CSV dosyasında geçerli uçuş satırı bulunamadı.")
    return flights
