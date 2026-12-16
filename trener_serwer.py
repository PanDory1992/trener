"""Trener: local server between the browser UI and the router's UDP bus (07.11.2026).

Run by "Trener.bat". Listens on port 47810: this PC freely, other devices in the home
network (iPhone, another computer) only with the key from klucz-telefonu.txt
(open http://<PC>:47810/?k=<key> once; a cookie remembers it). --local-only: this PC only.
  GET  /                 the app (web/index.html)
  GET  /api/events       Server-Sent Events: every bus event + {"t":"link"} router status
  POST /api/play         {"lead":0.3,"events":[{"t":0.0,"m":[144,60,80]},...]}
                         or {"at":<unix time>,...}; returns {"t0":..,"now":..}
                         Notes are played on Pianoteq through the router at t0 + t.
  POST /api/stop         cancel everything scheduled, release held notes ({"cid","only":true}: one window)
  GET  /api/now          {"now": unix time} (the router's clock: same machine)
  GET  /api/data         saved progress (trener-dane.json)
  POST /api/data         save progress (atomic, daily backup)
  GET  /api/insights     a few numbers from the router's note files (last 3 days of playing)
  GET  /api/week         weekly dynamics report (this week vs the last one) and one task
  GET  /api/phrases      ?day=YYYY-MM-DD: that day's playing split into phrases (Nuty → Zeszyt)
  GET  /api/phone        (this PC only) the address with the key, for the QR code
  2.1 (sessions.py, trener.db):
  GET  /api/sessions     ?day=YYYY-MM-DD: sessions and fragments of a day (cut from the router's log)
  GET  /api/fragments    ?kept=1 (yours), ?days=7 (recent), ?session=<id> (with notes); /api/fragments/<id>: one
  POST /api/fragments/<id>            {kept?, name?}   (PATCH works too)
  POST /api/fragments/<id>/analysis   {analysis, v}    (the browser's harmony engine writes its result)
  POST /api/capture      {seconds?}: Złap to, the last 2 minutes as a kept fragment
Stdlib only, so it runs with the same Python as the router.
"""

from __future__ import annotations

import heapq
import json
import logging
import mimetypes
import os
import re
import secrets
import subprocess
import queue
import socket
import statistics
import sys
import threading
import time
from datetime import date, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import notes_report
import sessions
from collections import deque

# 12.12.2026, tests only: TRENER_TIME_SCALE=k makes this server's clock run k times faster (the band,
# loops and count-ins of an e2e test play k times quicker; the test's browser and fake router speed up
# the same way, see tests/e2e.py). The normal Trener never sets it: k = 1 and nothing changes.
TIME_SCALE = float(os.environ.get("TRENER_TIME_SCALE") or 1)
_real_sleep = time.sleep


class _FastClock:
    """`time` with time() running TIME_SCALE times faster and sleep() k times shorter (tests only)."""

    def __init__(self, real, k, t0=None):
        # t0: the moment both clocks agree; the test passes its own (TRENER_TIME_ZERO), so the fake
        # router's timestamps and this server's clock stay one clock
        self._real, self._k, self._t0 = real, k, t0 or real.time()

    def time(self):
        return self._t0 + (self._real.time() - self._t0) * self._k

    def sleep(self, seconds):
        self._real.sleep(seconds / self._k)

    def __getattr__(self, name):
        return getattr(self._real, name)


if TIME_SCALE != 1:
    time = _FastClock(time, TIME_SCALE, float(os.environ.get("TRENER_TIME_ZERO") or 0))  # noqa: F811

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"
DATA_FILE = ROOT / "trener-dane.json"
DB_FILE = ROOT / "trener.db"            # 2.1: sessions and fragments (never in git; a daily copy next to it)
MIDI_DIR = ROOT.parent / "midi"     # 2.5: MIDI files for the Aranżer (CodexPedalModes/midi, e.g. mckenzie, aranzacje)
NOTES_DIR = ROOT.parent / "notes"   # 13.11: the router writes one file per ISO week (notes-RRRR-Wtt.csv)
# 2.12: song packs for the Nauka piosenki mode (CodexPedalModes/piosenki-nauka/<slug>/piosenka.json, only on the PC,
# never in the public repo); tests point it at their own folder
PACKS_DIR = Path(os.environ.get("TRENER_SONGPACKS") or (ROOT.parent / "piosenki-nauka"))
# 12.12.2026: ports from the environment, so parallel e2e tests each get their own;
# the normal Trener sets nothing and keeps 47800 (router bus) and 47810 (web page)
ROUTER = ("127.0.0.1", int(os.environ.get("UDP_BUS_PORT") or 47800))
HTTP_ADDR = ("0.0.0.0", int(os.environ.get("TRENER_PORT") or 47810))
VERSION = "2.13"
KEY_FILE = ROOT / "klucz-telefonu.txt"
_build = {"at": 0.0, "id": ""}


def web_build() -> str:
    """A short fingerprint of the app files on disk: a page with another one is an old version."""
    now = time.time()
    if now - _build["at"] < 2 and _build["id"]:
        return _build["id"]
    import hashlib
    h = hashlib.sha1()
    for p in sorted(WEB.rglob("*")):
        if p.is_file():
            st = p.stat()
            h.update(f"{p.relative_to(WEB).as_posix()}|{st.st_size}|{st.st_mtime_ns}\n".encode())
    _build.update(at=now, id=h.hexdigest()[:12])
    return _build["id"]
