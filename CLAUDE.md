# Trener: zacznij tutaj (dla Claude i dla Mikiego)

Trener to prywatna aplikacja do nauki gry na pianinie, zbudowana dla jednej osoby (Miki, dorosły początkujący). Cel (4.12.2026): samodzielny pianista rekreacyjny w jazzie, manouche, soulu, bluesie, funku, muzyce świata i klasyce; **bez** śpiewu, akompaniamentu do śpiewu i mikrofonu. Muzyka jest wejściem, kompetencje zapleczem (architektura: dokument projektu `trener-architektura-kompetencji`, prace W-01…W-33). Działa w przeglądarce, gra przez prawdziwe instrumenty w Studio One i słucha klawiatury przez router MIDI. Wersja: **2.0.1** (08.12.2026).

**Stan: rozwój** (15.11 Miki odwołał zamrożenie z 10.11). Myśl o Trenerze rozwojowo i kreatywnie, jak pianista, nauczyciel i doświadczony programista: proponuj kierunki, nie tylko wykonuj. **Od 2.0** (plan przebudowy: dokument Claude Docs „Trener 2.0”, decyzje Mikiego z 08.12; kolejne kroki to 2.1, 2.2…): serwer czyta też dziennik Mega routera (`notes-mega-RRRR-Wtt.csv`: `t,on|off,note,contact_us,out_vel,curve`; surowej siły tam nie ma, więc raporty surowej siły biorą tylko stary format), `/api/health` (wersja, router, ostatni zapis gry, czy `capture-notes` istnieje); **górny pasek** to tylko data, Pętla i **kropka stanu** `#link` (klik = okno „Stan Trenera”: połączenie, zapis gry, klawisze pilota, telefon); **„Co już umiem” uczciwe**: `learner.claimLevel` = widziane / powtarza (3 różne dni sam, `e.okDays`) / stabilne (do tego 2 tonacje, granie w muzyce `PLAY_CTX`, zimny start), przy każdym zdaniu `claimEvidence`; czas w miejscach `days[d].places[widok]` (co 10 s przy widocznej karcie; serwer scala po większej wartości); **Jam: światła domyślnie wyłączone** (raz dla starych zapisów, `st.lights20`), C58 pokazuje je na 4 s, pole „Światła na stałe”; **usunięte**: Fiszki (karty zostają w `data.cards`, nic nowego tam nie trafia) i „Co gdzie jest” (`mapa.js`, znaczki „nowe”, baner); nieznany widok w `go()` otwiera start. **2.0.1 = całe P0** (F1–F4 z planu): `health.js` (czyste: `healthIssues`, `healthSources`, `ago`) zamienia `/api/health` na słowa; kropka sama robi się żółta (zapis gry wyłączony albo milczy ponad dobę przy działającym routerze) albo czerwona (format dziennika niezgodny), `pollHealth` co 60 s; Stan pokazuje każde źródło z czasem ostatniego sygnału (szyna `bus_last`, dziennik, format, zapis postępów `data_last`); **umowa z routerem** (F4): `notes_report.LOG_FORMATS`, `check_line`, `check_tail` (ostatnie 200 wierszy, test na prawdziwych wierszach w `test_notes_report.py`; w Mega wiersze `off` też mają wartość w `out_vel`); **link do dowodu** (F2): `learner.claimLink` (swobodna gra → Nuty/Zeszyt na dniu z `e.ctxDay.free`, preset `{tab, day}`; inaczej Piosenki, Jam albo `go` kompetencji), przycisk `.um-proof`; **tabela użycia** (F3): `usage.js` `placesUsage`, panel „Gdzie spędzasz czas” w Dzienniku. Od 1.30: **każdy akord to jeden obiekt** (`chordui.js`): na stronie wystarczy dodać atrybuty `...chordAttrs(chord, key)` (albo `nameAttrs(symbol, {num, fn})` dla samego symbolu); globalny klik (`installChordUI` w `app.js`) gra akord na kanale 3 i pokazuje go na klawiaturze, a po 0,5 s najechania pokazuje kartę jak na Kole (`.chord-pop`, klasy `fam-card`). Akord odtwarzany jest z nazwy (`songs.parseChord` → `chordObj`, zgodne dla całego katalogu we wszystkich tonacjach). `own: true` = element sam gra i pokazuje (tylko karta), `plays: [MIDI]` = element sam gra, klik tylko pokazuje te dźwięki. W Siłowni klik w grany akord = podpowiedź. **Progresje ↔ Jam**: te same rodziny i kolejność na liście „Akordy” w Jamie (`filterCatalog`), te same role (`ROLES`), wspólne ustawienia zespołu (perkusista, klawisze, humanizacja w `store.mode('jam')`; w Progresjach `details.pr-band-more`), twoje progresje z Progresji w Jamie (`pm-<id>`), progresja z edytora Jamu w Progresjach („Twoje”, `own-jam-<tryb>`). Biblioteka: liczby przy rodzinach, nigdy pusta strona (`.pr-empty` z wyjściami), 6 nowych molowych progresji (Pop, Ballada), katalog 113. „nowe” w menu wraca raz na wydanie (`NEW_TAG`, `newKey`). Od 1.29 (decyzje Mikiego z audytu): **jedno miejsce na „co teraz”**: powtórki gra się tylko z Wróć do muzyki (`.p2-due` „Zagraj powtórki (N)”, `reviewbar.dailyReviews`), Kostki nie ma (Koło: tylko link `.p2-go`, Fiszki: link, Dziennik bez panelu); **najwyżej 5 powtórek dziennie** (`suggest.capDaily`, `DAILY_REVIEWS`, licznik `days[d].reviews` w `reviewBar.note`); **menu 14 pozycji**: grupa Ćwicz to jedna pozycja **Ćwiczenia** (`modes/cwicz.js`, `DRILLS`, kafelki `.cw-tile[data-view=…]`; w menu podświetla się przy każdym ćwiczeniu). W testach e2e ćwiczenie otwiera się przez `.nav-item[data-view=cwicz]` i `.cw-tile[data-view=<id>]`. Od 1.28 (audyt całości, `claude/trener-audyt-20261204.md`): strony do czytania (`READING` w `app.js`, klasa `body.reading`) mają niską klawiaturę bez „Co ja gram?”; menu bez starych poziomów ćwiczeń; **Plan dnia → Dziennik** (widok dalej `home`, sesja ćwiczeń zwinięta w `details.plan-opt`, `settings.planOpen`); pomoc w grupach (`HELP_GROUPS`); Piosenki bez zakresu głosu; import historii daje „sam” dopiero od poziomu ćwiczenia 4 (model ucznia v3 zaczyna od nowa raz); dowody dla pedału (T5, z `pedalTick`), słownictwa stylu (I7, Echo z frazami), frazy (I5, Improwizacja), wstępu i zakończenia (A4, sekcja Wstęp/Tag/Zakończenie w progresji), ćwiczenia (M6, ukończony objazd: `guide.onDetour`); `learner.NO_SOURCE` (T1, S6) nigdy nie są proponowane. Od 1.27: strona **Co gdzie jest** (`modes/mapa.js`: nowości z przyciskami i cały Trener z liczbami), znaczek „nowe” w menu, swobodna gra nie liczy nut z ćwiczeń. Od 1.26: **cała architektura kompetencji wdrożona** (W-01…W-33): ekran startowy „Wróć do muzyki”, model ucznia z grafem 51 kompetencji (ukryty), „Co już umiem zagrać”, analiza swobodnej gry (domyślnie włączona), objazd po przejściu, rytmy akompaniamentu, gry słuchu, frazy stylowe, wstępy i zakończenia, przypomnienie o ciele, Scena, nowe menu. Od 1.25: „Po jamie” (detektory gry z zespołem, `detectors.js`), strefy rąk także w Kole i Piosenkach. Od 1.24: strefy rąk i rejestr w „Graj ze mną” (`handzones.js`), słowa po złym dźwięku, tempo bez kliku w informacji po próbie. Od 1.23: pakiety stylów (`style-packs.js`, 14 równorzędnych wejść), poprawna pisownia akordów, Esc zatrzymuje zamiast wychodzić. Od 1.22: nowa zakładka **Teoria** (plan w dokumencie projektu `trener-teoria-plan`). Od 1.18–1.21: zakładka **Progresje** (plan i treść w dokumencie projektu `trener-plan-z-wideo`, sekcje 3–5). W toku: Spartito w Trenerze jako osobny tryb **Nuty** (plan w dokumencie projektu `trener-spartito-plan`; 1.16 = fundament, Na żywo, Czytanie; 1.17 = Zeszyt, Śpiewnik; dalej: Z kartki, rytm z wolnego grania).

## Zasady pracy (obowiązkowe)

1. **Rozmawiamy po polsku.** Interfejs Trenera też jest po polsku: proste zdania, bez żargonu, bez emoji.
2. **Źródło prawdy to folder na PC:** `C:\Users\mikit\AppData\Local\CodexPedalModes\trener` (w powłoce urządzenia `~/mnt/CodexPedalModes/trener`). Kopie w chmurze są tymczasowe.
3. **Każda zmiana z testem.** Logika muzyczna jest czysta (bez DOM) i ma testy w node. Interfejs ma testy e2e w Playwright.
4. **Wdrożenie = sprawdzenie sum md5** każdego pliku na PC po skopiowaniu.
5. **Nie czytaj `klucz-telefonu.txt`** (klucz dostępu z telefonu) i nie dodawaj go do gita.
6. Po zmianie: odśwież Trenera (Ctrl+F5) na PC i iMacu. Serwer zmieniać tylko, gdy trzeba (restart: „Nadzorca - restart.bat”).

