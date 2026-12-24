import csv
import re
from pathlib import Path

NAMES = {}
CODES = {}
with Path(__file__).with_name("iso.tab").open(encoding="utf8") as file:
    for item in csv.DictReader(file, delimiter="\t"):
        code = item["Id"]
        NAMES[item["Ref_Name"].casefold()] = code
        CODES[code] = code
        if item["Part2b"]:
            CODES[item["Part2b"]] = code

NAMES.update(greek="ell", punjabi="pan", laotian="lao", swahili="swa", nepali="nep", hakka="hak", belarussian="bel", mandarin="cmn", cantonese="yue", tibetan="bod", dari="prs",
             pashto="pus", uyghur="uig", farsi="fas", chinese="zho")
EIBI = {}
COUNTRIES = set()


def read_eibi(text):
    languages = text.split("   I) Language codes.")[-1].split("   II) Country codes.")[0]
    for line in languages.splitlines():
        codes = re.findall(r"\[([a-z]{3})\]", line)
        if len(codes) == 1 and codes[0] in CODES and line.startswith("   ") and line[3:4].isupper():
            EIBI[line.split()[0]] = codes[0]
    EIBI.update(MO="mon", SWA="swa")
    if len(EIBI) < 100:
        raise ValueError("Tabla de idiomas EiBi incompleta")
    countries = text.split("   II) Country codes.")[-1].split("   III) Target-area")[0]
    COUNTRIES.update(re.findall(r"^   ([A-Z]{1,3}) ", countries, re.M))


def language(provider, value):
    if not value:
        return None
    if provider == "hfcc" and re.fullmatch(r"(?:[A-Z][a-z]{2}){2,}", value):
        value = ",".join(re.findall(r"[A-Z][a-z]{2}", value))
    codes = []
    for token in re.split("[,;/+]", value):
        token = token.strip()
        if not token:
            continue
        if provider == "eibi":
            code = EIBI.get(token)
        elif provider == "hfcc":
            # HFCC Chn designa chino estándar, no Chinook Jargon.
            code = "cmn" if token == "Chn" else CODES.get(token.lower())
        else:
            token = token.removeprefix("DRM ").removesuffix(" METEO").strip()
            if token == "Myanmar (Burmese)":
                token = "Burmese"
            token = re.sub(r"\s*\((?:Digital|HD Radio)\)$", "", token)
            code = NAMES.get(token.casefold())
        codes.append(code or "und")
    return ",".join(dict.fromkeys(codes)) or None


def destination(provider, raw):
    zones = raw.get("ciraf")
    if zones:
        return "CIRAF:" + re.sub(r"\s+", "", zones.upper())
    target = (raw.get("target") or "").strip()
    if not target:
        return None
    if provider == "eibi":
        if target in COUNTRIES:
            return "ITU:" + target
        return "REG:" + target.upper()
    if provider == "ilg":
        return "ILG:" + target
    return provider.upper() + ":" + target
