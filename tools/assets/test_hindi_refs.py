import importlib.util
from pathlib import Path
import json
import subprocess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("refs", Path(__file__).with_name("harvest-video-refs.py"))
refs = importlib.util.module_from_spec(spec)
spec.loader.exec_module(refs)
movies = json.loads(refs.CATALOG.read_text())["movies"]


class HindiFilmTests(unittest.TestCase):
    def test_filters(self):
        for movie in movies:
            name = movie["title"] + " Hindi"
            info = dict(title=name, id="12345678901", duration=3700)
            self.assertIsNone(refs.check(movie, info), name)
            for extra in ["review", "recap", "part 1", "AMV", "transformations", "trailer"]:
                self.assertTrue(refs.check(movie, dict(info, title=name+" "+extra)))
            self.assertTrue(refs.check(movie, dict(info, duration=100)))
            self.assertTrue(refs.check(movie, dict(info, title=movie["title"])))
            self.assertTrue(refs.check(movie, dict(info, formats=[dict(acodec="aac", language="en")])))
            self.assertTrue(refs.check(movies[movie["film"] % 5], info))

    def test_search_fallback(self):
        info = dict(id="abcdefghijk", title="My Name Is Raj 1 Hindi", duration=3600)
        responses = [json.dumps(dict(info, title="My Name Is Raj recap")),
                     info["id"], json.dumps(info), ""]
        with tempfile.TemporaryDirectory() as tmp, patch.object(refs, "yt", side_effect=responses) as yt, \
                patch.object(refs, "sheets", return_value=[dict(seconds=10, sheet="test.jpg", tile=1)]):
            record = refs.harvest(movies[0], Path(tmp), 10, None)
            self.assertEqual(record["samples"][0]["url"], refs.WATCH+info["id"]+"&t=10s")
            self.assertIn("acodec=none", yt.call_args.args[1])
            self.assertTrue(record["attempts"][0]["reason"])

    def test_all_films(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
                            "testsrc2=size=160x90:rate=2:duration=23", "-an", str(root/"1.mp4")], check=True)
            self.assertFalse(refs.harvest(movies[1], root, 1, root)["samples"])
            for i in range(2, 6):
                (root/f"{i}.mp4").hardlink_to(root/"1.mp4")
            with patch("sys.argv", ["refs", "--local", tmp, "--out", tmp, "--interval", "1"]):
                self.assertEqual(refs.main(), 0)
            records = json.loads((root/"status.json").read_text())
            self.assertEqual(len(records), 5)
            for r in records:
                self.assertEqual([s["seconds"] for s in r["samples"]], list(range(23)))
                self.assertEqual(r["samples"][20]["tile"], 1)
                self.assertTrue((root/str(r["film"])/"sheet-002.jpg").exists())


if __name__ == "__main__":
    unittest.main()
