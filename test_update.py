import gzip
import json
import unittest
from datetime import date, datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import sources
import update
from seasons import season
from normalize import normalize
from vocabulary import language


class Tests(unittest.TestCase):
    def test_calendar(self):
        for day, expected in {
            "2026-03-28":"b25", "2026-03-29":"a26", "2026-10-24":"a26",
            "2026-10-25":"b26", "2027-01-01":"b26", "2027-03-28":"a27",
            "2027-10-31":"b27"
        }.items():
            self.assertEqual(season(date.fromisoformat(day)), expected)

    def test_format(self):
        for value, expected in {"1245":".23.56.", "SaSu":"1.....7","Su":"1......",
                                "Fr-Mo":"12...67", "irr":None}.items():
            self.assertEqual(sources.normalize_eibi_days(value), expected)
        self.assertEqual(language("hfcc", "EngSpa"), "eng,spa")
        self.assertEqual(language("ilg", "Spanish"), "spa")
        for source, lat, expected in [("hfcc","39.50N",39.5),("aoki","39.3000S",-39.5),
                                      ("eibi","39.30N",39.5),("ilg","3930N",39.5)]:
            row, issues = normalize(dict(source=source+"20261223",freq="6100.01",lat=lat,
                                         start="0000",stop="2400",days="23456",ciraf="40E,41NW"))
            self.assertFalse(issues)
            self.assertEqual((row["lat"],row["days"],row["target"]), (expected,".23456.","CIRAF:40E,41NW"))

    def test_ilg_only(self):
        with TemporaryDirectory() as folder, patch.object(update, "PUBLIC", Path(folder)/"public"), \
             patch.object(update.ilg_config, "credentials", return_value=("test","test")), \
             patch.object(sources, "process_hfcc") as hfcc, patch.object(sources, "process_ilg") as ilg:
            other = {"source":"aoki"}
            update.publish([other, {"source":"ilg"}])
            ilg.return_value = [dict(source="ilg20261223", freq="6100", start="0000", stop="2400")], date(2026,12,23)
            update.refresh(ilg_only=True)
            hfcc.assert_not_called()
            with gzip.open(update.PUBLIC / "catalogo.json.gz") as stream:
                rows = json.load(stream)
            self.assertEqual(rows[0], other)
            self.assertEqual(rows[1]["updated"], "20261223")

    def test_ilg_config(self):
        config = update.ilg_config
        with TemporaryDirectory() as folder, patch.object(config, "CONFIG", Path(folder)/"ilg.json"), \
             patch.dict(config.os.environ, ILG_USER="", ILG_PASS=""):
            self.assertEqual(config.credentials(), (None,None))
            config.save("user", "test#$")
            self.assertEqual(config.credentials(), ("user","test#$"))
            self.assertEqual(config.CONFIG.stat().st_mode & 0o777, 0o600)

    def test_ilg_older(self):
        with TemporaryDirectory() as folder, patch.object(update, "PUBLIC", Path(folder)/"public"), \
             patch.object(sources, "process_ilg", return_value=([],date(2025,11,28))):
            update.publish([dict(source="ilg",updated="20261222")])
            catalog = update.PUBLIC/"catalogo.json.gz"
            before = catalog.read_bytes()
            with self.assertRaisesRegex(ValueError, "anterior"):
                update.refresh(ilg_only=True, ilg_auth=("test","test"))
            self.assertEqual(before, catalog.read_bytes())

    def test_outage(self):
        with TemporaryDirectory() as folder, patch.object(update, "PUBLIC", Path(folder)/"public"), \
             patch.object(update.ilg_config,"credentials",return_value=(None,None)), patch.object(sources,"process_hfcc") as hfcc, \
             patch.object(sources,"process_aoki") as aoki, patch.object(sources,"process_eibi") as eibi:
            update.publish([dict(source="hfcc",season="a26"),dict(source="ilg",updated="20251129")])
            hfcc.side_effect = ValueError("Sin datos")
            aoki.return_value = [dict(source="aoki20261025",freq=6000,days="1",start="0000",stop="2400")]
            eibi.side_effect = [[], [dict(source="eibi20261025",freq=5000,days="1",start="0000",stop="2400")]]
            with self.assertLogs(level="ERROR"):
                update.refresh(datetime(2026,10,25,tzinfo=timezone.utc))
            with gzip.open(update.PUBLIC/"catalogo.json.gz") as stream:
                rows = {r["source"]: r for r in json.load(stream)}
            self.assertEqual(rows["aoki"]["season"], "b26")
            self.assertEqual(rows["hfcc"]["season"], "a26")
            self.assertEqual(rows["eibi"]["season"], "a26")
            self.assertEqual(rows["ilg"]["updated"], "20251129")
