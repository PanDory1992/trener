"""1.22: the Teoria tab. Eight ideas, each lab renders and sounds, examples set the lab, tasks listen to the
keyboard (fake player), the root moves everything, doors open other modes, help has the topic.

Run: python3 tests/e2e_teoria.py <out-dir>
"""
import re
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from e2e import TRENER, UdpBus, FakeUser  # noqa: E402
from e2e_phone import fonts  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

SCRATCH = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/trener-teoria")
results = []


def ok(name, cond, extra=""):
    results.append(bool(cond))
    print(f"{'OK ' if cond else 'BAD'} {name} {extra}", flush=True)


def main():
    if SCRATCH.exists():
        shutil.rmtree(SCRATCH)
    app_dir = SCRATCH / "CodexPedalModes" / "trener"
    shutil.copytree(TRENER, app_dir, ignore=shutil.ignore_patterns("tests", "node_modules", "trener-dane*.json", "klucz-telefonu.txt", "trener.log"))
    (app_dir / "trener-dane.json").write_text('{"v":1,"settings":{},"modes":{},"cards":[],"days":{},"songs":[]}', encoding="utf-8")
    user = FakeUser()
    bus = UdpBus(on_play=user.on_play)
    user.bus = bus
    bus.state_fn = lambda: {"v": 1, "connected": True, "mode": "sustain", "pedal": 0, "una_corda": False, "touch": "acoustic", "ones": "context", "updated": time.time()}
    bus.start()
    threading.Thread(target=lambda: [(bus.state(bus.state_fn()), time.sleep(1)) for _ in iter(int, 1)], daemon=True).start()
    server = subprocess.Popen([sys.executable, str(app_dir / "trener_serwer.py"), "--no-idle-exit"])
    time.sleep(1.2)
    shots = SCRATCH / "shots"
    shots.mkdir()
    errors = []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch()
            pg = b.new_page(viewport={"width": 1440, "height": 900})
            pg.route("https://fonts.googleapis.com/**", fonts)
            pg.route("https://fonts.gstatic.com/**", fonts)
            pg.on("pageerror", lambda e: errors.append(str(e)))
            pg.on("console", lambda m: m.type == "error" and errors.append(m.text))
            pg.goto("http://127.0.0.1:47810/")
            pg.wait_for_timeout(1500)

            nav = [x.inner_text() for x in pg.locator("nav .nav-tool .nav-label").all()]
            ok("nav (2.3): Teoria among the tools, next to Koło", nav[3:5] == ["Teoria", "Koło tonacji"], str(nav))
            pg.click("nav >> text=Teoria")
            pg.wait_for_timeout(500)
            tabs = [x.inner_text().strip() for x in pg.locator(".th-tabs .tab").all()]
            ok("eight ideas", len(tabs) == 8 and tabs[0].endswith("Numery") and tabs[7].endswith("Bas i akompaniament"), str(tabs))
            ok("idea, rules, tasks, doors", pg.locator(".th-idea").count() == 1 and pg.locator(".th-rules li").count() >= 3 and pg.locator(".th-tasks button").count() >= 1 and pg.locator(".th-play .chips-row button").count() >= 1)
            ok("play bar: Posłuchaj and Pętla", pg.locator("#dockbar button", has_text="Posłuchaj").count() == 1 and pg.locator("#dockbar .loop-btn").count() == 1)

            # --- 1. Numery ----------------------------------------------------------------------------------------
            pg.locator(".th-semis button", has_text="7").first.click()
            pg.wait_for_timeout(300)
            ok("Numery: 7 semitones = kwinta, C → G", "kwinta" in pg.inner_text(".th-big") and "C → G" in pg.inner_text(".th-big"), pg.inner_text(".th-big"))
            ok("Numery: the interval lights on the keys", pg.locator("#kb .key.marked").count() == 2)
            n0 = len(user.trainer)
            pg.locator("#dockbar button", has_text="Posłuchaj").click()
            pg.wait_for_timeout(900)
            ok("Posłuchaj plays through the server", len(user.trainer) > n0, f"{len(user.trainer) - n0} notes")
            pg.locator(".th-tasks button", has_text="tercję wielką").click()
            pg.wait_for_timeout(200)
            user.chord([62, 66], hold=0.5)
            pg.wait_for_timeout(500)
            st = pg.inner_text(".th-status")
            ok("Numery task: D + F♯ = tercja wielka", st.startswith("Jest!") and "tercja wielka" in st, st)
            ok("played dot", pg.locator(".th-tabs .tab.on .th-dot.played").count() == 1)
            pg.locator(".seg-ctl button", has_text="Gama jako wzór").click()
            pg.wait_for_timeout(250)
            steps = [x.inner_text() for x in pg.locator(".th-step").all()]
            ok("Gama: C C P C C C P", steps == ["C", "C", "P", "C", "C", "C", "P"], str(steps))
            pg.screenshot(path=str(shots / "t01-numery.png"), full_page=True)

            # --- 2. Akord ---------------------------------------------------------------------------------------------
            pg.locator(".th-tabs .tab[data-topic=akord]").click()
            pg.wait_for_timeout(300)
            ok("Akord: starts as C", pg.inner_text(".th-name").strip() == "C", pg.inner_text(".th-name"))
            pg.locator(".th-chain button", has_text=re.compile(r"^Cm7$")).click()
            pg.wait_for_timeout(250)
            ok("Akord: chain → Cm7, ♭3 and ♭7 switched", pg.inner_text(".th-name").strip() == "Cm7" and pg.locator("[data-slot=third][data-val=b3].on").count() == 1 and pg.locator("[data-slot=seventh][data-val=b7].on").count() == 1)
            pg.locator("[data-slot=fifth][data-val=b5]").click()
            pg.wait_for_timeout(250)
            ok("Akord: ♭5 makes it Cm7♭5", pg.inner_text(".th-name").strip() == "Cm7♭5", pg.inner_text(".th-name"))
            pg.locator(".th-examples button", has_text="7♯9").click()
            pg.wait_for_timeout(250)
            ok("Akord: example 7♯9", pg.inner_text(".th-name").strip() == "C7♯9")
            pg.locator(".th-examples button", has_text="F/C").click()
            pg.wait_for_timeout(250)
            ok("Akord: 2nd inversion written C/G", "kwinta na dole" in pg.inner_text(".th-name") and "C/G" in pg.inner_text(".th-name"), pg.inner_text(".th-name"))
            pg.locator(".th-tasks button", has_text="w tym przewrocie").click()
            pg.wait_for_timeout(200)
            user.chord([55, 60, 64], hold=0.5)
            pg.wait_for_timeout(500)
            ok("Akord task: C/G played", pg.inner_text(".th-status").startswith("Jest!"), pg.inner_text(".th-status"))
            ok("Akord: stack drawn", pg.locator(".th-stack rect").count() == 3)
            pg.screenshot(path=str(shots / "t02-akord.png"), full_page=True)

            # --- 3. Tonacja ---------------------------------------------------------------------------------------------
            pg.locator(".th-tabs .tab[data-topic=tonacja]").click()
            pg.wait_for_timeout(300)
            fam = [c.inner_text().split("\n")[1] for c in pg.locator(".th-fam .pr-chip").all()]
            ok("Tonacja: C G family triads", fam == ["C", "Dm", "Em", "F", "G", "Am", "B°"], str(fam))
            pg.locator(".seg-ctl button", has_text="septymy").click()
            pg.wait_for_timeout(250)
            ok("Tonacja: sevenths and functions", pg.locator(".th-fam .pr-chip.fn-D").count() == 2 and "Bm7♭5" in pg.inner_text(".th-fam"))
            pg.locator(".th-wseg[data-key=G]").click()
            pg.wait_for_timeout(300)
            big = pg.inner_text(".th-tonacja .th-big")
            ok("Tonacja: wheel → G-dur, 1♯ F♯, relative e-moll", "G-dur" in big and "F♯" in big and "e-moll" in big, big)
            ok("Tonacja: root select follows", pg.locator(".th-root").input_value() == "7")
            pg.locator(".th-tasks button", has_text="numer 5").click()
            pg.wait_for_timeout(200)
            user.chord([62, 66, 69, 72], hold=0.5)
            pg.wait_for_timeout(500)
            ok("Tonacja task: D7 in G", pg.inner_text(".th-status").startswith("Jest!"), pg.inner_text(".th-status"))
            pg.locator(".th-rootbar button", has_text="−½").click()
            pg.wait_for_timeout(250)
            pg.locator(".th-root").select_option("0")
            pg.wait_for_timeout(300)

            # --- 4. Ruch ---------------------------------------------------------------------------------------------------
            pg.locator(".th-tabs .tab[data-topic=ruch]").click()
            pg.wait_for_timeout(300)
            names = [c.inner_text().split("\n")[1] for c in pg.locator(".th-strip .pr-chip").all()]
            ok("Ruch: 2–5–1 in C", names == ["Dm7", "G7", "Cmaj7"], str(names))
            moves = pg.inner_text(".th-strip")
            ok("Ruch: guide tones move C→B, F→E", "C→B" in moves and "F→E" in moves, moves.replace("\n", " "))
            ok("Ruch: roll of guide tones", pg.locator(".th-roll circle").count() >= 6)
            pg.locator(".th-prog").select_option("blues")
            pg.wait_for_timeout(400)
            ok("Ruch: blues as a 12-bar grid", pg.locator(".th-bar").count() == 12)
            pg.locator(".th-prog").select_option("ii-v-i")
            pg.wait_for_timeout(300)
            pg.locator(".th-tasks button", has_text="3 i 7").click()
            pg.wait_for_timeout(200)
            for chord in ([65, 72], [65, 71], [64, 71]):
                user.chord(chord, hold=0.45)
                pg.wait_for_timeout(350)
            ok("Ruch task: 3 and 7 of Dm7, G7, Cmaj7", pg.inner_text(".th-status").startswith("Jest!"), pg.inner_text(".th-status"))
            pg.screenshot(path=str(shots / "t04-ruch.png"), full_page=True)

            # --- 5. Układ ----------------------------------------------------------------------------------------------------
            pg.locator(".th-tabs .tab[data-topic=uklad]").click()
            pg.wait_for_timeout(300)
            for mode in ("pelne", "blisko", "shell", "tryton", "rootless", "dwie"):
                pg.locator(f"[data-mode={mode}]").click()
                pg.wait_for_timeout(200)
            ok("Układ: six ways render", pg.locator(".th-roll").count() == 1 and pg.locator("[data-mode=dwie].on").count() == 1)
            pg.locator("[data-mode=rootless]").click()
            pg.wait_for_timeout(250)
            mv = [t.text_content() for t in pg.locator(".th-roll-m").all()]
            ok("Układ: rootless 2–5–1 moves 1 then 2", mv == ["rusza się 1", "rusza się 2"], str(mv))
            pg.locator(".th-tasks button").first.click()
            pg.wait_for_timeout(200)
            for chord in ([65, 72, 76], [65, 71, 76], [64, 71, 74]):
                user.chord(chord, hold=0.45)
                pg.wait_for_timeout(350)
            ok("Układ task: rootless 2–5–1 played", pg.inner_text(".th-status").startswith("Jest!"), pg.inner_text(".th-status"))
            pg.screenshot(path=str(shots / "t05-uklad.png"), full_page=True)

            # --- 6. Nad akordem ----------------------------------------------------------------------------------------------
            pg.locator(".th-tabs .tab[data-topic=nad]").click()
            pg.wait_for_timeout(300)
            ok("Nad akordem: C7 + miksolidyjska, F is avoided", pg.locator(".th-ov.k-unikany", has_text="F").count() == 1 and pg.locator(".th-ov.k-akord").count() == 4)
            pg.locator("[data-scale=blues]").click()
            pg.wait_for_timeout(250)
            ok("Nad akordem: blues scale has blue notes", pg.locator(".th-ov.k-blues").count() >= 2)
            pg.locator(".th-tasks button").first.click()
            pg.wait_for_timeout(150)
            for n in (60, 64, 67, 70, 65, 63, 62, 69, 60, 64, 67, 70, 72, 74, 76, 79):
                user.hit(n, 70, 0.08)
                time.sleep(0.1)
            pg.wait_for_timeout(500)
            leg = pg.inner_text(".th-legend")
            ok("Nad akordem: notes counted by colour (11 chord tones, 3 colours, 1 blue, 1 avoided)", "· 11" in leg and "· 3" in leg, leg.replace("\n", " | "))
            ok("Nad akordem task done", pg.inner_text(".th-status").startswith("Jest!"), pg.inner_text(".th-status"))
            pg.screenshot(path=str(shots / "t06-nad.png"), full_page=True)

            # --- 7. Rytm -----------------------------------------------------------------------------------------------------
            pg.locator(".th-tabs .tab[data-topic=rytm]").click()
            pg.wait_for_timeout(300)
            ok("Rytm: on-off hits on the grid", pg.locator(".th-time .th-hit").count() == 4 and pg.locator(".th-time .th-hit.off").count() == 2)
            pg.locator(".th-examples button", has_text="On-off w swingu").click()
            pg.wait_for_timeout(300)
            ok("Rytm: swing moves the off-beat to 67%", "67%" in pg.inner_text(".th-lab .th-big"), pg.inner_text(".th-lab .th-big"))
            pg.locator(".seg-ctl button", has_text="6/8").click()
            pg.wait_for_timeout(250)
            ok("Rytm: 6/8 = two groups of three", pg.locator(".th-time .th-hit").count() == 12 and "dwóch grupach" in pg.inner_text(".th-lab"))
            pg.locator(".seg-ctl button", has_text="4/4").click()
            pg.wait_for_timeout(200)

            # --- 8. Bas i akompaniament ------------------------------------------------------------------------------------------
            pg.locator(".th-tabs .tab[data-topic=akomp]").click()
            pg.wait_for_timeout(300)
            ok("Akompaniament: four bars of 2–5–1", pg.locator(".th-abar").count() == 4)
            pg.locator("[data-k=bass][data-v=walk]").click()
            pg.wait_for_timeout(300)
            bass = pg.inner_text(".th-aform")
            ok("Akompaniament: walking with approach notes", bass.count("→") >= 3, bass.replace("\n", " "))
            n0 = len(user.trainer)
            pg.locator("#dockbar button", has_text="Posłuchaj").click()
            pg.wait_for_timeout(1500)
            ok("Akompaniament: plays bass and right hand", len(user.trainer) - n0 >= 8, f"{len(user.trainer) - n0}")
            ok("Akompaniament: the chord that sounds is lit", pg.locator(".th-abar-c .now").count() >= 1)
            pg.locator("#dockbar button", has_text="Stop").click()
            pg.wait_for_timeout(200)
            pg.locator(".th-tasks button").first.click()
            pg.wait_for_timeout(150)
            for n in (38, 43, 36):
                user.chord([n], hold=0.35)
                pg.wait_for_timeout(300)
            ok("Akompaniament task: roots D G C", pg.inner_text(".th-status").startswith("Jest!"), pg.inner_text(".th-status"))
            pg.screenshot(path=str(shots / "t08-akomp.png"), full_page=True)

            # --- root, doors, persistence, help ---------------------------------------------------------------------------------
            pg.locator(".th-rootbar button", has_text="+½").click()
            pg.wait_for_timeout(300)
            ok("root +½: everything in D♭", pg.locator(".th-root").input_value() == "1" and "E♭m7" in pg.inner_text(".th-aform"), pg.inner_text(".th-aform")[:80])
            pg.locator(".th-tabs .tab[data-topic=ruch]").click()
            pg.wait_for_timeout(250)
            pg.locator(".th-play .chips-row button", has_text="Progresjach").click()
            pg.wait_for_timeout(700)
            ok("door: Ruch → Progresje with the same progression", pg.locator(".pr-whead h2").count() == 1 and "ii–V–I" in pg.inner_text(".pr-whead h2"), pg.inner_text(".pr-whead h2") if pg.locator(".pr-whead h2").count() else "")
            pg.click("nav >> text=Teoria")
            pg.wait_for_timeout(400)
            ok("Teoria remembers the topic", pg.locator(".th-tabs .tab[data-topic=ruch].on").count() == 1)
            pg.click("text=Jak to działa")
            pg.wait_for_timeout(300)
            ok("help: Teoria topic", pg.get_by_text("Teoria: osiem myśli").count() >= 1)
            pg.set_viewport_size({"width": 390, "height": 844})
            pg.click("nav >> text=Teoria", force=True) if pg.locator("nav >> text=Teoria").is_visible() else pg.evaluate("document.querySelector('[data-view=teoria]').click()")
            pg.wait_for_timeout(400)
            pg.screenshot(path=str(shots / "t09-phone.png"), full_page=True)
            ok("phone: Teoria renders", pg.locator(".th-idea").count() == 1)
            b.close()
    finally:
        server.terminate()
        bus.stop() if hasattr(bus, "stop") else None
    print("JS errors:", "none" if not errors else errors[:5])
    if errors:
        results.append(False)
    print("ALL OK" if all(results) else f"SUMMARY {sum(results)}/{len(results)} OK")


if __name__ == "__main__":
    main()
