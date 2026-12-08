"""2.1 (C1, C3): sessions and fragments in trener.db, the API, and Złap to on a double C57 (in under 2 s)."""
import datetime
import json
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from e2e import TRENER, UdpBus  # noqa: E402
from e2e_phone import fonts  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

SCRATCH = Path("/tmp/trener-sessions")
results = []


def ok(name, cond, extra=""):
    results.append(bool(cond))
    print(f"{'OK ' if cond else 'BAD'} {name} {extra}", flush=True)


def main():
    if SCRATCH.exists():
        shutil.rmtree(SCRATCH)
    app_dir = SCRATCH / "CodexPedalModes" / "trener"
    shutil.copytree(TRENER, app_dir, ignore=shutil.ignore_patterns("tests", "klucz-telefonu.txt", "trener-dane*.json", "trener.log", "trener.db*", "trener.kopia-*"))
    # the router's log: two phrases an hour ago (one session), so the day has something to cut
    today = datetime.date.today()
    y, w, _ = today.isocalendar()
    notes = SCRATCH / "CodexPedalModes" / "notes"
    notes.mkdir(parents=True)
    t0 = time.time() - 3600
    rows = []
    for k, start in enumerate([t0, t0 + 10]):
        for i in range(8):
            t = start + i * 0.3
            rows += [f"{t:.4f},on,{60 + i % 5},9000,80,rowna-ax", f"{t + 0.24:.4f},off,{60 + i % 5},9000,60,rowna-ax"]
    (notes / f"notes-mega-{y}-W{w:02d}.csv").write_text("\n".join(rows) + "\n", encoding="ascii")
    (SCRATCH / "CodexPedalModes" / "capture-notes").write_text("1", encoding="ascii")

    bus = UdpBus()
    bus.state_fn = lambda: {"v": 1, "connected": True, "mode": "sustain", "pedal": 0, "touch": "acoustic", "updated": time.time()}
    bus.start()
    threading.Thread(target=lambda: [(bus.state(bus.state_fn()), time.sleep(1)) for _ in iter(int, 1)], daemon=True).start()
    server = subprocess.Popen([sys.executable, str(app_dir / "trener_serwer.py"), "--no-idle-exit"])
    time.sleep(2.0)
    errors = []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch()
            pg = b.new_page(viewport={"width": 1440, "height": 900})
            pg.route("https://fonts.googleapis.com/**", fonts)
            pg.route("https://fonts.gstatic.com/**", fonts)
            pg.on("pageerror", lambda e: errors.append(str(e)))
            pg.on("console", lambda m: m.type == "error" and errors.append(m.text))
            pg.goto("http://127.0.0.1:47810/?start=1")
            pg.wait_for_timeout(1500)
            get = lambda u: json.loads(pg.evaluate(f"fetch('{u}').then(r => r.text())"))   # noqa: E731
            send = lambda u, body, method="POST": json.loads(pg.evaluate(  # noqa: E731
                f"fetch('{u}', {{method: '{method}', headers: {{'Content-Type': 'application/json'}}, body: JSON.stringify({json.dumps(body)})}}).then(r => r.text())"))

            # --- C1: the import and the day's sessions --------------------------------------------------------------
            h = get("/api/health")
            ok("the db is open and the import ran", h["db"].get("sessions", 0) >= 1 and h["db"].get("fragments", 0) == 2, str(h["db"]))
            d = get(f"/api/sessions?day={today.isoformat()}")
            ok("today: one session with two fragments (from the router's log)", len(d["sessions"]) == 1 and len(d["sessions"][0]["fragments"]) == 2, str(d)[:200])
            f1 = get(f"/api/fragments/{d['sessions'][0]['fragments'][0]['id']}")
            ok("a fragment has its notes", f1["n"] == 8 and len(f1["notes"]) == 8 and f1["notes"][0][:2] == [60, 0.0], str(f1["notes"][:2]))
            import urllib.error
            import urllib.request
            try:
                urllib.request.urlopen("http://127.0.0.1:47810/api/fragments/99999", timeout=3)
                code = 200
            except urllib.error.HTTPError as e:
                code = e.code
            ok("a missing fragment = 404", code == 404, str(code))

            # --- C3: Złap to = C57 twice --------------------------------------------------------------------------
            bus.pedal("sustain", 64, 127)
            for i in range(10):
                bus.note(True, 64 + i % 4, 80, 80)
                time.sleep(0.08)
                bus.note(False, 64 + i % 4, 0, 0)
            bus.pedal("sustain", 64, 0)
            time.sleep(0.3)
            bus.button(13)                           # C57 once: Powtórz, nothing caught
            pg.wait_for_timeout(1200)
            ok("one C57 = Powtórz, nothing caught", get("/api/fragments?kept=1")["fragments"] == [])
            t = time.time()
            bus.button(13); time.sleep(0.25); bus.button(13)     # twice: Złap to
            pg.wait_for_selector(".toast-good", timeout=4000)
            took = time.time() - t
            msg = pg.inner_text(".toast-good")
            ok("C57 twice = Złap to, in under 2 s", "Złapane" in msg and took < 2.0, f"{took:.2f}s '{msg}'")
            ok("the toast says how much and that the pedal came with it", "10 dźwięków" in msg and "z pedałem" in msg, msg)
            kept = get("/api/fragments?kept=1")["fragments"]
            ok("one kept fragment, named, from the capture", len(kept) == 1 and kept[0]["source"] == "capture" and kept[0]["name"].startswith("Złapane"), str(kept))
            cf = get(f"/api/fragments/{kept[0]['id']}")
            ok("its notes (only the last 2 minutes, not the log's hour-old phrases) and the pedal", cf["n"] == 10 and [x[1] for x in cf["pedal"]] == [127, 0], f"n={cf['n']} pedal={cf['pedal']}")

            # --- the API that the next steps use ------------------------------------------------------------------
            r = send(f"/api/fragments/{cf['id']}", {"name": "Moja fraza"})
            ok("rename", r["name"] == "Moja fraza")
            r = send(f"/api/fragments/{f1['id']}", {"kept": True}, "PATCH")
            ok("keep a phrase (PATCH)", r["kept"] is True and len(get("/api/fragments?kept=1")["fragments"]) == 2)
            r = send(f"/api/fragments/{f1['id']}/analysis", {"analysis": {"key": "C"}, "v": 1})
            ok("save an analysis", r.get("ok") and get(f"/api/fragments/{f1['id']}")["analysis"] == {"key": "C"})
            ok("recent fragments", len(get("/api/fragments?days=7")["fragments"]) == 3)

            # --- privacy and the copy -----------------------------------------------------------------------------
            ok("trener.db next to the data, with its daily copy", (app_dir / "trener.db").exists() and any(app_dir.glob("trener.kopia-*.db")))
            st = subprocess.run(["git", "check-ignore", "-q", "trener.db"], cwd=TRENER).returncode
            ok("git ignores trener.db", st == 0)
            b.close()
    finally:
        server.terminate()
        bus.close()
    print("JS errors:", errors or "none")
    print("ALL OK" if all(results) and not errors else "FAILURES")


if __name__ == "__main__":
    main()
