import subprocess
import sys
import threading
from datetime import datetime, timedelta, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from time import sleep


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


if __name__ == "__main__":
    threading.Thread(target=schedule, daemon=True).start()
    handler = partial(SimpleHTTPRequestHandler, directory="html")
    ThreadingHTTPServer(("", 8000), handler).serve_forever()
