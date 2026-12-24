import fcntl
from hashlib import sha256
from changes import Check, Unchanged
import ilg_config
import gzip
import json
import logging
from seasons import season, previous
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile

from normalize import normalize

PUBLIC = Path(__file__).resolve().parent / "data/public"


def refresh(now=None, *, ilg_only=False, ilg_dbf=None, ilg_auth=None):
    PUBLIC.parent.mkdir(parents=True, exist_ok=True)
    with (PUBLIC.parent / ".update.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        return _refresh(now, ilg_only, ilg_dbf, ilg_auth)


def _refresh(now, ilg_only, ilg_dbf, ilg_auth):
    import sources
    now = now or datetime.now(timezone.utc)
    tag = now.strftime("%Y%m%d")
    active = season(now.date())
    catalog = PUBLIC / "catalogo.json.gz"
    cache = {}
    if catalog.exists():
        with gzip.open(catalog, "rt", encoding="utf8") as stream:
            for row in json.load(stream):
                cache.setdefault(row["source"], []).append(row)
    state_path = PUBLIC.parent / "fuentes.json"
    state = {}
    if catalog.exists() and state_path.exists():
        try:
            saved = json.loads(state_path.read_text(encoding="utf8"))
            if saved["catalog"] == sha256(catalog.read_bytes()).hexdigest():
                state = saved["sources"]
        except (ValueError, KeyError, TypeError):
            logging.warning("Metadatos inválidos. Se comprobarán todas las fuentes.")
    original = state.copy()
    unchanged = []
    report_path = PUBLIC.parent / "incidencias.json"
    report = json.loads(report_path.read_text(encoding="utf8")) if report_path.exists() else []
    updated = []
    if ilg_dbf:
        ilg_only = True
    providers = ("ilg",) if ilg_only else ("hfcc", "aoki", "eibi", "ilg")
    for name in providers:
        reader = getattr(sources, "process_" + name)
        attempts = [None] if name == "ilg" else [active]
        if name != "ilg" and not cache.get(name):
            attempts.append(previous(active))
        for code in attempts:
            prior = state.get(name, {}) if cache.get(name) else {}
            if name == "ilg" and (ilg_auth or ilg_dbf):
                prior = {}
            check = Check(prior)
            try:
                if name == "ilg":
                    if ilg_dbf:
                        from dbfread import DBF
                        db_date = DBF(str(ilg_dbf), encoding="latin-1").date
                        rows = sources.parse_ilg_dbf(ilg_dbf, db_date.strftime("%Y%m%d"))
                    else:
                        auth = ilg_auth or ilg_config.credentials()
                        if not all(auth):
                            print("ILG sin credenciales. Se mantiene la copia local.")
                            break
                        rows, db_date = reader(auth, check)
                    edition = db_date.strftime("%Y%m%d")
                    if any(row.get("updated", "") > edition for row in cache.get("ilg", [])):
                        raise ValueError("El DBF es anterior a la copia de ILG publicada")
                    code = season(db_date)
                else:
                    rows = reader(tag, code, check)
                clean = []
                errors = []
                for raw in rows:
                    raw["season"] = code
                    row, issues = normalize(raw)
                    if issues:
                        errors.append({"issues": issues, "original": raw})
                    if row:
                        clean.append(row)
                if not clean or not any(r["start"] and r["stop"] for r in clean):
                    raise ValueError("Sin emisiones válidas")
                cache[name] = clean
                report = [i for i in report if not i["original"]["source"].startswith(name)]
                report.extend(errors)
                state[name] = check.current
                updated.append(name)
                break
            except Unchanged:
                state[name] = check.current
                unchanged.append(name)
                break
            except Exception:
                if ilg_only:
                    raise
                logging.exception("Fallo en %s %s", name, code or "")
    if unchanged:
        print("Sin cambios:", unchanged)
    if not updated and not unchanged:
        raise RuntimeError("Ninguna fuente actualizada")
    if updated:
        print("Actualizadas:", updated)
        publish([row for name in ("aoki","eibi","ilg","hfcc") for row in cache.get(name, [])])
        write_json(report_path, report)
    if updated or state != original:
        write_json(state_path, dict(catalog=sha256(catalog.read_bytes()).hexdigest(), sources=state))


def write_json(dest, value):
    with NamedTemporaryFile("w", dir=dest.parent, delete=False, encoding="utf8") as tmp:
        path = Path(tmp.name)
        try:
            json.dump(value, tmp, ensure_ascii=False, indent=2, default=str)
            tmp.close()
            path.replace(dest)
        finally:
            path.unlink(missing_ok=True)


def publish(rows):
    if not rows:
        raise ValueError("Catálogo vacío")
    PUBLIC.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=PUBLIC, delete=False) as tmp:
        path = Path(tmp.name)
    try:
        with gzip.open(path, "wt", encoding="utf8", compresslevel=3) as output:
            json.dump(rows, output, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        path.chmod(0o644)
        path.replace(PUBLIC / "catalogo.json.gz")
        print(f"Publicado catálogo de {len(rows)} emisiones")
    finally:
        path.unlink(missing_ok=True)


if __name__ == "__main__":
    import argparse
    from getpass import getpass
    import sources

    parser = argparse.ArgumentParser()
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--ilg", action="store_true", help="Actualizar solo ILG")
    group.add_argument("--configurar-ilg", action="store_true", help="Validar y guardar acceso a ILG")
    group.add_argument("--ilg-dbf", type=Path, help="Importar solo ILG desde un DBF local")
    args = parser.parse_args()
    auth = None
    if args.configurar_ilg or (args.ilg and not all(ilg_config.credentials())):
        auth = input("Usuario ILG: ").strip(), getpass("Contraseña ILG: ")
    refresh(ilg_only=args.ilg or args.configurar_ilg, ilg_dbf=args.ilg_dbf, ilg_auth=auth)
    if args.configurar_ilg:
        ilg_config.save(*auth)
        print("Configuración de ILG guardada en data/ilg.json")
