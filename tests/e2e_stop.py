"""Stop (2.9.5): one Stop button for the whole Trener while something plays; it silences a long piece and the Jam
band (no next lap); a closed window stops its own sound at once (pagehide beacon), and even without the beacon the
server drops what a window scheduled once its live stream is gone.

Run: python3 tests/e2e_stop.py <out-dir>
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
from e2e import TRENER, FakeUser, UdpBus  # noqa: E402
from e2e_phone import fonts  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

SCRATCH = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/trener-stop")
results = []

# 30 s of quarter notes, scheduled at once (like Posłuchaj in Moja muzyka)
LONG_PIECE = """async () => {
  const bus = await import('/js/bus.js');
  const ev = [];
  for (let i = 0; i < 120; i++) { ev.push({ t: i * 0.25, m: [0x90, 60 + (i % 12), 70] }, { t: i * 0.25 + 0.2, m: [0x80, 60 + (i % 12), 0] }); }
  await bus.play(ev, { lead: 0.2 });
}"""


def ok(name, cond, extra=""):
    results.append(bool(cond))
    print(f"{'OK ' if cond else 'BAD'} {name} {extra}", flush=True)


def main():
    if SCRATCH.exists():
        shutil.rmtree(SCRATCH)
    app_dir = SCRATCH / "CodexPedalModes" / "trener"
    shutil.copytree(TRENER, app_dir, ignore=shutil.ignore_patterns("tests", "klucz-telefonu.txt", "trener-dane*.json", "trener.log", "trener.db*", "trener.kopia-*"))
    user = FakeUser()
    played = []
    orig = user.on_play

    def on_play(packets):
        for p in packets:
            if p[0] & 0xF0 == 0x90 and p[2] > 0:
                played.append((time.time(), p[1]))
        orig(packets)
    bus = UdpBus(on_play=on_play)
    user.bus = bus
    bus.state_fn = lambda: {"v": 1, "connected": True, "mode": "sustain", "pedal": 0, "una_corda": False, "touch": "acoustic", "ones": "context", "updated": time.time()}
    bus.start()
    threading.Thread(target=lambda: [(bus.state(bus.state_fn()), time.sleep(1)) for _ in iter(int, 1)], daemon=True).start()
    server = subprocess.Popen([sys.executable, str(app_dir / "trener_serwer.py"), "--no-idle-exit"])
    time.sleep(1.2)
    errors = []
    shots = SCRATCH / "zrzuty"
    shots.mkdir(parents=True, exist_ok=True)

    def notes_after(t):
        return sum(1 for x in played if x[0] > t)

    def new_page(b):
        pg = b.new_page(viewport={"width": 1440, "height": 900})
        pg.route("https://fonts.googleapis.com/**", fonts)
        pg.route("https://fonts.gstatic.com/**", fonts)
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: m.type == "error" and "api/stop" not in m.text and errors.append(m.text))
        pg.goto("http://127.0.0.1:47810/")
        pg.wait_for_timeout(1500)
        return pg

    try:
        with sync_playwright() as p:
            b = p.chromium.launch()
            pg = new_page(b)

            # --- nothing plays: no Stop button ---------------------------------------------------------------------
            ok("no Stop while silent", pg.locator("#stopall").is_hidden())

            # --- a long piece: the button appears, one click and silence -------------------------------------------
            pg.evaluate(LONG_PIECE)
            pg.wait_for_timeout(1500)
            ok("Stop shown while a long piece plays", pg.locator("#stopall").is_visible())
            ok("the piece is playing", notes_after(time.time() - 1.2) >= 3)
            line = pg.inner_text("#nowplaying")
            ok("the line says what and how long (place name, time of total)", re.match(r"^Gra: .+, 0:0[1-3] z 0:30$", line), line)
            pg.screenshot(path=str(shots / "01-stop-widoczny.png"))
            pg.locator("#stopall").click()
            t = time.time() + 0.3
            pg.wait_for_timeout(2500)
            ok("silence after Stop", notes_after(t) == 0, notes_after(t))
            ok("Stop hidden again", pg.locator("#stopall").is_hidden())

            # --- a named piece sent in two parts: one piece, its own name, the whole length ----------------------
            pg.evaluate("""async () => {
              const bus = await import('/js/bus.js');
              const part = (from) => { const ev = []; for (let i = 0; i < 40; i++) ev.push({ t: i * 0.25, m: [0x90, 62, 60] }, { t: i * 0.25 + 0.1, m: [0x80, 62, 0] }); return ev; };
              const t0 = await bus.play(part(0), { lead: 0.2, label: 'Wtedy i dziś: Próba' });
              await bus.play(part(0), { at: t0 + 10 });
            }""")
            pg.wait_for_timeout(2200)
            line = pg.inner_text("#nowplaying")
            ok("a piece in parts: its name and the whole length", re.match(r"^Gra: Wtedy i dziś: Próba, 0:0[1-3] z 0:20$", line), line)
            pg.locator("#stopall").click()
            pg.wait_for_timeout(400)
            ok("the line goes with the sound", pg.locator("#nowplaying").is_hidden())

            # --- a short chord does not bring the button ----------------------------------------------------------
            pg.evaluate("async () => { const bus = await import('/js/bus.js'); await bus.play([{ t: 0, m: [0x90, 60, 60] }, { t: 1, m: [0x80, 60, 0] }]); }")
            pg.wait_for_timeout(300)
            ok("a short chord: no Stop button", pg.locator("#stopall").is_hidden())

            # --- the Jam band: Stop and no next lap ----------------------------------------------------------------
            pg.locator(".nav-item[data-view=jam]").click()
            pg.wait_for_timeout(800)
            pg.locator(".jam-actions").get_by_role("button", name="Start", exact=True).click()
            pg.wait_for_timeout(4000)
            ok("Stop shown while the band plays", pg.locator("#stopall").is_visible())
            pg.wait_for_timeout(6000)          # past the next lap: the band keeps going, so only the time
            line = pg.inner_text("#nowplaying")
            ok("the band: place name and time only, no total", re.match(r"^Gra: Jam, \d:\d\d$", line), line)
            pg.screenshot(path=str(shots / "02-gra-jam.png"))
            pg.locator("#stopall").click()
            t = time.time() + 0.3
            pg.wait_for_timeout(9000)          # longer than a lap at the default tempo
            ok("the band stays silent (no next lap)", notes_after(t) == 0, notes_after(t))
            ok("the Jam's own button is back to Start", pg.locator(".jam-actions").get_by_role("button", name="Start", exact=True).count() == 1)

            # --- Esc does the same --------------------------------------------------------------------------------
            pg.evaluate(LONG_PIECE)
            pg.wait_for_timeout(1000)
            pg.keyboard.press("Escape")
            t = time.time() + 0.3
            pg.wait_for_timeout(2000)
            ok("Esc silences a long piece", notes_after(t) == 0, notes_after(t))

            # --- closing the window stops its sound (beacon) -------------------------------------------------------
            pg.evaluate(LONG_PIECE)
            pg.wait_for_timeout(1000)
            pg.goto('about:blank')   # leaving the page (closing a tab, reloading) runs pagehide; Playwright's close() kills the tab without it
            t = time.time() + 0.5
            time.sleep(3)
            ok("a closed window goes silent at once", notes_after(t) == 0, [round(x[0] - t, 2) for x in played if x[0] > t])

            # --- without the beacon: the server notices the lost stream -------------------------------------------
            pg2 = new_page(b)
            other = new_page(b)          # another window keeps playing its own sound
            pg2.route("**/api/stop**", lambda r: r.abort())
            pg2.evaluate(LONG_PIECE)
            other.evaluate("""async () => { const bus = await import('/js/bus.js');
              const ev = []; for (let i = 0; i < 160; i++) ev.push({ t: i * 0.25, m: [0x90, 84, 50] }, { t: i * 0.25 + 0.1, m: [0x80, 84, 0] });
              await bus.play(ev, { lead: 0.2 }); }""")
            pg2.wait_for_timeout(1000)
            pg2.close()
            closed = time.time()
            time.sleep(14)
            tail = [x for x in played if x[0] > closed + 12]
            gone = [x for x in tail if x[1] != 84]
            ok("server drops a vanished window's sound (no beacon)", not gone, len(gone))
            ok("the other window plays on", sum(1 for x in tail if x[1] == 84) >= 4, len(tail))
            other.locator("#stopall").click()
            other.wait_for_timeout(500)
            b.close()
    finally:
        server.terminate()
        bus.close()
    print("JS errors:", errors or "none")
    print("ALL OK" if all(results) and not errors else "FAILURES")


if __name__ == "__main__":
    main()