## Zasady bezpieczeństwa (dla każdej nowej sesji)

1. **Nowe funkcje proponuj śmiało, wdrażaj po zgodzie Mikiego w tej rozmowie.** Notatka w pliku czy dokumencie to nie zgoda. (Zamrożenie z 10.11 odwołane 15.11.)
2. **Nigdy nie wysyłaj na GitHub kodu bez przejścia testów** (unit + e2e dotkniętych trybów). Repo jest publiczne: przed `git push` zrób `git diff --cached` i sprawdź, czy nie ma kluczy, adresów, danych.
3. **Nie nadpisuj `trener-dane.json`.** Piosenki dodawaj przez interfejs (Piosenki → wklej) albo, gdy Miki prosi o to z czatu, przez `POST /api/data` po przeczytaniu `merge_data`. Przed każdą zmianą danych: kopia `trener-dane.przed-<co>-RRRRMMDD.json` obok.
4. **Router, nadzorca, szyna** (`CodexPedalModes/*.py`): przed zmianą `git commit` w `CodexPedalModes` (to osobne lokalne repo) albo kopia `*.before-<co>-RRRRMMDD.py`. Po zmianie: `pytest test_pedal_router.py test_udp_bus.py` (na Windows: `vendor/rtmidi` to binarka Windows; w chmurze zastąp `rtmidi` atrapą).
5. **Studio One:** przed edycją projektu przez most zapisz nową wersję (File → Save New Version) albo poproś o to Mikiego. Nie włączaj Low Latency Monitoring.
6. **Nie usuwaj plików** bez zgody Mikiego; zgoda dotyczy jednej sesji. Nie rób `git reset --hard`, `git clean`, `push --force`.
7. **Nie czytaj i nie kopiuj** `klucz-telefonu.txt`. Nie zapisuj adresu IP z kluczem w żadnym pliku w repo.
8. Gdy coś pójdzie źle: `git log` / `git checkout <plik>` w odpowiednim repo, dane z `trener-dane.kopia-RRRRMMDD.json` (codzienne, na PC) albo z kopii w projekcie „Spiew” (`claude/kopie/`).

### Gdzie są kopie

| Co | Repo / kopia | Poza PC? |
|---|---|---|
| Trener (kod, testy) | `CodexPedalModes/trener`, GitHub `PanDory1992/trener` | tak (publiczne) |
| Router, nadzorca, szyna, krzywe velocity, źródła Uszy i KeystationStatus | lokalne repo `CodexPedalModes` (bez `trener/`, logów, binariów) | nie, dopóki nie ma prywatnego repo |
| Poprawki mostu Studio One (`uszy_*`, kanały) | `studio-one-mcp-upstream`, gałąź `miki-poprawki` | nie |
| Dane Trenera | codzienne kopie obok pliku; ręczna kopia w projekcie „Spiew” `claude/kopie/` | tylko ręczna kopia |

## Jak to działa (tor sygnału)

```
Keystation Pro 88 ──USB──> pedal_router.py (krzywe velocity, pedał, tryby)
                              │  port MIDI „Keystation Pedal Modes” ──> Studio One (instrumenty)
                              │  szyna UDP 127.0.0.1:47800 (udp_bus.py): zdarzenia note / pedal / state / button
                              ▼
                     trener_serwer.py (port 47810) ── SSE /api/events ──> przeglądarka (web/)
                     przeglądarka ── POST /api/play ──> serwer ──> szyna ──> router ──> Studio One
```

- Nadzorca `CodexPedalModes/keystation_supervisor.py` pilnuje routera, mostu i serwera Trenera (`--no-idle-exit`). Startuje z Windows.
- Na iMacu (Linux Mint, Chromium) i iPhonie Trener otwiera się przez Wi-Fi pod adresem `http://192.168.1.234:47810/?k=<klucz>`. Bez klucza dostęp jest tylko z PC.
- Dane: `trener-dane.json` (postępy, ustawienia, karty, piosenki); codzienna kopia `trener-dane.kopia-RRRRMMDD.json`. Ustawienia mają znaczniki czasu na jednostkę (`data.at`), a serwer scala je z wielu okien (`merge_data`).

## Dane użytkownika to nie kod

**Piosenki, postępy i ustawienia są w `trener-dane.json`, nie w repozytorium.** Dodanie piosenki nie wymaga zmian w kodzie.
- Najprościej: Trener → **Piosenki** → wklej akordy jako tekst (styl Ultimate Guitar, z tekstem albo bez; sekcje w `[Zwrotka]`). Parser: `songs.js` (`parseChart`, `parseChord`). Format zapisu: `{ id, title, text }` w `data.songs`.
- Z edytora Jamu: **Zapisz jako piosenkę** (`stepsToChart`).
- **Nie edytuj `trener-dane.json` ręcznie przy działającym serwerze:** otwarte okna zapisują swój stan i mogą nadpisać zmianę. Serwer scala piosenki po `id` (`merge_data` w `trener_serwer.py`), więc zapis przez `/api/data` jest bezpieczny dopiero po przeczytaniu `merge_data`.

## Kanały MIDI (umowa z projektem Studio One „2026-10-06 mikit”)

| Kanał | Co | Ścieżka w Studio One |
|---|---|---|
| 1 | **tylko twoja klawiatura** (Trener nic tu nie gra od 12.11) | Ja (Pianoteq / inne) → Pianino Bus |
| 2 | bas zespołu | Bas (Presence, kontrabas) → Bas Bus |
| 3 | **wszystko, co Trener gra na pianinie**: podgląd akordów, pokazy, „Graj ze mną”, klik na pianinie (C7), klawisze zespołu, bas bez zespołu | Klawisze (Pianoteq) → Klawisze Bus; **wejście ścieżki musi być CH 3** (ustawia Miki) |
| 10 | perkusja (GM: 36 stopa, 37 rim, 38 werbel, 42/44/46 hi-hat, 49 crash, 51 ride, 53 dzwonek, 43–50 tomy) | Perkusja (Impact) + wyjścia „Perkusja 2–8” → Perkusja Bus |
| 16 | klik metronomu, pady C1–G1 (36–43) = warianty 1–8 | Klik (Impact 2, zestaw „KLIK”) → Klik Bus |

Głośność zespołu Miki ustawia **suwakami busów** (od 10.11; wtyczki na busach usunął, zostały tylko Uszy na 0 dB na Klawisze Bus). Wtyczka **Uszy** (pomiar LUFS i wzmocnienie, sterowana przez most) jest dostępna, gdyby trzeba było znów mierzyć albo wyrównywać. Szczegóły: dokument projektu `claude/studio-one-uszy.md` (wzmocnienia tam opisane są historyczne). Pułapki Studio One:
- **Low Latency Monitoring musi być wyłączony**, bo inaczej wtyczki dostają ciszę;
- nie uruchamiać jako administrator, bo blokuje sterowanie myszą;
- dodatkowe wyjścia instrumentów muszą iść na busy, bo inaczej przesterowują Main.

## Pliki (web/js)

**Rdzeń**
- `app.js`: nawigacja, ekran główny, plan dnia, pilot (C56–C60), klawiatura na żywo, panel „Co ja gram?” (używa `chords.identify` i pedału).
  - **Pasek grania** (`#dockbar`, od 1.9): tryb przekazuje swoje przyciski grania przez `ctx.dock(node)`; `go()` czyści pasek przy zmianie trybu. Używają go Koło i Palce (Pokaż, Graj ze mną, Pętla, sposób, Tempo), Piosenki (Kto gra: Sam / Perkusja i bas / Cały zespół i przyciski do tego) i Jam (Start, Styl `select.jam-style`, Tempo, Wyzwanie, Zapisz, Światła). Ćwiczenia (Echo i reszta) mieszczą się na ekranie i paska nie używają. Na stronie trybu nie powinno być drugiego `.tempo-field`, bo testy szukają jednego.
  - Jam: na stronie zostaje rząd `.jam-quick` (Tonacja, Akordy `select.jam-prog`, Twoja rola, Zespół) i edytor; reszta w `details.jam-set` „Więcej ustawień” (domyślnie zwinięte, `st.setOpen`). W testach: `pick_style(pg, nazwa)` i `open_jam_settings(pg)` z `e2e.py`.
- (2.0) Pasek grania i górny pasek: górny pasek nie ma już przycisków pilota ani telefonu; są w oknie stanu.
- `bus.js`: połączenie z serwerem (SSE, `play`, `at`). **Każde granie przechodzi przez `bus.play`, a ono przez `outch.js` (`toTrainerCh`): kanał 1 → 3.** Nowy kod może pisać `0x90`; i tak nie trafi na kanał Mikiego.
- `store.js`: dane, ustawienia, synchronizacja wielu okien.
- `ui.js`: `el()` / `fill()`, klawiatura, wykresy, toast.
- `key.js`: wspólna tonacja.