LOCAL = {"127.0.0.1", "::1", "::ffff:127.0.0.1"}
HELLO_EVERY = 3.0
ROUTER_SILENT_S = 4.0
IDLE_EXIT_S = 45 * 60          # no browser connected for this long: exit
MAX_EVENTS = 4000
# 2.9.5: a window that closed (its live stream gone this long, not back) loses everything it scheduled
ORPHAN_GRACE = 4.0
CID_RE = re.compile(r"^[A-Za-z0-9-]{1,40}$")


def clean_cid(v) -> str:
    return v if isinstance(v, str) and CID_RE.match(v) else ""
BLACK = {1, 3, 6, 8, 10}

log = logging.getLogger("trener")


class Bus:
    """Listener on the router's bus, plus the note scheduler."""

    def __init__(self, router=ROUTER, name="trener"):
        self.router = router
        self.name = name
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        if hasattr(socket, "SIO_UDP_CONNRESET"):
            self.sock.ioctl(socket.SIO_UDP_CONNRESET, False)
        self.sock.bind(("127.0.0.1", 0))
        self.sock.settimeout(0.25)
        self.clients: list[queue.Queue] = []
        self.clients_lock = threading.Lock()
        self.last_heard = 0.0
        self.linked = False
        self.keys = deque(maxlen=40000)     # 2.1: your keys (t, on, note, vel) for Złap to; ~20 min of busy playing
        self.pedal = deque(maxlen=4000)     # (t, value) of the sustain pedal (the router's log has no pedal)
        self.last_client_seen = time.time()
        self.heap: list = []
        self.seq = 0
        self.held: dict[tuple[int, int], str] = {}   # sounding note -> the window that played it
        self.owners: dict[str, int] = {}               # window id -> open live streams
        self.cv = threading.Condition()
        self.stop_event = threading.Event()

    # --- browser side -----------------------------------------------------
    def subscribe(self) -> queue.Queue:
        q: queue.Queue = queue.Queue(maxsize=2000)
        with self.clients_lock:
            self.clients.append(q)
        self.last_client_seen = time.time()
        return q

    def unsubscribe(self, q):
        with self.clients_lock:
            if q in self.clients:
                self.clients.remove(q)
        self.last_client_seen = time.time()

    def broadcast(self, event: dict):
        data = json.dumps(event, separators=(",", ":"))
        with self.clients_lock:
            for q in list(self.clients):
                try:
                    q.put_nowait(data)
                except queue.Full:
                    pass

    # --- router side -------------------------------------------------------
    def send(self, msg: dict):
        try:
            self.sock.sendto(json.dumps(msg, separators=(",", ":")).encode(), self.router)
        except OSError:
            pass

    def listen(self):
        last_hello = 0.0
        while not self.stop_event.is_set():
            now = time.time()
            if now - last_hello >= HELLO_EVERY:
                self.send({"t": "hello", "name": self.name})
                last_hello = now
            linked = now - self.last_heard < ROUTER_SILENT_S
            if linked != self.linked:
                self.linked = linked
                self.broadcast({"t": "link", "router": linked, "now": now})
            try:
                data, _ = self.sock.recvfrom(16384)
            except (socket.timeout, OSError):
                continue
            self.last_heard = time.time()
            try:
                event = json.loads(data)
            except ValueError:
                continue
            if isinstance(event, dict):
                event["now"] = round(self.last_heard, 4)
                self.remember(event)
                self.broadcast(event)

    def remember(self, e: dict):
        """2.1: keep your recent keys and pedal (not Trener's own notes) for Złap to."""
        try:
            t = float(e.get("ts") or e["now"])
            if e.get("t") == "note" and e.get("src", "keys") == "keys":
                self.keys.append((t, bool(e.get("on")), int(e["note"]), int(e.get("vel") or 0)))
            elif e.get("t") == "pedal" and (e.get("cc") == 64 or e.get("pedal") == "sustain"):
                self.pedal.append((t, int(e.get("value") or 0)))
        except (KeyError, TypeError, ValueError):
            pass

    # --- scheduler ------------------------------------------------------------
    def schedule(self, t0: float, events: list, owner: str = "") -> int:
        n = 0
        with self.cv:
            for e in events[:MAX_EVENTS]:
                m = e.get("m") if isinstance(e, dict) else None
                t = e.get("t") if isinstance(e, dict) else None
                if (not isinstance(m, list) or len(m) != 3 or not all(isinstance(b, int) for b in m)
                        or m[0] & 0xE0 != 0x80 or not 0 <= m[1] < 128 or not 0 <= m[2] < 128
                        or not isinstance(t, (int, float)) or not 0 <= t < 900):
                    continue
                self.seq += 1
                heapq.heappush(self.heap, (t0 + float(t), self.seq, m, owner))
                n += 1
            self.cv.notify()
        return n

    def stop_all(self):
        with self.cv:
            self.heap.clear()
            held = sorted(self.held)
            self.held.clear()
            self.cv.notify()
        if held:
            self.send({"t": "play", "midi": [[0x80 | ch, note, 0] for ch, note in held]})

    def stop_owner(self, owner: str) -> int:
        """2.9.5: drop what one window scheduled and release the notes it holds; other windows play on."""
        if not owner:
            return 0
        with self.cv:
            before = len(self.heap)
            self.heap = [h for h in self.heap if h[3] != owner]
            heapq.heapify(self.heap)
            held = sorted(k for k, o in self.held.items() if o == owner)
            for k in held:
                del self.held[k]
            self.cv.notify()
        if held:
            self.send({"t": "play", "midi": [[0x80 | ch, note, 0] for ch, note in held]})
        return before - len(self.heap)

    def window_open(self, cid: str):
        if cid:
            with self.clients_lock:
                self.owners[cid] = self.owners.get(cid, 0) + 1

    def window_closed(self, cid: str):
        if not cid:
            return
        with self.clients_lock:
            self.owners[cid] = max(0, self.owners.get(cid, 0) - 1)
        t = threading.Timer(ORPHAN_GRACE / TIME_SCALE, self._orphan, [cid])
        t.daemon = True
        t.start()

    def _orphan(self, cid: str):
        with self.clients_lock:
            if self.owners.get(cid, 0) > 0:
                return                     # the window came back (a reconnect, not a close)
            self.owners.pop(cid, None)
        self.stop_owner(cid)

    def player(self):
        # Coarse waits on the condition (Windows timer ~15 ms), the last <20 ms with
        # time.sleep, which Python 3.11+ runs on a high-resolution timer.
        while not self.stop_event.is_set():
            with self.cv:
                while not self.heap and not self.stop_event.is_set():
                    self.cv.wait(0.5)
                if self.stop_event.is_set():
                    return
                wait = (self.heap[0][0] - time.time()) / TIME_SCALE    # real seconds (TIME_SCALE: tests only)
                if wait > 0.02:
                    self.cv.wait(wait - 0.016)
                    continue
            if wait > 0.0005:
                _real_sleep(wait)
            with self.cv:
                batch = []
                now = time.time()
                while self.heap and self.heap[0][0] <= now + 0.001 and len(batch) < 64:
                    h = heapq.heappop(self.heap)
                    batch.append((h[2], h[3]))
                for m, owner in batch:
                    key = (m[0] & 0x0F, m[1])
                    if m[0] & 0xF0 == 0x90 and m[2] > 0:
                        self.held[key] = owner
                    else:
                        self.held.pop(key, None)
            if batch:
                self.send({"t": "play", "midi": [m for m, _ in batch]})

    def start(self):
        threading.Thread(target=self.listen, name="bus-listen", daemon=True).start()
        threading.Thread(target=self.player, name="bus-player", daemon=True).start()
        return self

    def close(self):
        self.stop_all()
        self.send({"t": "bye"})
        self.stop_event.set()
        with self.cv:
            self.cv.notify_all()


