"""Wszystkie zestawy e2e Trenera naraz (12.12.2026).

    python tests/run_e2e.py              wszystkie 31 zestawów, 7 naraz
    python tests/run_e2e.py --smoke      szybki zestaw dymny (poniżej minuty), na drobne poprawki
    python tests/run_e2e.py jam2 click   tylko te zestawy
    python tests/run_e2e.py -j 4         4 naraz (domyślnie 7)

Każdy zestaw dostaje własne porty (TRENER_PORT, UDP_BUS_PORT; nigdy 47810 / 47800, więc działający
Trener i router zostają nietknięte) i własny folder tymczasowy z kopią aplikacji z `git ls-files`
(bez danych i klucza). Zestawy, które ostatnio trwały najdłużej, startują pierwsze (czasy w
`<folder>/czasy.json`). Na końcu tabela: wynik i czas każdego zestawu. Foldery zestawów, które
przeszły, są usuwane; po błędzie zostają (log `wynik.txt`, zrzuty ekranu). Zrzuty ekranu każdego zestawu
(też tego, który przeszedł) są kopiowane do `E:\\Zrzutyztrenera\\testy\\<zestaw>\\RRRRMMDD-<nazwa>` (zasada 0 w CLAUDE.md; ten sam
dzień: nowszy przebieg nadpisuje); `--shots <folder>` zmienia miejsce, `--no-shots` wyłącza kopiowanie.
"""
import argparse
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
SUITES = ["e2e", "odsluch", "phone", "scales", "loop", "loop_docelowe", "prio1", "redteam", "freeplay", "piosenki",
          "jam2", "prio2", "palce", "click", "settings_sync", "editor", "drummer", "songband", "pedal", "drill",
          "improv", "nuty", "progresje", "teoria", "start", "chords", "sessions", "stop", "songpack", "nauka", "nauka2"]
# szybki zestaw dymny: serwer, zapis danych, kilka trybów, Stop; razem poniżej minuty
SMOKE = ["scales", "settings_sync", "stop", "start", "pedal", "chords", "piosenki"]
# przyspieszony czas (tylko w testach): zestaw -> ile razy szybciej gra zegar jego serwera, przeglądarki
# i fałszywego routera (TRENER_TIME_SCALE, opis w e2e.py). Tylko najwolniejsze zestawy, które przy tym
# przechodzą pewnie; --real uruchamia wszystko w prawdziwym czasie.
FAST = {"e2e": 3, "loop": 3, "loop_docelowe": 3, "redteam": 3, "stop": 3, "improv": 3, "progresje": 3,
        "sessions": 3, "phone": 3, "drummer": 3, "songband": 3, "click": 3,
        # x2: fałszywy pianista gra „w tempie” i Trener ocenia czas, albo Trener sam przechodzi dalej, zanim
        # test odczyta ekran; przy x3 i 7 zestawach na 4 rdzeniach to bywało niestabilne
        "drill": 2, "teoria": 2, "editor": 2, "prio1": 2, "prio2": 2, "palce": 2, "jam2": 2,
        "nuty": 2, "nauka": 2, "nauka2": 2}
# freeplay zostaje w prawdziwym czasie: rozpoznaje „równo / w tempie” z odstępów między nutami, a przy x2
# pod pełnym obciążeniem co przebieg mylił się w innym miejscu
PORT0 = 48110          # pierwsze porty zestawów: 48110/48111, 48112/48113, ... (daleko od 47800 / 47810 / 47900 / 47910)
TIMEOUT = 600
SHOTS = Path(r"E:\Zrzutyztrenera\testy")   # zasada 0: zrzuty z testów na PC tutaj
SHOT_EXT = (".png", ".jpg", ".jpeg")


def script(name):
    return HERE / ("e2e.py" if name == "e2e" else f"e2e_{name}.py")


def port_free(port):
    for kind in (socket.SOCK_STREAM, socket.SOCK_DGRAM):
        s = socket.socket(socket.AF_INET, kind)
        try:
            s.bind(("127.0.0.1", port))
        except OSError:
            return False
        finally:
            s.close()
    return True


_ports_lock = threading.Lock()
_ports_used = set()


def take_ports():
    """Two free ports (web page, bus) that no other running suite has."""
    with _ports_lock:
        p = PORT0
        while True:
            if p not in _ports_used and p + 1 not in _ports_used and port_free(p) and port_free(p + 1):
                _ports_used.update((p, p + 1))
                return p, p + 1
            p += 2


def give_ports(ports):
    with _ports_lock:
        _ports_used.difference_update(ports)


