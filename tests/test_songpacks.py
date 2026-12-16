"""Song packs on the server (python3 tests/test_songpacks.py): list, one pack, extra files, nothing outside the folder."""
import importlib.util
import json
import os
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
tmp = Path(tempfile.mkdtemp(prefix="packs-"))
os.environ["TRENER_SONGPACKS"] = str(tmp)
spec = importlib.util.spec_from_file_location("ts", HERE.parent / "trener_serwer.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

src = HERE / "fixtures" / "piosenki-nauka"
for d in src.iterdir():
    (tmp / d.name).mkdir()
    (tmp / d.name / "piosenka.json").write_text((d / "piosenka.json").read_text(encoding="utf-8"), encoding="utf-8")
(tmp / "test-walczyk" / "melodia.mid").write_bytes(b"MThd\x00\x00\x00\x06\x00\x00\x00\x01\x01\xe0")
(tmp / "zepsuta").mkdir()
(tmp / "zepsuta" / "piosenka.json").write_text("{ nie json", encoding="utf-8")
(tmp / "Zla Nazwa").mkdir()
(tmp / "Zla Nazwa" / "piosenka.json").write_text("{}", encoding="utf-8")
(tmp / "sekret.json").write_text("{}", encoding="utf-8")

packs = m.song_packs()
slugs = [p["slug"] for p in packs]
assert slugs == ["test-piatka", "test-walczyk", "zepsuta"] or sorted(slugs) == ["test-piatka", "test-walczyk", "zepsuta"], packs
assert "Zla Nazwa" not in slugs
broken = next(p for p in packs if p["slug"] == "zepsuta")
assert "JSON" in broken["error"], broken
w = next(p for p in packs if p["slug"] == "test-walczyk")
assert w["title"] == "Walczyk testowy" and w["state"] == "szkic" and w["files"] == ["melodia.mid"], w

p = m.song_pack("test-walczyk")
assert p["form"] == ["intro", "A", "A", "B", "A"] and p["files"] == ["melodia.mid"], p
for bad in ["../test-walczyk", "..", "", "test-walczyk/../x", "C:\\x", "nie-ma", None, 5]:
    assert m.song_pack(bad) is None, bad
assert m.song_pack_file("test-walczyk", "melodia.mid").read_bytes().startswith(b"MThd")
for slug, name in [("test-walczyk", "piosenka.json"), ("test-walczyk", "../../sekret.json"), ("test-piatka", "melodia.mid"), ("..", "melodia.mid")]:
    assert m.song_pack_file(slug, name) is None, (slug, name)
# no folder at all: an empty list, not an error
m.PACKS_DIR = tmp / "nie-ma"
assert m.song_packs() == []
print(json.dumps({"packs": len(packs)}))
print("ALL OK")