# --- insights from notes.csv ---------------------------------------------------
_insight_cache = {"at": 0.0, "value": None}


def insights(folder: Path = NOTES_DIR, days: int = 3) -> dict:
    if time.time() - _insight_cache["at"] < 60 and _insight_cache["value"] is not None:
        return _insight_cache["value"]
    out = {"ok": False}
    try:
        since = time.time() - days * 86400
        white, black, per_day = [], [], {}
        for t, note, vel, _out in notes_report.recent_rows(folder, days + 1):
            if t < since:
                continue
            day = datetime.fromtimestamp(t).date().isoformat()
            per_day[day] = per_day.get(day, 0) + 1
            if vel is None:            # 2.0: a Mega row has a contact time there, not a raw velocity
                continue
            (black if note % 12 in BLACK else white).append(vel)
        if white or black:
            out = {
                "ok": True, "days": days, "notes": len(white) + len(black),
                "white_ones": round(sum(v == 1 for v in white) / max(1, len(white)), 4),
                "black_ones": round(sum(v == 1 for v in black) / max(1, len(black)), 4),
                "black_share": round(len(black) / max(1, len(white) + len(black)), 4),
                "white_median": statistics.median(white) if white else None,
                "per_day": per_day,
            }
    except OSError:
        pass
    _insight_cache.update(at=time.time(), value=out)
    return out


def last_log(folder: Path = NOTES_DIR) -> dict:
    """2.0: the newest line of the router's note files (either format): when did the router last write a key?"""
    best = None
    for f in list(folder.glob("notes-mega-*.csv")) + list(folder.glob("notes-2*.csv")):
        try:
            st = f.stat()
        except OSError:
            continue
        if best is None or st.st_mtime > best[1]:
            best = (f, st.st_mtime, st.st_size)
    if best is None:
        return {"file": None, "last": None}
    f, _mt, size = best
    last = None
    try:
        with f.open("rb") as fh:
            fh.seek(max(0, size - 4096))
            for line in reversed(fh.read().decode("ascii", errors="ignore").splitlines()):
                try:
                    last = float(line.split(",")[0])
                    break
                except ValueError:
                    continue
    except OSError:
        pass
    return {"file": f.name, "last": last, "check": notes_report.check_tail(f)}


# --- 2.1: sessions and fragments (trener.db) ---------------------------------------------------------------
DB = {"conn": None, "lock": threading.Lock(), "last_cut": None, "import": None}


def db():
    if DB["conn"] is None:
        DB["conn"] = sessions.open_db(DB_FILE)
    return DB["conn"]


def cut_today(force: bool = False):
    with DB["lock"]:
        r = sessions.cut_day(db(), NOTES_DIR, date.today(), force=force)
        DB["last_cut"] = time.time()
        return r


