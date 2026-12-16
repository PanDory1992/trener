"""Nauka piosenki, dwie ręce i Koncert (2.16, wydanie E planu „Nauka piosenki”). A test pack with a melody
(tests/fixtures/piosenki-nauka/test-melodia, invented): Nauka shows "Dwie ręce", Prowadzę waits for the written
notes, an attempt with the band is graded note by note (a missing note is named), with "Prawa" Trener plays the left
hand, Koncert opens when every odcinek is in tempo and plays the whole form with a take and applause, the style surprise
comes once everything is golden, and in Warszawa nocą the map is a street of lanterns.

Run: python3 tests/e2e_nauka2.py <out-dir>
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

SCRATCH = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/trener-nauka2")
results = []
SID = "pack:test-melodia"


def ok(name, cond, extra=""):
    results.append(bool(cond))
    print(f"{'OK ' if cond else 'BAD'} {name} {extra}", flush=True)


def main():
    if SCRATCH.exists():
        shutil.rmtree(SCRATCH)
    app_dir = SCRATCH / "CodexPedalModes" / "trener"
    copy_app(app_dir)
    packs = app_dir.parent / "piosenki-nauka"
    packs.mkdir(parents=True)
    shutil.copytree(HERE / "fixtures" / "piosenki-nauka" / "test-melodia", packs / "test-melodia")
    # a quick tempo, so the attempts are short
    (app_dir / "trener-dane.json").write_text(json.dumps({"modes": {"nauka": {"songs": {SID: {"tempo": 160, "part": "dwie"}}}}}), encoding="utf-8")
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
            last = {"a": None}

            def finished(ms=40000):
                return until(pg, lambda: js("() => !document.querySelector('.nl-run.on') && !!document.querySelector('.nl-verdict')"), ms)

            def verdict():
                return pg.inner_text(".nl-verdict") if pg.locator(".nl-verdict").count() else ""

            def band(skip=None):
                """One attempt with the band: read what to strike when, strike it (skip: indexes not played)."""
                pg.locator(".nl-play").click()
                s = until(pg, lambda: (lambda v: v if v and v != last["a"] else None)(js("() => (document.querySelector('.nl-run') || {dataset: {}}).dataset.attempt || null")), 15000)
                last["a"] = s
                tl = json.loads(s)
                for k, c in enumerate(tl):
                    if skip and k in skip:
                        continue
                    threading.Timer(max(0.0, c["start"] - time.time()), strike, (c["notes"], max(0.08, (c["end"] - c["start"]) * 0.8))).start()
                finished()
                return tl

            def wait_mode():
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
                    for n in cur[1]:
                        bus.note(False, n, 0, 0)
                    k += 1
                    until(pg, lambda: js(f"() => {{ const e = document.querySelector('.nl-now'); return !e || e.dataset.k !== '{k - 1}'; }}"), 4000)
                finished(6000)
                return k

            def seed(code):
                js("async () => { const s = await import('/js/store.js'); const r = s.data.modes.nauka.songs['%s']; %s; s.save(true); }" % (SID, code))
                pg.click(".nav-item[data-view=piosenki]")
                pg.wait_for_timeout(300)
                pg.locator(".learn-btn").click()
                until(pg, lambda: pg.locator(".nl-bar").count() == 8, 8000)

            # --- open it from Piosenki ---------------------------------------------------------------------------------
            pg.click(".nav-item[data-view=piosenki]")
            until(pg, lambda: pg.locator(".song-pick", has_text="Melodia testowa").count() > 0, 8000)
            pg.locator(".song-pick", has_text="Melodia testowa").click()
            pg.wait_for_timeout(400)
            pg.locator(".learn-btn").click()
            until(pg, lambda: pg.locator(".nl-bar").count() == 8, 8000)
            until(pg, lambda: pg.locator(".nl-part").count() == 1, 6000)
            ok("a pack with a melody: Akordy / Dwie ręce", pg.locator(".nl-part button").all_inner_texts() == ["Akordy", "Dwie ręce"], str(pg.locator(".nl-part button").all_inner_texts()))
            ok("Dwie ręce chosen (from the data), with the hand to play", "on" in (pg.locator(".nl-part button", has_text="Dwie ręce").get_attribute("class") or "") and pg.locator(".nl-hand button").count() == 3)
            ok("Koncert closed at the start", pg.locator(".nl-koncert").is_disabled())

            # --- listen: Trener plays both hands, the band only drums ----------------------------------------------------
            played.clear()
            band()
            chans = {x[1] for x in played}
            ok("listening in two hands: drums and Trener's piano, no band bass", 0x99 in chans and 0x92 in chans and 0x91 not in chans, str(sorted(hex(c) for c in chans)))
            pg.locator(".nl-nextbtn").click()
            pg.wait_for_timeout(300)
            ok("Prowadzę: dźwięk po dźwięku", "dźwięk po dźwięku" in pg.inner_text(".nl-how"), pg.inner_text(".nl-how"))
            n = wait_mode()
            ok("Prowadzę waits for each onset of written notes", n >= 8 and "Czysto" in verdict(), f"{n} {verdict()}")
            pg.screenshot(path=str(shots / "dwie-rece-prowadze.png"))

            # --- with the band (rung 2), note by note ---------------------------------------------------------------------
            seed("const c = r.dwie.chunks; for (const k of Object.keys(c)) c[k].rung = 2; c[Object.keys(c)[0]].streak = 0")
            pg.locator(".nl-bar[data-bar='0']").click()
            pg.wait_for_timeout(200)
            tl = band()
            ok("with the band: every written note on time is clean", "Czysto" in verdict(), verdict())
            band(skip={2})
            ok("a missing note is named with its bar", "Jeszcze nie" in verdict() and "Brakuje" in verdict() and "takcie" in verdict(), verdict())

            # --- Prawa: Trener plays the left hand ---------------------------------------------------------------------
            pg.locator(".nl-hand button", has_text="Prawa (Trener").click()
            pg.wait_for_timeout(200)
            played.clear()
            tl = band()
            left = [x for x in played if x[1] == 0x92 and x[2] < 60]
            ok("Prawa: you strike only the right hand, Trener plays the left", tl and all(min(s["notes"]) >= 60 for s in tl) and len(left) >= 3, f"{len(left)}")
            ok("…and it is graded on your hand alone", "Czysto" in verdict(), verdict())
            pg.locator(".nl-hand button", has_text="Obie").click()

            # --- Koncert: every odcinek in tempo --------------------------------------------------------------------------
            seed("const c = r.dwie.chunks; for (const k of Object.keys(c)) Object.assign(c[k], { rung: 4 })")
            ok("Koncert opens when every odcinek is in tempo", not pg.locator(".nl-koncert").is_disabled() and pg.locator(".nl-applause input").is_checked())
            pg.locator(".nl-koncert").click()
            pg.wait_for_timeout(200)
            ok("Koncert: one sentence, no lights", "Koncert" in pg.inner_text(".nl-what") and "bez świateł" in pg.inner_text(".nl-how"))
            played.clear()
            pg.locator(".nl-play").click()
            until(pg, lambda: js("() => document.body.classList.contains('scena')"), 6000)
            ok("Koncert plays in Scena", js("() => document.body.classList.contains('scena')"))
            s = until(pg, lambda: js("() => (document.querySelector('.nl-run') || {dataset: {}}).dataset.attempt || null"), 15000)
            tl = json.loads(s)
            # form A A B A: 16 bars at 160 = 24 s; every strike played on time
            for c in tl:
                threading.Timer(max(0.0, c["start"] - time.time()), strike, (c["notes"], max(0.08, (c["end"] - c["start"]) * 0.8))).start()
            ok("Koncert: the whole form (A A B A), A's melody twice before B", len(tl) > 30 and tl[-1]["start"] - tl[0]["start"] > 20, f"{len(tl)} {tl[-1]['start'] - tl[0]['start']:.1f}")
            finished(60000)
            ok("Koncert: played to the end, recorded", "Koncert" in verdict() and "Wtedy i dziś" in verdict(), verdict())
            pg.wait_for_timeout(1500)
            crash = [x for x in played if x[1] == 0x99 and x[2] == 57]
            ok("discreet applause: a cymbal and a short fill after the last bar", len(crash) >= 1, str(len(crash)))
            ok("Scena off after the Koncert", not js("() => document.body.classList.contains('scena')"))
            takes = json.loads(urllib.request.urlopen(BASE + "/api/takes").read())
            ok("…the Koncert is a take in Wtedy i dziś", any(t.get("piece") == f"koncert:{SID}" for t in takes.get("pieces", [])), json.dumps([t.get("piece") for t in takes.get("pieces", [])]))

            # --- all golden: the style surprise, once -------------------------------------------------------------------
            seed("const c = r.dwie.chunks; const d = new Date(); const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; for (const k of Object.keys(c)) Object.assign(c[k], { rung: 5, gold: true, goldAt: day, lastDay: day, lastClean: day }); r.dwie.plan = null")
            for _ in range(4):
                if "Całość z zespołem" in pg.inner_text(".nl-what"):
                    break
                pg.locator(".nl-nextbtn").click()
                pg.wait_for_timeout(200)
            pg.locator(".nl-play").click()
            until(pg, lambda: "Niespodzianka" in pg.inner_text("#toasts"), 6000)
            ok("all golden: the band plays it in another style, once", "Niespodzianka" in pg.inner_text("#toasts"), pg.inner_text("#toasts"))
            pg.locator(".nl-play").click()          # stop it, no need to play it all
            pg.wait_for_timeout(1500)
            sur = (((data()["modes"]["nauka"]["songs"][SID]).get("dwie") or {}).get("records") or {}).get("surprise")
            ok("…remembered, so it stays a surprise", sur and sur.get("style") not in (None, "pop"), str(sur))

            # --- Warszawa nocą: the map as lanterns -------------------------------------------------------------------------
            js("document.documentElement.dataset.theme = 'warszawa'")
            pg.wait_for_timeout(400)
            shape = js("() => getComputedStyle(document.querySelector('.nl-bar.st-gold')).borderTopLeftRadius")
            flame = js("() => getComputedStyle(document.querySelector('.nl-bar.st-gold'), '::after').content")
            ok("Warszawa nocą: golden bars are lanterns with a flame", shape == "14px" and flame not in ("none", "normal"), f"{shape} {flame}")
            pg.screenshot(path=str(shots / "latarnie.png"))
            b.close()
    finally:
        server.terminate()
        bus.close()
    print("JS errors:", errors or "none")
    print("ALL OK" if all(results) and not errors else "FAILURES")


if __name__ == "__main__":
    main()
