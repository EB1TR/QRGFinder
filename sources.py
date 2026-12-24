#!/usr/bin/env python3

# Instaladas -----------------------------------------------------------------------------------------------------------
#
import os
import re
from pathlib import Path
from datetime import datetime, timezone
from typing import Dict, List, Optional
#
# ----------------------------------------------------------------------------------------------------------------------


# Instaladas -----------------------------------------------------------------------------------------------------------
#
import requests
from dbfread import DBF
#
# ----------------------------------------------------------------------------------------------------------------------


# Instaladas -----------------------------------------------------------------------------------------------------------
#
BASE = Path(__file__).resolve().parent / "data"
EIBI_README_URL = "http://www.eibispace.de/dx/README.TXT"
ILG_URL = "https://www.ilgradio.com/ilgradio/data/ilgaadbf.zip"


def split_utc(utc: str):
    """Separa 'HHMM-HHMM' en ('HHMM', 'HHMM')."""
    utc = (utc or "").strip()
    if "-" in utc:
        a, b = utc.split("-", 1)
        return a.strip(), b.strip()
    return utc, ""

DAY_MAP = {
    "Su": 1,
    "Mo": 2,
    "Tu": 3,
    "We": 4,
    "Th": 5,
    "Fr": 6,
    "Sa": 7,
}
#
# ----------------------------------------------------------------------------------------------------------------------

# AOKI -----------------------------------------------------------------------------------------------------------------
#
def normalize_days_digit_string(days: str) -> str:
    """
    Normaliza DAYS a formato de 7 caracteres (solo dígitos/puntos).
    1 = domingo, 7 = sábado.

    Ejemplos:
      "1234567" → "1234567"
      "7"       → "......7"
    """
    days = (days or "").strip()
    if len(days) == 7 and all(c in "1234567." for c in days):
        return days

    result = ["." for _ in range(7)]
    for c in days:
        if c.isdigit():
            d = int(c)
            if 1 <= d <= 7:
                result[d - 1] = c
    return "".join(result)


def split_latlon_aoki(latlon: str):
    """
    AOKI: Convierte '440934N0865357E' → ('44.0934N', '086.5357E')

    - LAT  = 2 dígitos + "." + mmss + N/S
    - LONG = 3 dígitos + "." + mmss + E/W

    Si no se ajusta al formato esperado, devuelve ('','').
    """
    latlon = (latlon or "").strip()
    if not latlon:
        return "", ""

    # Buscar N/S que marcan el final de la latitud
    idx = None
    for i, c in enumerate(latlon):
        if c in ("N", "S"):
            idx = i
            break
    if idx is None:
        return "", ""

    raw_lat = latlon[:idx + 1]    # ej. 440934N
    raw_lon = latlon[idx + 1:]    # ej. 0865357E

    # LAT
    quad_lat = raw_lat[-1]
    body_lat = raw_lat[:-1]       # ddmmss
    lat = raw_lat
    if len(body_lat) == 6:
        lat = body_lat[:2] + "." + body_lat[2:] + quad_lat

    # LONG
    quad_lon = raw_lon[-1]
    body_lon = raw_lon[:-1]       # dddmmss
    lon = raw_lon
    if len(body_lon) == 7:
        lon = body_lon[:3] + "." + body_lon[3:] + quad_lon

    return lat, lon


