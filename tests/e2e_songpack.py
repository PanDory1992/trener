"""Paczki piosenek (2.12, wydanie A planu „Nauka piosenki”): packs from CodexPedalModes/piosenki-nauka show up in
Piosenki under "Do nauki" (a broken one is counted, not shown), open with the recording's key, tempo, style and form,
the band plays the form, and "Sprawdź piosenkę" plays a section and saves your verdict per section (also the bars
with a wrong chord). The server never reads outside the packs folder.

Run: python3 tests/e2e_songpack.py <out-dir>
"""
import json
import shutil
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from e2e import FakeUser, UdpBus, BASE, copy_app, start_server, until  # noqa: E402
from e2e_phone import fonts  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

SCRATCH = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/trener-songpack")
results = []


def ok(name, cond, extra=""):
    results.append(bool(cond))
    print(f"{'OK ' if cond else 'BAD'} {name} {extra}", flush=True)


def get(path):
    try:
        with urllib.request.urlopen(BASE + path) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, b""


def main():
    if SCRATCH.exists():
        shutil.rmtree(SCRATCH)
    app_dir = SCRATCH / "CodexPedalModes" / "trener"
    copy_app(app_dir)
    packs = app_dir.parent / "piosenki-nauka"          # the server's default: next to the trener folder
    shutil.copytree(HERE / "fixtures" / "piosenki-nauka", packs)
    (packs / "zepsuta").mkdir()
    (packs / "zepsuta" / "piosenka.json").write_text('{"v": 1, "slug": "zepsuta", "title": "Zepsuta"}', encoding="utf-8")
    (app_dir.parent / "sekret.txt").write_text("nie dla przeglądarki", encoding="utf-8")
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

    try:
        # --- the server: list, one pack, never outside the folder ----------------------------------------------
        code, body = get("/api/song-packs")
        lst = json.loads(body)["packs"]
        ok("server lists the packs (and the broken one with its reason)", code == 200 and {p["slug"] for p in lst} == {"test-walczyk", "test-piatka", "test-piec", "test-melodia", "zepsuta"}, str([p["slug"] for p in lst]))
        code, body = get("/api/song-pack?slug=test-walczyk")
        ok("one pack as JSON", code == 200 and json.loads(body)["form"] == ["intro", "A", "A", "B", "A"])
        bad = [get(f"/api/song-pack?slug={s}")[0] for s in ("..%2Fsekret", "..", "%2E%2E", "nie-ma")] + [get("/api/song-pack-file?slug=test-walczyk&name=..%2F..%2Fsekret.txt")[0]]
        ok("nothing outside the packs folder", bad == [404] * 5, str(bad))

        with sync_playwright() as p:
            b = p.chromium.launch()
            pg = b.new_page(viewport={"width": 1440, "height": 900})
            pg.route("https://fonts.googleapis.com/**", fonts)
            pg.route("https://fonts.gstatic.com/**", fonts)
            pg.on("pageerror", lambda e: errors.append(str(e)))
            pg.on("console", lambda m: m.type == "error" and errors.append(m.text))
            pg.goto(BASE + "/?start=1")
            pg.wait_for_timeout(1200)

            # --- Piosenki: "Do nauki" --------------------------------------------------------------------------
            pg.click(".nav-item[data-view=piosenki]")
            until(pg, lambda: pg.evaluate("() => document.querySelectorAll('.song-pick').length > 0 && [...document.querySelectorAll('.song-pick')].some(b => b.textContent.includes('Walczyk testowy'))"), 8000)
            names = pg.locator(".song-pick").all_inner_texts()
            ok("Do nauki: both test packs in the list", any("Walczyk testowy" in n for n in names) and any("Piątka testowa" in n for n in names), str(names[:6]))
            groups = pg.locator(".song-group").all_inner_texts()
            ok("their own group", any("do nauki" in g.lower() for g in groups), str(groups))
            ok("the broken pack is counted, not shown", pg.locator(".pack-broken").count() == 1 and "1 paczka ma błąd" in pg.inner_text(".pack-broken") and not any("Zepsuta" in n for n in names))

            pg.locator(".song-pick", has_text="Walczyk testowy").click()
            pg.wait_for_timeout(500)
            head = pg.inner_text(".pack-head")
            ok("the pack's facts: state, meter, style, tempo", "szkic" in head and "3/4" in head and "Walc" in head and "132 BPM" in head, head.replace("\n", " "))
            secs = pg.locator(".sec-row .pick").all_inner_texts()
            ok("sections in the order of the form", [s.split("\n")[0].strip() for s in secs] == ["Wstęp", "A", "A (2. raz)", "B", "A (3. raz)"], str(secs))
            ok("the key from the pack (C-dur), not a guess", "C-dur" in pg.inner_text(".key-row"))
            ok("the tempo starts at the recording's", pg.locator(".tempo-field b").inner_text() == "132")
            pg.screenshot(path=str(shots / "paczka-piosenki.png"))

            # --- the band plays the form in the pack's style ----------------------------------------------------
            pg.locator(".who-seg button", has_text="Ty: solo").click()
            pg.wait_for_timeout(400)
            sel = pg.locator("select.band-style").input_value()
            ok("the band's style is the pack's (walc)", sel == "walc", sel)
            played.clear()
            pg.get_by_role("button", name="▶ Cała piosenka").click()
            pg.wait_for_timeout(4500)
            chans = {x[1] for x in played}
            ok("the band plays: drums, bass, keys", {0x99, 0x91, 0x92} <= chans, str(sorted(hex(c) for c in chans)))
            bass = [x[2] % 12 for x in played if x[1] == 0x91]
            ok("first bass notes: C, then G (Wstęp: C | G7)", bass[:1] == [0] and 7 in bass[:6], str(bass[:8]))
            pg.get_by_role("button", name="■ Stop").first.click()
            pg.wait_for_timeout(500)

            # --- Sprawdź piosenkę ---------------------------------------------------------------------------------
            pg.locator(".pack-check").click()
            until(pg, lambda: pg.evaluate("() => document.querySelectorAll('.chk-sec').length === 3"), 6000)
            ok("Sprawdź piosenkę: each section once (Wstęp, A, B)", pg.locator(".chk-sec").count() == 3)
            ok("the unsure section says so", pg.locator(".chk-sec[data-sid=B] .chk-unsure").count() == 1 and "60%" in pg.inner_text(".chk-sec[data-sid=B] .chk-unsure"))
            ok("the length check shows (form 0:46 against 0:40)", "0:46" in pg.inner_text(".chk-head") and "0:40" in pg.inner_text(".chk-head"), pg.inner_text(".chk-head").replace("\n", " ")[:200])
            played.clear()
            pg.locator(".chk-sec[data-sid=A]").get_by_role("button", name="▶ Zagraj").click()
            pg.wait_for_timeout(3000)
            band = [x for x in played if x[1] in (0x91, 0x92)]
            ok("▶ Zagraj plays the section with the band (bass and keys)", len(band) >= 3 and {0x91, 0x92} <= {x[1] for x in band}, str(len(band)))
            ok("the chord that sounds lights up", pg.locator(".chk-chord.now").count() == 1)
            pg.locator(".chk-sec[data-sid=A]").get_by_role("button", name="■ Stop").click()
            pg.wait_for_timeout(300)
            pg.locator(".chk-sec[data-sid=intro]").get_by_role("button", name="Brzmi").click()
            pg.locator(".chk-sec[data-sid=A]").get_by_role("button", name="Brzmi").click()
            pg.locator(".chk-sec[data-sid=B]").get_by_role("button", name="Akord nie ten").click()
            pg.wait_for_timeout(200)
            pg.locator(".chk-sec[data-sid=B] .chk-bar.pickable").nth(1).click()
            pg.wait_for_timeout(200)
            pg.locator(".chk-sec[data-sid=B] .chk-note").fill("w takcie 2 raczej Fm6")
            pg.locator(".chk-sec[data-sid=B] .chk-note").press("Tab")
            pg.wait_for_timeout(200)
            ok("the bar is marked", pg.locator(".chk-sec[data-sid=B] .chk-bar.bad").count() == 1)
            ok("all answered: Claude will take the notes", "Claude przeniesie" in pg.inner_text(".songcheck"))
            pg.screenshot(path=str(shots / "sprawdz-piosenke.png"), full_page=True)
            pg.wait_for_timeout(1800)
            sc = (data().get("modes") or {}).get("songcheck") or {}
            w = (sc.get("test-walczyk") or {}).get("sections") or {}
            ok("verdicts saved per section", w.get("intro", {}).get("verdict") == "brzmi" and w.get("A", {}).get("verdict") == "brzmi", json.dumps(w, ensure_ascii=False))
            ok("the wrong bar and the note saved", w.get("B", {}).get("verdict") == "akord" and w.get("B", {}).get("bars") == [2] and w.get("B", {}).get("note") == "w takcie 2 raczej Fm6", json.dumps(w.get("B"), ensure_ascii=False))

            # --- a 4/4 pack with uneven bars ("Dm:3 Am7:1") ----------------------------------------------------------
            pg.click(".nav-item[data-view=piosenki]")
            until(pg, lambda: pg.evaluate("() => [...document.querySelectorAll('.song-pick')].some(b => b.textContent.includes('Piątka testowa'))"), 6000)
            pg.locator(".song-pick", has_text="Piątka testowa").click()
            pg.wait_for_timeout(500)
            secs = pg.locator(".sec-row .pick").all_inner_texts()
            ok("Piątka: Vamp, Vamp (2. raz), Most, Vamp (3. raz)", [s.split("\n")[0].strip() for s in secs] == ["Vamp", "Vamp (2. raz)", "Most", "Vamp (3. raz)"], str(secs))
            ok("Piątka: d-moll from the pack", "d-moll" in pg.inner_text(".key-row"))

            # --- 2.14: a pack in Nauka: each section of the form once, in the pack's key and style -------------------
            pg.locator(".learn-btn").click()
            until(pg, lambda: pg.locator(".nl-bar").count() > 0, 8000)
            ok("Nauka opens the pack: Vamp and Most once each (6 bars)", pg.locator(".nl-sec-name").all_inner_texts() == ["VAMP", "MOST"] or [t.lower() for t in pg.locator(".nl-sec-name").all_inner_texts()] == ["vamp", "most"], str(pg.locator(".nl-sec-name").all_inner_texts()))
            ok("…6 bars on the map", pg.locator(".nl-bar").count() == 6, str(pg.locator(".nl-bar").count()))
            ok("…the pack's title and the first step", "Piątka testowa" in pg.inner_text(".nl-head") and "Posłuchaj całości" in pg.inner_text(".nl-task"))
            pg.screenshot(path=str(shots / "nauka-paczka.png"))

            # --- 2.15: a pack in 5/4: the band plays five beats a bar, Nauka starts with the figure ------------------
            pg.click(".nav-item[data-view=piosenki]")
            until(pg, lambda: pg.locator(".song-pick", has_text="Pięć testowe").count() > 0, 6000)
            pg.locator(".song-pick", has_text="Pięć testowe").click()
            pg.wait_for_timeout(500)
            ok("5/4 pack: meter and style in the head", "5/4" in pg.inner_text(".pack-head") and "Jazz 5/4" in pg.inner_text(".pack-head"), pg.inner_text(".pack-head").replace("\n", " "))
            pg.locator(".who-seg button", has_text="Ty: akordy").click()
            pg.wait_for_timeout(300)
            played.clear()
            pg.get_by_role("button", name="▶ Cała piosenka").click()
            pg.wait_for_timeout(6000)
            bass = [(x[0], x[2]) for x in played if x[1] == 0x91]
            pg.get_by_role("button", name="■ Stop").first.click()
            pg.wait_for_timeout(300)
            # 160 BPM, 5 beats: a bar lasts 1.875 s; in the vamp the bass plays D on 1 and A on 4 (Dm:3 Am7:2)
            a_on_4 = [t for (t, n) in bass if n % 12 == 9]
            d_on_1 = [t for (t, n) in bass if n % 12 == 2]
            gaps = [round(a - d, 2) for d in d_on_1[:2] for a in a_on_4 if 0.8 < a - d < 1.4]
            ok("5/4: the bass goes D on 1, A on 4 (3 beats later, 1.125 s)", any(abs(g - 1.125) < 0.1 for g in gaps), str(gaps[:4]))
            pg.locator(".learn-btn").click()
            until(pg, lambda: pg.locator(".nl-bar").count() > 0, 8000)
            ok("Nauka in 5/4: vamp once (solo has the same chords), Most: 6 bars", pg.locator(".nl-bar").count() == 6, str(pg.locator(".nl-bar").count()))
            pg.locator(".nl-nextbtn").click()
            pg.wait_for_timeout(300)
            ok("…the figure is the first odcinek to learn", "Vamp testowy" in pg.inner_text(".nl-what"), pg.inner_text(".nl-what"))
            pg.screenshot(path=str(shots / "nauka-piec.png"))

            # the vamp in five with the band at full tempo (as on rung 4): a fake pianist plays each change on time
            pg.evaluate("""async () => { const s = await import('/js/store.js'); const r = s.data.modes.nauka.songs['pack:test-piec'];
                r.chunks['fig:vamp'] = Object.assign(r.chunks['fig:vamp'] || {}, { rung: 4, streak: 0, fails: 0 }); s.save(true); }""")
            pg.click(".nav-item[data-view=piosenki]")
            pg.wait_for_timeout(300)
            pg.locator(".learn-btn").click()
            until(pg, lambda: pg.locator(".nl-bar").count() == 6, 6000)
            pg.locator(".nl-bar[data-bar='0']").click()
            pg.wait_for_timeout(200)
            ok("W tempie in 5/4", "W tempie" in pg.inner_text(".nl-how"), pg.inner_text(".nl-how"))

            def strike(notes, hold):
                for n in notes:
                    bus.note(True, n, 72, 72)
                threading.Timer(hold, lambda: [bus.note(False, n, 0, 0) for n in notes]).start()

            def band_attempt(shift=None):
                pg.locator(".nl-play").click()
                att = until(pg, lambda: pg.evaluate("() => (document.querySelector('.nl-run') || {dataset: {}}).dataset.attempt || null"), 15000)
                tl = json.loads(att)
                for k, c in enumerate(tl):
                    t = c["start"] + (shift or {}).get(k, 0)
                    threading.Timer(max(0.0, t - time.time()), strike, (c["notes"], max(0.1, (c["end"] - c["start"]) * 0.8))).start()
                until(pg, lambda: pg.evaluate("() => !document.querySelector('.nl-run.on') && !!document.querySelector('.nl-verdict')"), 30000)
                return tl, pg.inner_text(".nl-verdict")

            tl, v = band_attempt()
            ok("5/4: the band plays the vamp and a bar of the bridge after it", len(tl) >= 5 and tl[1]["start"] - tl[0]["start"] > 0, str(len(tl)))
            ok("5/4: Bbm… on beat 4: Am7 comes 3 beats after Dm (160 BPM: 1.125 s)", abs((tl[1]["start"] - tl[0]["start"]) - 1.125) < 0.02, str(tl[1]["start"] - tl[0]["start"]))
            ok("5/4: changes on time are clean", v.startswith("Czysto"), v)
            tl, v = band_attempt(shift={1: 0.35})
            ok("5/4: a late change on beat 4 is named", "Jeszcze nie" in v and "Dm → Am7" in v, v)
            b.close()
    finally:
        server.terminate()
        bus.close()
    print("JS errors:", errors or "none")
    print("ALL OK" if all(results) and not errors else "FAILURES")


if __name__ == "__main__":
    main()
