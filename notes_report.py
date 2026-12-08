"""Weekly dynamics report from the router's note files (13.11).

The router writes every key event to ../notes/notes-RRRR-Wtt.csv (one file per ISO week):
    unix_time,on|off,note,raw_velocity,out_velocity[,driver_delta]
out_velocity is what the instrument got (after the touch curve); older lines may lack it.
2.0: since 19.11 the router (Mega input) writes notes-mega-RRRR-Wtt.csv instead:
    unix_time,on|off,note,contact_us,out_velocity,curve
contact_us is the time between the key's two contacts (microseconds), not a velocity, so the "raw hand"
reports (black vs white, hand trend) skip these rows; everything built on out_velocity reads both files.
Pure functions, no server state, so they can be tested on their own (tests/test_notes_report.py).
"""

from __future__ import annotations

import datetime
import statistics
from pathlib import Path

BLACK = {1, 3, 6, 8, 10}
# MIDI dynamics (ppp 16, pp 33, p 49, mp 64, mf 80, f 96, ff 112), split at the midpoints
LEVELS = [("ppp", 25), ("pp", 41), ("p", 57), ("mp", 72), ("mf", 88), ("f", 104), ("ff", 120), ("fff", 128)]
SPLIT_NOTE = 60          # below middle C = left hand (good enough for accompaniment + melody)
PHRASE_GAP = (0.05, 0.4)  # successive notes of one hand closer than 0.05 s are a chord, further than 0.4 s a new phrase
MIN_NOTES = 300          # fewer: too little to judge the week


def week_file(folder: Path, day: datetime.date) -> Path:
    y, w, _ = day.isocalendar()
    return folder / f"notes-{y}-W{w:02d}.csv"


def mega_file(folder: Path, day: datetime.date) -> Path:
    y, w, _ = day.isocalendar()
    return folder / f"notes-mega-{y}-W{w:02d}.csv"


def week_files(folder: Path, day: datetime.date) -> list[Path]:
    """2.0: both note files of a week (the Mega router's and the older one), whichever exist."""
    return [p for p in (mega_file(folder, day), week_file(folder, day)) if p.exists()]


def is_mega(path: Path) -> bool:
    return path.name.startswith("notes-mega-")


# F4: the contract with the router. One line per key event, six columns. If the router ever writes something else,
# check_tail() sees it on the same day (Stan turns yellow) instead of the reports going quiet for weeks.
LOG_FORMATS = {
    "mega": "t,on|off,note,contact_us,out_vel,curve",      # since 19.11: off rows carry a release value in out_vel
    "old": "t,on|off,note,raw_vel,out_vel,driver_delta",
}


def check_line(line: str, mega: bool) -> bool:
    """Does one line keep the contract of its format?"""
    p = line.strip().split(",")
    if len(p) != 6 or p[1] not in ("on", "off"):
        return False
    try:
        float(p[0])
        if not 0 <= int(p[2]) <= 127:
            return False
        if mega:
            if float(p[3]) < 0 or not 0 <= int(p[4]) <= 127 or not p[5] or p[5][0].isdigit():
                return False
        else:
            if not (0 <= int(p[3]) <= 127 and 0 <= int(p[4]) <= 127):
                return False
            float(p[5])
    except ValueError:
        return False
    return True


def check_tail(path: Path, n: int = 200) -> dict:
    """The last n lines of a note file against the contract: {format, lines, bad, example}."""
    mega = is_mega(path)
    try:
        size = path.stat().st_size
        with path.open("rb") as f:
            start = max(0, size - 64 * n)
            f.seek(start)
            lines = f.read().decode("ascii", errors="replace").splitlines()
            lines = [x for x in (lines[1:] if start else lines) if x.strip()][-n:]   # from mid-file: the first line is cut
    except OSError:
        return {"format": "mega" if mega else "old", "lines": 0, "bad": 0, "example": None}
    bad = [x for x in lines if not check_line(x, mega)]
    return {"format": "mega" if mega else "old", "lines": len(lines), "bad": len(bad), "example": bad[0][:80] if bad else None}