def parse_aoki_line(ln: str, run_tag: str) -> Optional[Dict[str, object]]:
    """Parsea una línea AOKI de ancho fijo y devuelve un dict normalizado.

    Devuelve `None` para líneas vacías o inválidas.
    """
    if not ln or not ln.strip():
        return None

    fre_str = ln[0:5].strip()
    try:
        freq = float(fre_str)
    except Exception:
        return None

    # Algunas filas pierden columnas al sustituir caracteres acentuados.
    clock = re.search(r"\d{4}-\d{4}", ln)
    if not clock:
        return None
    station = ln[6:clock.start()].strip()
    ln = " " * 38 + ln[clock.start():]
    utc = ln[38:47].strip()
    days = ln[48:55].strip()
    lang = ln[56:75].strip()
    power = ln[76:80].strip()
    azi = ln[81:84].strip()
    location = ln[85:108].rstrip()
    adm = ln[109:112].strip()
    latlon = ln[113:128].strip()
    remarks = ln[129:].rstrip()

    hstart, hstop = split_utc(utc)
    days_norm = normalize_days_digit_string(days)
    lat, lon = split_latlon_aoki(latlon)

    return {
        "freq": freq,
        "station": station,
        "start": hstart,
        "stop": hstop,
        "days": days_norm,
        "lang": lang,
        "power": power,
        "azi": azi,
        "location": location,
        "itu": adm,
        "lat": lat,
        "lon": lon,
        "target": "",
        "remarks": remarks,
        "source": f"aoki{run_tag}",
    }


def process_aoki(run_tag: str, code: str, check) -> List[Dict[str, object]]:
    """Descarga AOKI, parsea y devuelve registros normalizados.

    Separé la lógica en helpers para facilitar pruebas y lectura.
    """
    print("\n=== AOKI ===")
    url = f"https://www1.m2.mediacat.ne.jp/binews/us/xz/xz{code}.zip"
    (body,) = check.files(url, members=(f"xz{code}.txt",))
    text = body.decode("latin1")
    if not text.upper().startswith(code.upper()):
        raise ValueError("Temporada AOKI incorrecta")
    rows: List[Dict[str, object]] = []
    for ln in text.splitlines():
        rec = parse_aoki_line(ln, run_tag)
        if rec:
            rows.append(rec)
    print(f"[AOKI] Registros procesados: {len(rows)}")
    return rows
#
# ----------------------------------------------------------------------------------------------------------------------


# EIBI -----------------------------------------------------------------------------------------------------------------
#
def normalize_eibi_days(days):
    days = days.strip()
    if not days:
        return "1234567"
    if re.fullmatch("[1-7]+", days):
        return normalize_days_digit_string("".join(str(int(c) % 7 + 1) for c in days))
    active = set()
    for part in days.split(","):
        if re.fullmatch(r"[A-Z][a-z]-[A-Z][a-z]", part):
            start, end = DAY_MAP.get(part[:2]), DAY_MAP.get(part[-2:])
            if not start or not end:
                return None
            active.update((start - 1 + i) % 7 + 1 for i in range((end-start) % 7 + 1))
        elif re.fullmatch(r"(?:Mo|Tu|We|Th|Fr|Sa|Su)+", part):
            active.update(DAY_MAP[part[i:i+2]] for i in range(0,len(part),2))
        else:
            return None
    return normalize_days_digit_string("".join(map(str, active)))


# Regex que soporta:
#  - sin segundos: 08N23-77E45
#  - con segundos y comillas: 68N19'33"-133W35'53"
#  - también 54N28-26E47, 64N24-41E32, etc.
COORD_RE = re.compile(r"(\d{2})([NS])(\d{2})(?:['′](\d{2})[\"”]?)?-(\d{2,3})([EW])(\d{2})(?:['′](\d{2})[\"”]?)?")


