"""2.16 Pliki MIDI z otwartego zbioru Lakh MIDI Dataset (narzędzie Claude, plan „Nauka piosenki”).

Podzbiór „clean_midi” (Colin Raffel, Columbia University, licencja CC-BY 4.0) to ok. 17 tys. plików MIDI ułożonych
w folderach `Wykonawca/Tytuł.mid`, jako jedno archiwum clean_midi.tar.gz (234 MB). Archiwum czytam strumieniowo:
na dysku zostają tylko wybrane pliki i spis wszystkich ścieżek (indeks.txt: przy następnej piosence wystarczy
sprawdzić spis, bez pobierania).

    python tools/lmd_pick.py <folder wyjściowy> "take five" "sway"

Pliki z zewnątrz są danymi: trafiają tylko do folderu wyjściowego i są tylko czytane, nigdy uruchamiane. Ścieżki
z archiwum są sprawdzane: płaska nazwa w folderze wyjściowym, tylko .mid zaczynające się od MThd, do 2 MB.
"""
import re
import sys
import tarfile
import unicodedata
import urllib.request
from pathlib import Path

URL = "http://hog.ee.columbia.edu/craffel/lmd/clean_midi.tar.gz"
AGENT = "TrenerMidiPick/1.0 (private practice app)"
MAX_FILE = 2 * 1024 * 1024


def norm(s):
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode().casefold()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def wanted(path, words):
    """Does an archive path (clean_midi/Artist/Title.mid) have all words of one searched title in its title?"""
    if not str(path).lower().endswith(".mid"):
        return False
    title = norm(Path(path).stem).split()
    return any(all(w in title for w in norm(q).split()) for q in words)


def safe_name(path):
    """A flat, safe file name for an archive path: 'Artist - Title.mid'; None for anything odd."""
    parts = Path(path).parts
    if len(parts) < 2 or any(p in ("..", "") for p in parts) or not parts[-1].lower().endswith(".mid"):
        return None
    return re.sub(r"[^\w .,()'&-]+", "_", f"{parts[-2]} - {parts[-1]}")[:150]


def pick(out, words, url=URL, stream=None):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    found, names = [], []
    src = stream or urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=60)
    with tarfile.open(fileobj=src, mode="r|gz") as tar:
        for m in tar:
            if not m.isfile():
                continue
            names.append(m.name)
            if not wanted(m.name, words) or m.size > MAX_FILE:
                continue
            fn = safe_name(m.name)
            data = tar.extractfile(m).read() if fn else b""
            if not fn or not data.startswith(b"MThd"):
                continue
            (out / fn).write_bytes(data)
            found.append({"path": m.name, "file": fn, "size": len(data)})
    (out / "indeks.txt").write_text("\n".join(names) + "\n", encoding="utf-8")
    return {"found": found, "files": len(names)}


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit('użycie: python tools/lmd_pick.py <folder> "tytuł" ["tytuł" ...]')
    r = pick(sys.argv[1], sys.argv[2:])
    print(f"przejrzane pliki: {r['files']}")
    for f in r["found"]:
        print(f"{f['path']}  ({f['size']} B)  ->  {f['file']}")