**Teoria i muzyka**
- `theory.js`: pisownia we wszystkich 24 tonacjach, `QUALITY`, `FAMILY`, `PROGRESSIONS` (27), skale, `voicing()` (prowadzenie głosów). Ma też **stare** `recognize()`, nieużywane w UI, zostaje dla testów.
- `chords.js`: **silnik akordów** (1.6–1.7):
  - `CATALOG` (69 rodzajów jako wzory, dopisane do `QUALITY`);
  - kroki edytora (`normStep`, `stepChord`, `stepChords`) i układy (`chosenVoicing`, `voicingOptions`, `vrel`);
  - `suggestions`, `nextMoves`, `CADENCES`, `degreeGrid`, `matchingScales`, `rekey`, `modTargets`, `pivots`, `heldToStep`;
  - **`identify()`**: rozpoznawanie, slash, rootless, układ, ręce, źródło;
  - `detectKey`, `stepsToChart`, `simpleSpell`, `degAlt`.
- `bandplay.js`: Piosenki → „Zespół gra ze mną” (`songBand`: jedno przejście piosenki przez `jamCycle` z odliczaniem; `chunkEvents`: kawałki po ≤3000 zdarzeń, bo serwer bierze najwyżej 4000 na raz; `chordAt`).
- `songs.js`: piosenki z tekstu (akordy w stylu Ultimate Guitar), `parseChord` (zna symbole z katalogu), `textToSteps`.
- `music.js`: generatory i ocenianie dla starszych trybów.
- `colors.js`: kolory funkcji T/S/D.
- `fingers.js`, `scaledetect.js`, `smartloop.js`, `mastery.js` („umiem”, powtórki), `feedback.js`, `suggest.js` (kostka, podpowiedzi).
- **Ćwiczenia (1.10): wspólny szkielet** dla Echa, Echa dynamiki, Siłowni, Nut docelowych, Ze słuchu i Aksaka:
  - `drill.js` (czysty, testy `drill.test.js`): `stepLevel` (krok poziomu proporcjonalny do wyniku 0–100, próg `PASS` 80), `axesOf` / `applyScores` (osie trudności; stary jeden poziom = start wszystkich osi), `Coach` (pętla błędu: ten sam → łatwiej → całość → dalej; nieudany wraca po 4 innych, raz), `Series` (10 prób, podsumowanie, najczęstsza rada), `rung`;
  - `ladders.js`: osie (`AXES`: echo melodia/rytm/dynamika, aksak metrum/puls, reszta jedna) i drabinki „Teraz / Dalej” zgodne z progami generatorów w `music.js` (test `ladders.test.js`);
  - `drillui.js`: `createDrill` (nagłówek z „Jak to działa” rozwiniętym tylko za pierwszym razem, `settings.seenAbout`; ramka Teraz/Dalej, poziom, seria n/10; `counted()` zapisuje próbę przez `store.recordScores` i kończy serię `store.logSeries` → `days[d].series`), `verdict` (duży werdykt + jedna rada `.drill-tip`), `drillDock` (Start/Następne · Jeszcze raz · Podpowiedź · ⋯), `seriesCard`;
  - generatory przyjmują osie: `echoMotif(axes, seed, {focus, hand})`, `aksakPlan(axes)`, `earMelody(level, seed, {leapBias})`; oceny zwracają `scores` i `tip` `{kind, text, mark?}` (`gradeEcho`, `gradeDynamics`, `gradeAksak` z `drift`); `easierMotif`, `easierAksak`;
  - Echo dynamiki: tolerancje pod Keystation, czarny klawisz z surowym 1 nie jest oceniany; Nuty docelowe odejmują `settings.latencyMs`; pomiar opóźnienia jest w Ustawieniach (`measureLatency` w `modes/common.js`).
  - **Etap 2 (1.11)**, testy `stage2.test.js`:
    - `drill.js`: `coldTrend` (zimny start: `rec.cold {data: wynik}`, `rec.coldDay`; pierwsza liczona próba dnia, ale nie rewanż: `counted(..., {cold: !debt})`), `dueDebt` / `settleDebt` / `addDebt` (Rewanż: `rec.debts`, jedno podejście dziennie, po 3 nieudanych rewanżach odpuszcza), `speedCurve` (tempo graniczne z `rec.speed [tempo, rytm]`);
    - `music.js`: `variedMotif` (co 4. świeży motyw w Echu: inna tonacja, oktawa albo ręka), `earVariation` (Ze słuchu), `gradeLegato` (Echo od melodii 6; potrzebuje puszczeń klawiszy: `Capture.feed` zapisuje `off`, nie kończy przechwytu);
    - `drillui.js`: `debts`, `details()` (szczegóły zwinięte, C58 otwiera, `settings.detailsOpen`), `addLine`; `seriesCard` pokazuje zimny start i tempo graniczne;
    - Echo: „Najpierw zaśpiewaj” (`opt.sing`), „Tempo 90% granicy” (`opt.tempo90`); Ze słuchu: „Najpierw zaśpiewaj”; Plan dnia: panel „Zimny start” (`coldPanel`).
- `progbank.js` (1.12, test `progbank.test.js`): **bank 76 prawdziwych progresji** dla Siłowni (cyfry rzymskie względem gamy durowej toniki: `parseRoman`, slash `/3`, `/b7`; rodziny `FAMILIES`, `tier` 1–8, `about`). `bankChords` (pisownia jak cyfra: ♭II = E♭ w D), `bankWeight` (rdzeń wokół poziomu ×3, powtórka ×1, o jeden wyżej ×0,7, ostatnie 12 ×0,05, nigdy grane ×1,5), `nextSet` (zestaw: do 3 progresji z jednej rodziny, od najprostszej, jedna tonacja, molowe w paralelnej; następny: inna rodzina, tonacja ±kwinta), `bankStyle` (trójdźwięki: dowolny / pryma w basie; septymowe od 7: shell, od 9: bez prymy). W `music.js` nowe rodzaje `CHORDS` (6, m6, °7, +, sus4, sus2, 7sus4, z `roles`), `checkChord(..., bassPc)` i `referenceVoicing(..., bassPc)` dla akordów z kreską. Siłownia: `Wybór` = Prawdziwe progresje (domyślnie, `rec.pick`), Ćwiczenia (stare `chordGymPlan`), Sam wybieram; stan w `rec.realSet`, `rec.realSeen`, `rec.realRecent`.
- `inversions.js` (1.13, test `inversions.test.js`): `invVoicing` (akord w przewrocie, układ skupiony), `invSymbol` (C/E), `bottomWord`, `closestInversions` (każdy akord w przewrocie najbliżej poprzedniego), `invPlan` / `INV_STAGES` (tryb Siłowni „Przewroty”: 8 etapów od Wspinaczki do jazzu, własny poziom `rec.invLevel` przez `stepLevel`; próby idą do serii jako `{przewroty: wynik}`, nie ruszają osi `akordy`). W `progbank.js`: rodzina `podstawy` (akordy gamy, kadencje, krótkie pętle), `secondPass` (każda progresja do 6 akordów dwa razy: `same` / `closer` = przewroty najbliżej, od poziomu 3 / `sevenths` = `withSevenths`, od 4), `PASS_SAY`. Siłownia: pole „Dowolny przewrót” (`rec.anyInv`, domyślnie włączone: `rootBass` → `any`, shell z `checkChord(..., {freeBass})`), linia „Na dole: X” dla każdego akordu z wymaganym basem, `c.voicing` (gotowy układ) dla podpowiedzi i Posłuchaj.
- `improv.js` (1.14, test `improv.test.js`, e2e `e2e_improv.py`): **Improwizacja**. Osie `lewa` i `prawa` (`AXES.improv`, drabinki w `ladders.js` biorą nazwy wprost z `LH` / `RH`).
  - `LH`: 6 wzorów lewej (burdon w puls, bas na 1 i 3, pompa, bas i akord, rozłożony ósemkami, przedtakt) jako sloty `[uderzenie, R/5/C/N]`; `RH`: 8 zasad prawej (jeden dźwięk, trzy dźwięki, pytanie i odpowiedź, pentatonika, motyw, start „na i”, niebieska nuta, tercja na „raz”) z zestawem dźwięków (`SETS`) i siatką;
  - `improvPlan` (pętla z `PROGRESSIONS` wg poziomu, tonacje od C/a, tempo 58 + 2,6 · niższa oś, do 5 trójdźwięki), `easierImprov`, `improvRound` (odliczanie + `jamCycle` z `role: 'wszystko'` = sama perkusja, 8 taktów, akord każdego taktu), `lhSlots`, `allowedRH`, `clusters`, `lhDemo` („Posłuchaj lewej”);
  - `gradeImprov`: ręce rozdzielone na `SPLIT` = 60 (środkowe C); lewa = sloty trafione w czasie i dźwięku (pół punktu za sam czas), prawa = 35% dźwięki rundy + 35% w siatce + 30% zadanie; rada: najpierw „lewa stanęła”; dodatkowo rozjazd rąk (ms), stosunek swingu ósemek, przestrzeń, gęstość, dryf lewej.
  - Tryb `modes/improv.js`: plansza obu rąk, bieżący akord i takty, klawisze (prawa: dźwięki rundy, lewa: R/5), mapa czasu obu rąk, seria, zimny start, pętla błędu (`Coach`; „Łatwiej” obniża słabszą rękę). `stopRun()` zwraca `bus.stop()` i nowa runda czeka na nie (inaczej stop mógł uciąć nowe granie).