def extract_latlon_from_remarks(remarks: str):
    """
    Intenta extraer LAT/LON del final de remarks.

    Ejemplos soportados:
      '... 08N23-77E45'                     → '08.23N', '077.45E'
      '... 54N28-26E47'                     → '54.28N', '026.47E'
      '... 64N24-41E32'                     → '64.24N', '041.32E'
      '... 68N19'33\"-133W35'53\"'          → '68.1933N', '133.3553W'

    Formato salida:
      lat = dd.mm[ss]N/S
      lon = ddd.mm[ss]E/W   (longitud siempre con 3 dígitos de grados)
    """
    remarks = (remarks or "").strip()
    if not remarks:
        return "", ""

    m = COORD_RE.search(remarks)
    if not m:
        return "", ""

    (
        lat_deg, lat_quad, lat_min, lat_sec,
        lon_deg, lon_quad, lon_min, lon_sec,
    ) = m.groups()

    lat_sec = lat_sec or ""
    lon_sec = lon_sec or ""

    # dd.mm[ss]N
    lat_body = f"{lat_deg}.{lat_min}{lat_sec}"
    lat = lat_body + lat_quad

    # ddd.mm[ss]E/W  (rellenamos grados de longitud a 3 dígitos)
    lon_body = f"{lon_deg.zfill(3)}.{lon_min}{lon_sec}"
    lon = lon_body + lon_quad

    return lat, lon


def load_eibi_site_map(data):
    """
    Lee el README de EIBI y construye un mapa:
        site_map[ITU][codigo] = descripcion

    Donde:
      - ITU es el código de país (p.ej. 'ALG', 'D')
      - codigo es lo que venía en 'Remarks' del CSV (p.ej. 'fk', 'al')
      - descripcion es el texto largo del README con coordenadas, etc.
    """
    text = data.decode("latin-1", errors="replace")
    from vocabulary import read_eibi
    read_eibi(text)
    lines = text.splitlines()

    site_map = {}
    current_itu = None

    # Patrón para encabezado de bloque: p.ej. "ALG: ..." o "D: ..."
    header_re = re.compile(r"^([A-Z]{1,3}):\s*(.*)$")
    # Patrón para líneas de código de sitio: p.ej. "fk-F'Kirina..." o "al-Albersloh..."
    site_re = re.compile(r"^([A-Za-z0-9]{1,3})-(.+)$")

    for raw_line in lines:
        stripped = raw_line.strip()
        if not stripped:
            continue

        # 1) ¿Nuevo bloque de país?
        m_header = header_re.match(stripped)
        if m_header:
            current_itu = m_header.group(1)
            rest = m_header.group(2).strip()

            # Puede que el primer código de sitio vaya en la misma línea
            # p.ej. "ALG: ad-Adrar 27N52-00W17" o "D:   al-Albersloh ..."
            m_site = site_re.match(rest)
            if m_site:
                code = m_site.group(1).strip()
                desc = m_site.group(2).strip()
                if code:
                    site_map.setdefault(current_itu, {})[code] = desc
            continue

        # 2) Líneas siguientes dentro del mismo país: "fk-F'Kirina ..."
        if current_itu:
            m_site = site_re.match(stripped)
            if m_site:
                code = m_site.group(1).strip()
                desc = m_site.group(2).strip()
                if code:
                    site_map.setdefault(current_itu, {})[code] = desc

    print(f"[EIBI] Mapa de sitios cargado ({len(site_map)} países).")
    return site_map