def verdict(rc, out):
    """OK / SKIP / BŁĄD and why, from the exit code and what the suite printed."""
    lines = out.splitlines()
    why = []
    if rc != 0:
        why.append(f"kod wyjścia {rc}")
    # a test that crashes exits with a code != 0; tracebacks printed by the test's server (a browser closed
    # a connection) are noise, not a failure
    bad = [ln for ln in lines if ln.startswith(("BAD", "FAILED", "FAILURES"))]
    if bad:
        why.append(bad[0][:90])
    for a, b in re.findall(r"SUMMARY (\d+)/(\d+) OK", out):
        if a != b:
            why.append(f"SUMMARY {a}/{b}")
    js = [ln for ln in lines if ln.startswith("JS errors:")]
    if not js and not any(ln.startswith("SKIP") for ln in lines):
        why.append("brak linii „JS errors”")
    elif js and js[-1].strip() != "JS errors: none":
        why.append(js[-1][:90])
    if why:
        return "BŁĄD", "; ".join(why)
    if any(ln.startswith("SKIP") for ln in lines):
        return "SKIP", next(ln for ln in lines if ln.startswith("SKIP"))[:90]
    return "OK", ""


def copy_shots(name, folder, dest):
    """Copy the suite's screenshots to dest/<name>/RRRRMMDD-<file> (the same day: a newer run replaces the older
    file). Number copied."""
    if dest is None or not dest.anchor or not Path(dest.anchor).exists():
        return 0
    n, day = 0, time.strftime("%Y%m%d")
    for f in sorted(folder.rglob("*")):
        # the app copy has its own pictures (web/favicon.png …): those are not screenshots
        if f.is_file() and f.suffix.lower() in SHOT_EXT and "web" not in f.relative_to(folder).parts:
            try:
                (dest / name).mkdir(parents=True, exist_ok=True)
                shutil.copy2(f, dest / name / f"{day}-{f.name}")
                n += 1
            except OSError:
                pass
    return n


def run_suite(name, root, results, quiet, real=False, shots=None):
    folder = Path(tempfile.mkdtemp(prefix=f"{name}-", dir=root))
    ports = take_ports()
    env = dict(os.environ, TRENER_PORT=str(ports[0]), UDP_BUS_PORT=str(ports[1]), PYTHONUTF8="1", PYTHONUNBUFFERED="1")
    env.pop("TRENER_TIME_ZERO", None)
    env.pop("TRENER_TIME_SCALE", None)
    if not real and FAST.get(name, 1) != 1:
        env["TRENER_TIME_SCALE"] = str(FAST[name])
    t0 = time.time()
    log = folder / "wynik.txt"
    try:
        with open(log, "w", encoding="utf-8") as f:
            try:
                rc = subprocess.run([sys.executable, str(script(name)), str(folder / "test")], cwd=str(HERE.parent),
                                    env=env, stdout=f, stderr=subprocess.STDOUT, timeout=TIMEOUT,
                                    creationflags=getattr(subprocess, "ABOVE_NORMAL_PRIORITY_CLASS", 0)).returncode
            except subprocess.TimeoutExpired:
                rc = "timeout"
        out = log.read_text(encoding="utf-8", errors="replace")
        status, why = verdict(0 if rc == "timeout" else rc, out)
        if rc == "timeout":
            status, why = "BŁĄD", f"przekroczony czas {TIMEOUT} s"
    finally:
        give_ports(ports)
    secs = time.time() - t0
    fast = "" if real or FAST.get(name, 1) == 1 else f"x{FAST[name]:g}"
    nshots = copy_shots(name, folder, shots)
    results[name] = {"status": status, "why": why, "secs": secs, "folder": str(folder), "out": out, "fast": fast,
                     "shots": nshots}
    if not quiet:
        print(f"  {status:4} {name:14} {secs:6.1f} s {fast:4} {why}", flush=True)
    if status != "BŁĄD":
        shutil.rmtree(folder, ignore_errors=True)
    return results[name]


