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
    # P0 (2.0.1): a router log that broke the contract (a column missing), capture on; evidence from free play; places
    import datetime
    import json
    today = datetime.date.today()
    y, w, _ = today.isocalendar()
    notes = SCRATCH / "CodexPedalModes" / "notes"
    notes.mkdir(parents=True, exist_ok=True)
    t0 = time.time() - 120
    (notes / f"notes-mega-{y}-W{w:02d}.csv").write_text("".join(f"{t0 + i * 0.3:.4f},{'on' if i % 2 == 0 else 'off'},60,9000,88\n" for i in range(60)), encoding="ascii")
    (SCRATCH / "CodexPedalModes" / "capture-notes").write_text("1", encoding="ascii")
    ev = {"n": 3, "ok": 3, "solo": 3, "ctx": {"free": 2, "drill": 1}, "ctxDay": {"free": "2026-12-06"}, "keys": {"C": 1, "G": 2},
          "first": "2026-12-05", "lastOk": "2026-12-06", "last": "2026-12-06", "cold": False, "axes": {}, "okDays": {"2026-12-05": 1, "2026-12-06": 1}}
    seed = {"modes": {"learner": {"v": 3, "ev": {"K1": ev}, "free": [], "freeDone": {}, "busy": {}, "imported": True}},
            "days": {today.isoformat(): {"sec": 600, "places": {"jam": 1200, "teoria": 300}}}}
    (app_dir / "trener-dane.json").write_text(json.dumps(seed), encoding="utf-8")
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

            # --- 2.3: Granie first, three places, the tools below ---------------------------------------------------
            ok("Granie first: the mirror says Zagraj cokolwiek", pg.locator(".gr-big").count() == 1 and "Zagraj cokolwiek" in pg.inner_text(".gr-big"))
            ok("one Zespół button in the bar", pg.get_by_role("button", name="Zespół", exact=True).count() == 1)
            places = [x.inner_text() for x in pg.locator("nav .nav-place .nav-label").all()]
            ok("three places: Granie, Moja muzyka, Mapa", places == ["Granie", "Moja muzyka", "Mapa"], str(places))
            ok("the tools below, smaller", pg.locator(".nav-group", has_text="Narzędzia").count() == 1 and pg.locator("nav .nav-tool").count() >= 8)
            pg.click(".nav-item[data-view=mapa]")
            pg.wait_for_timeout(600)
            ok("Mapa: 14 equal doors into styles", pg.locator(".st-door").count() == 14, str(pg.locator(".st-door").count()))
            ok("Mapa: every tool, by what it is for", pg.locator(".mp-group").count() == 6 and pg.locator(".mp-tool").count() >= 18)
            ok("no competency ids on screen", not any(f" {x}{n} " in f" {pg.inner_text('#stage')} " for x in "OTRHKAISCM" for n in range(1, 8)))
            # --- 2.0: no news banner, no "nowe", no Co gdzie jest, no Fiszki; the status dot instead of the top bar ---------
            ok("no news banner, no 'nowe' marks", pg.locator(".st-news").count() == 0 and pg.locator(".nav-item.is-new").count() == 0)
            ok("no Co gdzie jest (the old page): Mapa is the new one", "Co gdzie jest" not in pg.inner_text("nav"))
            pg.screenshot(path=str(SCRATCH / "start.png"), full_page=True)
            pg.wait_for_timeout(500)
            lk = pg.locator("#link")
            ok("F4: a broken log format turns the dot red by itself", "bad" in (lk.get_attribute("class") or "") and "inny format" in lk.inner_text(), f"{lk.get_attribute('class')} '{lk.inner_text()}'")
            pg.click("#link")
            pg.wait_for_timeout(500)
            st = pg.inner_text(".status-box") if pg.locator(".status-box").count() else ""
            ok("F1: Stan names every source", all(x in st for x in ["Router (szyna)", "Format zapisu", "Zapis postępów", "60 z 60"]), st.replace("\n", " | ")[:300])
            ok("the status dot opens Stan Trenera", "Połączenie" in st and "Zapis twojej gry" in st and "Klawisze pilota" in st, st.replace("\n", " | ")[:200])
            pg.get_by_role("button", name="Zamknij").click()
            pg.wait_for_timeout(300)
            pg.click(".nav-item[data-view=cwicz]")
            pg.wait_for_timeout(300)
            ok("Ćwiczenia without Fiszki", pg.locator(".cw-tile[data-view=fiszki]").count() == 0 and pg.locator(".cw-tile").count() >= 7, str(pg.locator(".cw-tile").count()))
            pg.click(".nav-item[data-view=mapa]")
            pg.wait_for_timeout(400)
            pg.locator(".st-door", has_text="Manouche").click()
            pg.wait_for_timeout(600)
            ok("a door opens Granie with that style", pg.evaluate("document.body.dataset.view") == "granie" and pg.eval_on_selector(".jam-style", "e => e.value") == "manouche" and pg.eval_on_selector(".jam-pack", "e => e.value") == "manouche")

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
            ok("F2: two days of free play = only 'widziane', with what it stands on", "Widziane" in um and "2 dni · 2 tonacje" in um and "Stabilne" not in um, um.replace("\n", " | ")[:240])
            pg.locator(".um-proof", has_text="Zobacz nuty z 06.12").click()
            pg.wait_for_timeout(600)
            day_in = pg.eval_on_selector(".nuty-bar input[type=date]", "e => e.value") if pg.locator(".nuty-bar input[type=date]").count() else ""
            ok("F2: the link opens Zeszyt on that day", day_in == "2026-12-06", day_in)
            pg.click(".nav-item[data-view=home]")
            pg.wait_for_timeout(600)
            us = pg.inner_text(".panel.usage") if pg.locator(".panel.usage").count() else ""
            ok("F3: Dziennik shows where the time goes", "Gdzie spędzasz czas" in us and "20 min" in us and "Jam" in us, us.replace("\n", " | ")[:200])
            b.close()
    finally:
        server.terminate()
        bus.close()
    print("JS errors:", errors or "none")
    print("ALL OK" if all(results) and not errors else "FAILURES")


if __name__ == "__main__":
    main()
