"""Trener 2.1 (C1, C3): your playing becomes material.

The router's note log is cut into sessions (more than SESSION_GAP of silence between them) and fragments (a phrase:
PHRASE_PAUSE of silence, at least PHRASE_MIN notes, exactly like Zeszyt), and kept in trener.db (SQLite, next to
trener-dane.json, never in git). The notes are copied in at cut time, so the db does not depend on the weekly files.

"Złap to" (double C57): the last CAPTURE_S seconds as one fragment, kept, from the server's own memory of the bus
(with the pedal, which the router's log does not have); after a restart, from the log.

One writer: the server. Every function takes a connection; nothing here knows about HTTP.
"""
from __future__ import annotations

import datetime
import json
import sqlite3
import time
from pathlib import Path

import notes_report

SCHEMA_VERSION = 1
SESSION_GAP = 600.0          # more than 10 min of silence = a new session
CAPTURE_S = 120.0            # "Złap to": the last 2 minutes
IMPORT_DAYS = 28             # once: the last 4 weeks

SCHEMA = """
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY,
    day TEXT NOT NULL,
    start REAL NOT NULL UNIQUE,
    end REAL NOT NULL,
    n INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS fragments (
    id INTEGER PRIMARY KEY,
    session_id INTEGER REFERENCES sessions(id),
    source TEXT NOT NULL,                 -- 'auto' (a phrase) or 'capture' (Złap to)
    start REAL NOT NULL,
    dur REAL NOT NULL,
    n INTEGER NOT NULL,
    notes TEXT NOT NULL,                  -- JSON [[pitch, t, dur, vel], ...], t from the fragment start
    pedal TEXT NOT NULL DEFAULT '[]',     -- JSON [[t, value], ...]
    kept INTEGER NOT NULL DEFAULT 0,
    name TEXT,
    parent_id INTEGER REFERENCES fragments(id),   -- a version of another fragment (wersja_od)
    analysis TEXT,                        -- JSON from the browser's harmony engine
    analysis_v INTEGER,
    created REAL NOT NULL,
    UNIQUE (source, start)
);
CREATE INDEX IF NOT EXISTS fragments_session ON fragments(session_id);
CREATE INDEX IF NOT EXISTS sessions_day ON sessions(day);
"""


