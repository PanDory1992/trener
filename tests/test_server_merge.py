"""Server merge of saved data (python3 tests/test_server_merge.py)."""
import importlib.util
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))   # trener_serwer imports notes_report

spec = importlib.util.spec_from_file_location("ts", Path(__file__).resolve().parent.parent / "trener_serwer.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
old = {"mastery": {"a": {"passes": 5, "stage": 3}, "b": {"passes": 1}}, "days": {"d1": {"sec": 100, "notes": 50}}, "settings": {"x": 1}}
new = {"mastery": {"a": {"passes": 2, "stage": 1}, "c": {"passes": 1}}, "days": {"d1": {"sec": 80, "notes": 70}, "d2": {"sec": 5}}, "settings": {"x": 2}}
r = m.merge_data(new, old)
assert r["mastery"]["a"]["stage"] == 3, r
assert set(r["mastery"]) == {"a", "b", "c"}, r
assert r["days"]["d1"] == {"sec": 100, "notes": 70}, r
assert r["settings"]["x"] == 2, r
stale = {"settings": {}, "modes": {}}          # an old tab from before "umiem"
assert m.merge_data(stale, old)["mastery"]["a"]["passes"] == 5
assert m.merge_data(new, {})["mastery"] == new["mastery"]
# songs: union by id, the newest copy wins, deleted stay deleted
o = {"songs": [{"id": "a", "title": "A"}, {"id": "b", "title": "B"}]}
n = {"songs": [{"id": "a", "title": "A2"}, {"id": "c", "title": "C"}]}
r = m.merge_data(n, o)
assert [s["id"] for s in r["songs"]] == ["a", "c", "b"] and r["songs"][0]["title"] == "A2", r
r2 = m.merge_data({"songs": [{"id": "a"}], "songsDeleted": ["b"]}, o)
assert [s["id"] for s in r2["songs"]] == ["a"], r2
r3 = m.merge_data({"settings": {}}, r2)          # an old window without songs
assert [s["id"] for s in r3["songs"]] == ["a"] and r3["songsDeleted"] == ["b"], r3
# settings and modes: per field the newer stamp wins; a window opened earlier cannot put old values back
srv = {"settings": {"clickOut": "ch16", "gain": 1.1, "key": {"i": 3}}, "modes": {"jam": {"tempo": 90}, "echo": {"level": 4}},
       "at": {"settings.clickOut": 2000, "settings.gain": 1000, "modes.echo": 3000}}
stale = {"settings": {"clickOut": "piano", "gain": 0.9, "key": {"i": 0}}, "modes": {"jam": {"tempo": 120}, "echo": {"level": 2}},
         "at": {"settings.clickOut": 500, "settings.gain": 1500, "modes.jam": 4000}}
r = m.merge_data(stale, srv)
assert r["settings"]["clickOut"] == "ch16" and r["at"]["settings.clickOut"] == 2000, r   # newer on the server stays
assert r["settings"]["gain"] == 0.9, r                                                  # newer in the window wins
assert r["settings"]["key"] == {"i": 0}, r                                              # unstamped: the window as before
assert r["modes"]["echo"]["level"] == 4 and r["modes"]["jam"]["tempo"] == 120, r
old_client = {"settings": {"clickOut": "piano"}, "modes": {}}                          # a window from before 1.5
r = m.merge_data(old_client, srv)
assert r["settings"]["clickOut"] == "ch16" and r["modes"]["echo"]["level"] == 4, r
# 2.0: days[d].places (seconds per place): per place the larger value, places from both windows kept
r = m.merge_data({"days": {"d": {"sec": 10, "places": {"jam": 30, "kolo": 10}}}}, {"days": {"d": {"sec": 5, "places": {"jam": 20, "teoria": 40}}}})
assert r["days"]["d"] == {"sec": 10, "places": {"jam": 30, "kolo": 10, "teoria": 40}}, r
print("merge OK")
# 2.5: the Aranżer reads only .mid files inside CodexPedalModes/midi
import tempfile
d = Path(tempfile.mkdtemp())
(d / "midi" / "a").mkdir(parents=True)
(d / "midi" / "a" / "x.mid").write_bytes(b"MThd")
(d / "tajne.txt").write_text("nie")
m.MIDI_DIR = d / "midi"
assert m.midi_files() == ["a/x.mid"], m.midi_files()
assert m.midi_file("a/x.mid") is not None
assert m.midi_file("../tajne.txt") is None and m.midi_file("a/../../tajne.txt") is None and m.midi_file("/etc/passwd") is None and m.midi_file("a\\x.mid") is None
print("midi folder OK")


# 2.9.5: playback belongs to a window; a closed window loses what it scheduled, others play on
import time as _t
b = m.Bus.__new__(m.Bus)
import heapq as _hq, threading as _th
b.heap, b.seq, b.held, b.owners = [], 0, {}, {}
b.cv, b.clients_lock = _th.Condition(), _th.Lock()
sent = []
b.send = lambda msg: sent.append(msg)
now = _t.time()
ev = [{"t": 0, "m": [0x90, 60, 80]}, {"t": 5, "m": [0x80, 60, 0]}]
assert b.schedule(now + 100, ev, "okno-a") == 2 and b.schedule(now + 100, ev, "okno-b") == 2 and b.schedule(now + 100, ev) == 2
b.held[(0, 64)] = "okno-a"
b.held[(0, 65)] = "okno-b"
assert b.stop_owner("okno-a") == 2, b.heap
assert {h[3] for h in b.heap} == {"okno-b", ""}, b.heap
assert sent == [{"t": "play", "midi": [[0x80, 64, 0]]}] and (0, 65) in b.held, (sent, b.held)
assert b.stop_owner("") == 0 and len(b.heap) == 4
# a stream that comes back in time keeps its sound; one that stays gone loses it
m.ORPHAN_GRACE = 0.05
b.window_open("okno-b"); b.window_closed("okno-b"); b.window_open("okno-b")
_t.sleep(0.15)
assert any(h[3] == "okno-b" for h in b.heap), "reconnected window lost its sound"
b.window_closed("okno-b")
_t.sleep(0.15)
assert not any(h[3] == "okno-b" for h in b.heap) and len(b.heap) == 2, b.heap
assert m.clean_cid("abc-123") == "abc-123" and m.clean_cid("../x") == "" and m.clean_cid(5) == ""
print("stop per window OK")
# 12.12: ports from the environment (parallel e2e tests); the normal Trener keeps 47800 / 47810
import os as _os  # noqa: E402
import subprocess as _sp  # noqa: E402
_probe = "import sys; sys.path.insert(0, sys.argv[1]); import trener_serwer as t; print(t.ROUTER[1], t.HTTP_ADDR[1])"
_root = str(Path(__file__).resolve().parent.parent)
_env = {k: v for k, v in _os.environ.items() if k not in ("TRENER_PORT", "UDP_BUS_PORT")}
assert _sp.run([sys.executable, "-c", _probe, _root], env=_env, capture_output=True, text=True).stdout.split() == ["47800", "47810"]
_env.update(TRENER_PORT="47911", UDP_BUS_PORT="47901")
assert _sp.run([sys.executable, "-c", _probe, _root], env=_env, capture_output=True, text=True).stdout.split() == ["47901", "47911"]
print("ports from env OK")