- **Teoria (1.22)**, logika czysta, testy `teoria.test.js` (12 testów) i e2e `e2e_teoria.py`. Teoria z Richards, *Beginning Jazz Piano* 1–2 **uporządkowana, nie przepisana** (prośba Mikiego): 8 myśli, każda z jednym laboratorium.
  - `teoria.js`: interwały (`INTERVALS`, `intervalInfo`, `intervalNotes`, `heldInterval`); skale jako warianty dur (`T_SCALES` z `how` i `fits`, `scaleNotes`, `scaleSteps`, `diffFromMajor`, `matchScale`, w tym pentatonika z ♭3); **budowniczy akordu** (`SLOTS` tercja/kwinta/septyma/na górze, `buildChord` → nazwa przez `qualityOf` z `QUALITY`, `specOf`, `SEVENTH_CHAIN` maj7 → 7 → m7 → ø → °7, `voiceInversion`, `bottomWord`, `slashName`); rodzina (`familyOf` z cyframi rzymskimi i T/S/D, `wheel`); ciągi (`PROGS` 17 z grupami Kadencje/Jazz/Wampy/Bas/Formy, `progChords` z basem slash, `rootMotion`, `rolePc`, `guideMoves`); **układy** (`VOICINGS`: pełne, przewroty najbliżej, shell R3/R7, tylko 3 i 7, bez prymy 7–3–5 / 3–7–9 (dominanta 7–3–13), dwie ręce R7 | 3 5; `voiceProg` z `moved`); dźwięki nad akordem (`TENSION` akord/barwa/blues/unikany/obcy, `tensionOf`, `scaleOver`, `scalesFor`); rytm (`RHYTHMS` on-off itd. w dwóch taktach, `swingFrac` 0,5 → 2/3, `hitTime`, `METERS` 4/4 3/4 6/8 12/8, `meterClicks`); bas (`BASS`: pryma, two-feel, walking 1–3–5 + dojście półtonem (nigdy powtórzona nuta, w dół od wyższej prymy), walking skalą, latin; `bassLine`, `segments`, `compHits` prawej w rytmie); sprawdzanie (`checkChord`, `checkInterval`, `mark`); dźwięk (`chordEvents`, `seqEvents`, `progEvents`).
  - `teoria-data.js`: `TOPICS` (numery, akord, tonacja, ruch, uklad, nad, rytm, akomp): `idea`, 3–6 `rules`, `more`, `examples` (ustawienia laboratorium), `tasks` (interval, current, currentInv, degree, guideSeq, voicedSeq, free, tap, rootSeq), `doors`; `PROG_DOOR` (ciąg Teorii → id w Progresjach).
  - `modes/teoria.js`: zakładki 8 myśli z kropkami (szara = obejrzane, zielona = zagrane), „Od dźwięku” (−½ / +½, wspólna tonacja), idea, Przykłady, laboratorium, Zasady, Zagraj (Trener słucha klawiatury), Dalej w Trenerze. Pasek grania: ▶ Posłuchaj (C56), Pętla, Tempo (Ruch, Układ, Rytm, Akompaniament). Każde laboratorium to jeden obiekt w `st.labs[topic]` wypełniany w miejscu (przyciski trzymają referencję; nie zastępuj go nowym obiektem). Dane: `modes.teoria = { topic, root, tempo, seen {}, played {}, labs {} }`. Kolor `--c-teoria`.
- **Progresje (1.18–1.21)**, logika czysta, testy `progresje.test.js` (15 testów) i e2e `e2e_progresje.py`:
  - `progs.js` + `progs-data.js`: **jedna baza progresji** (`CATALOG`, 113): progresje Koła (`theory.PROGRESSIONS`, nadal używane przez Jam, Improwizację, Piosenki), bank Siłowni (`progbank.BANK`, Siłownia bez zmian) i 30 nowych. Duplikaty scalone w jeden wpis z `theoryId`, `bankId`, `alsoBank` (`progFor(id)` znajduje każdy stary id). Każdy wpis: `steps` (model kroku edytora), `fam` (11 rodzin `FAMILY_INFO`), `tier` 1–8, `mood`, `why`, `songs`, `groove`/`tempo`. Cyfry rzymskie względem gamy durowej toniki (`parseNumeral`: jakości, `/3` bas, `*2` długość). `signature`, `filterCatalog`, `keyFor`, `withBars`, `findInSteps`;
  - `lenses.js`: **Szkielet** (`analyze`: funkcja i warstwa 0 szkielet / 1 rodzina / 2 dominanty wtórne / 3 pożyczki / 4 chromatyka; `undress`; `borrowedFrom`: mod źródłowy jak u nauczyciela, z najmniejszą liczbą zmienionych dźwięków, równoległa −1,5, kolory +1,5), **Bas** (`motion`: mocny / wstecz / miękki / wznoszący / filmowy / krok / poślizg / tryton / stoi; `bassLine`), **Siatka** (Tonnetz: `nodePc`, `plr`, `plrPath`, `gridWindow`), **Jak zagrać** (`WAYS_TO_PLAY`: 7 sposobów, `wayPlan`) i **Zamień / Pożycz** (`replacements`: funkcja, jeden palec P/L/R, mody od lidyjskiej do lokryckiej + kolory, medianty, wtrąć przed nim, barwa; `applyReplacement`: wstawka zabiera połowę długości);
  - `moves.js`: **27 ruchów** (`MOVES`: say, rule, play, hear, demo, `where`, `apply`); `applyMove` zachowuje długość (wstawka bierze drugą połowę poprzedniego akordu); `movesFor`, `placesFor`, `borrowFor`;
  - `recipes.js`: **10 przepisów** (`runRecipe`: etapy start → ruch po ruchu, `pick` wybiera akord: `{nth}`, `{last}`, `{deg}`);
  - `cells.js`: **24 komórki** (wzorce względem toniki albo detektory relacyjne), `findCells`, `cellsInSteps`, `songCells` (w piosenkach), album z powtórkami (`collect`, `review`, `dueCells`, dni 1, 2, 4, 7, 15, 30);
  - `prgames.js`: gry Treningu (Słysz bas, Co to za progresja?, Dom/wyjście/napięcie, Jeden palec, Jedna nuta, Jeden dźwięk zmienia mod) z planem wg poziomu i oceną 0–100;
  - `tonnetz.js` (SVG siatki), `modes/progresje.js` (UI: Biblioteka, Warsztat, Ruchy, Przepisy, Trening, Album; zespół przez `jamCycle` okrążenie po okrążeniu, zmiany słychać od następnego; „Graj ze mną” z `Guide`, Wyzwanie i informacja po próbie przeniesione z Koła; Pedał na zmianę z własnym `createPedalCoach`, `app.js` przekazuje pedał przez `instance.onPedal`).
  - Dane: `modes.progresje` = `{ tab, lens, way, guideWay, color, role, groove, tempo, cur {id, mine?, work}, mine [], album {}, games {id: {level, n, ok, series}}, pedal {progId: {good, blur, early}}, lib, layer, chal, pedalOn }`. „Umiem” progresji: `mastery["<tryb><koło>|prog|<id>"]` jak dawniej na Kole (`suggest.parseItem` zna cały katalog, `openFor` otwiera Progresje).
- `pedalcoach.js` (13.11): przy każdej zmianie harmonii ocenia pedał: `good` (zmieniony zaraz po akordzie), `blur` (trzymany przez zmianę), `early` (puszczony za wcześnie). Werdykt na chwilę w „Co ja gram?”, licznik dnia `days[d].pedal_*`, panel „Pedał dziś” w Planie dnia.

**Zespół**
- `grooves.js`:
  - **36 stylów** (`GROOVES`; od 1.31 Bebop `bebop`, Walc manouche `valseManouche`, Rumba manouche `rumbaManouche`; `drums` jako wzorce znakowe X/x/o, `bass`, `comp`, `feel`, `family`);
  - `jamChords`, **`jamCycle()`**: zdarzenia jednego okrążenia, z pauzami, arpeggio (`arp`), humanizacją (`human`), basem „na żywo” (`bassLive` → `bassPlan`), `keysOwn` (kanał 3) i `drummer`;
  - `bassMidi()`: bas idzie za akordem, slashem, prawdziwą kwintą i septymą.