def db_worker():
    """Once: import the last 4 weeks; then every 5 min cut today and keep one copy of the db a day."""
    try:
        with DB["lock"]:
            DB["import"] = sessions.import_recent(db(), NOTES_DIR, date.today())
        log.info("Sessions import: %s", DB["import"])
    except Exception as e:      # the db must never take the server down
        log.warning("Sessions import failed: %s", e)
    while True:
        try:
            cut_today()
            with DB["lock"]:
                if sessions.daily_backup(db(), ROOT, date.today()):
                    log.info("trener.db: daily copy made")
        except Exception as e:
            log.warning("Sessions cut failed: %s", e)
        time.sleep(300)


def api_sessions(day: str) -> dict:
    try:
        d = date.fromisoformat(day) if day else date.today()
    except ValueError:
        return {"error": "day"}
    with DB["lock"]:
        sessions.cut_day(db(), NOTES_DIR, d)
        return {"day": d.isoformat(), "sessions": sessions.day_sessions(db(), d.isoformat())}


def api_take(bus, body: dict) -> dict:
    """2.6 Wtedy i dziś: your keys between t0 and t1 (server time) as a take of a piece; from the bus memory, else the log."""
    try:
        t0, t1 = float(body["t0"]), float(body["t1"])
    except (KeyError, TypeError, ValueError):
        return {"ok": False}
    piece, name = str(body.get("piece") or "")[:80], str(body.get("name") or "Utwór")
    meta_ = body.get("meta") if isinstance(body.get("meta"), dict) else {}
    if not piece or not 0 < t1 - t0 <= 900:
        return {"ok": False}
    keys = [k for k in list(bus.keys) if t0 - 0.5 <= k[0] <= t1 + 1]
    pedal = [p for p in list(bus.pedal) if t0 - 60 <= p[0] <= t1 + 1]
    if not any(k[1] for k in keys):
        keys = notes_report.day_events(NOTES_DIR, date.today(), lo=t0 - 0.5, hi=t1 + 1)
        pedal = []
    with DB["lock"]:
        got = sessions.take(db(), keys, pedal, t0, t1, piece, name, meta_)
    return {"ok": True, **got} if got else {"ok": False}


def midi_files(limit: int = 3000) -> list:
    """The .mid files under CodexPedalModes/midi (relative paths with /), newest folders first is not needed: by name."""
    if not MIDI_DIR.is_dir():
        return []
    out = [p.relative_to(MIDI_DIR).as_posix() for p in MIDI_DIR.rglob("*") if p.suffix.lower() in (".mid", ".midi") and p.is_file()]
    return sorted(out, key=str.lower)[:limit]


def midi_file(rel: str) -> Path | None:
    """One file from the midi folder, never outside it (no .., no absolute paths), at most 2 MB."""
    if not rel or "\\" in rel or rel.startswith("/") or ".." in rel.split("/"):
        return None
    p = (MIDI_DIR / rel).resolve()
    try:
        p.relative_to(MIDI_DIR.resolve())
    except ValueError:
        return None
    if p.suffix.lower() not in (".mid", ".midi") or not p.is_file() or p.stat().st_size > 2_000_000:
        return None
    return p


PACK_SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{0,59}$")
PACK_FILES = {"melodia.mid", "zrodla.md", "historia.md"}


def song_pack_dir(slug: str) -> Path | None:
    """The folder of one song pack, never outside PACKS_DIR (the slug is a plain name)."""
    if not isinstance(slug, str) or not PACK_SLUG.match(slug):
        return None
    d = PACKS_DIR / slug
    return d if (d / "piosenka.json").is_file() else None


