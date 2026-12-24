import unittest
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch, Mock
from zipfile import ZipFile

import update
import sources
from changes import Check, Unchanged
from server import next_check


def response(data, etag=None):
    return Mock(status_code=304 if data is None else 200, content=data,
                headers={"ETag":etag} if etag else {})


def archive(comment):
    stream = BytesIO()
    with ZipFile(stream, "w") as z:
        z.writestr("a.dbf", b"same")
        z.comment = comment
    return stream.getvalue()


class Checks(unittest.TestCase):
    def test_schedule(self):
        for h in (0, 5, 6, 11, 12, 17, 18, 23):
            now = datetime(2026, 12, 31, h, 0, tzinfo=timezone.utc)
            target = next_check(now)
            self.assertEqual(target.hour, (h//6*6 + 6) % 24)
            self.assertTrue(0 < (target-now).total_seconds() <= 21600)

    @patch("changes.requests.get")
    def test_eibi(self, get):
        get.side_effect = [response(b"csv", "v1"), response(b"sites"),
                           response(None), response(b"new sites"), response(b"csv")]
        first = Check({})
        first.files("csv", "sites")
        self.assertEqual(Check(first.current).files("csv", "sites"), [b"csv", b"new sites"])
        self.assertEqual(get.call_args_list[2].kwargs["headers"], {"If-None-Match":"v1"})
        self.assertEqual(get.call_args.kwargs["headers"], {})

    @patch("changes.requests.get")
    def test_repacked(self, get):
        get.side_effect = [response(archive(b"x")), response(archive(b"y"))]
        first = Check({})
        first.files("url", members=("*.dbf",))
        with self.assertRaises(Unchanged):
            Check(first.current).files("url", members=("*.dbf",))

    @patch("changes.requests.get")
    def test_selective(self, get):
        def read(tag, code, check):
            station, = check.files(code)
            return [dict(source="aoki"+tag, station=station.decode(), freq=6000,
                         days="1234567", start="0000", stop="2400")]
        get.side_effect = [response(b"station", "v1"), response(None), response(b"new")]
        with TemporaryDirectory() as folder, patch.object(update, "PUBLIC", Path(folder)/"public"), \
             patch.object(update.ilg_config, "credentials", return_value=(None,None)), \
             patch.object(sources,"process_aoki",side_effect=read), \
             patch.object(sources,"process_eibi",side_effect=Unchanged), \
             patch.object(sources,"process_hfcc",side_effect=Unchanged), \
             patch.object(update, "publish", wraps=update.publish) as publish:
            update.refresh(datetime(2026,10,24,0))
            update.refresh(datetime(2026,10,24,6))
            self.assertEqual(publish.call_count, 1)
            update.refresh(datetime(2026,10,25,0))
            self.assertEqual(publish.call_count, 2)
            self.assertEqual(get.call_args.args[0], "b26")
            self.assertEqual(get.call_args.kwargs["headers"], {})