def process_eibi(run_tag: str, code: str, check):
    """
    Descarga EIBI, normaliza campos principales, expande Remarks,
    extrae lat/lon cuando sea posible y devuelve lista de registros
    con claves en minúsculas.
    """
    print("\n=== EIBI ===")
    csv_bytes, readme = check.files(f"http://www.eibispace.de/dx/sked-{code}.csv", EIBI_README_URL)
    site_map = load_eibi_site_map(readme)

    lines = csv_bytes.decode("latin-1", errors="replace").splitlines()
    if not lines:
        raise RuntimeError("CSV EIBI vacío")

    # Cabecera:
    # kHz;Time(UTC);Days;ITU;Station;Lng;Target;Remarks;P;Start;Stop;
    header_raw = lines[0].split(";")
    fieldnames = [h.split(":", 1)[0] for h in header_raw if h]

    records = []

    for ln in lines[1:]:
        if not ln.strip():
            continue

        parts = ln.split(";")
        if len(parts) < len(fieldnames):
            parts += [""] * (len(fieldnames) - len(parts))

        row = dict(zip(fieldnames, parts))

        khz   = row.get("kHz", "").strip()
        timeu = row.get("Time(UTC)", "").strip()
        days  = row.get("Days", "").strip()
        itu   = row.get("ITU", "").strip()
        station = row.get("Station", "").strip()
        lng     = row.get("Lng", "").strip()
        target  = row.get("Target", "").strip()
        remarks_raw = row.get("Remarks", "").strip()
        pval    = row.get("P", "").strip()
        if pval in ("8", "98"):
            continue

        # freq
        try:
            freq = float(khz) if khz else None
        except Exception:
            freq = None

        # days normalizado
        days_norm = normalize_eibi_days(days)

        # time → hstart/hstop
        hstart, hstop = split_utc(timeu)

        host = itu
        site = remarks_raw
        if site.startswith("/"):
            host, _, site = site[1:].partition("-")
        remarks = site_map.get(host, {}).get(site, site)
        lat, lon = extract_latlon_from_remarks(remarks)
        if len(COORD_RE.findall(remarks)) > 1:
            lat = lon = ""
        remarks = COORD_RE.sub("", remarks).strip()
        rec = {
            "source":  f"eibi{run_tag}",
            "freq":    freq,
            "station": station,
            "start":  hstart,
            "stop":   hstop,
            "days":    days_norm,
            "lang":    lng,
            "power":   0,
            "azi":     "",
            "location": remarks,
            "itu":     host,
            "home": itu,
            "day_rule": days if days_norm is None else None,
            "from_ddmm": row.get("Start") if pval in ("6","96") else None,
            "to_ddmm": row.get("Stop") if pval in ("6","96") else None,
            "lat":     lat,
            "lon":     lon,
            "remarks": "",
            "target": target
        }

        records.append(rec)

    print(f"[EIBI] Registros leídos: {len(records)}")
    return records
#
# ----------------------------------------------------------------------------------------------------------------------


# ILG ------------------------------------------------------------------------------------------------------------------
#
def normalize_ilg_lat(lat: str) -> str:
    """
    ILG: ej. '4143N' → '41.43N'
    Si ya tiene '.', se deja tal cual.
    """
    lat = (lat or "").strip()
    if not lat or "." in lat:
        return lat
    if lat[-1] not in "NS":
        return lat
    body = lat[:-1]
    quad = lat[-1]
    if len(body) == 4:  # ddmm
        return body[:2] + "." + body[2:] + quad
    return lat


def normalize_ilg_long(lon: str) -> str:
    """
    ILG: ej. '04445E' → '044.45E'
    Si ya tiene '.', se deja tal cual.
    """
    lon = (lon or "").strip()
    if not lon or "." in lon:
        return lon
    if lon[-1] not in "EW":
        return lon
    body = lon[:-1]
    quad = lon[-1]
    if len(body) == 5:
        return body[:3] + "." + body[3:] + quad


