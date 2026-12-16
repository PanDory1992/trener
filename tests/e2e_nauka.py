"""Nauka piosenki (2.13, wydanie B planu „Nauka piosenki”): Piosenki → "Naucz się" on Moja pętla 2. A fake pianist
reads the attempt from the page (the chords' times on the bus clock and the keys) and plays "czysto" or "z drzazgą":
the whole song is heard first, the odcinek climbs the ladder (Prowadzę, Wolno, Z zespołem, W tempie), a late change
makes a drzazga (red line on the map) that goes out after its drill, the final plays the whole song (the band plays the
keys where you do not play yet), "Pierwszy raz całość" is recorded, and the next day the cold start makes it golden.

Run: python3 tests/e2e_nauka.py <out-dir>
"""
import json
import shutil
import sys
import threading
import time
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from e2e import FakeUser, UdpBus, BASE, copy_app, start_server, until  # noqa: E402
from e2e_phone import fonts  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

SCRATCH = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/trener-nauka")
results = []
SONG = {"id": "s-petla2", "title": "Moja pętla 2", "text": "| Fmaj7 | Fmaj7 | Em7 | Em7 D#m7 |\n| Dm7 | Dm7 Dm7b5 | Cmaj7 | Cmaj7 Cmaj7 Dm7 Em7 |"}


def ok(name, cond, extra=""):
    results.append(bool(cond))
    print(f"{'OK ' if cond else 'BAD'} {name} {extra}", flush=True)


