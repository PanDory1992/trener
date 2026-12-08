"""1.26: Wróć do muzyki (doors, suggestions, due list), Co już umiem, free play in Ustawienia, rhythm patterns in
Jak zagrać with a detour, style phrases in Echo, the ear games, the new menu.

Run: python3 tests/e2e_start.py <out-dir>
"""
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

SCRATCH = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/trener-start")
results = []


def ok(name, cond, extra=""):
    results.append(bool(cond))
    print(f"{'OK ' if cond else 'BAD'} {name} {extra}", flush=True)


def main():
    if SCRATCH.exists():
        shutil.rmtree(SCRATCH)
    app_dir = SCRATCH / "CodexPedalModes" / "trener"
    shutil.copytree(TRENER, app_dir, ignore=shutil.ignore_patterns("tests", "klucz-telefonu.txt", "trener-dane*.json", "trener.log"))
    user = FakeUser()
    bus = UdpBus(on_play=user.on_play)
    user.bus = bus
    bus.state_fn = lambda: {"v": 1, "connected": True, "mode": "sustain", "pedal": 0, "una_corda": False, "touch": "acoustic", "ones": "context", "updated": time.time()}
    bus.start()
    threading.Thread(target=lambda: [(bus.state(bus.state_fn()), time.sleep(1)) for _ in iter(int, 1)], daemon=True).start()
    server = subprocess.Popen([sys.executable, str(app_dir / "trener_serwer.py"), "--no-idle-exit"])
    time.sleep(1.2)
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

            # --- the start screen ---------------------------------------------------------------------------------
            ok("start screen first", "Wróć do muzyki" in pg.inner_text(".mode-head h1"))
            ok("14 equal doors", pg.locator(".st-door").count() == 14, str(pg.locator(".st-door").count()))
            ok("no competency ids on screen", not any(f" {x}{n} " in f" {pg.inner_text('#stage')} " for x in "OTRHKAISCM" for n in range(1, 8)))
            ok("menu by what you want: Graj, Zrozum, Ćwicz, Słuch", all(g in pg.inner_text("nav") .replace("\n", " ").title() or g.upper() in pg.inner_text("nav") for g in ["Graj", "Zrozum", "Ćwicz", "Słuch"]))
            # --- 2.0: no news banner, no "nowe", no Co gdzie jest, no Fiszki; the status dot instead of the top bar ---------
            ok("no news banner, no 'nowe' marks", pg.locator(".st-news").count() == 0 and pg.locator(".nav-item.is-new").count() == 0)
            ok("no Co gdzie jest in the menu", pg.locator('.nav-item[data-view="mapa"]').count() == 0)
            pg.screenshot(path=str(SCRATCH / "start.png"), full_page=True)
            pg.click("#link")
            pg.wait_for_timeout(500)
            st = pg.inner_text(".status-box") if pg.locator(".status-box").count() else ""
            ok("the status dot opens Stan Trenera", "Połączenie" in st and "Zapis twojej gry" in st and "Klawisze pilota" in st, st.replace("\n", " | ")[:200])
            pg.get_by_role("button", name="Zamknij").click()
            pg.wait_for_timeout(300)
            pg.click(".nav-item[data-view=cwicz]")
            pg.wait_for_timeout(300)
            ok("Ćwiczenia without Fiszki", pg.locator(".cw-tile[data-view=fiszki]").count() == 0 and pg.locator(".cw-tile").count() >= 7, str(pg.locator(".cw-tile").count()))
            pg.click(".nav-item[data-view=start]")
            pg.wait_for_timeout(400)
            pg.locator(".st-door", has_text="Manouche").click()
            pg.wait_for_timeout(600)
            ok("a door opens the Jam with that style", pg.eval_on_selector(".jam-style", "e => e.value") == "manouche" and pg.eval_on_selector(".jam-pack", "e => e.value") == "manouche")

            # --- Progresje: a rhythm, play along, a pass in time, then a detour -----------------------------------
            pg.click("nav >> text=Progresje")
            pg.wait_for_timeout(400)
            pg.locator(".tabs .tab", has_text="Warsztat").click()
            pg.locator(".pr-lenses button", has_text="Jak zagrać").click()
            pg.wait_for_timeout(300)
            ok("ten rhythms", pg.locator(".pr-rhythms .rpick").count() == 10)
            pg.locator(".pr-rhythms .rpick", has_text="La pompe").click()
            pg.wait_for_timeout(300)
            steps = pg.locator(".gstep").count()
            ok("la pompe: four steps a bar", steps >= 8, str(steps))
            ok("la pompe: bass steps", pg.locator(".gstep b", has_text="bas").count() >= 2)

            # --- the ear games ------------------------------------------------------------------------------------
            pg.locator(".tabs .tab", has_text="Trening").click()
            pg.wait_for_timeout(300)
            body = pg.inner_text("#stage")
            ok("ear games listed", all(x in body for x in ["Jaki to akord?", "Gdzie jest dom?", "Prosto, swing czy shuffle?"]))
            pg.locator(".pr-card.game", has_text="Jaki to akord?").locator("button", has_text="Graj").click()
            pg.wait_for_timeout(300)
            pg.locator("#dockbar button", has_text="Start").click()
            pg.wait_for_timeout(500)
            n_opts = pg.locator(".pr-choice-btns button").count()
            ok("chord quality: answers to pick", n_opts >= 2, str(n_opts))
            pg.locator(".pr-choice-btns button").first.click()
            pg.wait_for_timeout(300)
            ok("an answer is graded", "To był" in pg.inner_text(".pr-game"))

            # --- Echo: style phrases ------------------------------------------------------------------------------
            pg.click(".nav-item[data-view=cwicz]"); pg.wait_for_timeout(300); pg.click(".cw-tile[data-view=echo]")
            pg.wait_for_timeout(400)
            ok("Echo: phrases of a style", pg.locator(".drill-opts button", has_text="manouche").count() == 1)

            # --- Ustawienia: free play, body, Scena -------------------------------------------------------------------
            pg.click(".nav-item[data-view=settings]")
            pg.wait_for_timeout(300)
            st = pg.inner_text("#stage")
            ok("free play switch, on by default, with a way to forget", "Ucz się z mojej swobodnej gry" in st and pg.locator(".free-set input").is_checked() and "Usuń to, co wziął" in st)
            ok("body reminder and Scena", "Przypomnienie o ciele" in st and "Scena" in st)

            # --- Co już umiem: sentences, the map on request ---------------------------------------------------------
            pg.click("nav >> text=Co już umiem")
            pg.wait_for_timeout(300)
            ok("Co już umiem: the map is folded", pg.locator(".um-map").count() == 1 and not pg.locator(".um-map").get_attribute("open"))
            pg.locator(".um-map summary").click()
            ok("the map: 51 entries", pg.locator(".um-c").count() == 51)
            um = pg.inner_text(".umiem")
            ok("2.0: honest words, each with what it stands on", " · sam" not in um and "na stałe" not in um and ("Widziane" in um or "Powtarza się" in um or "Stabilne" in um or "nic nie wiem" in um), um.replace("\n", " | ")[:240])
            b.close()
    finally:
        server.terminate()
        bus.close()
    print("JS errors:", errors or "none")
    print("ALL OK" if all(results) and not errors else "FAILURES")


if __name__ == "__main__":
    main()