- `drummer.js`: **4 poziomy perkusisty** (`drumBar`, `familyOf`: straight / swing / latin / triplet / odd).
- `click.js`: klik (fortepian albo kanał 16); od 1.23 wzór (`clickOn`: każda ćwierćnuta, 2 i 4, takty ciszy 2+2 / 4+4), nigdy w odliczaniu.
- `handzones.js` (1.24, W-07/W-09, test `handzones.test.js`): krok z `lh` / `rh` jest oceniany w strefach rąk (`zoneSpec`: granica w połowie między rękami, strefa sięga oktawę za zapisane dźwięki; `noteKey` → `L0`/`R4` albo null poza rejestrem). `Guide.keyOf` i `Guide.wrongText`: w Prowadzę / Bez świateł po złym dźwięku jedno zdanie (`wrongWords`: nie należy do akordu / zagrane nie tą ręką / za nisko, za wysoko + „Brakuje: …”). Kroki mają `chord` (nazwa akordu). Progresje → Jak zagrać, Koło → Akompaniament i Piosenki podają `lh`/`rh` (`handsOf`; krok z częścią akordu, np. sam bas, ma `frame` z całym akordem). Od 1.25 cały obraz obu rąk może być oktawę wyżej albo niżej (`SHIFTS` w `guide.js`: tag w `found` = `przesunięcie|klucz`, `Guide.match` / `full` / `heldKeys`).
- `detectors.js` (1.25, W-10, test `detectors.test.js`): twoje nuty na siatce zespołu (`b` w ćwierćnutach od pierwszego okrążenia, `dur`): `beatOffset` (przed / za bitem, ms), `swingFeel` (twoje ósemki długa:krótka wobec zespołu), `lengths`, `pompe` (lewa na 1 i 3, prawa krótko na 2 i 4), `afterJam` → zdania. Jam zbiera nuty (`perfNote`, z `latencyMs`) i pokazuje „Po jamie” (`.jam-after`) **dopiero po Stop**.
- `feedback.silentDrift` (1.24, T1): w informacji po przejściu „W tempie” porównanie trafień w taktach bez kliku (`click.silentBar`) z taktami z klikiem: przesunięcie i rozrzut w ms.
- **Architektura kompetencji (1.26)**, wszystko czyste, testy `learner.test.js`, e2e `e2e_start.py`:
  - `competencies.js` (W-11): `COMPS` 51 kompetencji w 10 domenach (`DOMAINS`), każda z `can` (zdanie „już umiesz”), `way` („w drodze”), `go` ([widok, preset] dla propozycji i objazdów), `pre` (miękkie, nic nie blokuje), `star` (rdzeń). **Identyfikatory nigdy na ekranie** (testy to sprawdzają).
  - `learner.js` (W-12/W-13/W-16/W-17/W-29): model w `data.modes.learner` (scalany między oknami jak każdy tryb). `addEvidence({comps, ok, help, ctx, axis, key})`; `level` 0–5 (zaczynasz / z pomocą / sam / z zespołem / w różnych tonacjach), `mastered` = poziom 5 + zimny start po ≥ 7 dniach; `frontier`, `suggestions` (najwyżej 3: pogłęb, poszerz, na zimno), `canPlay`, automatyczne etykiety (`progTags`, `grooveTags`, `wayTags`, `modeTags`, `topicTags`), `importHistory` (raz, ze starych zapisów), swobodna gra (`readPhrase` / `addFreePlay` z `/api/phrases`, `dropFreePlay`), `dueList` (jedna lista powtórek). `store.learner()` / `store.learn(ev)`.
  - Skąd dowody: ćwiczenia (`store.recordScores`), przejścia „Graj ze mną” w Kole, Progresjach (z rytmem i sposobem) i Piosenkach, „Zagraj” w Teorii, gry Treningu, „Po jamie”, swobodna gra (ekran startowy czyta dzisiejsze frazy).
  - `modes/start.js`: **Wróć do muzyki** (W-18, widok `start`, pierwszy ekran; przeglądarka sterowana testem startuje w Kole, `?start=1` wymusza start): Graj dalej, 14 wejść + twoje zapisane jamy (W-27), Może teraz (W-16), Do powtórki dziś (W-17), linijka o swobodnej grze. **Co już umiem zagrać** (W-31, widok `umiem`) z mapą zwiniętą (W-14).
  - `patterns.js` (W-08/W-19): 10 rytmów akompaniamentu (Blok, Ósemki, Charleston, La pompe, Stride, Boogie, Funk 16, Montuno, Skank, Bossa), każdy z zasadą; `applyRhythm` dzieli akord z „Jak zagrać” na uderzenia. Progresje → Jak zagrać: „W jakim rytmie” (`st.rhythm`, preset `rhythm`).
  - `Guide.detour(k)` + `feedback.detourStep` (W-15): po przejściu W tempie przycisk „Objazd: akord i przejście dalej, 4 razy w Prowadzę”, potem powrót do całości (objazd nie liczy się do „umiem”). W „Po jamie” objazd do la pompe albo swingu.
  - `prgames.js` (W-20): gry „Jaki to akord?”, „Gdzie jest dom?”, „Prosto, swing czy shuffle?” (`jakoscPlan`, `tonikaPlan`, `feelPlan`, `choiceGrade`).
  - `phrases.js` (W-21): frazy stylowe dla Echa (blues, manouche, soul, funk), opcja „Frazy”. `recipes.js` (W-22): przepisy „Wstęp i zakończenie”, „Jazzowy wstęp i tag”, „Soulowe wyjście” (`prepend` w przepisie).
  - `app.js`: menu wg celu (W-26: Graj, Zrozum, Ćwicz, Słuch), przypomnienie o ciele po 40 min grania w pierwszej przerwie (W-24, `settings.bodyCheck`), Scena (W-25, `settings.scena`: duże napisy, klawisze w kolorach rąk), Ustawienia: przełącznik swobodnej gry z podglądem i „Usuń” (W-30). Drugie Esc wraca do „Wróć do muzyki”.
  - **1.27:** `modes/mapa.js` (widok `mapa`, „Co gdzie jest” w dolnym menu): `NEWS` (nowości wg miejsca, z presetem), cały Trener w grupach menu z liczbami liczonymi z danych (`counts`); `NEW_IN` + `settings.seenNew`: znaczek „nowe” w menu do pierwszego otwarcia; baner na ekranie startowym, dopóki „Co gdzie jest” nie zostało otwarte. Swobodna gra: `learner.markBusy` / `isBusy` (nuty grane w trybach poza `start`, `umiem`, `mapa`, `wolne`, `home`, `help`, `settings` zapisują okna „zajęte”, `store.busyNote`), `addFreePlay` je pomija; `migrate` (model v1 → v2) raz usuwa dowody ze swobodnej gry z 1.26.
  - Język (W-33): bez wzmianek o śpiewie w interfejsie („Najpierw zanuć w głowie”, „Ty: solo”, przepisy z melodią prawej ręki).
- `style-packs.js` (1.23): 14 pakietów stylu jako dane (Jazz, Manouche, Soul/R&B/gospel, Blues, Funk, Bałkany, Węgry/Romowie/Europa Środkowa, Afro-Kuba, Brazylia, Tango, Reggae i ska, Afryka Zachodnia, Klasyka, Eksperyment). Wskazują tylko istniejące style i progresje; nowy styl = nowy wpis. W Jamie pole „Wejście”. Etykiety kompetencji nie są pisane ręcznie (W-29).
- `midi.js`: eksport pliku SMF.
- `editor.js`: **edytor progresji** w stylu Chord Suggestera:
  - Zmień: Rodzaj, Układ, Bas, Interwały;
  - + Akord: Co dalej, Propozycje, Stopnie, Kadencje, Wpisz, Zbuduj;
  - + To, co trzymam, Pauza, Sekcja, Tekst, Modulacja;
  - zaznaczanie, pętla zaznaczonych, cofnij i ponów, pasujące skale.

**Tryby (web/js/modes)**
- `teoria.js`: zakładka **Teoria** (1.22), w menu zaraz pod Kołem: osiem myśli z laboratoriami (szczegóły wyżej).
- `kolo.js`: Koło tonacji z kartami Gama, Akordy, Akompaniament (`ROLE_TONE` to kolory ról 1/3/5/7/9…). Od 1.18 karta „Progresje →” to drzwi do zakładki Progresje (stary link `tab: 'progresje'` przekierowuje), Akompaniament ma własny wybór progresji, „Strzałki kroków” (1.20) rysują na kole kroki w kolorach ruchów basu (`--bm-*`).
- `progresje.js`: zakładka **Progresje** (w menu między Kołem a Piosenkami): Biblioteka, Warsztat (cztery soczewki, Zamień / Pożycz, zespół, Graj ze mną, pedał), Ruchy, Przepisy, Trening, Album.
- `jam.js`: Jam, który łączy edytor, zespół, perkusistę, eksport MIDI i bas słuchający gracza. Od 1.18 lista „Akordy” ma cały katalog (Z Koła + rodziny; krok 1-taktowy z katalogu = „jak reszta”), przycisk „W Progresjach”; edytor ma kartę „Zamień / Pożycz” (`lenses.replacements`), propozycje mają grupę „Medianty chromatyczne”.
- `piosenki.js`: Piosenki: „Zespół gra ze mną” (Perkusja i bas / Cały zespół, styl zapamiętany dla piosenki w `meta[id].style`, ▶ Ta część / ▶ Cała piosenka, świeci grający akord) i przejście „Zagraj z zespołem / edytuj w Jamie”.
- `guide.js`: Graj ze mną.
- `palce.js`: Ćwiczenia → Palce.
- `echo`, `dynamika`, `akordy` (Siłownia), `docelowe`, `ucho`, `aksak`, `improv` (Improwizacja), `fiszki`, `wolne`.
- `nuty.js` (1.16): **Nuty (Spartito)**, osobny świat z nutami, w menu pod własnym nagłówkiem „Z nutami” (`nav-nuty`), poza Planem dnia. Reszta Trenera zostaje bez nut (prośba Mikiego). Zakładki:
  - **Na żywo**: trzymany akord jako całe nuty w wybranej tonacji (nazwa z `identify`), niżej ostatnie onsety jako rząd nut bez rytmu (jeden takt na onset, żeby pusta pięciolinia miała jedną pauzę), „Nazwy obok nut” (`rec.names`);
  - **Czytanie**: karta (nuta albo akord) → zagraj dokładnie to; 10 poziomów `READ_LEVELS`, seria 20 kart, awans przy 9/10 i medianie ≤ cel, słabe i wolne karty częściej (`rec.read.items`), pomyłka = twoja nuta na czerwono, klawisze świecą, trzeba poprawić; seria idzie do `logSeries('nuty')`;
  - **Zeszyt** (1.17): `/api/phrases?day=` (z `notes_report.day_phrases`: dzień z dziennika routera podzielony na frazy po 3 s bez wciśniętego klawisza, min. 6 nut) → lista fraz, nuty z `estimateTempo` / `guessFifths` / `phraseNotes` (tempo −/+, ósemki/szesnastki, znaki ♭/♯), Posłuchaj (kanał 3), zapis jako wskaźnik `rec.saved [{day, start, name, bpm, quant, key}]` (same nuty zostają w dzienniku routera);
  - **Śpiewnik** (1.17): piosenka z Piosenek (`parseChart`, klucz z `guessKeys`), jedno przejście `songBand` (`calosc`), melodia = górna nuta każdego onsetu od G3 (`melodyFrom`, minus `settings.latencyMs`), akordy z `pass.chords`; kartka w `rec.sheets['<song>|<część>']`; rysunek: `spaceSystems` (miejsce nad i pod systemami) + `sheetMarks` (symbole i słowa jako operacje tekstu silnika, więc ekran i druk rysują je tak samo);
  - eksport w obu (`exportRow`): Drukuj (okno z SVG, z akordami i tekstem), PDF / MusicXML / MIDI silnika (bez akordów i tekstu: PDF silnika zna tylko ASCII).

