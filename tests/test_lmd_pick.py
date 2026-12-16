"""tools/lmd_pick.py without the network: a tiny clean_midi-like archive in memory."""
import io
import sys
import tarfile
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
import lmd_pick as L  # noqa: E402

assert L.wanted("clean_midi/Dave Brubeck/Take Five.mid", ["take five"])
assert L.wanted("clean_midi/Dean Martin/Sway.1.mid", ["sway"])
assert not L.wanted("clean_midi/Someone/Take It Easy.mid", ["take five"])
assert not L.wanted("clean_midi/Dean Martin/Sway.txt", ["sway"])
assert L.safe_name("clean_midi/Dean Martin/Sway.mid") == "Dean Martin - Sway.mid"
assert L.safe_name("../x.mid") is None

buf = io.BytesIO()
with tarfile.open(fileobj=buf, mode="w:gz") as t:
    for name, data in [("clean_midi/Dean Martin/Sway.mid", b"MThd\x00\x00\x00\x06x"), ("clean_midi/Other/Song.mid", b"MThd..."),
                       ("clean_midi/Evil/Sway.mid", b"not midi"), ("clean_midi/Dave Brubeck/Take Five.mid", b"MThd tf")]:
        info = tarfile.TarInfo(name)
        info.size = len(data)
        t.addfile(info, io.BytesIO(data))
buf.seek(0)
with tempfile.TemporaryDirectory() as d:
    r = L.pick(Path(d) / "out", ["sway", "take five"], stream=buf)
    got = sorted(f["file"] for f in r["found"])
    assert got == ["Dave Brubeck - Take Five.mid", "Dean Martin - Sway.mid"], got
    assert r["files"] == 4
    assert (Path(d) / "out" / "indeks.txt").read_text(encoding="utf-8").count("\n") == 4
    assert sorted(p.name for p in (Path(d) / "out").iterdir()) == ["Dave Brubeck - Take Five.mid", "Dean Martin - Sway.mid", "indeks.txt"]
print("ALL OK")
