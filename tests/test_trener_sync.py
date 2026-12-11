"""tools/trener_sync.py on real git repos: a bare 'GitHub', the 'PC' folder and a 'cloud' clone that pushes."""
import importlib.util
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("trener_sync", HERE.parent / "tools" / "trener_sync.py")
ts = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ts)


def sh(cwd, *args):
    r = subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True)
    assert r.returncode == 0, (args, r.stderr)
    return r.stdout.strip()


def world():
    base = Path(tempfile.mkdtemp())
    origin, home, cloud = base / "origin.git", base / "CodexPedalModes", base / "cloud"
    sh(base, "init", "-q", "--bare", "-b", "main", str(origin))
    sh(base, "clone", "-q", str(origin), str(cloud))
    for k, v in (("user.name", "t"), ("user.email", "t@t")):
        sh(cloud, "config", k, v)
    sh(cloud, "checkout", "-q", "-b", "main")
    (cloud / "trener_serwer.py").write_text("v1\n")
    (cloud / "web").mkdir()
    (cloud / "web" / "app.js").write_text("a1\n")
    (cloud / "old.txt").write_text("old\n")
    (cloud / ".gitignore").write_text("*.log\n")
    sh(cloud, "add", "-A"); sh(cloud, "commit", "-qm", "1"); sh(cloud, "push", "-q", "origin", "main")
    home.mkdir()
    pc = home / "trener"
    sh(base, "clone", "-q", str(origin), str(pc))
    for k, v in (("user.name", "pc"), ("user.email", "pc@pc")):
        sh(pc, "config", k, v)
    return cloud, pc, home


def push(cloud, files, msg="next", remove=()):
    for p, txt in files.items():
        (cloud / p).parent.mkdir(parents=True, exist_ok=True)
        (cloud / p).write_text(txt)
    for p in remove:
        sh(cloud, "rm", "-q", p)
    sh(cloud, "add", "-A"); sh(cloud, "commit", "-qm", msg); sh(cloud, "push", "-q", "origin", "main")
    return sh(cloud, "rev-parse", "HEAD")


def run(pc, home, **kw):
    return ts.sync(root=pc, home=home, now=kw.pop("now", None), **kw)


def clean(pc):
    return sh(pc, "status", "--porcelain") == ""


checks = []
def check(name, cond):
    checks.append((name, bool(cond)))
    print(("OK  " if cond else "FAIL"), name)


# 1. nothing new: silent
cloud, pc, home = world()
check("up to date: no log line", run(pc, home) == "")

# 2. clean folder: fast-forward, web change says refresh, no restart
new = push(cloud, {"web/app.js": "a2\n"})
m = run(pc, home)
check("clean: fast-forward", "fast-forward" in m and sh(pc, "rev-parse", "HEAD") == new and clean(pc))
check("web change: refresh hint, no restart", "Ctrl+F5" in m and not (home / "restart-trener").exists())

# 3. server change while nobody plays: restart requested
push(cloud, {"trener_serwer.py": "v2\n"})
m = run(pc, home)
check("server change: restart-trener", (home / "restart-trener").exists() and "restart-trener requested" in m)
(home / "restart-trener").unlink()

# 4. server change while playing: restart waits, then happens on a quiet run
(home / "notes").mkdir()
(home / "notes" / "notes-mega-2026-W50.csv").write_text("t,on,60\n")
push(cloud, {"trener_serwer.py": "v3\n"})
m = run(pc, home)
check("playing: restart waits", "waits" in m and not (home / "restart-trener").exists() and (home / "trener-sync-restart-pending").exists())
later = time.time() + ts.QUIET_S + 5
m = run(pc, home, now=later)
check("quiet later: pending restart done", (home / "restart-trener").exists() and not (home / "trener-sync-restart-pending").exists())
(home / "restart-trener").unlink()

# 5. deployment copied the files already (md5 way): history only, nothing overwritten
new = push(cloud, {"web/app.js": "a3\n", "web/new.js": "n\n", "trener_serwer.py": "v4\n"}, remove=["old.txt"])
(pc / "web" / "app.js").write_text("a3\n")
(pc / "web" / "new.js").write_text("n\n")
m = run(pc, home, now=later)
check("already deployed: history moves, rest updated, removed file gone",
      sh(pc, "rev-parse", "HEAD") == new and clean(pc) and (pc / "trener_serwer.py").read_text() == "v4\n" and not (pc / "old.txt").exists())
if (home / "restart-trener").exists():
    (home / "restart-trener").unlink()

# 6. your own edit on the PC: nothing changes
before = sh(pc, "rev-parse", "HEAD")
push(cloud, {"web/app.js": "a4\n"})
(pc / "web" / "app.js").write_text("mine\n")
m = run(pc, home, now=later)
check("own edit: refused, file kept", m.startswith("REFUSED") and "web/app.js" in m and (pc / "web" / "app.js").read_text() == "mine\n" and sh(pc, "rev-parse", "HEAD") == before)
sh(pc, "checkout", "--", "web/app.js")

# 7. a local commit on the PC: refused
(pc / "web" / "local.js").write_text("l\n")
sh(pc, "add", "-A"); sh(pc, "commit", "-qm", "local")
before = sh(pc, "rev-parse", "HEAD")
m = run(pc, home, now=later)
check("local commit: refused", m.startswith("REFUSED") and "local commit" in m and sh(pc, "rev-parse", "HEAD") == before)

# 8. ignored files never count, untracked ones do
cloud, pc, home = world()
(pc / "server.log").write_text("x")
new = push(cloud, {"web/app.js": "b\n"})
check("ignored file: still fast-forward", "fast-forward" in run(pc, home) and sh(pc, "rev-parse", "HEAD") == new)
(pc / "web" / "stray.js").write_text("s\n")
push(cloud, {"web/app.js": "c\n"})
check("untracked stray file: refused", run(pc, home).startswith("REFUSED"))

# 9. lock: a second run at the same time does nothing; a stale lock is taken over
check("lock taken", ts.locked(home) is False)
check("second run locked out", ts.locked(home) is True)
os.utime(home / "trener-sync.lock", (time.time() - ts.LOCK_STALE_S - 5,) * 2)
check("stale lock taken over", ts.locked(home) is False)

# 10. log stays small
lp = home / "trener-sync.log"
lp.write_text("x" * (ts.LOG_MAX + 10))
ts.log("line", lp)
check("log trimmed", lp.stat().st_size < ts.LOG_MAX and lp.read_text().endswith("line\n"))

# 11. the scheduled command: windowless python next to python.exe, quoted paths with spaces
d = Path(tempfile.mkdtemp()) / "Python 3"
d.mkdir()
(d / "python.exe").write_text(""); (d / "pythonw.exe").write_text("")
cmd = ts.task_command(Path("C:/A B/trener/tools/trener_sync.py"), str(d / "python.exe"))
check("task command uses pythonw, quoted", cmd.startswith(f'"{d / "pythonw.exe"}"') and cmd.endswith('trener_sync.py"'))

bad = [n for n, ok in checks if not ok]
print("ALL OK" if not bad else f"FAILED: {bad}")
sys.exit(1 if bad else 0)