def parse_ilg_dbf(dbf_path: Path, run_tag: str) -> List[Dict[str, object]]:
    """Parsea el DBF de ILG y devuelve lista de registros normalizados."""
    table = DBF(str(dbf_path), load=True, encoding="latin-1")
    out_records: List[Dict[str, object]] = []
    for rec in table:
        if str(rec.get("STATION") or "").startswith("##"):
            continue

        fake_station = "##############################" in (rec.get("STATION") or "")
        fake_lang = "####################" in (rec.get("LANGUAGE") or "")
        fake_location = "##########################" in (rec.get("LOCATION") or "")

        if not (fake_station or fake_lang or fake_location):
            freq = rec.get("FREQ", rec.get("CFFREQ"))
            station = rec.get("STATION")
            days = normalize_days_digit_string(str(rec.get("DAYS", "")))
            language = rec.get("LANGUAGE")
            target = rec.get("TARGET")
            location = rec.get("LOCATION")
            power = rec.get("POWER")
            azi = rec.get("AZI")
            # remarks pueden venir en varias columnas
            remarks_parts = []
            r1 = rec.get("REMARKS")
            r2 = rec.get("NOTES")
            if r1:
                remarks_parts.append(str(r1).strip())
            if r2:
                remarks_parts.append(str(r2).strip())
            remarks = " | ".join(p for p in remarks_parts if p)
            itu = rec.get("ADM")
            start = str(rec.get("START", "")).strip()
            stop = str(rec.get("STOP", "")).strip()
            lat_raw = rec.get("LATI") or rec.get("LAT") or ""
            long_raw = rec.get("LONGI") or rec.get("LONG") or ""
            lat = normalize_ilg_lat(str(lat_raw))
            long_ = normalize_ilg_long(str(long_raw))
            pos = re.fullmatch(r"(\d{3}) (\d{2}) (\d{2})([EW]),(\d{2}) (\d{2}) (\d{2})([NS])", rec.get("POSITION") or "")
            if pos:
                long_ = pos.expand(r"\1.\2\3\4")
                lat = pos.expand(r"\5.\6\7\8")
            record = {
                "ciraf": rec.get("CIRAFZONES"),
                "freq": freq,
                "station": station,
                "days": days,
                "lang": language,
                "target": target,
                "location": location,
                "power": str(power).strip() if power is not None else "",
                "azi": str(azi).strip() if azi is not None else "",
                "remarks": remarks,
                "itu": itu,
                "start": start,
                "stop": stop,
                "lat": lat,
                "lon": long_,
                "source": f"ilg{run_tag}",
            }
            out_records.append(record)
    return out_records


def process_ilg(auth, check):
    """Descarga la base y obtiene la fecha de edición del propio DBF."""
    from tempfile import TemporaryDirectory
    try:
        (content,) = check.files(ILG_URL, members=("*.dbf",), auth=auth)
    except requests.HTTPError as error:
        if error.response.status_code == 401:
            raise RuntimeError("ILG rechazó el usuario o contraseña de descarga (HTTP 401)") from None
        raise
    with TemporaryDirectory() as folder:
        path = Path(folder) / "ilgadata.dbf"
        path.write_bytes(content)
        edition = DBF(str(path), encoding="latin-1").date
        return parse_ilg_dbf(path, edition.strftime("%Y%m%d")), edition

#
# ----------------------------------------------------------------------------------------------------------------------


# HFCC ---------------------------------------------------------------------------------------------------------------
#
def coord_to_decimal_str(coord: str) -> str:
    """
    Convierte '43N17' -> '43.28N', '077E00' -> '77.00E', '003W57' -> '3.95W'
    """
    coord = coord.strip()
    m = re.match(r"^(\d{2,3})([NSWE])(\d{2})$", coord)
    if not m:
        return coord  # por si viene algo raro

    deg = int(m.group(1))
    hemi = m.group(2)
    minutes = int(m.group(3))

    dec = deg + minutes / 60.0  # grados decimales
    return f"{dec:.6f}{hemi}"


