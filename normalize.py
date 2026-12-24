"""Entrada de los lectores o de SQLite. Salida común para la web."""
from vocabulary import destination, language
from datetime import datetime
import math
import re

FIELDS = "source freq station days lang power azi location itu lat lon remarks target start stop".split()


def number(value):
    try:
        n = float(value)
        return n if math.isfinite(n) else None
    except (ValueError, TypeError):
        return None


def coordinate(value, axis, decimal):
    width = 2 if axis == "lat" else 3
    if not decimal and value and len(value) == width + 3 and value[:-1].isdigit():
        value = value[:width] + "." + value[width:]
    match = re.fullmatch(r"(\d{1,3})\.(\d{2}|\d{4}|\d{6})([NSEW])", value or "")
    if not match:
        return None
    deg, frac, hemi = match.groups()
    if hemi not in ("NS" if axis == "lat" else "EW"):
        return None
    if decimal:
        result = float(value[:-1])
    else:
        minutes, seconds = int(frac[:2]), int(frac[2:] or 0)
        if minutes >= 60 or seconds >= 60:
            return None
        result = int(deg) + minutes / 60 + seconds / 3600
    if result > (90 if axis == "lat" else 180):
        return None
    return round(-result if hemi in "SW" else result, 6)


def normalize(raw):
    row = {k: (str(raw[k]).strip() or None) if raw.get(k) is not None else None for k in FIELDS}
    provider = row["source"][:-8]
    issues = []
    row["source"] = provider
    row["updated"] = raw["source"][-8:]
    row["season"] = raw.get("season")
    row["lang_raw"] = row["lang"]
    row["lang"] = language(provider, row["lang"])
    if (row["lang_raw"] or "").startswith(("DATA:", "-")) or row["lang_raw"] in ("A1B","PWM/PM","Time signal"):
        row["signal"] = row["lang_raw"]
        row["lang"] = None
    row["target_raw"] = row["target"]
    row["target"] = destination(provider, raw)
    row["itu"] = (row["itu"] or "").upper() or None
    row["home"] = raw.get("home")
    row["day_rule"] = raw.get("day_rule")
    for key in ("valid_from", "valid_to"):
        if raw.get(key):
            try:
                row[key] = datetime.strptime(raw[key], "%d%m%y").date().isoformat()
            except ValueError:
                issues.append(key)
    for key in ("from_ddmm", "to_ddmm"):
        value = raw.get(key)
        if value and re.fullmatch(r"\d{4}", value):
            row[key] = value[2:] + value[:2]
    azi = row["azi"]
    if azi and azi.isdigit() and int(azi) <= 360:
        row["azi"] = f"{int(azi) % 360:03}"
    elif azi and azi != "ND":
        row["azi_raw"] = azi
        row["azi"] = None
    if provider == "ilg" and row["start"] == "START" and row["stop"] == "STOP":
        return None, ["cabecera"]
    row["freq"] = number(row["freq"])
    if not row["freq"] or row["freq"] < 0:
        return None, ["freq"]
    row["power"] = None if provider == "eibi" else number(row["power"])
    if provider != "eibi" and raw.get("power") and row["power"] is None:
        issues.append("power")
    days = row["days"] or ""
    digits = days.replace(".", "").replace(" ", "")
    if not row["day_rule"] and (not re.fullmatch("[1-7]+", digits) or len(set(digits)) != len(digits)):
        issues.append("days")
    row["days"] = "".join(d if d in digits else "." for d in "1234567")
    for key in ("start", "stop"):
        value = row[key] or ""
        if key == "stop" and value == "2400":
            continue
        if not re.fullmatch(r"(?:[01]\d|2[0-3])[0-5]\d", value):
            issues.append(key)
            row[key] = None
    for axis in ("lat", "lon"):
        original = row[axis]
        row[axis] = coordinate(original, axis, provider == "hfcc")
        if original and row[axis] is None:
            issues.append(axis)
    return row, issues
