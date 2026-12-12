"""1.30: every chord is one object. Click = hear it (trainer note-ons) and see it (marked keys); hover 0.5 s = its card.
Progresje → Biblioteka never ends on an empty page (Pop and Ballada in minor too); Jam and Progresje share the
families, the roles and the band settings.

Run: python3 tests/e2e_chords.py <out-dir>
"""
import json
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

SCRATCH = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/trener-chords")
results = []


def ok(name, cond, extra=""):
    results.append(bool(cond))
    print(f"{'OK ' if cond else 'BAD'} {name} {extra}", flush=True)


def main():
    if SCRATCH.exists():
        shutil.rmtree(SCRATCH)
    app_dir = SCRATCH / "CodexPedalModes" / "trener"
    shutil.copytree(TRENER, app_dir, ignore=shutil.ignore_patterns("tests", "node_modules", "trener-dane*.json", "klucz-telefonu.txt", "trener.log"))
    data = {"v": 1, "settings": {}, "cards": [], "days": {}, "songs": [],
            "modes": {"jam": {"custom": {"major": [{"k": "chord", "d": 2, "a": 0, "q": "m7", "bars": 1}, {"k": "chord", "d": 5, "a": 0, "q": "dom7", "bars": 1}, {"k": "chord", "d": 1, "a": 0, "q": "maj7", "bars": 2}], "minor": []}, "prog": {"major": "custom"}}}}
    (app_dir / "trener-dane.json").write_text(json.dumps(data), encoding="utf-8")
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

    def heard_after(t0):
        with user.lock:
            return [n for (t, n, v) in user.trainer if t >= t0]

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

            # --- Biblioteka: no empty page for any family in dur or moll ------------------------------------------
            pg.click(".nav-item[data-view=progresje]")
            pg.wait_for_timeout(500)
            pg.get_by_role("tab", name="Biblioteka").click()
            pg.wait_for_timeout(400)
            fams = [x.inner_text().split("\n")[0].strip() for x in pg.locator(".pr-fams .pick").all()]
            empties = []
            for mode in ["Dur", "Moll"]:
                pg.locator(".seg-ctl.small button").filter(has_text=re.compile(f"^{mode}$")).first.click()
                pg.wait_for_timeout(150)
                for i, f in enumerate(fams):
                    pg.locator(".pr-fams .pick").nth(i).click()
                    pg.wait_for_timeout(120)
                    n = pg.locator(".pr-grid .pr-card:not(.mine)").count()
                    if n == 0:
                        empties.append(f"{f}/{mode}")
            ok("every family has progressions in dur and in moll", not empties, str(empties))
            pg.locator(".pr-fams .pick", has_text="Pop").click()
            pg.wait_for_timeout(150)
            n_pop_minor = pg.locator(".pr-grid .pr-card:not(.mine)").count()
            ok("Pop in moll: at least 3", n_pop_minor >= 3, str(n_pop_minor))
            chip = pg.locator(".pr-fams .pick", has_text="Pop").inner_text()
            ok("chips show how many they hold", any(ch.isdigit() for ch in chip), chip.replace("\n", " "))
            pg.screenshot(path=str(shots / "c01-pop-moll.png"))
            # the empty state with a way out (level 1 + Jazz + moll)
            pg.locator(".pr-fams .pick", has_text="Jazz").click()
            pg.select_option("select:near(:text('Poziom do'))", "1")
            pg.wait_for_timeout(200)
            ok("an empty selection explains itself and offers a way out", pg.locator(".pr-empty button").count() >= 1, pg.inner_text(".pr-empty") if pg.locator(".pr-empty").count() else "none")
            pg.locator(".pr-empty button").first.click()
            pg.wait_for_timeout(200)
            ok("…and the way out shows progressions", pg.locator(".pr-grid .pr-card:not(.mine)").count() > 0)
            # Jam's editor progression is yours here too
            pg.locator(".pr-fams .pick").first.click()
            pg.locator(".seg-ctl.small button").filter(has_text=re.compile("^Dur$")).first.click()
            pg.select_option("select:near(:text('Poziom do'))", "8")
            pg.wait_for_timeout(200)
            ok("Twoje: the progression from Jam's editor", pg.locator(".pr-card.mine", has_text="z Jamu").count() == 1)

            # --- click a number: hear + see; hover: the card ------------------------------------------------------
            num = pg.locator(".pr-grid .pr-card:not(.mine) .num-chips b[data-chord]").first
            name = num.get_attribute("data-chord")
            t0 = time.time()
            num.click()
            pg.wait_for_timeout(700)
            ok("click a chord number: the trainer plays it", len(heard_after(t0)) >= 3, f"{name}: {heard_after(t0)}")
            ok("…and the keyboard shows it", pg.locator("#kb .marked").count() >= 3, str(pg.locator("#kb .marked").count()))
            pg.mouse.move(5, 5)
            pg.wait_for_timeout(100)
            num.hover()
            pg.wait_for_timeout(250)
            ok("no card before half a second", pg.locator(".chord-pop").count() == 0)
            pg.wait_for_timeout(450)
            pop = pg.inner_text(".chord-pop") if pg.locator(".chord-pop").count() else ""
            ok("hover: the card with name, number and notes", name in pop and pg.locator(".chord-pop .fc-tones i").count() >= 3 and pg.locator(".chord-pop .fn-tag").count() == 1, pop.replace("\n", " "))
            pg.screenshot(path=str(shots / "c02-hover.png"))
            pg.mouse.move(5, 5)
            pg.wait_for_timeout(150)
            ok("the card goes away with the mouse", pg.locator(".chord-pop").count() == 0)

            # --- Warsztat: the band is Jam's band ----------------------------------------------------------------
            pg.locator(".pr-card:not(.mine) button", has_text="Otwórz").first.click()
            pg.wait_for_timeout(500)
            roles = [o.inner_text() for o in pg.locator("select.pr-role option").all()]
            ok("roles: the same names as in Jam", roles == ["Ty: solo", "Ty: akordy", "Ty: bas i akordy", "Posłuchaj"], str(roles))
            more = pg.locator("details.pr-band-more")
            ok("band settings shared with Jam", more.count() == 1 and "Jamie" in more.inner_text())
            more.locator("summary").click()
            more.locator("button", has_text="1. Prosto").click()
            pg.wait_for_timeout(2500)
            drummer = pg.evaluate("fetch('/api/data').then(r => r.json()).then(d => (d.modes.jam || {}).drummer)")
            ok("perkusista set in Progresje = Jam's perkusista", drummer == 1, str(drummer))
            chip = pg.locator(".pr-strip.live .pr-chip").first
            t0 = time.time()
            chip.click()
            pg.wait_for_timeout(600)
            ok("Warsztat strip: click plays and shows", len(heard_after(t0)) >= 3 and pg.locator("#kb .marked").count() >= 3)

            # --- Jam: the same families, the same chords behave the same --------------------------------------------
            pg.click(".nav-item[data-view=jam]")
            pg.wait_for_timeout(800)
            groups = [g.get_attribute("label") for g in pg.locator("select.jam-prog optgroup").all()]
            ok("Jam's list: the families of Biblioteka", "Pop" in groups and "Jazz" in groups and "Z Koła" not in groups, str(groups))
            cs = pg.locator(".jb-strip .cs[data-chord]").first
            ok("Jam board: chords are chords", cs.count() == 1, pg.inner_text(".jb-strip") if pg.locator(".jb-strip").count() else "")
            t0 = time.time()
            cs.click()
            pg.wait_for_timeout(600)
            ok("Jam board: click plays and shows", len(heard_after(t0)) >= 3 and pg.locator("#kb .marked").count() >= 3)
            nxt = pg.locator(".jb-next b[data-chord]")
            ok("Jam: 'dalej' is a chord too", nxt.count() == 1)

            # --- Koło: the family cards get the same card on hover ---------------------------------------------------
            pg.click(".nav-item[data-view=kolo]")
            pg.wait_for_timeout(700)
            pg.get_by_role("tab", name="Akordy").click()
            pg.wait_for_timeout(300)
            card = pg.locator(".fam-card").nth(4)
            card.scroll_into_view_if_needed()      # scrolling hides the card (chordui), so scroll first, then hover like a person
            pg.wait_for_timeout(250)
            card.hover()
            pg.wait_for_timeout(750)
            ok("Koło: hover a family card shows its card", pg.locator(".chord-pop").count() == 1)
            pg.mouse.move(5, 5)
            ok("JS errors: none", not errors, str(errors[:3]))
            print("JS errors:", "none" if not errors else errors[:5])
            b.close()
    finally:
        server.terminate()
        server.wait(5)
        bus.close()
    print(f"SUMMARY {sum(results)}/{len(results)} OK")


if __name__ == "__main__":
    main()
