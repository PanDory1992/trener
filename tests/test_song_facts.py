"""MusicBrainz facts without the network (python3 tests/test_song_facts.py)."""
import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location("sf", Path(__file__).resolve().parent.parent / "tools" / "song_facts.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

u = m.query_url("Nikt Testowy", "Piosenka (Remaster)")
assert u.startswith("https://musicbrainz.org/ws/2/recording?") and "fmt=json" in u and "Nikt+Testowy" in u, u
data = {"recordings": [
    {"id": "a", "title": "Piosenka", "length": 161000, "artist-credit": [{"name": "Nikt Testowy"}], "releases": [{"date": "1954-06"}, {"date": "1999"}]},
    {"id": "b", "title": "Piosenka (Remastered 2004)", "length": 162400, "artist-credit": [{"name": "Nikt Testowy & Orkiestra"}], "releases": [{"date": "2004"}]},
    {"id": "c", "title": "Piosenka", "length": 200000, "artist-credit": [{"name": "Ktoś Inny"}], "releases": [{"date": "1960"}]},
    {"id": "d", "title": "Inna piosenka", "length": 99000, "artist-credit": [{"name": "Nikt Testowy"}]},
    {"id": "e", "title": "Piosenka", "artist-credit": [{"artist": {"name": "Nikt Testowy"}}], "releases": []},
]}
r = m.pick(data, "Nikt Testowy", "Piosenka")
assert r["found"] == 3, r
assert r["lengths"] == [161, 162], r
assert r["typical_seconds"] in (161, 162), r
assert r["earliest"][0]["first"] == "1954-06" and r["earliest"][0]["id"] == "a", r
assert m.pick({}, "x", "y")["found"] == 0
print("ALL OK")