**Spartito (silnik nut) – tylko lokalnie, poza gitem (decyzja Mikiego 15.11)**
- `spartito-src/spartito.js` (kopia z `B:\Spartito`) i wygenerowany `web/js/spartito/engine.js` są w `.gitignore`. Buduje go `python3 tools/spartito_engine.py` (sekcje 00_core–55_export słowo w słowo + lista `export`, md5 w nagłówku). Nie poprawiaj `engine.js` ręcznie; nowa wersja Spartito = skopiuj plik i uruchom narzędzie.
- Bez silnika Trener działa jak dawniej; tryb Nuty importuje go dynamicznie i mówi, jak go zbudować. Testy z silnikiem są pomijane, gdy go nie ma.
- `web/js/spartito/notes.js` (czyste, testy `spartito.test.js`): `layout(E, notes, opts)` (model → `nt_engrave` → `ly_layout`), `chordNotes`, `sequenceNotes`, `stavesFor`, `groupOnsets`, `isMeter` (cyfry metrum do ukrycia), `fifthsOf`, `placeWords` (linia/pole po polsku), drabinka czytania i ocena kart.
- `web/js/spartito/svg.js` (czyste): lista rysowania silnika → tekst SVG (`layoutSvg`, `opsMarkup`, `label`). Dodatki Trenera (nazwy, kolory) rysujemy nad partyturą z `L.hits`, bez zmian w silniku. Kolor złej nuty to kolor zaznaczenia silnika (`selc`).

**Serwer:** `trener_serwer.py`:
- GET `/`, `/api/events` (SSE), `/api/now`, `/api/data`, `/api/insights`, `/api/week`, `/api/phone`;
- `notes_report.py` (13.11): czyta tygodniowe pliki routera `../notes/notes-RRRR-Wtt.csv`; `/api/week` = dynamika tego tygodnia i poprzedniego oraz jedno zadanie (karta „Twoja dynamika” w Planie dnia); `/api/insights` też czyta stąd. Czarne i białe porównuje na surowej sile bez „1”, bo krzywa routera i dziura w czarnych klawiszach zaniżają czarne;
- `notes_report.hand_trend` (1.15): „Twoja ręka, tydzień po tygodniu” w karcie dynamiki: surowa siła białych klawiszy bez „1” (przed krzywą czucia), najcichsze 10% i mediana z ostatnich 6 tygodni (`hand` w `/api/week`, cache po czasie pliku). Spadek dolnej granicy = palce uczą się grać ciszej; krzywa tego nie podrobi.
- POST `/api/play`, `/api/stop`, `/api/data`, `/api/quit`;
- GET `/api/phrases?day=RRRR-MM-DD` (1.17, Zeszyt).
- `VERSION = "2.0.1"`. Ważne: nowy serwer przejmuje port tylko od innej wersji (`take_over_port`), więc przy zmianie serwera podnoś `VERSION`.

## Model kroku edytora (Jam „Własna / edytor”, `st.custom[mode]`)

- **Akord:** `{ k:'chord', d, a, q, bars, f?, inv?, oct?, open?, drop?, vrel?, bass?, skip?, lock? }`
  - `d` to stopień 1–7, `a` to alteracja względem durowej, `q` to id z `QUALITY`;
  - `bars`: 0 znaczy „jak reszta”;
  - `f`: własne interwały, np. `['1','b3','5','9']`;
  - `bass`: półtony nad prymą (slash);
  - `vrel`: twój układ względem prymy;
  - `lock`: „Barwa” nie podnosi.
- **Inne kroki:** `{k:'rest', bars}`, `{k:'sec', label}`, `{k:'text', label}`, `{k:'mod', shift, mode?}`.
- **Stare tablice** `[d, a, q, bars]` (gotowe progresje) dalej działają przez `normStep`.

## Testy

- Unit (node 18+): `cd tests && node --test *.test.js`, 253 testy (4 z silnikiem Spartito pomijane bez niego). Python: `python3 tests/test_notes_report.py` (ALL OK). Muszą przejść wszystkie.
- E2E (Python + Playwright + Chromium): `python3 tests/e2e_<nazwa>.py`. Każdy uruchamia prawdziwy serwer w kopii katalogu, fałszywy router i przeglądarkę. Port 47810 musi być wolny, więc **uruchamiaj je jeden po drugim**. Potrzebują `udp_bus.py` z `CodexPedalModes` (ścieżka ustawiona w `e2e.py`).
- Zestawy: e2e, phone, scales, loop, loop_docelowe, prio1, redteam, freeplay, piosenki, jam2, prio2, palce, click, settings_sync, editor, drummer, songband, pedal, drill, improv, nuty (bez silnika: SKIP), progresje, teoria, start, chords. Każdy kończy się „ALL OK” albo „SUMMARY n/n OK” i „JS errors: none”.

## Wdrożenie (z chmury na PC)

1. Skopiuj zmienione pliki do `~/mnt/CodexPedalModes/trener/...`.
2. `md5sum` po stronie PC musi się zgadzać z kopią źródłową.
3. Odśwież przeglądarki. Zmiana w `trener_serwer.py` wymaga restartu serwera (nadzorca).
4. **Restart bez Mikiego** (od 15.11, po jednym ręcznym restarcie nadzorcy): w powłoce urządzenia `touch ~/mnt/CodexPedalModes/restart-trener` (serwer Trenera), `restart-bridge` (most Studio One), `restart-nadzorca` (sam nadzorca, po zmianie jego pliku), `restart-router` (router). Plik znika w ciągu 3 s; potwierdzenie w `CodexPedalModes/supervisor.log`. Bez powłoki urządzenia ten sam pusty plik zapisuje się przez `device_commit_files`.
5. **Git na PC bez Mikiego (od 05.12):** pusty plik `CodexPedalModes/sync-trener` → nadzorca (`sync_repo` w `keystation_supervisor.py`, testy w `test_supervisor.py`) robi `git fetch`; jeśli pliki na dysku są już takie jak `origin/main` (wdrożenie skopiowało je i sprawdziło md5), przesuwa tylko historię (`reset --soft` + `reset`), inaczej `git pull --ff-only`; nic nie kasuje, odmawia przy lokalnych commitach albo konflikcie. Gdy zmienił się `trener_serwer.py` albo `notes_report.py`, sam restartuje Trenera. Wynik (commit, `git status --short`) w `supervisor.log`. Zapis do `.git` przez narzędzia zdalne jest zablokowany, więc to jedyna droga. Ręcznie to samo robi „Trener - aktualizuj z GitHuba.bat” w `CodexPedalModes`. **Pełne wdrożenie z chmury:** testy → `git push` → plik `sync-trener` → w logu `status: clean` → (opcjonalnie) md5 kilku plików.
6. Silnik Spartito (nie ma go w gicie): po `git pull` na PC, gdy zmienił się `spartito.js` albo narzędzie, uruchom w folderze Trenera `python3 tools/spartito_engine.py`.

## Git i GitHub

