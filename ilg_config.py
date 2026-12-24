"""Configuración privada de ILG, compartida con el contenedor."""
import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

CONFIG = Path(__file__).resolve().parent / "data" / "ilg.json"


def credentials():
    user, password = os.getenv("ILG_USER"), os.getenv("ILG_PASS")
    if user and password:
        return user, password
    try:
        values = json.loads(CONFIG.read_text(encoding="utf8"))
    except FileNotFoundError:
        return None, None
    if not isinstance(values, dict) or not all(isinstance(values.get(k), str) and values[k]
                                               for k in ("user", "password")):
        raise ValueError("Configuración de ILG incompleta")
    return values["user"], values["password"]


def save(user, password):
    CONFIG.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile("w", dir=CONFIG.parent, encoding="utf8", delete=False) as f:
        path = Path(f.name)
        try:
            json.dump(dict(user=user, password=password), f)
            f.close()
            path.replace(CONFIG)
        finally:
            path.unlink(missing_ok=True)