def song_pack(slug: str) -> dict | None:
    """piosenka.json of one pack (read as data, at most 1 MB) and which extra files it has; None when absent."""
    d = song_pack_dir(slug)
    if not d:
        return None
    f = d / "piosenka.json"
    if f.stat().st_size > 1_000_000:
        return {"slug": slug, "error": "piosenka.json ponad 1 MB"}
    try:
        pack = json.loads(f.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        return {"slug": slug, "error": f"piosenka.json nie jest poprawnym JSON: {e}"}
    if not isinstance(pack, dict):
        return {"slug": slug, "error": "piosenka.json nie jest obiektem"}
    pack["files"] = sorted(n for n in PACK_FILES if (d / n).is_file())
    return pack


def song_packs() -> list:
    """All packs, short: slug, artist, title, state, files (or the error that stops one); by title."""
    if not PACKS_DIR.is_dir():
        return []
    out = []
    for d in sorted(PACKS_DIR.iterdir()):
        if not d.is_dir() or not PACK_SLUG.match(d.name):
            continue
        p = song_pack(d.name)
        if not p:
            continue
        if p.get("error"):
            out.append({"slug": d.name, "error": p["error"]})
        else:
            out.append({k: p.get(k) for k in ("slug", "artist", "title", "state", "files")})
    return sorted(out, key=lambda x: str(x.get("title") or x["slug"]).lower())


def song_pack_file(slug: str, name: str) -> Path | None:
    """One extra file of a pack (melodia.mid, zrodla.md, historia.md), at most 2 MB."""
    d = song_pack_dir(slug)
    if not d or name not in PACK_FILES:
        return None
    p = d / name
    return p if p.is_file() and p.stat().st_size <= 2_000_000 else None


def api_capture(bus, seconds: float) -> dict:
    """Złap to: from the bus memory; after a restart (nothing in memory), from the router's log."""
    now = time.time()
    seconds = max(10.0, min(600.0, seconds))
    keys = [k for k in list(bus.keys) if k[0] >= now - seconds]
    pedal = [p for p in list(bus.pedal) if p[0] >= now - seconds]
    if not any(k[1] for k in keys):
        keys = notes_report.day_events(NOTES_DIR, date.today(), lo=now - seconds, hi=now + 1)
        pedal = []
    with DB["lock"]:
        got = sessions.capture(db(), keys, pedal, now, seconds)
    if not got:
        return {"ok": False, "say": f"Nic nie zagrałeś w ostatnich {round(seconds / 60) if seconds >= 60 else round(seconds)} {'min' if seconds >= 60 else 's'}."}
    return {"ok": True, **got}


def db_info() -> dict:
    try:
        with DB["lock"]:
            c = db()
            n_s = c.execute("SELECT COUNT(*) FROM sessions").fetchone()[0]
            n_f = c.execute("SELECT COUNT(*) FROM fragments").fetchone()[0]
            n_k = c.execute("SELECT COUNT(*) FROM fragments WHERE kept = 1").fetchone()[0]
        return {"sessions": n_s, "fragments": n_f, "kept": n_k, "last_cut": DB["last_cut"]}
    except Exception as e:
        return {"error": str(e)}


def health(bus) -> dict:
    """Stan (F1): is everything that listens to your playing alive? Each source with the time of its last sign of life:
    the router's note file (and whether its lines keep the contract), the bus, the saved data."""
    now = time.time()
    log_info = last_log()
    age = now - log_info["last"] if log_info["last"] else None
    try:
        data_at = DATA_FILE.stat().st_mtime
    except OSError:
        data_at = None
    return {"version": VERSION, "now": now, "router": bus.linked, "log": log_info, "log_age": round(age) if age is not None else None,
            "capturing": (ROOT.parent / "capture-notes").exists(),
            "bus_last": bus.last_heard or None, "data_last": data_at, "db": db_info()}


_week_cache = {"at": 0.0, "value": None}


def phrases(day: str, folder: Path = NOTES_DIR) -> dict:
    """Zeszyt (1.17): the phrases played on a day (YYYY-MM-DD, default today), from the router's note file."""
    try:
        d = date.fromisoformat(day) if day else date.today()
    except ValueError:
        d = date.today()
    try:
        return {"day": d.isoformat(), "phrases": notes_report.day_phrases(folder, d)[-80:]}
    except Exception as exc:          # a broken file must not break the page
        log.warning("phrases: %s", exc)
        return {"day": d.isoformat(), "phrases": []}


def week(folder: Path = NOTES_DIR) -> dict:
    if time.time() - _week_cache["at"] < 120 and _week_cache["value"] is not None:
        return _week_cache["value"]
    try:
        out = notes_report.week_report(folder)
    except Exception:
        logging.exception("week report failed")
        out = {"ok": False}
    _week_cache.update(at=time.time(), value=out)
    return out


# --- saved progress --------------------------------------------------------------
data_lock = threading.Lock()


def load_data() -> dict:
    try:
        return json.loads(DATA_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def merge_data(new: dict, old: dict) -> dict:
    """Two windows (computer + iPhone, or an old tab) each send their whole copy. Progress must never go back:
    per thing in "mastery" the record with more passes wins; per day the larger counters win."""
    out = dict(new)
    om, nm = old.get("mastery"), new.get("mastery")
    if isinstance(om, dict):
        merged = dict(om)
        for k, r in (nm or {}).items():
            o = om.get(k)
            if not isinstance(o, dict) or not isinstance(r, dict) or (r.get("passes") or 0) >= (o.get("passes") or 0):
                merged[k] = r
        out["mastery"] = merged
    # songs: a window that never saw a song must not drop it; a deleted song stays deleted
    gone = set(old.get("songsDeleted") or []) | set(new.get("songsDeleted") or [])
    if isinstance(old.get("songs"), list) or isinstance(new.get("songs"), list) or gone:
        by_id = {}
        for s in (old.get("songs") or []):
            if isinstance(s, dict) and s.get("id"):
                by_id[s["id"]] = s
        order = [s.get("id") for s in (new.get("songs") or []) if isinstance(s, dict)]
        for s in (new.get("songs") or []):
            if isinstance(s, dict) and s.get("id"):
                by_id[s["id"]] = s
        ids = order + [i for i in by_id if i not in order]
        out["songs"] = [by_id[i] for i in ids if i in by_id and i not in gone]
        out["songsDeleted"] = sorted(gone)
    od, nd = old.get("days"), new.get("days")
    if isinstance(od, dict):
        days = dict(od)
        for d, rec in (nd or {}).items():
            o = od.get(d)
            if isinstance(o, dict) and isinstance(rec, dict):
                m = dict(o)
                for f, v in rec.items():
                    if isinstance(v, dict) and isinstance(o.get(f), dict):     # 2.0: days[d].places: per place, the larger
                        m[f] = {**o[f], **{k: max(x, o[f][k]) if isinstance(x, (int, float)) and isinstance(o[f].get(k), (int, float)) else x for k, x in v.items()}}
                    else:
                        m[f] = max(v, o[f]) if isinstance(v, (int, float)) and isinstance(o.get(f), (int, float)) else v
                days[d] = m
            else:
                days[d] = rec
        out["days"] = days
    # settings and modes: per field the newer change wins (data["at"]["settings.gain"] = ms); a window opened
    # earlier cannot put old values back. Windows without "at" (old version) never win over a stamped change.
    oa, na = old.get("at"), new.get("at")
    if isinstance(oa, dict):
        na = na if isinstance(na, dict) else {}
        at = dict(na)
        for unit, ots in oa.items():
            nts = na.get(unit)
            nts = nts if isinstance(nts, (int, float)) else 0
            if not isinstance(ots, (int, float)) or ots <= nts:
                continue
            part, _, name = unit.partition(".")
            src = old.get(part)
            if part not in ("settings", "modes") or not isinstance(src, dict) or name not in src:
                continue
            dst = out.get(part)
            dst = dict(dst) if isinstance(dst, dict) else {}
            dst[name] = src[name]
            out[part] = dst
            at[unit] = ots
        out["at"] = at
    return out


def save_data(obj: dict) -> dict:
    with data_lock:
        obj = merge_data(obj, load_data())
        backup = DATA_FILE.with_name(f"trener-dane.kopia-{date.today():%Y%m%d}.json")
        if DATA_FILE.exists() and not backup.exists():
            try:
                backup.write_bytes(DATA_FILE.read_bytes())
            except OSError:
                pass
        tmp = DATA_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(obj, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, DATA_FILE)
        # keep the 10 newest daily backups
        old = sorted(ROOT.glob("trener-dane.kopia-*.json"))[:-10]
        for p in old:
            try:
                p.unlink()
            except OSError:
                pass
        return obj


# --- other devices -----------------------------------------------------------------------
def phone_key() -> str:
    try:
        k = KEY_FILE.read_text(encoding="utf-8").strip()
        if re.fullmatch(r"[A-Za-z0-9_-]{8,64}", k):
            return k
    except OSError:
        pass
    k = secrets.token_urlsafe(9)
    KEY_FILE.write_text(k + "\n", encoding="utf-8")
    return k


def lan_ips() -> list[str]:
    """Addresses of this PC in the home network, the likely one first."""
    out = []
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("192.168.255.255", 9))      # no packet is sent; picks the outgoing interface
        out.append(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    try:
        for ip in socket.gethostbyname_ex(socket.gethostname())[2]:
            if ip not in out:
                out.append(ip)
    except OSError:
        pass
    private = re.compile(r"^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)")
    return [ip for ip in out if private.match(ip)] or [ip for ip in out if not ip.startswith("127.")]


DENIED = """<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Trener</title><body style="font-family:system-ui;background:#1b1830;color:#f1edf9;padding:28px;line-height:1.5">
<h1>Trener</h1><p>Ten adres potrzebuje klucza. Na komputerze, w oknie Trenera, kliknij <b>Na telefonie</b>
i zeskanuj kod QR aparatem.</p></body>"""


# --- HTTP ---------------------------------------------------------------------------
def make_handler(bus: Bus):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt, *args):
            pass

        def _json(self, obj, code=200):
            body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def _body(self):
            n = int(self.headers.get("Content-Length") or 0)
            if n > 5_000_000:
                raise ValueError("too large")
            return json.loads(self.rfile.read(n) or b"{}")

        def _local(self):
            return self.client_address[0] in LOCAL

        def _allowed(self):
            """This PC always; other devices with the key (?k= in the URL, or the cookie it sets)."""
            if self._local():
                return True
            key = phone_key()
            k = parse_qs(urlparse(self.path).query).get("k", [""])[0]
            if k and secrets.compare_digest(k, key):
                return True
            cookie = self.headers.get("Cookie") or ""
            return any(c.strip() == f"trener_k={key}" for c in cookie.split(";"))

        def _deny(self):
            body = DENIED.encode("utf-8")
            self.close_connection = True       # an unread request body must not become the next request
            self.send_response(403)
            self.send_header("Connection", "close")
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            url = urlparse(self.path)
            path = url.path
            if not self._allowed():
                return self._deny()
            if path == "/api/phone":
                if not self._local():
                    return self._deny()
                ips = lan_ips()
                key = phone_key()
                return self._json({"key": key, "ips": ips, "urls": [f"http://{ip}:{HTTP_ADDR[1]}/?k={key}" for ip in ips]})
            if path == "/api/events":
                return self._events()
            if path == "/api/now":
                return self._json({"now": time.time(), "router": bus.linked, "version": VERSION, "build": web_build(), "remote": not self._local()})
            if path == "/api/data":
                return self._json(load_data())
            if path == "/api/insights":
                return self._json(insights())
            if path == "/api/week":
                return self._json(week())
            if path == "/api/takes":
                with DB["lock"]:
                    return self._json({"pieces": sessions.pieces(db())})
            if path == "/api/song-packs":
                return self._json({"packs": song_packs()})
            if path == "/api/song-pack":
                p = song_pack((parse_qs(url.query).get("slug") or [""])[0])
                return self._json(p) if p else self._json({"error": "not found"}, 404)
            if path == "/api/song-pack-file":
                q = parse_qs(url.query)
                f = song_pack_file((q.get("slug") or [""])[0], (q.get("name") or [""])[0])
                if not f:
                    return self._json({"error": "not found"}, 404)
                data = f.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "audio/midi" if f.suffix == ".mid" else "text/markdown; charset=utf-8")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return
            if path == "/api/midi-files":
                return self._json({"files": midi_files()})
            if path == "/api/midi-file":
                f = midi_file((parse_qs(url.query).get("path") or [""])[0])
                if not f:
                    return self._json({"error": "not found"}, 404)
                data = f.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "audio/midi")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return
            if path == "/api/health":
                return self._json(health(bus))
            if path == "/api/phrases":
                return self._json(phrases(parse_qs(url.query).get("day", [""])[0]))
            if path == "/api/sessions":
                return self._json(api_sessions(parse_qs(url.query).get("day", [""])[0]))
            if path == "/api/fragments":
                q = parse_qs(url.query)
                with DB["lock"]:
                    if (q.get("session") or [""])[0].isdigit():
                        return self._json({"fragments": sessions.session_fragments(db(), int(q["session"][0]))})
                    if q.get("kept"):
                        return self._json({"fragments": sessions.kept_fragments(db())})
                    days = min(60, max(1, int((q.get("days") or ["7"])[0]) if (q.get("days") or ["7"])[0].isdigit() else 7))
                    if q.get("notes"):
                        return self._json({"fragments": sessions.recent_with_notes(db(), time.time() - days * 86400)})
                    return self._json({"fragments": sessions.recent_fragments(db(), time.time() - days * 86400)})
            m = re.fullmatch(r"/api/fragments/(\d+)", path)
            if m:
                with DB["lock"]:
                    f = sessions.fragment(db(), int(m.group(1)))
                return self._json(f) if f else self._json({"error": "not found"}, 404)
            if path == "/":
                path = "/index.html"
            target = (WEB / path.lstrip("/")).resolve()
            if WEB.resolve() not in target.parents or not target.is_file():
                self.send_error(404)
                return
            body = target.read_bytes()
            # fixed types: the Windows registry sometimes maps .js/.css to text/plain
            ctype = {".js": "text/javascript", ".css": "text/css", ".html": "text/html",
                     ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png",
                     ".mp4": "video/mp4", ".ico": "image/x-icon"}.get(
                target.suffix, mimetypes.guess_type(target.name)[0] or "application/octet-stream")
            # byte ranges: Safari on iPhone plays video only from servers that support them
            status, total = 200, len(body)
            m = re.fullmatch(r"bytes=(\d*)-(\d*)", (self.headers.get("Range") or "").strip())
            if m and (m.group(1) or m.group(2)):
                if m.group(1):
                    a = int(m.group(1)); b = int(m.group(2)) if m.group(2) else total - 1
                else:
                    a = max(0, total - int(m.group(2))); b = total - 1
                b = min(b, total - 1)
                if a <= b:
                    status, body = 206, body[a:b + 1]
            self.send_response(status)
            self.send_header("Content-Type", ctype + ("; charset=utf-8" if ctype.startswith("text") else ""))
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Accept-Ranges", "bytes")
            if status == 206:
                self.send_header("Content-Range", f"bytes {a}-{b}/{total}")
            self.send_header("Cache-Control", "no-cache")
            if not self._local():
                # the key stays in the address (so "Add to Home Screen" keeps it) and in a cookie
                self.send_header("Set-Cookie", f"trener_k={phone_key()}; Max-Age=31536000; Path=/; SameSite=Lax")
            self.end_headers()
            self.wfile.write(body)

        def do_POST(self):
            path = urlparse(self.path).path
            if not self._allowed():
                return self._deny()
            if path == "/api/quit":
                if not self._local():
                    return self._deny()
                self._json({"ok": True})
                threading.Thread(target=self.server.shutdown, daemon=True).start()
                return
            try:
                body = self._body()
            except (ValueError, json.JSONDecodeError):
                return self._json({"error": "bad json"}, 400)
            if path == "/api/play":
                now = time.time()
                t0 = body.get("at")
                if not isinstance(t0, (int, float)) or t0 < now - 1 or t0 > now + 600:
                    lead = body.get("lead", 0.25)
                    t0 = now + (lead if isinstance(lead, (int, float)) and 0 <= lead <= 10 else 0.25)
                n = bus.schedule(float(t0), body.get("events") or [], clean_cid(body.get("cid")))
                return self._json({"t0": t0, "now": now, "scheduled": n})
            if path == "/api/stop":
                # 2.9.5: {"cid", "only": true} = only that window (sent when a window closes); otherwise everything
                cid = clean_cid(body.get("cid")) if isinstance(body, dict) else ""
                if cid and body.get("only"):
                    bus.stop_owner(cid)
                else:
                    bus.stop_all()
                return self._json({"ok": True})
            if path == "/api/capture":
                sec = body.get("seconds", sessions.CAPTURE_S) if isinstance(body, dict) else sessions.CAPTURE_S
                return self._json(api_capture(bus, float(sec) if isinstance(sec, (int, float)) else sessions.CAPTURE_S))
            if path == "/api/takes" and isinstance(body, dict):
                return self._json(api_take(bus, body))
            if path == "/api/fragments/import" and isinstance(body, dict):
                with DB["lock"]:
                    f = sessions.import_piece(db(), body.get("name"), body.get("notes"))
                return self._json(f) if f else self._json({"error": "notes"}, 400)
            if path == "/api/fragments/new" and isinstance(body, dict) and isinstance(body.get("notes"), list):
                with DB["lock"]:
                    f = sessions.create_version(db(), int(body.get("parent_id") or 0), body["notes"][:20000], body.get("pedal"), body.get("name"))
                return self._json(f) if f else self._json({"error": "parent"}, 404)
            m = re.fullmatch(r"/api/fragments/(\d+)(/analysis)?", path)
            if m and isinstance(body, dict):
                fid = int(m.group(1))
                with DB["lock"]:
                    if m.group(2):
                        ok = isinstance(body.get("analysis"), dict) and sessions.save_analysis(db(), fid, body["analysis"], int(body.get("v") or 1))
                        return self._json({"ok": bool(ok)}, 200 if ok else 404)
                    f = sessions.update_fragment(db(), fid, kept=body.get("kept"), name=body.get("name"))
                return self._json(f) if f else self._json({"error": "not found"}, 404)
            if path == "/api/data":
                if not isinstance(body, dict):
                    return self._json({"error": "object expected"}, 400)
                merged = save_data(body)
                return self._json({"ok": True, "mastery": merged.get("mastery", {}), "songs": merged.get("songs"),
                                   "settings": merged.get("settings"), "at": merged.get("at")})
            self.send_error(404)

        def do_PATCH(self):
            return self.do_POST()

        def _events(self):
            cid = clean_cid((parse_qs(urlparse(self.path).query).get("cid") or [""])[0])
            q = bus.subscribe()
            bus.window_open(cid)
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "keep-alive")
            self.end_headers()
            try:
                first = {"t": "link", "router": bus.linked, "now": time.time()}
                self.wfile.write(f"data: {json.dumps(first)}\n\n".encode())
                self.wfile.flush()
                while not bus.stop_event.is_set():
                    try:
                        data = q.get(timeout=5)
                        self.wfile.write(f"data: {data}\n\n".encode())
                    except queue.Empty:
                        self.wfile.write(f"data: {json.dumps({'t': 'tick', 'now': time.time()})}\n\n".encode())
                    self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError, OSError):
                pass
            finally:
                bus.unsubscribe(q)
                bus.window_closed(cid)

    return Handler