def process_hfcc(run_tag: str, code: str, check) -> List[Dict[str, object]]:
    """
    Descarga HFCC, parsea y devuelve registros normalizados.
    """
    print("\n=== HFCC ===")
    url = f"https://new.hfcc.org/data/{code}/{code}allx2.zip"
    files = check.files(url, members=(f"{code.upper()}all00.TXT", "site.txt", "broadcas.txt"))
    data_text, site_text, broadcast_text = (item.decode("latin1") for item in files)

    sites = {}

    for line in site_text.splitlines():
        line = line.rstrip("\n")
        if not line.strip():
            continue

        parts = line.split()
        if len(parts) < 4:
            continue

        code = parts[0]  # A-A, PVL, ISS, WCR, etc.
        loc = parts[1]
        itu = parts[-3]  # KAZ, USA, VUT, F, ...
        lat = parts[-2]  # 43N17, 17S44, ...
        lon = parts[-1]  # 077E00, 168E33, ...

        name = " ".join(parts[1:-3])  # Nombre del sitio

        sites[code] = {
            "name": name,
            "loc": loc,
            "itu": itu,
            "lat": lat,
            "lon": lon,
        }

    broadcasters = {}

    for line in broadcast_text.splitlines():
        line = line.rstrip("\n")
        if not line.strip() or line.lstrip().startswith(";"):
            continue

        # Código (ABC, BBC, RRI, etc.) + resto de la línea como nombre
        parts = line.split(maxsplit=1)
        if len(parts) != 2:
            continue

        code, name = parts
        broadcasters[code] = name.strip()


    field_ranges = [
        ("freq", 0, 5),  # FREQ
        ("strt", 5, 10),  # STRT
        ("stop", 10, 15),  # STOP
        ("ciraf", 15, 46),  # CIRAF
        ("loc", 46, 50),  # LOC
        ("powr", 50, 55),  # POWR
        ("azim", 55, 63),  # AZIMUTH
        ("slw", 63, 67),  # SLW
        ("ant", 67, 71),  # ANT
        ("days", 71, 79),  # DAYS
        ("fdate", 79, 86),  # FDATE
        ("tdate", 86, 93),  # TDATE (7 chars, incluye espacio + 6 dígitos)
        ("mod", 93, 95),  # MOD
        ("afrq", 95, 101),  # AFRQ
        ("lang", 101, 112),  # LANGUAGE
        ("adm", 112, 116),  # ADM
        ("brc", 116, 120),  # BRC
        ("fmo", 120, 124),  # FMO
        ("req", 124, 129),  # REQ#
        ("old", 129, 133),  # OLD
        ("alt1", 133, 138),  # ALT1
        ("alt2", 138, 144),  # ALT2
        ("alt3", 144, 150),  # ALT3
        ("notes", 150, 160),  # NOTES (algo más ancho por si acaso)
    ]

    registros = []

    for linea in data_text.splitlines():
        # Saltamos comentarios y líneas vacías
        if not linea.strip() or linea.lstrip().startswith(";"):
            continue

        # Aseguramos longitud mínima para evitar IndexError
        padded = linea.ljust(160)

        row = {}
        for name, start, end in field_ranges:
            raw = padded[start:end]
            row[name] = raw.strip()  # quitamos espacios a la derecha

        loc = row['loc']

        brc_code = (row.get("brc") or "")

        if brc_code:
            full_name = broadcasters.get(brc_code)
            if full_name:
                # Si quieres sustituir el código por el nombre completo:
                row["brc"] = full_name


        # Mapeo básico de columnas HFCC
        registro = {
            "source":   f"hfcc{run_tag}",
            "freq":     float(row['freq']), # kHz
            "start":    row['strt'],        # HHMM
            "stop":     row['stop'],        # HHMM
            "ciraf": row["ciraf"],
            "valid_from": row["fdate"],
            "valid_to": row["tdate"],       # zonas CIRAF, e.g. "4,9,27,37-39"
            "power":    row['powr'],        # kW
            "azi":      row['azim'],        # azimut
            "days":     row['days'],        # 1234567
            "lang":     row['lang'],        # idioma (Eng, Spa, etc.)
            "station":  row['brc'],         # emisor (WCR, RRI...)
            "remarks":  row['notes']
        }

        site_info = sites.get(loc)

        if site_info:
            registro["itu"] = site_info["itu"]
            registro["location"] = site_info["name"]
            registro["lat"] = coord_to_decimal_str(site_info["lat"])
            registro["lon"] = coord_to_decimal_str(site_info["lon"])
        else:
            registro["itu"] = ""
            registro["location"] = ""
            registro["lat"] = ""
            registro["lon"] = ""

        registros.append(registro)

    return registros
#
# ----------------------------------------------------------------------------------------------------------------------
