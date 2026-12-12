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
    # and a phrase with harmony: C F G C, bass in the left hand, triads in the right, twice round
    tc = t0 + 40
    for lap in range(2):
        for bass, triad in [(48, (64, 67, 72)), (53, (65, 69, 72)), (55, (62, 67, 71)), (48, (64, 67, 72))]:
            for p in (bass, *triad):
                rows += [f"{tc:.4f},on,{p},9000,80,rowna-ax", f"{tc + 0.9:.4f},off,{p},9000,60,rowna-ax"]
            tc += 1.0
    rows.sort(key=lambda x: float(x.split(",")[0]))
    (notes / f"notes-mega-{y}-W{w:02d}.csv").write_text("\n".join(rows) + "\n", encoding="ascii")
    (SCRATCH / "CodexPedalModes" / "capture-notes").write_text("1", encoding="ascii")
    # 2.5: a little piece for the Aranżer in CodexPedalModes/midi (C F G7 C, melody + chords), built by Trener's own writer
    mid = SCRATCH / "CodexPedalModes" / "midi" / "test"
    mid.mkdir(parents=True)
    js = """import { buildMidi } from '%s';
const CH = [[48, 52, 55, 60], [53, 57, 60, 65], [55, 59, 62, 65], [48, 52, 55, 60]], MEL = [76, 74, 72, 74, 77, 76, 74, 72];
const ev = [];
for (let rep = 0; rep < 4; rep++) { CH.forEach((ch, k) => ch.forEach((p) => ev.push({ t: rep * 4 + k, m: [0x91, p, 70] }, { t: rep * 4 + k + 0.95, m: [0x81, p, 0] })));
  MEL.forEach((p, k) => ev.push({ t: rep * 4 + k * 0.5, m: [0x90, p, 90] }, { t: rep * 4 + k * 0.5 + 0.45, m: [0x80, p, 0] })); }
process.stdout.write(Buffer.from(buildMidi({ tempo: 120, events: ev, name: 'Test' })));""" % (TRENER / "web" / "js" / "midi.js").as_uri()
    (mid / "Piosenka testowa.mid").write_bytes(subprocess.run(["node", "--input-type=module", "-e", js], capture_output=True, check=True).stdout)

    played = []
    bus = UdpBus(on_play=lambda msgs: played.extend((time.time(), bytes(m)) for m in msgs))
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
            ok("the db is open and the import ran", h["db"].get("sessions", 0) >= 1 and h["db"].get("fragments", 0) == 3, str(h["db"]))
            d = get(f"/api/sessions?day={today.isoformat()}")
            ok("today: one session with three fragments (from the router's log)", len(d["sessions"]) == 1 and len(d["sessions"][0]["fragments"]) == 3, str(d)[:200])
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
            ok("recent fragments", len(get("/api/fragments?days=7")["fragments"]) == 4)
            ok("a session's fragments with notes in one call", len(get(f"/api/fragments?session={d['sessions'][0]['id']}")["fragments"]) == 3)

            # --- 2.2: Przegląd dzisiejszej gry (start screen) and Moja muzyka ------------------------------------------
            pg.goto("http://127.0.0.1:47810/?start=1")
            pg.wait_for_timeout(1200)
            pg.click(".nav-item[data-view=muzyka]")
            pg.wait_for_timeout(1500)
            pg.locator(".mm-sess-rev").first.click()
            pg.wait_for_selector(".rv-session", timeout=8000)
            rv = pg.inner_text(".rv-session")
            ok("Przegląd sesji: keys, chords you lean on, phrases", "Przegląd sesji" in rv and "C-dur" in rv and "Akordy, na których stoisz" in rv, rv.replace("\n", " | ")[:300])
            strip = [x.split("\n")[0] for x in pg.locator(".rv-session .rv-strip").first.locator(".rv-chord").all_inner_texts()]
            ok("…and names C, F, G from the bass and the triads", {"C", "F", "G"} <= set(strip), str(strip))
            ok("the richest phrase in full, with one thing to try", pg.locator(".rv-session .rv-try").count() == 1, pg.inner_text(".rv-session .rv-try") if pg.locator(".rv-session .rv-try").count() else "")
            ok("English terms in small print", pg.locator(".rv-session .en").count() >= 3)
            kept_rows = pg.locator(".mm-kept .mm-frag").all_inner_texts()
            ok("Moja muzyka: the kept ones, the caught one named by you", len(kept_rows) == 2 and any("Moja fraza" in x for x in kept_rows), str(kept_rows))
            ok("Moja muzyka: today with its session", pg.locator(".mm-day").count() >= 1 and "dziś" in pg.inner_text(".mm-day >> nth=0"))
            pg.locator(".mm-kept .mm-frag", has_text="Moja fraza").get_by_role("button", name="Przegląd").click()
            pg.wait_for_timeout(600)
            one = pg.inner_text(".mm-review")
            ok("Przegląd of one fragment", "Przegląd: Moja fraza" in one and "BPM" in one, one.replace("\n", " | ")[:200])
            stored = get(f"/api/fragments/{cf['id']}")
            ok("its analysis is stored with its version (not computed twice)", stored.get("analysis_v") == 2 and stored["analysis"] and "key" in stored["analysis"])
            pg.screenshot(path=str(SCRATCH / "muzyka.png"), full_page=True)

            # --- 2.4: Warsztat on a fragment ------------------------------------------------------------------------------
            pg.locator(".mm-review .rv-acts").get_by_role("button", name="Pracownia").click()
            pg.wait_for_timeout(800)
            ok("Pracownia opens on the fragment", pg.evaluate("document.body.dataset.view") == "pracownia" and "Moja fraza" in pg.inner_text(".ws-what"), pg.inner_text("#stage")[:120])
            pg.get_by_role("button", name="50%").click()
            t = time.time()
            pg.get_by_role("button", name="▶ Graj").click()
            pg.wait_for_timeout(2500)
            ons = [m for ts, m in played if ts >= t and m[0] & 0xF0 == 0x90 and m[2] > 0]
            ok("it plays your notes on channel 3, at half speed (10 notes in 0.8 s → about 1.6 s)", len(ons) >= 8 and all(m[0] == 0x92 for m in ons), f"{len(ons)} {[hex(m[0]) for m in ons[:3]]}")
            pg.get_by_role("button", name="■ Stop").click()
            pg.get_by_role("button", name="Zapisz jako wersję").click()
            pg.wait_for_timeout(800)
            again = get(f"/api/fragments/{cf['id']}")
            ok("a version is saved, linked, and listed", len(again["versions"]) == 1 and "50%" in again["versions"][0]["name"] and pg.locator(".ws-vers li").count() == 1, str(again.get("versions")))
            pg.screenshot(path=str(SCRATCH / "pracownia.png"), full_page=True)

            # --- 2.5: Aranżer ------------------------------------------------------------------------------------------
            pg.locator(".nav-item[data-view=muzyka]").click()
            pg.wait_for_timeout(600)
            pg.locator(".mm-arr").click()
            pg.wait_for_selector(".ar-pick", timeout=5000)
            pg.locator(".ar-pick", has_text="Piosenka testowa").click()
            pg.wait_for_selector(".ar-what", timeout=5000)
            chords = pg.locator(".ar-chord").all_inner_texts()
            ok("Aranżer reads the file from the midi folder: key, tempo, chords C F G7 C", "Piosenka testowa" in pg.inner_text(".ar-what") and "120 BPM" in pg.inner_text(".ar-what") and chords[:4] == ["C", "F", "G7", "C"], f"{pg.inner_text('.ar-what')} {chords[:6]}")
            ok("easy version within the hand limits", "mieści się w oktawie" in pg.inner_text(".ar-check"), pg.inner_text(".ar-check"))
            pg.get_by_role("button", name="Pełna").click()
            pg.get_by_role("button", name="La pompe").click()
            pg.screenshot(path=str(SCRATCH / "aranzer-widok.png"), full_page=True)
            ok("full version in la pompe, still within the limits", "mieści się w oktawie" in pg.inner_text(".ar-check") and "gitara" in pg.inner_text(".ar-how"), pg.inner_text(".ar-check"))
            t = time.time()
            pg.get_by_role("button", name="▶ Posłuchaj").click()
            pg.wait_for_timeout(1800)
            ons = [m for ts, m in played if ts >= t and m[0] & 0xF0 == 0x90 and m[2] > 0]
            ok("it plays the arrangement on channel 3", len(ons) >= 6 and all(m[0] == 0x92 for m in ons), f"{len(ons)}")
            pg.get_by_role("button", name="■ Stop").click()
            pg.locator(".ar-save").click()
            pg.wait_for_selector(".ar-open", timeout=5000)
            arr = [f for f in get("/api/fragments?kept=1")["fragments"] if f["source"] == "arr"]
            ok("saved in Moja muzyka as an arrangement, with hands", len(arr) == 1 and arr[0]["name"] == "Piosenka testowa · pełna (la pompe)", str(arr)[:200])
            full = get(f"/api/fragments/{arr[0]['id']}")
            ok("every note knows its hand", all(len(n) == 5 for n in full["notes"]) and {n[4] for n in full["notes"]} == {0, 1})
            pg.locator(".ar-open").click()
            pg.wait_for_timeout(800)
            pg.get_by_role("button", name="Trener lewą, ty prawą").click()
            t = time.time()
            pg.get_by_role("button", name="▶ Graj").click()
            pg.wait_for_timeout(2000)
            ons = [m for ts, m in played if ts >= t and m[0] & 0xF0 == 0x90 and m[2] > 0]
            ok("in Pracownia Trener plays only the left hand of the arrangement", len(ons) >= 3 and all(m[1] <= 62 for m in ons), f"{[m[1] for m in ons]}")
            pg.get_by_role("button", name="■ Stop").click()
            pg.screenshot(path=str(SCRATCH / "aranzer.png"), full_page=True)

            # --- 2.6: Wtedy i dziś: a take from a month ago (straight into the db), today's from a whole pass ----------
            sys.path.insert(0, str(app_dir))
            import sessions as S  # noqa: E402
            old_t = time.time() - 30 * 86400
            conn = S.open_db(app_dir / "trener.db")
            old_ev = [(old_t + i * 0.5 + (0.06 if i % 2 else -0.06), True, 72 + i % 5, 70) for i in range(24)] + [(old_t + i * 0.5 + 0.3, False, 72 + i % 5, 0) for i in range(24)]
            S.take(conn, old_ev, [], old_t, old_t + 12, f"arr:{arr[0]['id']}", arr[0]["name"], {"bpm": 120, "beat0": old_t})
            conn.close()
            pg.get_by_role("button", name="125%").click()
            pg.get_by_role("button", name="▶ Graj").click()
            t_start = time.time()
            while time.time() - t_start < 12.5:            # you play the right hand along, on the beat
                bus.note(True, 76, 80, 80); time.sleep(0.2); bus.note(False, 76, 0, 0); time.sleep(0.2)
            pg.wait_for_timeout(2500)
            pg.get_by_role("button", name="■ Stop").click()
            ps = get("/api/takes")["pieces"]
            ok("a whole pass of the arrangement became today's take, next to the old one", len(ps) == 1 and len(ps[0]["takes"]) == 2 and ps[0]["takes"][1]["n"] >= 20, str(ps)[:300])
            pg.locator(".nav-item[data-view=muzyka]").click()
            pg.wait_for_selector(".mm-thennow", timeout=5000)
            t = time.time()
            pg.locator(".mm-thennow").click()
            pg.wait_for_selector(".wd-card", timeout=5000)
            pg.wait_for_timeout(1500)
            ons = [m for ts, m in played if ts >= t and m[0] & 0xF0 == 0x90 and m[2] > 0]
            ok("Wtedy i dziś: one click compares the two and plays the old one first", "Równo z zespołem" in pg.inner_text(".wd-card") and len(ons) >= 2 and all(m[0] == 0x92 for m in ons), pg.inner_text(".wd-card")[:300])
            ok("takes stay out of the kept list", all(f["source"] != "take" for f in get("/api/fragments?kept=1")["fragments"]))
            pg.screenshot(path=str(SCRATCH / "wtedy-i-dzis.png"), full_page=True)

            # --- 2.6 (E1): each idea of Teoria in your own playing ---------------------------------------------------
            pg.locator(".nav-item[data-view=teoria]").click()
            pg.wait_for_function("document.querySelector('.th-game') && !/Sprawdzam/.test(document.querySelector('.th-game').innerText)", timeout=8000)
            game = pg.inner_text(".th-game")
            ok("Teoria shows the idea in your playing, with the phrase that shows it", "numer" in game and pg.locator(".th-game-go").count() >= 1, game)
            pg.screenshot(path=str(SCRATCH / "teoria-w-twojej-grze.png"), full_page=True)
            pg.locator(".th-game-go").first.click()
            pg.wait_for_selector(".mm-review h2", timeout=8000)
            ok("a click opens that phrase's Przegląd", pg.evaluate("document.body.dataset.view") == "muzyka" and "Przegląd" in pg.inner_text(".mm-review"), pg.inner_text(".mm-review")[:100])
            code = urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:47810/api/midi-files")).status
            try:
                urllib.request.urlopen("http://127.0.0.1:47810/api/midi-file?path=../trener/trener_serwer.py")
                outside = 200
            except urllib.error.HTTPError as e:
                outside = e.code
            ok("the server serves the midi folder and nothing outside it", code == 200 and outside == 404, f"{code} {outside}")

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