def open_db(path: Path) -> sqlite3.Connection:
    conn = sqlite3.connect(str(path), check_same_thread=False, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.executescript(SCHEMA)
    cols = {r[1] for r in conn.execute("PRAGMA table_info(fragments)")}
    for col in ("piece", "meta"):          # 2.6: takes of a piece (Wtedy i dziś)
        if col not in cols:
            conn.execute(f"ALTER TABLE fragments ADD COLUMN {col} TEXT")
    conn.execute("INSERT OR IGNORE INTO meta VALUES ('schema', ?)", (str(SCHEMA_VERSION),))
    conn.commit()
    return conn


def meta(conn, key: str, value=None):
    if value is None:
        row = conn.execute("SELECT value FROM meta WHERE key = ?", (key,)).fetchone()
        return row[0] if row else None
    conn.execute("INSERT OR REPLACE INTO meta VALUES (?, ?)", (key, str(value)))
    conn.commit()
    return value


def local_day(t: float) -> str:
    return datetime.datetime.fromtimestamp(t).date().isoformat()


# --- cutting (pure) -------------------------------------------------------------------------------------------
def cut_sessions(events: list[tuple], gap: float = SESSION_GAP) -> list[dict]:
    """[(t, on, note, vel)] sorted -> sessions [{start, end, n, fragments: [phrase, ...]}]. A session is continuous
    playing; more than `gap` seconds without a key down ends it. Phrases as in Zeszyt (notes_report.split_phrases)."""
    out, cur, down, last_up = [], [], set(), None
    for e in events:
        t, on, note, _ = e
        if on and not down and last_up is not None and t - last_up > gap and cur:
            out.append(cur)
            cur = []
        cur.append(e)
        if on:
            down.add(note)
        else:
            down.discard(note)
            if not down:
                last_up = t
    if cur:
        out.append(cur)
    sessions = []
    for evs in out:
        ons = [e for e in evs if e[1]]
        if not ons:
            continue
        sessions.append({"start": round(ons[0][0], 3), "end": round(evs[-1][0], 3), "n": len(ons),
                         "fragments": notes_report.split_phrases(evs)})
    return sessions


def window_fragment(events: list[tuple], pedal: list[tuple] = (), t_end: float | None = None, seconds: float = CAPTURE_S) -> dict | None:
    """Pure: the last `seconds` before t_end as ONE fragment (no cutting at pauses: Złap to keeps what you played,
    silences included). events [(t, on, note, vel)], pedal [(t, value)]. None if no key was pressed."""
    if t_end is None:
        t_end = max((e[0] for e in events), default=0.0)
    lo = t_end - seconds
    win = [e for e in events if lo <= e[0] <= t_end]
    ons = [e for e in win if e[1]]
    if not ons:
        return None
    t0 = ons[0][0]
    notes, held = [], {}
    for t, on, note, vel in win:
        if t < t0:
            continue
        if on:
            if note in held:
                n = held.pop(note)
                n[2] = round(t - t0 - n[1], 3)
            n = [note, round(t - t0, 3), round(t_end - t, 3), vel]   # still down at the end: lasts to the end
            notes.append(n)
            held[note] = n
        elif note in held:
            n = held.pop(note)
            n[2] = max(0.03, round(t - t0 - n[1], 3))
    ped = [[round(t - t0, 3), v] for t, v in pedal if t0 <= t <= t_end]
    before = [v for t, v in sorted(pedal) if t < t0]
    if before and before[-1] >= 64:          # the pedal was already down when you started: the fragment starts with it
        ped.insert(0, [0.0, before[-1]])
    return {"start": round(t0, 3), "dur": round(max(n[1] + n[2] for n in notes), 2), "n": len(notes), "notes": notes, "pedal": ped}


# --- storing ----------------------------------------------------------------------------------------------------
def store_sessions(conn, sessions: list[dict], now: float | None = None) -> dict:
    """Upsert, idempotent: cutting the same day twice changes nothing; a phrase that grew (today) is updated unless
    you kept it. Returns {sessions, fragments} written or updated."""
    now = now or time.time()
    s_n = f_n = 0
    with conn:
        for s in sessions:
            row = conn.execute("SELECT id FROM sessions WHERE start = ?", (s["start"],)).fetchone()
            if row:
                sid = row[0]
                conn.execute("UPDATE sessions SET end = ?, n = ? WHERE id = ?", (s["end"], s["n"], sid))
            else:
                sid = conn.execute("INSERT INTO sessions (day, start, end, n) VALUES (?, ?, ?, ?)",
                                   (local_day(s["start"]), s["start"], s["end"], s["n"])).lastrowid
            s_n += 1
            for f in s["fragments"]:
                old = conn.execute("SELECT id, kept, n FROM fragments WHERE source = 'auto' AND start = ?", (f["start"],)).fetchone()
                if old and (old["kept"] or old["n"] == f["n"]):
                    continue
                notes = json.dumps(f["notes"], separators=(",", ":"))
                if old:
                    conn.execute("UPDATE fragments SET session_id = ?, dur = ?, n = ?, notes = ?, analysis = NULL WHERE id = ?",
                                 (sid, f["dur"], f["n"], notes, old["id"]))
                else:
                    conn.execute("INSERT INTO fragments (session_id, source, start, dur, n, notes, created) VALUES (?, 'auto', ?, ?, ?, ?, ?)",
                                 (sid, f["start"], f["dur"], f["n"], notes, now))
                f_n += 1
    return {"sessions": s_n, "fragments": f_n}


def cut_day(conn, folder: Path, day: datetime.date, force: bool = False) -> dict:
    """Cut one day of the router's log into the db. Skipped when the log files did not change since the last cut."""
    files = notes_report.week_files(folder, day)
    stamp = ",".join(f"{p.name}:{p.stat().st_mtime:.0f}:{p.stat().st_size}" for p in files)
    key = f"cut:{day.isoformat()}"
    if not force and stamp and meta(conn, key) == stamp:
        return {"sessions": 0, "fragments": 0, "skipped": True}
    res = store_sessions(conn, cut_sessions(notes_report.day_events(folder, day)))
    if stamp:
        meta(conn, key, stamp)
    return res


def import_recent(conn, folder: Path, today: datetime.date, days: int = IMPORT_DAYS) -> dict:
    """Once: the last `days` days. Returns totals; a second call does nothing."""
    if meta(conn, "imported"):
        return {"skipped": True}
    tot = {"sessions": 0, "fragments": 0, "days": 0}
    for k in range(days, -1, -1):
        r = cut_day(conn, folder, today - datetime.timedelta(days=k))
        tot["sessions"] += r["sessions"]
        tot["fragments"] += r["fragments"]
        tot["days"] += 1 if r["sessions"] else 0
    meta(conn, "imported", today.isoformat())
    return tot


def capture(conn, events: list[tuple], pedal: list[tuple], t_end: float, seconds: float = CAPTURE_S, name: str | None = None) -> dict | None:
    """Złap to: store the window as a kept fragment (in the session it belongs to, if that is cut already)."""
    f = window_fragment(events, pedal, t_end, seconds)
    if not f:
        return None
    row = conn.execute("SELECT id FROM sessions WHERE start <= ? AND end >= ? ORDER BY start DESC LIMIT 1",
                       (f["start"] + f["dur"], f["start"] - SESSION_GAP)).fetchone()
    if name is None:
        name = "Złapane " + datetime.datetime.fromtimestamp(f["start"]).strftime("%d.%m %H:%M")
    with conn:
        old = conn.execute("SELECT id FROM fragments WHERE source = 'capture' AND start = ?", (f["start"],)).fetchone()
        if old:     # the same window again (a double press twice): one fragment, the longer version
            conn.execute("UPDATE fragments SET dur = ?, n = ?, notes = ?, pedal = ? WHERE id = ?",
                         (f["dur"], f["n"], json.dumps(f["notes"]), json.dumps(f["pedal"]), old[0]))
            fid = old[0]
        else:
            fid = conn.execute(
                "INSERT INTO fragments (session_id, source, start, dur, n, notes, pedal, kept, name, created) VALUES (?, 'capture', ?, ?, ?, ?, ?, 1, ?, ?)",
                (row[0] if row else None, f["start"], f["dur"], f["n"], json.dumps(f["notes"]), json.dumps(f["pedal"]), name, time.time())).lastrowid
    return {"id": fid, "name": name, "start": f["start"], "dur": f["dur"], "n": f["n"], "pedal": len(f["pedal"])}


# --- reading ----------------------------------------------------------------------------------------------------
def frag_summary(r) -> dict:
    return {"id": r["id"], "session_id": r["session_id"], "source": r["source"], "start": r["start"], "dur": r["dur"],
            "n": r["n"], "kept": bool(r["kept"]), "name": r["name"], "parent_id": r["parent_id"], "analysed": r["analysis"] is not None,
            "piece": r["piece"] if "piece" in r.keys() else None,
            "meta": json.loads(r["meta"]) if "meta" in r.keys() and r["meta"] else None}


def day_sessions(conn, day: str) -> list[dict]:
    out = []
    for s in conn.execute("SELECT * FROM sessions WHERE day = ? ORDER BY start", (day,)):
        frs = conn.execute("SELECT * FROM fragments WHERE session_id = ? ORDER BY start", (s["id"],)).fetchall()
        out.append({"id": s["id"], "start": s["start"], "end": s["end"], "n": s["n"], "fragments": [frag_summary(r) for r in frs]})
    # captures outside any cut session (e.g. today, before the next cut)
    lo = datetime.datetime.fromisoformat(day).timestamp()
    loose = conn.execute("SELECT * FROM fragments WHERE session_id IS NULL AND start >= ? AND start < ? ORDER BY start", (lo, lo + 86400)).fetchall()
    if loose:
        out.append({"id": None, "start": loose[0]["start"], "end": loose[-1]["start"] + loose[-1]["dur"], "n": sum(r["n"] for r in loose),
                    "fragments": [frag_summary(r) for r in loose]})
    return out


def fragment(conn, fid: int) -> dict | None:
    r = conn.execute("SELECT * FROM fragments WHERE id = ?", (fid,)).fetchone()
    if not r:
        return None
    d = frag_summary(r)
    d.update(notes=json.loads(r["notes"]), pedal=json.loads(r["pedal"] or "[]"),
             analysis=json.loads(r["analysis"]) if r["analysis"] else None, analysis_v=r["analysis_v"],
             versions=[frag_summary(v) for v in conn.execute("SELECT * FROM fragments WHERE parent_id = ? ORDER BY id", (fid,))])
    return d


def session_fragments(conn, sid: int, limit: int = 150) -> list[dict]:
    """All fragments of one session with their notes (Przegląd sesji analyses them in the browser)."""
    out = []
    for r in conn.execute("SELECT * FROM fragments WHERE session_id = ? ORDER BY start LIMIT ?", (sid, limit)):
        d = frag_summary(r)
        d.update(notes=json.loads(r["notes"]), pedal=json.loads(r["pedal"] or "[]"))
        out.append(d)
    return out


def kept_fragments(conn, limit: int = 200) -> list[dict]:
    return [frag_summary(r) for r in conn.execute("SELECT * FROM fragments WHERE kept = 1 AND source != 'take' ORDER BY start DESC LIMIT ?", (limit,))]


TAKE_GAP = 1200.0       # one take of a piece per sitting: a new one within 20 min replaces the last


def take(conn, events: list[tuple], pedal: list[tuple], t0: float, t1: float, piece: str, name: str, meta_: dict | None = None) -> dict | None:
    """Wtedy i dziś (2.6): you went through a whole piece (with the band, or with Trener playing one hand). Your
    keys between t0 and t1 become a take of that piece; the latest take of a sitting replaces the earlier one."""
    if not piece or t1 <= t0:
        return None
    f = window_fragment([e for e in events if t0 - 0.2 <= e[0] <= t1 + 0.5], pedal, t1 + 0.5, t1 + 0.5 - (t0 - 0.2))
    if not f or f["n"] < 8:
        return None
    m = json.dumps(meta_ or {})
    with conn:
        old = conn.execute("SELECT id FROM fragments WHERE source = 'take' AND piece = ? AND start > ? ORDER BY start DESC LIMIT 1",
                           (piece, f["start"] - TAKE_GAP)).fetchone()
        args = (f["start"], f["dur"], f["n"], json.dumps(f["notes"]), json.dumps(f["pedal"]), str(name)[:120], m)
        if old:
            conn.execute("UPDATE fragments SET start = ?, dur = ?, n = ?, notes = ?, pedal = ?, name = ?, meta = ?, analysis = NULL WHERE id = ?", (*args, old[0]))
            fid = old[0]
        else:
            fid = conn.execute("INSERT INTO fragments (session_id, source, start, dur, n, notes, pedal, kept, name, meta, piece, created) VALUES (NULL, 'take', ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)",
                               (*args, piece, time.time())).lastrowid
    return frag_summary(conn.execute("SELECT * FROM fragments WHERE id = ?", (fid,)).fetchone())


def pieces(conn) -> list[dict]:
    """Every piece with takes, newest first: {piece, name, takes (oldest first)}."""
    out = {}
    for r in conn.execute("SELECT * FROM fragments WHERE source = 'take' ORDER BY start"):
        p = out.setdefault(r["piece"], {"piece": r["piece"], "name": r["name"], "takes": []})
        p["name"] = r["name"]
        p["takes"].append(frag_summary(r))
    return sorted(out.values(), key=lambda p: -p["takes"][-1]["start"])


def recent_with_notes(conn, since: float, limit: int = 60, min_n: int = 12) -> list[dict]:
    """E1 (2.6) "W twojej grze": your recent playing with its notes (and any stored analysis), richest-first within the limit."""
    out = []
    for r in conn.execute("SELECT * FROM fragments WHERE start >= ? AND n >= ? AND source IN ('auto', 'capture', 'take') ORDER BY n DESC LIMIT ?", (since, min_n, limit)):
        d = frag_summary(r)
        d.update(notes=json.loads(r["notes"]), pedal=json.loads(r["pedal"] or "[]"),
                 analysis=json.loads(r["analysis"]) if r["analysis"] else None, analysis_v=r["analysis_v"])
        out.append(d)
    return sorted(out, key=lambda d: -d["start"])


def recent_fragments(conn, since: float, limit: int = 300) -> list[dict]:
    return [frag_summary(r) for r in conn.execute("SELECT * FROM fragments WHERE start >= ? ORDER BY start DESC LIMIT ?", (since, limit))]


def update_fragment(conn, fid: int, kept=None, name=None) -> dict | None:
    with conn:
        if kept is not None:
            conn.execute("UPDATE fragments SET kept = ? WHERE id = ?", (1 if kept else 0, fid))
        if name is not None:
            conn.execute("UPDATE fragments SET name = ? WHERE id = ?", (str(name)[:120] or None, fid))
    return fragment(conn, fid)


def clean_notes(notes) -> list | None:
    """Notes from the browser, checked: [[pitch, t, dur, vel, hand?], ...] with numbers in sane ranges, else None."""
    if not isinstance(notes, list) or not notes or len(notes) > 20000:
        return None
    out = []
    for n in notes:
        if not isinstance(n, (list, tuple)) or not 4 <= len(n) <= 5 or not all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in n):
            return None
        p, t, d, v = n[:4]
        if not (0 <= p <= 127 and 0 <= t < 36000 and 0 <= d < 600 and 0 <= v <= 127):
            return None
        out.append([int(p), round(float(t), 3), round(float(d), 3), int(v)] + ([int(n[4])] if len(n) == 5 else []))
    return out