def main():
    if SCRATCH.exists():
        shutil.rmtree(SCRATCH)
    app_dir = SCRATCH / "trener"
    copy_app(app_dir)
    # Miki's loop as a song, and a quick tempo so the attempts are short
    (app_dir / "trener-dane.json").write_text(json.dumps({"songs": [SONG], "modes": {"nauka": {"songs": {"s-petla2": {"tempo": 240}}}, "piosenki": {"bandStyle": "pop"}}}), encoding="utf-8")
    user = FakeUser()
    played = []
    orig = user.on_play

    def on_play(packets):
        for p in packets:
            if p[0] & 0xF0 == 0x90 and p[2] > 0:
                played.append((time.time(), p[0], p[1], p[2]))
        orig(packets)
    bus = UdpBus(on_play=on_play)
    user.bus = bus
    bus.state_fn = lambda: {"v": 1, "connected": True, "mode": "sustain", "pedal": 0, "una_corda": False, "touch": "acoustic", "ones": "context", "updated": time.time()}
    bus.start()
    threading.Thread(target=lambda: [(bus.state(bus.state_fn()), time.sleep(1)) for _ in iter(int, 1)], daemon=True).start()
    server = start_server(app_dir)
    errors = []
    shots = SCRATCH / "zrzuty"
    shots.mkdir(parents=True, exist_ok=True)

    def data():
        return json.loads(urllib.request.urlopen(BASE + "/api/data").read())

    def strike(notes, hold):
        for n in notes:
            bus.note(True, n, 72, 72)
        threading.Timer(hold, lambda: [bus.note(False, n, 0, 0) for n in notes]).start()

    try:
        with sync_playwright() as p:
            b = p.chromium.launch()
            pg = b.new_page(viewport={"width": 1440, "height": 900})
            pg.route("https://fonts.googleapis.com/**", fonts)
            pg.route("https://fonts.gstatic.com/**", fonts)
            pg.on("pageerror", lambda e: errors.append(str(e)))
            pg.on("console", lambda m: m.type == "error" and errors.append(m.text))
            pg.goto(BASE + "/?start=1")
            pg.wait_for_timeout(1200)

            js = lambda s: pg.evaluate(s)  # noqa: E731
            states = lambda: js("() => [...document.querySelectorAll('.nl-bar')].map(b => b.dataset.state + (b.className.match(/ r(\\d)/) || ['', ''])[1])")  # noqa: E731
            last = {"a": None}

            def finished(ms=40000):
                return until(pg, lambda: js("() => !document.querySelector('.nl-run.on') && !!document.querySelector('.nl-verdict')"), ms)

            def verdict():
                return pg.inner_text(".nl-verdict") if pg.locator(".nl-verdict").count() else ""

            def band(shift=None, start=True):
                """One attempt with the band: press play, read the chords' times, play each graded chord at its start
                (shift: {index: seconds} plays that change late)."""
                if start:
                    pg.locator(".nl-play").click()
                s = until(pg, lambda: (lambda v: v if v and v != last["a"] else None)(js("() => (document.querySelector('.nl-run') || {dataset: {}}).dataset.attempt || null")), 15000)
                if not s:
                    return None
                last["a"] = s
                tl = json.loads(s)
                for k, c in enumerate(tl):
                    t = c["start"] + (shift or {}).get(k, 0)
                    hold = max(0.1, (c["end"] - c["start"]) * 0.8)
                    threading.Timer(max(0.0, t - time.time()), strike, (c["notes"], hold)).start()
                finished()
                return tl

            def wait_mode(start=True):
                """Prowadzę: Trener waits; the pianist plays the shown chord each time it changes."""
                if start:
                    pg.locator(".nl-play").click()
                until(pg, lambda: js("() => document.querySelector('.nl-now')?.dataset.k === '0'"), 8000)
                k = 0
                while True:
                    cur = js("() => { const e = document.querySelector('.nl-now'); return e && e.dataset.k != null ? [e.dataset.k, JSON.parse(e.dataset.notes)] : null; }")
                    if not cur or int(cur[0]) != k:
                        break
                    for n in cur[1]:
                        bus.note(True, n, 72, 72)
                    time.sleep(0.15)
                    for n in cur[1]:          # let go before the next chord (it may be the same notes)
                        bus.note(False, n, 0, 0)
                    k += 1
                    until(pg, lambda: js(f"() => {{ const e = document.querySelector('.nl-now'); return !e || e.dataset.k !== '{k - 1}'; }}"), 4000)
                finished(6000)
                return k

            # --- Piosenki → Naucz się ---------------------------------------------------------------------------------
            pg.click(".nav-item[data-view=piosenki]")
            until(pg, lambda: pg.locator(".song-pick", has_text="Moja pętla 2").count() > 0, 6000)
            pg.locator(".song-pick", has_text="Moja pętla 2").click()
            pg.wait_for_timeout(400)
            ok("Piosenki: a 'Naucz się' button", pg.locator(".learn-btn").inner_text().strip() == "Naucz się")
            pg.locator(".learn-btn").click()
            until(pg, lambda: pg.locator(".nl-bar").count() == 8, 8000)
            ok("the map: 8 bars, all dark", states() == ["dark0"] * 8, str(states()))
            ok("one sentence: today listen, then the first odcinki", "posłuchaj całości" in pg.inner_text(".nl-today"), pg.inner_text(".nl-today"))
            ok("the step says what to do", "Posłuchaj całości" in pg.inner_text(".nl-task"))
            ok("progress under the map", "0 z 2 odcinków złotych" in pg.inner_text(".nl-progress"), pg.inner_text(".nl-progress"))
            pg.screenshot(path=str(shots / "nauka-start.png"))

            # --- listen to the whole: the band plays with the keys; the map wakes up ------------------------------------------
            played.clear()
            band()
            chans = {x[1] for x in played}
            ok("listening: drums, bass and the keys", {0x99, 0x91, 0x92} <= chans, str(sorted(hex(c) for c in chans)))
            ok("after listening the bars glow (rung 1)", states() == ["warm1"] * 8, str(states()))
            pg.locator(".nl-nextbtn").click()
            pg.wait_for_timeout(300)
            ok("next: the first odcinek, Prowadzę", "Całość, takty 1–4" in pg.inner_text(".nl-what") and "Prowadzę" in pg.inner_text(".nl-how"), pg.inner_text(".nl-how"))

            # --- rung 1: Prowadzę, three times clean ----------------------------------------------------------------------
            # a wrong note is named
            pg.locator(".nl-play").click()
            until(pg, lambda: js("() => document.querySelector('.nl-now')?.dataset.k === '0'"), 6000)
            strike([66], 0.2)        # F♯ over Fmaj7
            until(pg, lambda: "nie pasuje" in pg.inner_text(".nl-say"), 3000)
            ok("a wrong note is named at once", "F♯ nie pasuje do Fmaj7" in pg.inner_text(".nl-say"), pg.inner_text(".nl-say"))
            pg.wait_for_timeout(300)
            wait_mode(start=False)
            ok("…and the attempt is not clean", "Jeszcze nie" in verdict(), verdict())
            n = [wait_mode() for _ in range(3)]
            ok("Prowadzę: five chords each time", n == [5, 5, 5], str(n))
            ok("three clean → Wolno (rung 2)", states()[:4] == ["warm2"] * 4 and "Wolno" in pg.inner_text(".nl-how"), str(states()))

            # --- rungs 2–4 with the band ---------------------------------------------------------------------------------
            for _ in range(3):
                band()
            ok("Wolno: three clean with the band → Z zespołem (rung 3)", states()[:4] == ["warm3"] * 4, str(states()) + " " + verdict())
            # a late change Em7 → D#m7, twice in four: a drzazga
            band(shift={4: 0.3})
            v1 = verdict()
            band()
            band(shift={4: 0.3})
            ok("a late change is a stop, with one piece of advice", "Em7 → D#m7" in v1 and "stanąłeś" in v1, v1)
            ok("drzazga: a red line on the map at bar 4", js("() => [...document.querySelectorAll('.nl-bar.splinter')].map(b => b.dataset.bar)") == ["3"])
            ok("one failure at a time does not step down", states()[:4] == ["warm3"] * 4, str(states()))
            pg.screenshot(path=str(shots / "nauka-drzazga.png"))

            # --- 30 minutes: a new plan with the drzazga, and its drill -----------------------------------------------
            pg.locator(".nl-minutes button", has_text="30 min").click()
            pg.wait_for_timeout(300)
            ok("the new plan names the drzazga", "drzazga Em7 → D#m7" in pg.inner_text(".nl-today"), pg.inner_text(".nl-today"))
            for _ in range(4):
                if "Drzazga" in pg.inner_text(".nl-what"):
                    break
                pg.locator(".nl-nextbtn").click()
                pg.wait_for_timeout(200)
            ok("the drzazga drill: the two chords in a loop", "Drzazga: Em7 → D#m7" in pg.inner_text(".nl-what"), pg.inner_text(".nl-what"))
            wait_mode()
            for _ in range(4):
                wait_mode(start=False)
            ok("5 clean in a row → with the band", "takt przed" in pg.inner_text(".nl-how"), pg.inner_text(".nl-how"))
            band()
            ok("the drzazga goes out (no red line)", js("() => document.querySelectorAll('.nl-bar.splinter').length") == 0 and "siedzi" in verdict(), verdict())

            # --- a click on the map: the odcinek again (wolny wybór), up to W tempie and lit --------------------------------
            pg.locator(".nl-bar[data-bar='0']").click()
            pg.wait_for_timeout(200)
            ok("a click on the map: that odcinek, free choice", "Wolny wybór" in pg.inner_text(".nl-step") and "Z zespołem" in pg.inner_text(".nl-how"), pg.inner_text(".nl-how"))
            band()
            band()
            ok("Z zespołem twice clean → W tempie (rung 4)", states()[:4] == ["warm4"] * 4, str(states()))
            tl = band()
            ok("W tempie: the band plays a bar after the odcinek too", tl and len(tl) == 6, str(len(tl or [])))
            band()
            ok("W tempie twice → the bars shine (lit)", states()[:4] == ["lit5"] * 4, str(states()))
            ok("the tempo record is saved", until(pg, lambda: data()["modes"]["nauka"]["songs"]["s-petla2"]["records"].get("tempo") == 240, 6000))
            ok("the step is done: Dalej", "Dalej" in pg.inner_text(".nl-task"))
            pg.locator(".nl-nextbtn").click()
            pg.wait_for_timeout(200)

            # --- the final: the whole song; the band plays the keys where you do not play yet -----------------------------
            for _ in range(4):
                if "Całość z zespołem" in pg.inner_text(".nl-what"):
                    break
                pg.locator(".nl-nextbtn").click()
                pg.wait_for_timeout(200)
            ok("the session ends with the whole song", "Całość z zespołem" in pg.inner_text(".nl-what"))
            played.clear()
            tl = band()
            keys = [x for x in played if x[1] == 0x92]
            ok("final: the band plays the keys in the part you do not know yet", len(keys) >= 8, str(len(keys)))
            ok("final: Resztę zagrał zespół", "Resztę zagrał zespół" in verdict(), verdict())
            ok("final: the longest run is a record", until(pg, lambda: (data()["modes"]["nauka"]["songs"]["s-petla2"]["records"].get("longest") or 0) >= 4, 6000))

            # the second odcinek known too (as after another evening): the whole song is yours
            js("""async () => { const s = await import('/js/store.js'); const r = s.data.modes.nauka.songs['s-petla2'];
                 for (const [id, c] of Object.entries(r.chunks)) if (c.rung < 3) Object.assign(c, { rung: 3 }); s.save(true); }""")
            pg.click(".nav-item[data-view=piosenki]")
            pg.wait_for_timeout(300)
            pg.locator(".learn-btn").click()
            until(pg, lambda: pg.locator(".nl-bar").count() == 8, 6000)
            for _ in range(6):
                if "Całość z zespołem" in pg.inner_text(".nl-what"):
                    break
                pg.locator(".nl-nextbtn").click()
                pg.wait_for_timeout(200)
            band()
            ok("Pierwszy raz całość: said and recorded", "Pierwszy raz całość" in verdict(), verdict())
            pg.wait_for_timeout(1500)
            takes = json.loads(urllib.request.urlopen(BASE + "/api/takes").read())
            ok("…as a take in Wtedy i dziś", any(t.get("piece") == "nauka:s-petla2" for t in takes.get("pieces", [])), json.dumps(takes)[:300])
            pg.screenshot(path=str(shots / "nauka-final.png"))

            # --- the next day: the cold start makes the odcinek golden -------------------------------------------------
            js("""async () => { const s = await import('/js/store.js'); const r = s.data.modes.nauka.songs['s-petla2'];
                 const y = new Date(Date.now() - 864e5); const day = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
                 for (const c of Object.values(r.chunks)) { if (c.lastDay) c.lastDay = day; if (c.lastClean) c.lastClean = day; if (c.readyDay) c.readyDay = day; }
                 r.plan.day = day; s.save(true); }""")
            pg.click(".nav-item[data-view=piosenki]")
            pg.wait_for_timeout(300)
            pg.locator(".learn-btn").click()
            until(pg, lambda: pg.locator(".nl-bar").count() == 8, 6000)
            ok("the next day starts cold", "Zimny start" in pg.inner_text(".nl-task") and "na zimno" in pg.inner_text(".nl-today"), pg.inner_text(".nl-today"))
            band()
            ok("clean cold → golden", states()[:4] == ["gold5"] * 4 and "Złoty" in verdict(), str(states()) + " " + verdict())
            ok("progress: 1 z 2 złotych", "1 z 2 odcinków złotych" in pg.inner_text(".nl-progress"), pg.inner_text(".nl-progress"))
            pg.screenshot(path=str(shots / "nauka-zloty.png"))
            pg.click(".nav-item[data-view=piosenki]")
            pg.wait_for_timeout(300)
            ok("Piosenki shows the learning state", "złote: 1 z 2" in pg.locator(".learn-btn").inner_text(), pg.locator(".learn-btn").inner_text())
            b.close()
    finally:
        server.terminate()
        bus.close()
    print("JS errors:", errors or "none")
    print("ALL OK" if all(results) and not errors else "FAILURES")


if __name__ == "__main__":
    main()
