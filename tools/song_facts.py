"""2.12 Fakty o nagraniu z MusicBrainz (narzędzie Claude, wydanie A planu „Nauka piosenki”).

Długość nagrania (do sprawdzenia formy i tempa) i daty wydań, z otwartej bazy MusicBrainz: bez klucza, najwyżej jedno
zapytanie na sekundę, ogólna nazwa programu (bez danych Mikiego).

    python tools/song_facts.py "Dean Martin" "Sway"

Czyste funkcje (`query_url`, `pick`) testuje tests/test_song_facts.py bez sieci.
"""
import json
import re
import statistics
import sys
import time
import urllib.parse
import urllib.request

API = "https://musicbrainz.org/ws/2/recording"
AGENT = "TrenerSongFacts/1.0 (private practice app)"


def query_url(artist: str, title: str, limit: int = 50) -> str:
    q = f'recording:"{title}" AND artist:"{artist}"'
    return f"{API}?{urllib.parse.urlencode({'query': q, 'fmt': 'json', 'limit': limit})}"


def _norm(s: str) -> str:
    s = re.sub(r"\(.*?\)|\[.*?\]", "", str(s or "")).casefold()
    return re.sub(r"[^\w]+", " ", s).strip()


def pick(data: dict, artist: str, title: str) -> dict:
    """Recordings of this title by this artist: lengths (s), the typical one, and the earliest releases."""
    want_t, want_a = _norm(title), _norm(artist)
    hits = []
    for r in data.get("recordings") or []:
        if _norm(r.get("title")) != want_t:
            continue
        credit = " ".join(_norm(c.get("name") or c.get("artist", {}).get("name")) for c in r.get("artist-credit") or [])
        if want_a not in credit:
            continue
        dates = sorted(x.get("date") for x in r.get("releases") or [] if x.get("date"))
        hits.append({"seconds": round(r["length"] / 1000) if r.get("length") else None, "first": dates[0] if dates else None,
                     "releases": len(r.get("releases") or []), "id": r.get("id")})
    lengths = [h["seconds"] for h in hits if h["seconds"]]
    earliest = sorted((h for h in hits if h["first"] and h["seconds"]), key=lambda h: h["first"])
    return {
        "found": len(hits),
        "typical_seconds": round(statistics.median(lengths)) if lengths else None,
        "lengths": sorted(set(lengths)),
        "earliest": earliest[:3],
    }


def fetch(artist: str, title: str) -> dict:
    req = urllib.request.Request(query_url(artist, title), headers={"User-Agent": AGENT, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as r:
        data = json.loads(r.read().decode("utf-8"))
    time.sleep(1.1)       # MusicBrainz: at most one request per second
    return pick(data, artist, title)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print('użycie: python tools/song_facts.py "Wykonawca" "Tytuł"')
        sys.exit(2)
    print(json.dumps(fetch(sys.argv[1], sys.argv[2]), ensure_ascii=False, indent=1))