def week_label(day: datetime.date) -> str:
    y, w, _ = day.isocalendar()
    return f"{y}-W{w:02d}"


def read_rows(path: Path, since: float = 0.0, max_bytes: int = 8_000_000) -> list[tuple]:
    """Note-ons as (t, note, raw, out). Missing or broken file = []. In a Mega file raw is None (the fourth
    column there is the contact time, not a velocity)."""
    mega = is_mega(path)
    rows = []
    try:
        size = path.stat().st_size
        with path.open("rb") as f:
            f.seek(max(0, size - max_bytes))
            lines = f.read().decode("ascii", errors="ignore").splitlines()
    except OSError:
        return rows
    for line in lines:
        p = line.split(",")
        if len(p) < 4 or p[1] != "on":
            continue
        try:
            t, note = float(p[0]), int(p[2])
            if mega:
                raw, out = None, int(p[4])
            else:
                raw = int(p[3])
                out = int(p[4]) if len(p) > 4 and p[4].strip() else raw
        except (ValueError, IndexError):
            continue
        if t >= since:
            rows.append((t, note, raw, out))
    rows.sort()
    return rows


def level(v: int) -> str:
    for name, top in LEVELS:
        if v < top:
            return name
    return "fff"


def _pct(sorted_vals: list[int], q: float) -> int:
    return sorted_vals[min(len(sorted_vals) - 1, int(q * len(sorted_vals)))]


def _mean(vals):
    return round(sum(vals) / len(vals), 1) if vals else None