- Repozytorium: **https://github.com/PanDory1992/trener** (publiczne, decyzja Mikiego 12.11). Nigdy nie commituj `klucz-telefonu.txt`, `trener-dane*.json` ani logów (pilnuje tego `.gitignore`).
- **Folder na PC to klon tego repozytorium** (`origin` = GitHub, gałąź `main`). PC czyta GitHuba bez logowania (repo publiczne), ale **nie może na niego wysyłać**, bo nie ma tam danych logowania.
- **Praca z sesji w chmurze:** dołącz repo (add_repo, dostęp push), sklonuj, zmień, przetestuj, `git push`. Potem na PC: `cd ~/mnt/CodexPedalModes/trener && git pull --ff-only`, czyli wdrożenie. `git status` musi być czysty; sumy md5 sprawdza wtedy sam git.
- **Zmiana zrobiona bezpośrednio na PC:** commit na PC, potem `git bundle create` → do chmury → `git push` stamtąd (albo Miki wysyła z GitHub Desktop).
- Etykieta `v1.8` (commit 9ee9b9b) istnieje tylko lokalnie na PC: proxy chmury blokuje wysyłanie tagów.
- Usuwanie plików w folderze PC (potrzebne gitowi do plików blokad) wymaga zgody Mikiego w danej sesji.

## Znane ograniczenia i pułapki

- Bas „słuchający” decyduje 0,22 s przed uderzeniem, więc reaguje od najbliższego uderzenia. Na iMacu przez Wi-Fi zapas jest mniejszy.
- Trener nie słyszy dźwięku (mikrofonu); słucha tylko MIDI. Od 4.12 to zgodne z celem (bez śpiewu i mikrofonu). Od 1.26 architektura jest wdrożona w pierwszej wersji; najsłabsze miejsca: dowody ze swobodnej gry są ogólne (tempo, ręce, akordy, dynamika), poziomy kompetencji opierają się na prostych progach, palcowanie akordów w Scenie nie jest pokazywane.
- Konfiguracja Studio One nie jest sprawdzana przez Trenera. Zmiana kanałów albo ścieżek po cichu psuje dźwięk zespołu.
- Velocity Keystation: około 9 rozróżnialnych poziomów, a czarne klawisze mają w firmware dziurę 1–40 (łata w routerze). Szczegóły: `claude/keystation-mechanika-przebudowa.md`.
- `degAlt` liczy odległość liter **mod 7**. Błąd mod 12 był w 1.6 i jest test regresji.
- Dwa modele rozpoznawania: stary `theory.recognize` i nowy `chords.identify`. W UI używaj tylko nowego.

## Historia wersji (szczegóły w dokumentach projektu „Spiew”)

