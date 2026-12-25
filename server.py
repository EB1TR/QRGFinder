import json
import os
from io import BytesIO
from urllib.parse import urlsplit
import subprocess
import sys
import threading
from datetime import datetime, timedelta, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from time import sleep


def receiver_url():
    value = os.getenv("WEB888_URL", "").strip()
    if not value:
        return ""
    url = urlsplit(value)
    if (url.scheme not in ("http", "https") or not url.hostname or url.username is not None
            or url.path not in ("", "/") or url.query or url.fragment or "\\" in value
            or any(c.isspace() for c in value) or url.port == 0):
        raise ValueError("WEB888_URL debe ser una URL HTTP(S) sin ruta ni credenciales")
    return value.rstrip("/")


class Handler(SimpleHTTPRequestHandler):
    def send_head(self):
        if self.path.split("?", 1)[0] != "/runtime.js":
            return super().send_head()
        body = self.server.runtime_js
        self.send_response(200)
        self.send_header("Content-Type", "application/javascript")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        return BytesIO(body)


def next_check(now):
    hour = now.replace(minute=0, second=0, microsecond=0)
    return hour + timedelta(hours=6 - hour.hour % 6)


def schedule():
    while True:
        result = subprocess.run([sys.executable, "-u", "update.py"])
        if result.returncode:
            print("Actualización fallida. Se conserva el catálogo anterior.")
        now = datetime.now(timezone.utc)
        target = next_check(now)
        sleep((target - now).total_seconds())


def create_server(address):
    handler = partial(Handler, directory="html")
    server = ThreadingHTTPServer(address, handler)
    server.runtime_js = ("window.web888URL = " + json.dumps(receiver_url()) + ";").encode()
    return server


if __name__ == "__main__":
    server = create_server(("", 8000))
    threading.Thread(target=schedule, daemon=True).start()
    server.serve_forever()
