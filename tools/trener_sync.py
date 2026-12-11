"""Mirrors GitHub `main` into the Trener folder on the PC, by itself (2.9.7, Miki 11.12.2026).

Windows runs this every 5 minutes (Task Scheduler, installed once with
"tools/Synchronizacja - zainstaluj.bat"). Each run:

1. asks GitHub for the commit of `main` (`git ls-remote`, cheap); same as here: done, silently;
2. fetches it and moves the folder forward only when that is safe:
   - nothing changed on disk: fast-forward (`git merge --ff-only`);
   - files on disk differ, but each is already exactly as in `main` (a deployment that copied
     them and checked md5): only the history moves (`git reset --mixed`), no file is touched;
   - anything else (your own edits, local commits, a diverged history): it changes NOTHING
     and writes why in the log;
3. when the server's code changed (`*.py` in the folder), asks the supervisor for a restart
   (`../restart-trener`), but only when nobody is playing: if the router's note log was
   written in the last `QUIET_S` seconds, the restart waits for a later run
   (`../trener-sync-restart-pending`);
4. when `tools/spartito_engine.py` changed and the engine source is there, rebuilds the engine.

It never deletes or overwrites a file you changed, never rewrites history, never pushes. The log is
`../trener-sync.log` (next to the trener folder, outside git), kept under `LOG_MAX` bytes.
This file updates itself: the next run uses the version it has just pulled.

Usage: python tools/trener_sync.py [--force-check] | --install | --uninstall
"""
from __future__ import annotations

import datetime
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent           # .../CodexPedalModes/trener
HOME = ROOT.parent                                      # .../CodexPedalModes
BRANCH = "main"
LOG_MAX = 200_000
QUIET_S = 180                                           # no restart while notes were written this recently
LOCK_STALE_S = 600
SERVER_FILES = lambda p: p.endswith(".py") and "/" not in p   # trener_serwer.py, sessions.py, notes_report.py…

NO_WINDOW = 0x08000000 if os.name == "nt" else 0       # CREATE_NO_WINDOW: no black window every 5 minutes


def git_exe() -> str:
    found = shutil.which("git")
    if found:
        return found
    for p in (r"C:\Program Files\Git\cmd\git.exe", r"C:\Program Files (x86)\Git\cmd\git.exe",
              os.path.expandvars(r"%LOCALAPPDATA%\Programs\Git\cmd\git.exe")):
        if Path(p).is_file():
            return p
    # GitHub Desktop brings its own git
    desk = Path(os.path.expandvars(r"%LOCALAPPDATA%\GitHubDesktop"))
    for p in sorted(desk.glob("app-*/resources/app/git/cmd/git.exe"), reverse=True) if desk.is_dir() else []:
        return str(p)
    return "git"


class Git:
    def __init__(self, root: Path, exe: str | None = None):
        self.root, self.exe = root, exe or git_exe()

    def run(self, *args: str, check: bool = True, raw: bool = False) -> str:
        r = subprocess.run([self.exe, *args], cwd=self.root, capture_output=True, text=True,
                           encoding="utf-8", errors="replace", timeout=120, creationflags=NO_WINDOW)
        if check and r.returncode != 0:
            raise RuntimeError(f"git {' '.join(args)}: {(r.stderr or r.stdout).strip()[:300]}")
        return r.stdout if raw else r.stdout.strip()   # raw: porcelain lines start with a meaningful space

    def ok(self, *args: str) -> bool:
        return subprocess.run([self.exe, *args], cwd=self.root, capture_output=True,
                              timeout=120, creationflags=NO_WINDOW).returncode == 0


