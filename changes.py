"""Comprobación de los recursos de una fuente antes de normalizarla."""
from hashlib import sha256
from io import BytesIO
from zipfile import ZipFile

import requests


class Unchanged(Exception):
    pass


def fetch(url, prior, auth):
    headers = {}
    if prior.get("etag"):
        headers["If-None-Match"] = prior["etag"]
    if prior.get("modified"):
        headers["If-Modified-Since"] = prior["modified"]
    response = requests.get(url, auth=auth, headers=headers, timeout=120)
    response.raise_for_status()
    if response.status_code == 304 and headers:
        return None, prior
    if response.status_code != 200 or not response.content:
        raise ValueError(f"Respuesta inválida de {url} ({response.status_code})")
    return response.content, dict(etag=response.headers.get("ETag"),
                                  modified=response.headers.get("Last-Modified"))


def unpack(body, members):
    if not members:
        return [body]
    with ZipFile(BytesIO(body)) as archive:
        if members == ("*.dbf",):
            members = [next(n for n in archive.namelist() if n.lower().endswith(".dbf"))]
        return [archive.read(name) for name in members]


class Check:
    def __init__(self, previous):
        self.previous = previous
        self.current = {}

    def files(self, *urls, members=(), auth=None):
        data = {}
        for url in urls:
            prior = self.previous.get(url, {})
            body, meta = fetch(url, prior, auth)
            if body is not None:
                # Comparar el contenido utilizado, ignorando fechas y compresión del ZIP.
                data[url] = unpack(body, members)
                meta["hashes"] = [sha256(item).hexdigest() for item in data[url]]
            self.current[url] = meta
        if all(self.current[u]["hashes"] == self.previous.get(u, {}).get("hashes")
               for u in urls):
            raise Unchanged
        # EiBi necesita tanto la lista como el README aunque solo cambie uno.
        for url in urls:
            if url not in data:
                body, meta = fetch(url, {}, auth)
                data[url] = unpack(body, members)
                meta["hashes"] = [sha256(item).hexdigest() for item in data[url]]
                self.current[url] = meta
        return [item for url in urls for item in data[url]]