| Wersja | Data | Co |
|---|---|---|
| 1.1–1.4 | do 8.11 | Koło, Jam, Piosenki, skale |
| 1.5 | 9.11 | Palce, kostka, powtórki, informacja po próbie, kolory funkcji, klik na kanale 16, synchronizacja okien |
| 1.6 | 10.11 | edytor akordów, `identify`, pedał, klawisze zespołu na kanale 3, bas za akordem |
| 1.7 | 10.11 | luki z Suggestera: To, co trzymam, Co dalej, kadencje, tekst, cofnij, zaznaczanie, pasujące skale, modulacja z akordami wspólnymi, N⁶ i +6, eksport MIDI |
| 1.8 | 10.11 | 33 style, 12 progresji, 4 poziomy perkusisty |
| 2.0.1 | 08.12 | **Całe P0**: kropka stanu ostrzega sama (zapis gry wyłączony, milczy ponad dobę albo zmienił format), Stan pokazuje każde źródło z czasem; test umowy router ↔ serwer na prawdziwych wierszach i sprawdzanie formatu na żywo; w „Co już umiem” link do dowodu (swobodna gra → Zeszyt z tego dnia); w Dzienniku „Gdzie spędzasz czas” (14 dni). Serwer zmieniony: `VERSION = "2.0.1"`. |
| 2.0 | 08.12 | **Początek przebudowy 2.0** (decyzje Mikiego z 08.12). Trener znów widzi twoje granie: serwer czyta dziennik Mega routera (Zeszyt, raport tygodnia, swobodna gra), `/api/health`. Kropka stanu zamiast paska pilota (okno „Stan Trenera”). Uczciwe „Co już umiem”: widziane / powtarza się / stabilne, przy każdym zdaniu dowód. Zapis czasu w miejscach. Jam bez świateł, C58 = podgląd na 4 s. Usunięte Fiszki i „Co gdzie jest”. Serwer zmieniony: `VERSION = "2.0"`. |
| 1.31 | 07.12 | **Trzy style zespołu** (prośba Mikiego): Bebop (szybki swing, ride, bas spacerem, pianino przed taktem na „i” po 2 i 4; jak „Tangerine” Brubecka), Walc manouche (valse musette, la pompe na trzy) i Rumba manouche (bolero, gitara 3-3-2). W pakietach Jazz i Manouche. Perkusja: uderzenie przejścia kończy się z taktem (przy szybkim tempie wychodziło za okrążenie). Serwer bez zmian. |
| 1.30 | 05.12 | **Każdy akord w Trenerze**: klik = słyszysz i widzisz na klawiaturze, pół sekundy myszką = karta jak na Kole (Progresje, Jam, edytor, Piosenki, Koło, Teoria, Graj ze mną, Siłownia, Improwizacja, Nuty docelowe, Nuty, „Co ja gram?”). **Progresje i Jam zgodne**: te same rodziny, role i ustawienia zespołu, wspólne „twoje” progresje. **Biblioteka bez pustych stron**: liczby przy rodzinach, wyjście z pustego wyboru, 6 molowych progresji w Pop i Balladzie. Serwer bez zmian. |
| 1.29 | 04.12 | Decyzje z audytu: powtórki i propozycje tylko na **Wróć do muzyki** (bez Kostki), **najwyżej 5 powtórek dziennie** (najdawniejsze pierwsze), **menu 14 pozycji** (ćwiczenia z wynikiem na jednej stronie **Ćwiczenia** z kafelkami). Serwer bez zmian. |
| 1.28 | 04.12 | **Audyt całości** (dokument `claude/trener-audyt-20261204.md`): strony do czytania z niską klawiaturą; menu bez poziomów ćwiczeń; Plan dnia → **Dziennik** (sesja ćwiczeń zwinięta, na żądanie); Jak to działa w grupach; Piosenki i teksty bez śpiewu; uczciwszy import historii (model ucznia od nowa); 5 umiejętności dostaje dowody (pedał, słownictwo stylu, fraza, wstęp i zakończenie, ćwiczenie), 2 bez źródła nie są proponowane. Serwer bez zmian. |
| 1.27 | 04.12 | **Co gdzie jest**: jedna strona z nowościami od 4.12 (przycisk do każdego miejsca) i mapą całego Trenera z liczbami (ile progresji, stylów, rytmów, gier, przepisów…); znaczek „nowe” w menu, dopóki miejsca nie otworzysz; baner na ekranie startowym. **Swobodna gra nie liczy nut z ćwiczeń** (okna gry w trybach są pomijane); dowody ze swobodnej gry z 1.26 usunięte raz. Serwer bez zmian. |
| 1.26 | 04.12 | **Cała architektura kompetencji** (W-08, W-11–W-22, W-24–W-27, W-29–W-33): pierwszy ekran **Wróć do muzyki** (14 wejść i twoje jamy, najwyżej 3 propozycje z granicy tego, co umiesz, jedna lista powtórek, swobodna gra); **model ucznia** na ukrytym grafie 51 kompetencji, dowody z całego Trenera i ze swobodnej gry (domyślnie włączonej, z podglądem i „Usuń”); **Co już umiem zagrać** z mapą na żądanie; **objazd** po przejściu i po jamie; **10 rytmów akompaniamentu** w Jak zagrać (la pompe, stride, boogie, montuno…); **gry słuchu** (jakość akordu, dom, feel); **frazy stylowe** w Echu; przepisy na **wstęp i zakończenie**; **przypomnienie o ciele**; **Scena**; menu Graj / Zrozum / Ćwicz / Słuch; interfejs bez śpiewu. Serwer bez zmian. |
| 1.25 | 04.12 | **Po jamie** (W-10): po zatrzymaniu Jamu kilka zdań o tym, jak grałeś z zespołem: przed czy za bitem, twoje ósemki wobec swingu zespołu, długość dźwięków, a w manouche la pompe (lewa na 1 i 3, prawa krótko na 2 i 4). W trakcie grania nic. **Strefy rąk w Kole (Akompaniament) i Piosenkach** zamiast dokładnych klawiszy; wszędzie obie ręce mogą grać razem oktawę wyżej albo niżej. Serwer bez zmian. |
| 1.24 | 04.12 | **Strefy rąk i rejestr** w „Graj ze mną” (Progresje → Jak zagrać): bas zagrany prawą ręką albo akord dwie oktawy za wysoko nie liczy się jako zapisany (W-07). **Po złym dźwięku jedno zdanie** w Prowadzę i Bez świateł: co zagrałeś i czego brakuje (W-09); w tempie Trener milczy. **Tempo bez kliku** (T1): przy kliku z taktami ciszy informacja po przejściu mówi, czy w ciszy przyspieszasz albo zwalniasz i o ile. Serwer bez zmian. |
| 1.23 | 04.12 | Pierwszy pakiet architektury kompetencji: **pisownia akordów** literami (Fm7 = F A♭ C E♭, `chordNames` / `chordTone` w `music.js`, w Akordach, Docelowych, przewrotach); **numery w mollu** bez „?” (C♯ w a-moll = 3); Teoria: prowadzenie głosów tylko po prawdziwych dźwiękach, „Numery” bez mieszania stopni z półtonami; **Esc / C60 zatrzymuje granie w trybie**, drugie w ciągu 2 s wraca do Koła; **manouche** w rodzinie jazz + nowy styl „Manouche (la pompe)”; **klik na 2 i 4 i z taktami ciszy**; **14 pakietów stylu** (pole „Wejście” w Jamie); ustawienie `freePlay` domyślnie włączone (analiza swobodnej gry przyjdzie w W-13/W-30). Serwer bez zmian. |
| 1.22 | 01.12 | Nowa zakładka **Teoria** (prośba Mikiego): teoria z *Beginning Jazz Piano* 1–2 uporządkowana w 8 myśli (Numery, Akord, Tonacja, Ruch, Układ, Nad akordem, Rytm, Bas i akompaniament), każda z laboratorium (dźwięk, klawiatura, eksperyment), zasadami, przykładami, zadaniem „Zagraj” bez punktów i drzwiami do trybów. Menu: Teoria pod Kołem. Serwer bez zmian. |
| 1.18–1.21 | 24.11 | Nowa zakładka **Progresje** (prośba Mikiego): jedna baza 107 progresji dla całego Trenera, Biblioteka z rodzinami i piosenkami, Warsztat z czterema soczewkami (Szkielet z warstwami i „Ubierz”, Bas z rodzajami ruchu, Siatka Tonnetz na żywo, Jak zagrać: 7 sposobów z Graj ze mną), Zamień / Pożycz (też w edytorze Jamu), 27 ruchów z przepisem i przykładem przed/po, 10 przepisów krok po kroku, 6 gier + Pętla 5 minut, Album 24 komórek z powtórkami i wykrywaniem w piosenkach, Pedał na zmianę. Koło: karta Progresje → drzwi, strzałki kroków, skale miksolidyjska ♭6 i ♭2 (grupa „Kolory modów”). Plan dnia: panel „Album komórek”. Serwer bez zmian. |
| 1.17 | 15.11 | Nuty: **Zeszyt** (dzisiejsze granie z dziennika routera, w frazach, nutami; nazwij, zapisz, posłuchaj, eksport) i **Śpiewnik** (melodia nagrana z zespołem → kartka z akordami i tekstem, druk). Serwer: `/api/phrases`. Nadzorca (poza Trenerem): pliki `restart-trener` / `restart-bridge` / `restart-nadzorca` restartują bez Mikiego. |
| 1.16 | 15.11 | Nowy tryb **Nuty (Spartito)**, osobno od reszty Trenera: Na żywo (trzymany akord i ostatnie dźwięki zapisane nutami w tonacji) i Czytanie (10 poziomów, serie po 20 kart, czas czytania). Silnik Spartito tylko lokalnie (`tools/spartito_engine.py`). `VERSION` serwera poprawiona z 1.8 na 1.16. Serwer zmieniony: restart nadzorcy. |
| 1.15 | 15.11 | Karta „Twoja dynamika”: trend ręki tydzień po tygodniu (surowa siła, najcichsze 10% / mediana). Router (poza Trenerem): czucie **Moje** (krzywa z gry Mikiego, CLAHE z limitem nachylenia 2,5, plus odszumianie kontekstowe; badanie w `CodexPedalModes/symulacja-krzywej-20261115`), jeden przycisk C53 przełącza czucie po kolei, czas puszczania pedału 60/120/250 ms; Keystation Status 0.5.0. Serwer zmieniony: restart nadzorcy. |
| 1.14 | 14.11 | Nowy tryb **Improwizacja** (prośba Mikiego): lewa jest basem z drabinką 6 wzorów, prawa improwizuje według jednej z 8 zasad, zespół gra pętlę (sama perkusja); osobne poziomy rąk, mapa czasu, rozjazd rąk, swing, przestrzeń, dryf lewej. |
| 1.13.1 | 14.11 | Siłownia: poziom zmienia się raz na całą progresję (oba przebiegi), nie po każdym akordzie (`roundResult` w `drill.js`: średnia, zaliczona tylko gdy każdy akord, rada najsłabszego). Seria = 10 progresji. Pominięty akord = 0. |
| 1.13 | 14.11 | Siłownia: tryb Przewroty (8 etapów, własny poziom), Dowolny przewrót (domyślnie), każda progresja dwa razy (tak samo, w przewrotach albo z septymami), 14 nowych podstawowych progresji (rodzina Podstawy), czytelne „Na dole: X” przy akordach z kreską. |
| 1.12 | 14.11 | Siłownia akordów: Prawdziwe progresje (62, w 10 rodzinach, zestawy w jednej tonacji, dobór do poziomu z powtórkami i nowościami), akordy z kreską, nowe rodzaje akordów (6, m6, °7, +, sus). |
| 1.11.1 | 14.11 | Bez samooceny „Jak poszło?” (Miki jej nie chce); zimny start pomija rewanż; automatyczne przejście do następnej próby dwa razy szybsze (Echo 1,3–1,8 s, Echo dynamiki 1,4–1,9 s, Ze słuchu 1,9 s). |
| 1.11 | 14.11 | Ćwiczenia, etap 2 z `claude/trener-cwiczenia-plan.md`: szczegóły zwinięte (C58), Najpierw zaśpiewaj (Echo, Ze słuchu), zimny start (panel w Planie dnia), Rewanż, wariacje dobrze zagranych motywów, tempo graniczne (Echo), legato (Echo). |
| 1.10 | 14.11 | Ćwiczenia na wspólnym szkielecie: punkty 0–100, osie trudności, pętla błędu i powroty, jedna rada pod werdyktem, serie 10 prób z podsumowaniem (Plan dnia: „Serie dziś”), Teraz/Dalej, jednakowe przyciski; Echo: ręka i fokus; Echo dynamiki: tolerancje Keystation i podgląd na żywo; Siłownia: czas reakcji w wyniku, poprzedni akord na klawiszach; Nuty docelowe: dźwięki akordu na klawiszach, wynik na akord; Ze słuchu: podpowiedź interwałem, więcej trudnych interwałów; Aksak: wykres tempa; pomiar opóźnienia w Ustawieniach. Plan: `claude/trener-cwiczenia-plan.md`. |
| 1.9 | 13.11 | Pasek grania nad klawiaturą (wariant B z `claude/trener-ui-plan.md`): przyciski grania zawsze widoczne w jednym miejscu. Jam: style z listy zamiast 34 kart, rzadkie ustawienia zwinięte, „Dlaczego?” zwinięte. Piosenki: jeden wybór „Kto gra”, akompaniament podglądu zwinięty, krótsza lista piosenek. |
| 1.8.2 | 12.11 | Piosenki: zespół gra piosenkę od razu (perkusja i bas albo cały zespół), bez przechodzenia do Jamu. Style w grupach przeniesione do `grooves.js` (`GROOVE_GROUPS`). |
| 1.8.1 | 12.11 | Trener nie gra już na kanale 1: wszystko z pianina idzie na kanał 3 (prośba Mikiego: nuty Trenera biły się z jego grą). W Jamie zniknęło pole „Klawisze zespołu osobno”. Serwer bez zmian (`VERSION` dalej 1.8). |

Dokumenty projektu: `trener-1.1-kolo-i-jam`, `trener-1.3-prio1`, `trener-1.4-piosenki-skale-jam`, `trener-1.5-palce-prio2`, `trener-1.6-edytor-akordow` (zawiera też 1.7 i 1.8), `trener-okiem-pianisty` (ocena i zalecenie zamrożenia), `studio-one-uszy`, `keystation-mechanika-przebudowa`.

## Inne części systemu (poza tym folderem)

- **Repozytoria na GitHubie (13.11.2026):** router, nadzorca, szyna, krzywe velocity, źródła wtyczek Uszy i Keystation Status oraz kopia `studio-one-setup` (most MIDI) → **PanDory1992/keystation-router** (README po polsku). Most MCP do Studio One → **PanDory1992/studio-one-mcp** (fork, gałąź `miki-0.4` = wersja 0.4.0 + poprawki, opis w `MIKI.md`; bez narzędzi `uszy_*`, Uszy nieużywane). PC nie ma uprawnień do wysyłania; wysyłka idzie z chmury (paczka gita z PC → `add_repo` → push).

- `CodexPedalModes/pedal_router.py` z testami `test_pedal_router.py`, `udp_bus.py` z `test_udp_bus.py`, krzywe `velocity-map*.json`.
- **Uszy (VST3, Rust/nih-plug):**
  - źródła w `CodexPedalModes/uszy-plugin/zrodla`;
  - budowanie: cross-kompilacja `x86_64-pc-windows-gnu`, bundle `.vst3`;
  - instalator: „Zainstaluj Uszy.bat”.
- **Most Studio One (MCP):** `C:\Users\mikit\.codex\.chatgpt-projects\g-p-6abc34ebd594819193b82e8c4aa00777\output\studio-one-setup\studio-one-mcp-upstream`, z narzędziami `uszy_*` i poprawką kanałów o tej samej nazwie (zapisane w gałęzi `miki-poprawki`, commit a24b7cf). Instalacja: „Zainstaluj most.bat”.