class Server(ThreadingHTTPServer):
    # Windows lets a second process bind a port with SO_REUSEADDR: never use it there
    allow_reuse_address = os.name != "nt"


def take_over_port(port: int) -> bool:
    """False if this version already runs. An older Trener (before 1.2) is closed first."""
    import urllib.request
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/now", timeout=1.5) as r:
            info = json.loads(r.read() or b"{}")
    except Exception:
        return True                      # nothing there
    if info.get("version") == VERSION:
        return False
    if info.get("version"):              # 1.2+: ask it to quit
        try:
            req = urllib.request.Request(f"http://127.0.0.1:{port}/api/quit", data=b"{}", method="POST")
            urllib.request.urlopen(req, timeout=1.5).read()
        except Exception:
            pass
    elif os.name == "nt":                # 1.0/1.1 had no quit: end the process that listens on the port
        try:
            out = subprocess.run(["netstat", "-ano", "-p", "TCP"], capture_output=True, text=True, timeout=5,
                                 creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout
            for line in out.splitlines():
                parts = line.split()
                # state names are translated in some Windows languages: a listening socket has no remote end
                if len(parts) >= 5 and parts[1].endswith(f":{port}") and parts[2] in ("0.0.0.0:0", "[::]:0") and parts[4].isdigit():
                    pid = int(parts[4])
                    if pid != os.getpid():
                        subprocess.run(["taskkill", "/PID", str(pid), "/F"], capture_output=True, timeout=5,
                                       creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
                        log.info("Closed old Trener (pid %s)", pid)
        except Exception as e:
            log.warning("Could not close old Trener: %s", e)
    for _ in range(20):                  # wait until the port is free
        time.sleep(0.2)
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.3):
                pass
        except OSError:
            return True
    return True


def main(argv=None):
    argv = argv or sys.argv[1:]
    logging.basicConfig(filename=ROOT / "trener.log", level=logging.INFO,
                        format="%(asctime)s %(levelname)s %(message)s")
    addr = ("127.0.0.1", HTTP_ADDR[1]) if "--local-only" in argv else HTTP_ADDR
    if not take_over_port(addr[1]):
        log.info("Trener %s already running", VERSION)
        return 0
    try:
        server = Server(addr, make_handler(bus := Bus().start()))
    except OSError as e:
        log.info("Port %s busy (%s): Trener already running", addr[1], e)
        return 0
    server.daemon_threads = True
    phone_key()
    log.info("Trener %s up on http://%s:%s (network: %s)", VERSION, *addr, ", ".join(lan_ips()))

    def watchdog():
        while True:
            time.sleep(30)
            with bus.clients_lock:
                busy = bool(bus.clients)
            if not busy and time.time() - bus.last_client_seen > IDLE_EXIT_S:
                log.info("No window open for %d min: exiting", IDLE_EXIT_S // 60)
                bus.close()
                server.shutdown()
                return

    if "--no-idle-exit" not in argv:
        threading.Thread(target=watchdog, daemon=True).start()
    threading.Thread(target=db_worker, daemon=True).start()
    try:
        server.serve_forever(poll_interval=0.5)
    finally:
        bus.close()
        log.info("Trener stopped")
    return 0


if __name__ == "__main__":
    sys.exit(main())
