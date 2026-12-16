"""Odsłuch zespołu (2.7): Mapa → Słuch opens it; version 1 and 2 play the band on channels 2, 3 and 10 and differ in
the one changed thing; the answer reveals which was changed and is saved in modes.odsluch.answers.

Run: python3 tests/e2e_odsluch.py <out-dir>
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
from e2e import FakeUser, UdpBus, open_jam_settings, BASE, copy_app, start_server  # noqa: E402
from e2e_phone import fonts  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

SCRATCH = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/trener-odsluch")
results = []


def ok(name, cond, extra=""):
    results.append(bool(cond))
    print(f"{'OK ' if cond else 'BAD'} {name} {extra}", flush=True)


def main():
    if SCRATCH.exists():
        shutil.rmtree(SCRATCH)
    app_dir = SCRATCH / "CodexPedalModes" / "trener"
    copy_app(app_dir)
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

    def listen(pg, label, secs=2.5):
        played.clear()
        pg.get_by_role("button", name="▶ " + label).click()
        pg.wait_for_timeout(int(secs * 1000))
        got = list(played)
        pg.get_by_role("button", name="■ " + label).click()
        pg.wait_for_timeout(400)
        return got

    try:
        with sync_playwright() as p:
            b = p.chromium.launch()
            pg = b.new_page(viewport={"width": 1440, "height": 900})
            pg.route("https://fonts.googleapis.com/**", fonts)
            pg.route("https://fonts.gstatic.com/**", fonts)
            pg.on("pageerror", lambda e: errors.append(str(e)))
            pg.on("console", lambda m: m.type == "error" and errors.append(m.text))
            pg.goto(BASE + "/?start=1")
            pg.wait_for_timeout(1500)

            pg.click(".nav-item[data-view=mapa]")
            pg.wait_for_timeout(400)
            pg.click(".mp-tool[data-view=odsluch]")
            pg.wait_for_timeout(500)
            ok("Mapa → Słuch opens Odsłuch zespołu", pg.locator(".odsluch").count() == 1 and pg.locator(".od-dot").count() == 8)
            ok("which version is changed is hidden before the answer", pg.locator(".od-reveal").count() == 0)
            pg.screenshot(path=str(shots / "odsluch-start.png"), full_page=True)

            v1 = listen(pg, "Wersja 1")
            v2 = listen(pg, "Wersja 2")
            chans = {x[1] for x in v1}
            ok("the band plays: drums ch10, bass ch2, keys ch3", {0x99, 0x91, 0x92} <= chans and 0x90 not in chans, str(sorted(hex(c) for c in chans)))
            drums = lambda v: [x[3] for x in v if x[1] == 0x99]
            rest = lambda v: [(x[1], x[2], x[3]) for x in v if x[1] != 0x99]
            n = min(len(drums(v1)), len(drums(v2)))
            ok("pair 1 (accents): the drums differ in velocity", n > 4 and drums(v1)[:n] != drums(v2)[:n], f"{drums(v1)[:6]} / {drums(v2)[:6]}")
            m = min(len(rest(v1)), len(rest(v2)))
            ok("pair 1: bass and keys the same in both", m > 2 and rest(v1)[:m] == rest(v2)[:m])

            pg.get_by_role("button", name="Lepiej 1").click()
            pg.wait_for_timeout(300)
            ok("the answer reveals the change", pg.locator(".od-reveal").count() == 1 and "Akcenty perkusji" in pg.locator(".od-reveal").inner_text())
            pg.fill(".od-note", "hi-hat za glosny")
            pg.locator(".od-sound input").check()
            pg.screenshot(path=str(shots / "odsluch-odpowiedz.png"), full_page=True)
            pg.get_by_role("button", name="Następna →").click()
            pg.wait_for_timeout(300)
            ok("next pair", pg.locator(".od-dot.on").inner_text() == "2" and pg.locator(".od-dot.done").count() == 1)
            pg.wait_for_timeout(1800)
            data = json.loads(urllib.request.urlopen(BASE + "/api/data").read())
            a = ((data.get("modes") or {}).get("odsluch") or {}).get("answers", {}).get("akcenty", {})
            ok("the answer is saved", a.get("pick") == "1" and a.get("verdict") in ("zmiana lepsza", "obecny lepszy") and a.get("sound") is True and a.get("note") == "hi-hat za glosny", str(a))

            # 2.14: a new style to hear before a song uses it (cha-cha-chá for Sway)
            card = pg.locator(".od-style[data-style=chacha]")
            ok("a new style card: Cha-cha-chá for Sway", card.count() == 1 and "Cha-cha-chá" in card.inner_text() and "Sway" in card.inner_text())
            played.clear()
            card.get_by_role("button", name="▶ Posłuchaj").click()
            pg.wait_for_timeout(3000)
            bells = [x for x in played if x[1] == 0x99 and x[2] == 53]
            ok("the style plays: the bell on the beat, bass and keys", len(bells) >= 4 and {0x91, 0x92} <= {x[1] for x in played}, str(len(bells)))
            card.get_by_role("button", name="■ Posłuchaj").click()
            card.get_by_role("button", name="Brzmi", exact=True).click()
            pg.wait_for_timeout(1800)
            data = json.loads(urllib.request.urlopen(BASE + "/api/data").read())
            sv = ((data.get("modes") or {}).get("odsluch") or {}).get("styles", {}).get("chacha", {})
            ok("the style verdict is saved", sv.get("verdict") == "brzmi", str(sv))

            pg.reload()
            pg.wait_for_timeout(1500)
            pg.click(".nav-item[data-view=mapa]")
            pg.wait_for_timeout(300)
            pg.click(".mp-tool[data-view=odsluch]")
            pg.wait_for_timeout(400)
            ok("after reload: opens at the first unanswered pair", pg.locator(".od-dot.on").inner_text() == "2")

            # 2.8: the band as chosen here is on by default; Jam → Więcej ustawień can turn it off (shared band setting)
            pg.click(".nav-item[data-view=jam]")
            pg.wait_for_timeout(600)
            open_jam_settings(pg)
            box = pg.locator("input.jam-polish")
            ok("Jam: Brzmienie z Odsłuchu on by default", box.count() == 1 and box.is_checked())
            box.uncheck()
            pg.wait_for_timeout(1800)
            data = json.loads(urllib.request.urlopen(BASE + "/api/data").read())
            ok("turned off is saved in the shared band settings", (data.get("modes") or {}).get("jam", {}).get("polish") is False)
            b.close()
    finally:
        server.terminate()
        bus.close()
    print("JS errors:", errors or "none")
    print("ALL OK" if all(results) and not errors else "FAILURES")


if __name__ == "__main__":
    main()