def import_piece(conn, name: str, notes: list) -> dict | None:
    """Aranżer (2.5): an arrangement of a piece from a MIDI file, kept, with no session (notes carry the hand: 0 left, 1 right)."""
    notes = clean_notes(notes)
    if not notes:
        return None
    dur = round(max(n[1] + n[2] for n in notes), 2)
    with conn:
        fid = conn.execute(
            "INSERT INTO fragments (session_id, source, start, dur, n, notes, pedal, kept, name, created) VALUES (NULL, 'arr', ?, ?, ?, ?, '[]', 1, ?, ?)",
            (time.time(), dur, len(notes), json.dumps(notes, separators=(",", ":")), (str(name or "Utwór"))[:120], time.time())).lastrowid
    return fragment(conn, fid)


def create_version(conn, parent_id: int, notes: list, pedal: list | None = None, name: str | None = None) -> dict | None:
    """Pracownia: a changed copy of a fragment, kept, linked to it (wersja_od). The parent stays as it was."""
    p = conn.execute("SELECT * FROM fragments WHERE id = ?", (parent_id,)).fetchone()
    notes = clean_notes(notes)
    if not p or not notes:
        return None
    dur = round(max(n[1] + n[2] for n in notes), 2)
    with conn:
        n_v = conn.execute("SELECT COUNT(*) FROM fragments WHERE parent_id = ?", (parent_id,)).fetchone()[0]
        fid = conn.execute(
            "INSERT INTO fragments (session_id, source, start, dur, n, notes, pedal, kept, name, parent_id, created) VALUES (?, 'version', ?, ?, ?, ?, ?, 1, ?, ?, ?)",
            (p["session_id"], p["start"] + 0.001 * (n_v + 1), dur, len(notes), json.dumps(notes), json.dumps(pedal or []),
             (name or f"{p['name'] or 'Fraza'} · wersja {n_v + 1}")[:120], parent_id, time.time())).lastrowid
    return fragment(conn, fid)


def save_analysis(conn, fid: int, analysis: dict, version: int) -> bool:
    with conn:
        cur = conn.execute("UPDATE fragments SET analysis = ?, analysis_v = ? WHERE id = ?", (json.dumps(analysis), int(version), fid))
    return cur.rowcount == 1


KEEP_COPIES = 10


def daily_backup(conn, folder: Path, day: datetime.date) -> Path | None:
    """One copy a day next to the db (trener.kopia-RRRRMMDD.db), like trener-dane.json. Only on this PC."""
    dst = folder / f"trener.kopia-{day:%Y%m%d}.db"
    if dst.exists():
        return None
    target = sqlite3.connect(str(dst))
    try:
        conn.backup(target)
    finally:
        target.close()
    for old in sorted(folder.glob("trener.kopia-*.db"))[:-KEEP_COPIES]:     # keep the 10 newest, like trener-dane.json
        try:
            old.unlink()
        except OSError:
            pass
    return dst
