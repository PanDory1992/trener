"""2.1 (C1, C3): sessions.py, the cut of your playing into sessions and fragments in trener.db, and Złap to."""
import datetime
import fnmatch
import json
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import sessions as S  # noqa: E402

ok = True


def check(name, cond, extra=""):
    global ok
    print(("ok  " if cond else "BAD ") + name, extra if not cond else "")
    ok = ok and bool(cond)


def phrase(t0, notes=8, step=0.3, pitch=60):
    """notes key presses from t0, each released before the next."""
    ev = []
    for i in range(notes):
        t = t0 + i * step
        ev.append((t, True, pitch + i % 5, 80))
        ev.append((t + step * 0.8, False, pitch + i % 5, 0))
    return ev


DAY = datetime.date(2026, 12, 6)
T = datetime.datetime(2026, 12, 6, 20, 0).timestamp()

# --- cutting -------------------------------------------------------------------------------------------------------
ev = phrase(T) + phrase(T + 10) + phrase(T + 30, notes=3) + phrase(T + 30 * 60) + phrase(T + 30 * 60 + 5)
ss = S.cut_sessions(ev)
check("two sessions (30 min of silence between)", len(ss) == 2, [s["start"] for s in ss])
check("session 1: 2 phrases (the 3-note one is too short), 19 notes counted", [len(s["fragments"]) for s in ss] == [2, 1] and ss[0]["n"] == 19, [(len(s["fragments"]), s["n"]) for s in ss])
check("phrases cut at 3 s of silence (5 s apart = two, 2.6 s apart = one)", ss[1]["fragments"][0]["n"] == 16, ss[1]["fragments"][0]["n"])
check("a held key keeps the session going (no gap while down)", len(S.cut_sessions([(T, True, 60, 80), (T + 900, False, 60, 0), (T + 901, True, 62, 80), (T + 901.2, False, 62, 0)])) == 1)