def log(msg: str, path: Path | None = None) -> None:
    path = path or HOME / "trener-sync.log"
    line = f"{datetime.datetime.now():%Y-%m-%d %H:%M:%S} {msg}\n"
    try:
        if path.exists() and path.stat().st_size > LOG_MAX:
            old = path.read_text(encoding="utf-8", errors="replace")
            path.write_text(old[len(old) // 2:], encoding="utf-8")
        with path.open("a", encoding="utf-8") as f:
            f.write(line)
    except OSError:
        pass
    print(line, end="")


def dirty_paths(g: Git) -> list[str]:
    """Tracked files changed on disk, and untracked files (ignored ones never count)."""
    out = g.run("status", "--porcelain", "-z", "--untracked-files=all", raw=True)
    paths, parts = [], out.split("\0")
    i = 0
    while i < len(parts):
        e = parts[i]
        if len(e) > 3:
            paths.append(e[3:])
            if e[0] in "RC":          # rename: the old name follows
                i += 1
        i += 1
    return paths


def matches(g: Git, target: str, paths: list[str]) -> bool:
    """Is every path on disk exactly as in `target` (absent there = must be absent here)?"""
    for p in paths:
        f = g.root / p
        want = g.run("rev-parse", "--verify", "--quiet", f"{target}:{p}", check=False)
        if not want:
            if f.exists():
                return False
            continue
        if not f.is_file() or g.run("hash-object", "--", p) != want:
            return False
    return True


def playing_recently(home: Path = HOME, quiet_s: float = QUIET_S, now: float | None = None) -> bool:
    """The router writes every note to ../notes/notes-*.csv: a fresh write = someone is playing."""
    now = time.time() if now is None else now
    notes = home / "notes"
    if not notes.is_dir():
        return False
    newest = max((f.stat().st_mtime for f in notes.glob("notes*.csv")), default=0)
    return now - newest < quiet_s


def request_restart(home: Path = HOME, now: float | None = None) -> str:
    """Restart the Trener server through the supervisor, but not in the middle of playing."""
    pending = home / "trener-sync-restart-pending"
    if playing_recently(home, now=now):
        pending.touch()
        return "restart waits: you are playing"
    (home / "restart-trener").touch()
    if pending.exists():
        pending.unlink()
    return "restart-trener requested"


def sync(root: Path = ROOT, home: Path = HOME, git: Git | None = None, force_check: bool = False,
         now: float | None = None) -> str:
    """One run. Returns what happened in one line (also the log line)."""
    g = git or Git(root)
    if (home / "trener-sync-restart-pending").exists():
        r = request_restart(home, now=now)
        if r != "restart waits: you are playing":
            return f"pending server restart: {r}"
    here = g.run("rev-parse", "HEAD")
    remote = g.run("ls-remote", "origin", f"refs/heads/{BRANCH}").split("\t")[0]
    if not remote:
        return f"no {BRANCH} on origin"
    if remote == here and not force_check:
        return ""                                     # the usual case: nothing to do, nothing logged
    g.run("fetch", "--quiet", "origin", BRANCH)
    target = g.run("rev-parse", f"origin/{BRANCH}")
    if target == here:
        return ""
    if g.run("rev-parse", "--abbrev-ref", "HEAD") != BRANCH:
        return f"REFUSED: the folder is on another branch than {BRANCH}; nothing changed"
    if not g.ok("merge-base", "--is-ancestor", here, target):
        ahead = g.run("rev-list", "--count", f"{target}..{here}")
        return f"REFUSED: {ahead} local commit(s) not on GitHub (diverged); nothing changed"
    dirty = dirty_paths(g)
    changed = g.run("diff", "--name-only", here, target).splitlines()
    if not dirty:
        g.run("merge", "--ff-only", "--quiet", target)
        how = "fast-forward"
    elif matches(g, target, dirty):
        # every changed file on disk is already as on GitHub (copied by a deployment): move the history,
        # then bring the files nobody touched up to date (they were unchanged, so nothing of yours is lost)
        g.run("reset", "--quiet", "--mixed", target)
        rest = [p for p in changed if p not in dirty]
        keep = [p for p in rest if g.run("rev-parse", "--verify", "--quiet", f"{target}:{p}", check=False)]
        for i in range(0, len(keep), 100):
            g.run("checkout", "--", *keep[i:i + 100])
        for p in rest:
            f = root / p
            if p not in keep and f.is_file() and g.run("hash-object", "--", p) == g.run("rev-parse", f"{here}:{p}", check=False):
                f.unlink()                                 # removed on GitHub and unchanged here, as a merge would
        how = "already deployed files kept" + (f", {len(rest)} updated" if rest else "")
    else:
        own = [p for p in dirty if not matches(g, target, [p])]
        return f"REFUSED: files changed on this PC and not as on GitHub: {', '.join(own[:8])}; nothing changed"
    left = dirty_paths(g)
    msg = f"{here[:7]} -> {target[:7]} ({how}), {len(changed)} file(s)" + (f"; still not clean: {', '.join(left[:5])}" if left else "")
    if any(SERVER_FILES(p) for p in changed):
        msg += "; " + request_restart(home, now=now)
    if "tools/spartito_engine.py" in changed and (root / "spartito-src" / "spartito.js").is_file():
        r = subprocess.run([sys.executable, str(root / "tools" / "spartito_engine.py")], cwd=root,
                           capture_output=True, text=True, timeout=300, creationflags=NO_WINDOW)
        msg += "; spartito engine " + ("rebuilt" if r.returncode == 0 else "build FAILED")
    if any(p.startswith("web/") for p in changed):
        msg += "; refresh the browsers (Ctrl+F5)"
    return msg


def locked(home: Path = HOME) -> bool:
    """One run at a time; a lock older than LOCK_STALE_S is from a run that died."""
    lock = home / "trener-sync.lock"
    try:
        fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
        os.write(fd, str(os.getpid()).encode())
        os.close(fd)
        return False
    except FileExistsError:
        if time.time() - lock.stat().st_mtime > LOCK_STALE_S:
            lock.unlink()
            return locked(home)
        return True


TASK = "Trener - synchronizacja z GitHubem"


def windowless_python(exe: str = sys.executable) -> str:
    """pythonw.exe next to python.exe runs without a console window (Task Scheduler every 5 minutes)."""
    w = Path(exe).with_name("pythonw.exe")
    return str(w) if w.is_file() else exe


def task_command(script: Path = Path(__file__).resolve(), exe: str = sys.executable) -> str:
    return f'"{windowless_python(exe)}" "{script}"'


def install() -> int:
    if os.name != "nt":
        print("--install is for Windows (Task Scheduler)")
        return 1
    r = subprocess.run(["schtasks", "/create", "/tn", TASK, "/tr", task_command(), "/sc", "minute", "/mo", "5", "/f"],
                       capture_output=True, text=True)
    print((r.stdout or r.stderr).strip())
    if r.returncode != 0:
        return 1
    log(f"installed: Task Scheduler runs {task_command()} every 5 minutes")
    print(sync(force_check=True) or "Folder jest taki jak GitHub (main).")
    return 0


def uninstall() -> int:
    r = subprocess.run(["schtasks", "/delete", "/tn", TASK, "/f"], capture_output=True, text=True)
    print((r.stdout or r.stderr).strip())
    if r.returncode == 0:
        log("uninstalled: no more automatic sync")
    return r.returncode


def main(argv: list[str]) -> int:
    if "--install" in argv:
        return install()
    if "--uninstall" in argv:
        return uninstall()
    if locked():
        return 0
    try:
        msg = sync(force_check="--force-check" in argv)
        if msg:
            log(msg)
        return 0
    except Exception as e:  # noqa: BLE001 - one bad run must not stop the next ones
        log(f"ERROR: {e}")
        return 1
    finally:
        try:
            (HOME / "trener-sync.lock").unlink()
        except OSError:
            pass


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