def week_stats(rows: list[tuple]) -> dict:
    if not rows:
        return {"notes": 0}
    outs = sorted(r[3] for r in rows)
    lo, hi = _pct(outs, 0.1), _pct(outs, 0.9)
    shares = {name: 0 for name, _ in LEVELS}
    for v in outs:
        shares[level(v)] += 1
    shares = {k: round(n / len(outs), 3) for k, n in shares.items()}
    jumps = []
    last = {}
    for t, note, _raw, out in rows:
        hand = note < SPLIT_NOTE
        prev = last.get(hand)
        if prev and PHRASE_GAP[0] <= t - prev[0] <= PHRASE_GAP[1]:
            jumps.append(abs(out - prev[1]))
        last[hand] = (t, out)
    # black vs white on the raw (hand) values without the "1"s: the keyboard's black-key hole and the router's
    # black-key curve would otherwise look like the hand's fault (13.11 data: out -12, raw only -3)
    black = [r[2] for r in rows if r[1] % 12 in BLACK and r[2] is not None and r[2] > 1]
    white = [r[2] for r in rows if r[1] % 12 not in BLACK and r[2] is not None and r[2] > 1]
    black_out = [r[3] for r in rows if r[1] % 12 in BLACK]
    white_out = [r[3] for r in rows if r[1] % 12 not in BLACK]
    left = [r[3] for r in rows if r[1] < SPLIT_NOTE]
    right = [r[3] for r in rows if r[1] >= SPLIT_NOTE]
    minutes = len({int(r[0] // 60) for r in rows})
    return {
        "notes": len(rows), "minutes": minutes,
        "lo": lo, "hi": hi, "lo_level": level(lo), "hi_level": level(hi), "span": hi - lo,
        "median": statistics.median(outs), "levels": shares,
        "soft_share": round(sum(shares[k] for k in ("ppp", "pp", "p")), 3),
        "even": statistics.median(jumps) if jumps else None,
        "black": _mean(black), "white": _mean(white), "black_out": _mean(black_out), "white_out": _mean(white_out), "left": _mean(left), "right": _mean(right),
        "black_ones": round(sum(r[2] == 1 for r in rows if r[1] % 12 in BLACK) / max(1, len(black_out)), 4),
        "raw_notes": sum(r[2] is not None for r in rows),
    }


def task_for(s: dict) -> dict:
    """One concrete task for the coming week: the biggest gap first."""
    if s.get("notes", 0) < MIN_NOTES:
        return {"title": "Najpierw pograj", "text": "W tym tygodniu jest za mało nut, żeby coś ocenić. Zagraj kilka razy po 15 minut.", "mode": "wolne"}
    if s["span"] < 30:
        return {"title": "Więcej kontrastu",
                "text": f"Grasz prawie wszystko między {s['lo_level']} a {s['hi_level']}. Zagraj skalę C-dur crescendo od pp do f i z powrotem, 5 razy dziennie.",
                "mode": "dynamika"}
    if s["soft_share"] < 0.15:
        return {"title": "Graj ciszej",
                "text": f"Tylko {round(s['soft_share'] * 100)}% nut jest w p lub ciszej. Codziennie jedna piosenka w całości piano.",
                "mode": "dynamika"}
    if s["left"] is not None and s["right"] is not None and s["left"] - s["right"] > 8:
        return {"title": "Lewa ręka ciszej",
                "text": f"Lewa ręka gra średnio o {round(s['left'] - s['right'])} głośniej niż prawa. Akompaniament ma być pod melodią: lewa p, prawa mf.",
                "mode": "wolne"}
    if s["black"] is not None and s["white"] is not None and abs(s["black"] - s["white"]) > 8:
        louder = "głośniej" if s["black"] > s["white"] else "ciszej"
        return {"title": "Czarne klawisze",
                "text": f"Czarne klawisze uderzasz średnio o {round(abs(s['black'] - s['white']))} {louder} niż białe. Ćwicz skale z czarnymi (Es-dur, As-dur), słuchając równości.",
                "mode": "echo"}
    if s["even"] is not None and s["even"] > 14:
        return {"title": "Równe nuty",
                "text": f"Sąsiednie nuty różnią się średnio o {s['even']}. Zagraj powoli równe ósemki na jednej dynamice, potem Echo.",
                "mode": "echo"}
    return {"title": "Dobra równowaga",
            "text": f"Zakres {s['lo_level']}–{s['hi_level']}, równe nuty. Utrzymaj to i dodaj jedną piosenkę z wyraźnym crescendo.",
            "mode": "piosenki"}


_hand_cache: dict = {}


def hand_week(path: Path) -> dict | None:
    """The hand itself, week by week (15.11): raw velocity of white keys without the "1"s, before any curve.
    p10 = how softly you really play, median = your usual touch. Cached by file time (the past weeks never change)."""
    try:
        key = (str(path), path.stat().st_mtime)
    except OSError:
        return None
    if key not in _hand_cache:
        raw = sorted(r[2] for r in read_rows(path) if r[1] % 12 not in BLACK and r[2] is not None and r[2] > 1)
        _hand_cache[key] = {"notes": len(raw), "p10": _pct(raw, 0.1), "median": _pct(raw, 0.5)} if len(raw) >= MIN_NOTES else None
    return _hand_cache[key]


def hand_trend(folder: Path, today: datetime.date, weeks: int = 6) -> list[dict]:
    out = []
    for k in range(weeks - 1, -1, -1):
        day = today - datetime.timedelta(days=7 * k)
        h = hand_week(week_file(folder, day))
        if h:
            out.append({"week": week_label(day), **h})
    return out


def week_report(folder: Path, today: datetime.date | None = None) -> dict:
    today = today or datetime.date.today()
    prev_day = today - datetime.timedelta(days=7)
    cur = week_stats(read_week(folder, today))
    prev = week_stats(read_week(folder, prev_day))
    return {"ok": cur["notes"] > 0 or prev["notes"] > 0, "week": week_label(today), "prev_week": week_label(prev_day),
            "cur": cur, "prev": prev, "task": task_for(cur if cur["notes"] >= MIN_NOTES or prev["notes"] < MIN_NOTES else prev),
            "task_from": "cur" if cur["notes"] >= MIN_NOTES or prev["notes"] < MIN_NOTES else "prev",
            "hand": hand_trend(folder, today)}


def read_week(folder: Path, day: datetime.date, since: float = 0.0) -> list[tuple]:
    """Note-ons of a week from both files, sorted by time."""
    rows = []
    for f in week_files(folder, day):
        rows += read_rows(f, since)
    return sorted(rows, key=lambda r: r[0])


def recent_rows(folder: Path, days: int = 3, today: datetime.date | None = None) -> list[tuple]:
    """Note-ons of the last `days` days (this week's file and, if needed, last week's)."""
    today = today or datetime.date.today()
    since = datetime.datetime.combine(today - datetime.timedelta(days=days - 1), datetime.time()).timestamp()
    files = {f for k in range(days) for f in week_files(folder, today - datetime.timedelta(days=k))}
    rows = []
    for f in sorted(files):
        rows += read_rows(f, since)
    return sorted(rows, key=lambda r: r[0])


# --- 1.17: Zeszyt (Nuty) - the day's playing split into phrases -----------------------------------------------
PHRASE_PAUSE = 3.0       # silence (no key down) longer than this ends a phrase
PHRASE_MIN = 6           # shorter phrases (a key tried, a chord checked) are left out


def day_events(folder: Path, day: datetime.date, max_bytes: int = 60_000_000, lo: float | None = None, hi: float | None = None) -> list[tuple]:
    """Key events played on `day` (local time), or between lo and hi: [(t, on, note, vel)] sorted, from both formats."""
    if lo is None:
        lo = datetime.datetime.combine(day, datetime.time()).timestamp()
    if hi is None:
        hi = lo + 86400
    events = []
    for path in week_files(folder, day):
        mega = is_mega(path)
        try:
            size = path.stat().st_size
            with path.open("rb") as f:
                f.seek(max(0, size - max_bytes))
                lines = f.read().decode("ascii", errors="ignore").splitlines()
        except OSError:
            continue
        for line in lines:
            p = line.split(",")
            if len(p) < 4 or p[1] not in ("on", "off"):
                continue
            try:
                t, note = float(p[0]), int(p[2])
                if len(p) > 4 and p[4].strip():
                    vel = int(p[4])
                else:
                    vel = 0 if mega else int(p[3])     # (old files) the 4th column; in Mega it is a contact time
            except ValueError:
                continue
            if lo <= t < hi:
                events.append((t, p[1] == "on", note, vel))
    events.sort()
    return events


def split_phrases(events: list[tuple], pause: float = PHRASE_PAUSE, min_notes: int = PHRASE_MIN) -> list[dict]:
    """Pure: [(t, on, note, vel)] sorted -> phrases [{start, dur, n, notes: [[pitch, t, d, vel], ...]}], t and d in
    seconds from the phrase start. A phrase ends when no key has been down for `pause` seconds."""
    out, cur, held, last_up = [], None, {}, None
    for t, on, note, vel in events:
        if on:
            if cur is None or (not held and last_up is not None and t - last_up > pause):
                if cur and len(cur["notes"]) >= min_notes:
                    out.append(cur)
                cur, held = {"start": t, "notes": []}, {}
            if note in held:                                  # pressed again without a release
                n = held.pop(note)
                n[2] = round(t - cur["start"] - n[1], 3)
            n = [note, round(t - cur["start"], 3), 0.1, vel]
            cur["notes"].append(n)
            held[note] = n
        elif cur is not None and note in held:
            n = held.pop(note)
            n[2] = max(0.03, round(t - cur["start"] - n[1], 3))
            if not held:
                last_up = t
    if cur and len(cur["notes"]) >= min_notes:
        out.append(cur)
    for ph in out:
        ph["n"] = len(ph["notes"])
        ph["dur"] = round(max(n[1] + n[2] for n in ph["notes"]), 2)
        ph["start"] = round(ph["start"], 3)
    return out


def day_phrases(folder: Path, day: datetime.date, pause: float = PHRASE_PAUSE, max_bytes: int = 60_000_000) -> list[dict]:
    """Phrases played on `day` (local time): [{start, dur, n, notes: [[pitch, t, d, vel], ...]}] (Zeszyt)."""
    return split_phrases(day_events(folder, day, max_bytes), pause)