def main(argv=None):
    for stream in (sys.stdout, sys.stderr):      # konsola Windows (cp1252) nie wypisze polskich liter
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError):
            pass
    ap = argparse.ArgumentParser(description="Zestawy e2e Trenera równolegle")
    ap.add_argument("suites", nargs="*", help="nazwy zestawów (domyślnie wszystkie 31)")
    ap.add_argument("-j", "--jobs", type=int, default=7, help="ile zestawów naraz (domyślnie 7)")
    ap.add_argument("--smoke", action="store_true", help="szybki zestaw dymny: " + ", ".join(SMOKE))
    ap.add_argument("--out", default=str(Path(tempfile.gettempdir()) / "trener-e2e"), help="folder na kopie i logi")
    ap.add_argument("--real", action="store_true", help="bez przyspieszonego czasu (wszystko w prawdziwym czasie)")
    ap.add_argument("--fast", type=float, default=0, help="każdy wybrany zestaw z tym przyspieszeniem (do prób)")
    ap.add_argument("--no-retry", action="store_true", help="bez powtórki zestawów, które padły")
    ap.add_argument("--shots", default=str(SHOTS), help=f"gdzie kopiować zrzuty ekranu (domyślnie {SHOTS})")
    ap.add_argument("--no-shots", action="store_true", help="bez kopiowania zrzutów ekranu")
    ap.add_argument("-q", "--quiet", action="store_true", help="tylko tabela na końcu")
    a = ap.parse_args(argv)
    names = a.suites or (SMOKE if a.smoke else SUITES)
    unknown = [n for n in names if n not in SUITES]
    if unknown:
        ap.error("nie ma zestawów: " + ", ".join(unknown) + " (są: " + ", ".join(SUITES) + ")")
    if a.fast:
        FAST.update({n: a.fast for n in names})
    root = Path(a.out)
    root.mkdir(parents=True, exist_ok=True)
    for old in root.iterdir():          # folders left by the previous run (failed suites)
        if old.is_dir() and old.name.split("-")[0] in SUITES:
            shutil.rmtree(old, ignore_errors=True)
    times_file = root / "czasy.json"
    try:
        times = json.loads(times_file.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        times = {}
    shots = None if a.no_shots else Path(a.shots)
    order = sorted(names, key=lambda n: -times.get(n, 60))   # najdłuższe pierwsze
    print(f"Trener e2e: {len(order)} zestawów, {a.jobs} naraz, folder {root}", flush=True)
    results = {}
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=max(1, a.jobs)) as ex:
        jobs = {n: ex.submit(run_suite, n, root, results, a.quiet, a.real, shots) for n in order}
    for n, job in jobs.items():
        if job.exception() is not None:
            results[n] = {"status": "BŁĄD", "why": f"uruchamiacz: {job.exception()!r}", "secs": 0, "folder": "", "out": ""}
    # one retry of what failed, all together (few, so the PC is quiet): a suite that passes now is
    # flaky (NIESTABILNY), not OK; one that fails twice is a real failure
    again = [n for n in order if results.get(n, {}).get("status") == "BŁĄD"]
    first = {n: dict(results[n]) for n in again}
    if again and not a.no_retry:
        print(f"Powtórka: {', '.join(again)}", flush=True)
        with ThreadPoolExecutor(max_workers=max(1, a.jobs)) as ex:
            jobs = {n: ex.submit(run_suite, n, root, results, a.quiet, a.real, shots) for n in again}
        for n, job in jobs.items():
            if job.exception() is not None:
                results[n] = {"status": "BŁĄD", "why": f"uruchamiacz: {job.exception()!r}", "secs": 0, "folder": "", "out": ""}
            elif results[n]["status"] in ("OK", "SKIP"):
                results[n].update(status="NIEST", why="za pierwszym razem: " + first[n]["why"])
    wall = time.time() - t0
    for n, r in results.items():
        if r["status"] != "BŁĄD":
            times[n] = round(r["secs"], 1)
    try:
        times_file.write_text(json.dumps(times, indent=1, sort_keys=True), encoding="utf-8")
    except OSError:
        pass

    print("\nZestaw          Wynik   Czas  Zegar")
    for n in names:
        r = results.get(n, {"status": "BŁĄD", "why": "nie uruchomiony", "secs": 0})
        print(f"{n:15} {r['status']:5} {r['secs']:6.1f} s  {r.get('fast', ''):5} {r['why']}")
    failed = [n for n in names if results.get(n, {}).get("status") not in ("OK", "SKIP", "NIEST")]
    flaky = [n for n in names if results.get(n, {}).get("status") == "NIEST"]
    for n in failed:
        r = results.get(n)
        if r and r.get("out"):
            print(f"\n--- {n}: ostatnie linie ({r['folder']}) ---")
            print("\n".join(r["out"].splitlines()[-25:]))
    ok = len(names) - len(failed)
    print(f"\n{ok}/{len(names)} OK, razem {wall:.0f} s ({wall / 60:.1f} min)")
    if flaky:
        print("NIESTABILNE (przeszły dopiero za drugim razem; jeśli to samo wraca, sprawdź): " + ", ".join(flaky))
    copied = sum(r.get("shots", 0) for r in results.values())
    if copied:
        print(f"Zrzuty ekranu: {copied} w {shots}")
    if not failed:
        print("ALL OK")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