# --- storing -------------------------------------------------------------------------------------------------------
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
    tmp = Path(tmp)
    conn = S.open_db(tmp / "trener.db")
    r1 = S.store_sessions(conn, ss)
    r2 = S.store_sessions(conn, ss)
    nf = conn.execute("SELECT COUNT(*) FROM fragments").fetchone()[0]
    check("stored: 2 sessions, 3 fragments", r1 == {"sessions": 2, "fragments": 3} and nf == 3, (r1, nf))
    check("idempotent: the same cut again writes nothing new", r2["fragments"] == 0 and conn.execute("SELECT COUNT(*) FROM sessions").fetchone()[0] == 2, r2)
    day = S.day_sessions(conn, DAY.isoformat())
    check("day view: sessions with their fragments, no notes in the list", [len(s["fragments"]) for s in day] == [2, 1] and "notes" not in day[0]["fragments"][0])
    fid = day[0]["fragments"][0]["id"]
    f = S.fragment(conn, fid)
    check("a fragment carries its notes [pitch, t, dur, vel] from its start", f["notes"][0] == [60, 0.0, 0.24, 80] and f["n"] == 8, f["notes"][:2])
    S.update_fragment(conn, fid, kept=True, name="Mój pomysł")
    # today's phrase grew: a kept one is not touched, others are updated
    grown = S.cut_sessions(phrase(T, notes=12) + phrase(T + 10) + phrase(T + 30 * 60) + phrase(T + 30 * 60 + 5))
    S.store_sessions(conn, grown)
    check("a kept fragment is never rewritten by a later cut", S.fragment(conn, fid)["n"] == 8 and S.fragment(conn, fid)["name"] == "Mój pomysł")
    sf = S.session_fragments(conn, day[0]["id"])
    check("a session's fragments with their notes (for Przegląd sesji)", len(sf) == 2 and all(len(f["notes"]) == f["n"] for f in sf))
    v = S.create_version(conn, fid, [[62, 0, 0.5, 80], [64, 0.5, 0.5, 80]], [], None)
    check("Warsztat: a version is kept, named and linked, the parent untouched", v and v["kept"] and v["parent_id"] == fid and v["name"].endswith("wersja 1") and S.fragment(conn, fid)["n"] == 8 and [x["id"] for x in S.fragment(conn, fid)["versions"]] == [v["id"]], v)
    check("kept list", [x["name"] for x in S.kept_fragments(conn)][-1] == "Mój pomysł")
    check("analysis saved with its version", S.save_analysis(conn, fid, {"key": "C"}, 3) and S.fragment(conn, fid)["analysis"] == {"key": "C"} and S.fragment(conn, fid)["analysis_v"] == 3)
    check("analysis of a missing fragment = False", not S.save_analysis(conn, 9999, {}, 1))

    # --- Złap to (double C57) -----------------------------------------------------------------------------------
    now = T + 30 * 60 + 20
    keys = phrase(now - 200) + phrase(now - 60) + [(now - 2, True, 72, 90)]          # the last key still down
    pedal = [(now - 59, 100), (now - 50, 0), (now - 300, 127)]
    got = S.capture(conn, keys, pedal, now)
    cf = S.fragment(conn, got["id"])
    check("Złap to: only the last 2 minutes, as one fragment, kept and named", got and cf["kept"] and cf["n"] == 9 and cf["name"].startswith("Złapane 06.12"), got)
    check("Złap to: the pedal inside the window comes with it (down since before: down from the start)", cf["pedal"] == [[0.0, 127], [1.0, 100], [10.0, 0]], cf["pedal"])
    early = S.window_fragment([(now - 5, True, 60, 80), (now - 4, False, 60, 0)], [(now - 8, 127)], now)
    check("Złap to: a pedal pressed before the first note is down from the start", early["pedal"] == [[0.0, 127]], early["pedal"])
    check("Złap to: a key still down lasts to the end", cf["notes"][-1][0] == 72 and abs(cf["notes"][-1][2] - 2.0) < 0.01, cf["notes"][-1])
    check("Złap to: it belongs to the session it was played in", cf["session_id"] == day[1]["id"], (cf["session_id"], day[1]["id"]))
    again = S.capture(conn, keys, pedal, now + 1)
    check("Złap to twice on the same playing: one fragment", again["id"] == got["id"] and conn.execute("SELECT COUNT(*) FROM fragments WHERE source='capture'").fetchone()[0] == 1)
    check("Złap to after silence = nothing, and no empty fragment", S.capture(conn, keys, pedal, now + 1000) is None)

    # --- backup ---------------------------------------------------------------------------------------------------
    b = S.daily_backup(conn, tmp, DAY)
    check("daily copy next to the db, once a day", b and b.name == "trener.kopia-20261206.db" and S.daily_backup(conn, tmp, DAY) is None)
    for k in range(1, 13):        # 2.5: only the 10 newest copies stay
        S.daily_backup(conn, tmp, DAY + datetime.timedelta(days=k))
    kept = sorted(x.name for x in tmp.glob("trener.kopia-*.db"))
    check("the 10 newest copies stay, older ones go", len(kept) == 10 and kept[0] == "trener.kopia-20261209.db", kept)
    check("notes from the browser are checked", S.clean_notes([[60, 0, 1, 80, 1]]) == [[60, 0.0, 1.0, 80, 1]] and S.clean_notes([[60, "x", 1, 80]]) is None and S.clean_notes([[200, 0, 1, 80]]) is None and S.clean_notes([]) is None and S.clean_notes([[60, 0, 1]]) is None)
    pc = S.import_piece(conn, "Minor Swing · łatwa", [[45, 0, 0.9, 74, 0], [81, 0, 0.5, 88, 1]])
    check("Aranżer: a piece is kept, with no session, the hand in each note", pc and pc["kept"] and pc["source"] == "arr" and pc["notes"][1][4] == 1 and S.import_piece(conn, "x", [["bad"]]) is None, pc)
    # 2.6: takes of a piece (Wtedy i dziś)
    T0 = 1_800_000_000.0
    ev = lambda t0: [(t0 + i * 0.5, True, 60 + i % 5, 80) for i in range(12)] + [(t0 + i * 0.5 + 0.3, False, 60 + i % 5, 0) for i in range(12)]
    t1 = S.take(conn, ev(T0), [], T0, T0 + 6, "song:a", "Piosenka", {"bpm": 120, "beat0": T0})
    t2 = S.take(conn, ev(T0 + 300), [], T0 + 300, T0 + 306, "song:a", "Piosenka", {"bpm": 120, "beat0": T0 + 300})
    t3 = S.take(conn, ev(T0 + 86400 * 30), [], T0 + 86400 * 30, T0 + 86400 * 30 + 6, "song:a", "Piosenka", {"bpm": 126, "beat0": T0 + 86400 * 30})
    pcs = S.pieces(conn)
    check("a take per sitting: the later one in 20 min replaces, a month later is a new one", t1 and t2["id"] == t1["id"] and t3["id"] != t1["id"] and len(pcs[0]["takes"]) == 2 and pcs[0]["takes"][1]["meta"]["bpm"] == 126, pcs)
    check("too little playing is no take, and takes are not in the kept list", S.take(conn, ev(T0)[:3], [], T0, T0 + 6, "song:b", "x") is None and all(f["source"] != "take" for f in S.kept_fragments(conn)))
    rn = S.recent_with_notes(conn, 0, min_n=8)
    check("recent playing with notes, for 'W twojej grze'", rn and all("notes" in f and f["n"] >= 8 and f["source"] in ("auto", "capture", "take") for f in rn), [f["source"] for f in rn])
    check("a version refuses broken notes", S.create_version(conn, pc["id"], [[60, 0, "x", 80]]) is None)
    import sqlite3
    check("the copy is a working db", sqlite3.connect(str(tmp / kept[-1])).execute("SELECT COUNT(*) FROM fragments").fetchone()[0] == 5)

    # --- the log -> db, import once -------------------------------------------------------------------------------
    notes = tmp / "notes"
    notes.mkdir()
    y, w, _ = DAY.isocalendar()
    rows = [f"{t:.4f},{'on' if on else 'off'},{n},9000,{v if on else 60},rowna-ax" for t, on, n, v in phrase(T) + phrase(T + 10)]
    (notes / f"notes-mega-{y}-W{w:02d}.csv").write_text("\n".join(rows) + "\n", encoding="ascii")
    c2 = S.open_db(tmp / "b.db")
    imp = S.import_recent(c2, notes, DAY + datetime.timedelta(days=2))
    check("import: the last 4 weeks once", imp["days"] == 1 and imp["fragments"] == 2 and S.import_recent(c2, notes, DAY)["skipped"], imp)
    check("cut_day skips a day whose log did not change", S.cut_day(c2, notes, DAY).get("skipped"))

# --- privacy: the db never reaches the public repo -------------------------------------------------------------
pats = [x.strip() for x in (Path(__file__).resolve().parent.parent / ".gitignore").read_text(encoding="utf-8").splitlines() if x.strip() and not x.startswith("#")]
for name in ["trener.db", "trener.db-wal", "trener.db-shm", "trener.kopia-20261206.db"]:
    check(f".gitignore keeps {name} out of git", any(fnmatch.fnmatch(name, p) for p in pats))

print("ALL OK" if ok else "FAILURES")
