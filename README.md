# REUP — Read English. Understand Polish.

Czytnik EPUB z lokalnym słownikiem EN → PL, przeznaczony głównie na **Androida** (telefon i tablet). Działa jako aplikacja instalowana z przeglądarki (PWA), **offline** i **bez serwera**: książki, postęp i słownik zostają na urządzeniu, a aplikacja nie wysyła żadnych zapytań do zewnętrznych serwerów. Konta i synchronizacji nie ma; przenoszenie między urządzeniami odbywa się przez kopię zapasową.

## Co nowego w v0.5.3: utwardzenie

Wersja bez nowych funkcji czytania: ma chronić dane i ułatwiać szukanie błędów.

- **Bezpieczeństwo danych.** W ⚙ → Kopia zapasowa jest teraz status „Ostatnia kopia: nigdy / dziś / 12 dni temu (lekka, udostępniona)”. Kopię można **udostępnić przez systemowe menu** (Dysk Google, e-mail, komunikator) zamiast zapisywać w folderze Pobrane (przełącznik „Sposób zapisu kopii”; gdy system nie obsługuje udostępniania plików, zostaje zapis w Pobranych, a nieudane udostępnienie zapisuje plik w Pobranych automatycznie). W bibliotece pojawia się **przypomnienie o kopii**: po 7 dniach od pierwszych danych, jeśli nie ma żadnej kopii, a potem co 30 dni. „Później” wycisza je na 7 dni.
- **Ekran diagnostyczny** (⚙ → Diagnostyka): „Pokaż informacje diagnostyczne” → „Kopiuj”. Raport zawiera wersję, przeglądarkę, stan słownika, liczniki bazy (książki, okładki, trudne słówka), ustawienia Rozgrzewki, datę ostatniej kopii i **ostatnie błędy** (przetrwają odświeżenie). **Nie zawiera** tytułów książek, ich tekstów ani Twoich słówek. Wklej go do wiadomości, gdy coś nie działa.
- **Testy na GitHubie** (niżej): po każdym wysłaniu kodu uruchamiają się testy, także na prawdziwych bibliotekach `epub.js` i `idb`.
- **Podział `main.js` na moduły** (18 plików, patrz „Struktura kodu”) bez zmiany działania.

### Testy na GitHubie (jednorazowa konfiguracja, krok po kroku)

Plik `.github/workflows/test.yml` jest już w projekcie. Wystarczy wysłać kod źródłowy na GitHuba:

1. `cd ~/reup`, `npm install` (to też utworzy plik `package-lock.json`).
2. `npm run deploy -- --repo git@github.com:TWOJ_LOGIN/reup.git --source` — wyśle słownik na stronę oraz **kod źródłowy** (bez słownika, bez surowej bazy i bez analiz książek) na gałąź `main`.
3. W przeglądarce otwórz `https://github.com/TWOJ_LOGIN/reup` → zakładka **Actions**. Zobaczysz przebieg „Testy”; trwa kilka minut.
4. Zielony znaczek ✓ = wszystko przeszło. Czerwony ✗ = kliknij przebieg, potem nieudany krok i **skopiuj mi ostatnie linie komunikatu**. Pierwszy przebieg testów e2e na prawdziwych bibliotekach może wskazać różnice względem atrap (to ich zadanie).

Kroki testu: kontrola modułów (`npm run check`), testy jednostkowe, testy przeglądarkowe z atrapami, `vite build` oraz testy e2e na zbudowanej aplikacji.

### Struktura kodu (`src/`)

| Plik | Zadanie |
|---|---|
| `main.js` | punkt wejścia: podpięcie zdarzeń, start |
| `state.js`, `env.js`, `dom.js` | wspólny stan `S`, wersja i słownik, pomocnicze funkcje DOM |
| `library.js`, `covers.js` | biblioteka, import, okładki |
| `reader.js`, `toc-ui.js`, `progress.js`, `wakelock.js` | czytnik, spis treści i suwak, zapis pozycji, ekran nie gaśnie |
| `translation.js`, `hardwords.js`, `gate.js` | okno tłumaczenia, trudne słówka, Rozgrzewka |
| `appearance-ui.js`, `layers.js` | wygląd, przycisk „Wstecz” (warstwy historii) |
| `settings.js`, `backup-ui.js`, `diagnostics-ui.js`, `pwa.js` | ustawienia, kopia zapasowa, diagnostyka, instalacja |
| `dictionary.js`, `lemma.js`, `phrases.js`, `quiz.js`, `appearance.js`, `backup.js`, `diagnostics.js`, `toc.js` | logika bez interfejsu (testowana jednostkowo) |

`npm run check` sprawdza, czy żaden moduł nie używa nazwy, której nie ma, ani nie importuje nieistniejącego eksportu.

## Wcześniej: v0.5.2

- **Poprawka:** słowa tuż przy górnej i dolnej krawędzi ekranu można już tłumaczyć. Pasek (powrót, spis treści, wygląd) przy czytaniu bez pasków przywołujesz dotknięciem **pustego miejsca** (przerwa między liniami, margines) albo **stopki z postępem** pod tekstem; chowasz go dotknięciem pustego miejsca.

## Co nowego w v0.5.1: uzupełnianie słownika z książek

Do Krumeto brakuje m.in. słów funkcyjnych (`the`, `I`…) oraz rzadkich i archaicznych słów z czytanych książek. v0.5.1 daje **lokalne narzędzie do znalezienia braków w konkretnej książce** i sposób dopisania tłumaczeń do **bazy własnej** (`public/dictionary/own.json`, która ma pierwszeństwo przed Krumeto, ale uzupełnienia dotyczą wyłącznie słów, których Krumeto nie zna).

- `npm run analyze-book -- książka.epub` czyta EPUB **na Twoim komputerze** (książka nigdzie nie jest wysyłana), liczy pokrycie słownikiem i zapisuje listę brakujących słów w paczkach po 200 (`missing-1.json`…). Pomija imiona własne, grupuje formy jednego słowa (`scribble`/`scribbled`/`scribbling`), domyślnie bierze słowa występujące ≥ 2 razy (rzadsze osobno w `rare.json`).
- `npm run merge-own -- paczka.json` dopisuje przetłumaczoną paczkę do `own.json`: **nie rusza wpisów ręcznych**, pomija słowa, które Krumeto już zna, usuwa formy, które zasłoniłyby Krumeto, robi kopię poprzedniej wersji (`data-source/backups/`); z `--dry-run` tylko pokazuje, co by zrobił.
- Wpisy dodane tą drogą mają `"auto": true` i w oknie tłumaczenia widnieje etykieta **„Uzupełnienie · tłumaczenie automatyczne”**. Format `own.json` rozszerzono o pole `forms` (odmienione formy wskazują wpis, np. `scribbled → scribble`). **Nie biorą udziału w Rozgrzewce** (pytania są tylko z Krumeto).
- Tłumaczenia automatyczne przygotowuje model (nie słownik), więc **nie ma za nie gwarancji jak za Krumeto**: rzadkie, archaiczne i wieloznaczne słowa mogą być przetłumaczone nietrafnie. Warto je przejrzeć i poprawić w `own.json`.

### Jak to zrobić (krok po kroku)

1. `cd ~/reup`, `node -v` (≥ 22.13), `npm install`. Zalecane (dokładniejsze pokrycie dzięki formom): `npm run remap && npm run build-dictionary`.
2. `npm run analyze-book -- ~/Pobrane/ksiazka.epub` — wypisze m.in. pokrycie i najczęstsze braki; pliki trafią do `data-source/analysis/ksiazka/`.
3. Przekaż tłumaczącemu pliki `missing-1.json`, `missing-2.json`… (**nie samą książkę**). Zawierają listę słów, liczbę wystąpień i **krótkie zdanie przykładowe z książki**; jeśli nie chcesz ich ujawniać: `npm run analyze-book -- ksiazka.epub --no-context` (tłumaczenie będzie wtedy mniej pewne).
4. Otrzymane pliki `translations-N.json` zapisz w `data-source/extra/` i dla każdego: `npm run merge-own -- data-source/extra/translations-1.json --dry-run` (podgląd), potem to samo bez `--dry-run`.
5. `npm run dev` — sprawdź słowa z książki (etykieta „Uzupełnienie · tłumaczenie automatyczne”).
6. `npm run deploy -- --repo git@github.com:TWOJ_LOGIN/reup.git` i „Odśwież” na telefonie.

Format paczki do tłumaczenia (wejście) i uzupełnień (wynik) — przykłady:

```json
{ "format": "reup-missing-words", "book": { "title": "…" }, "batch": 1, "of": 3,
  "words": [ { "id": 7, "forms": { "scribbled": 2, "scribbling": 1 }, "count": 3, "baseGuesses": ["scribble"], "sentence": "She scribbled a note." } ] }
```
```json
{ "entries": [ { "word": "scribble", "translations": ["bazgrać", "gryzmolić"], "pos": ["verb"],
    "forms": [ { "form": "scribbled", "code": "past" }, { "form": "scribbling", "code": "ing" } ] } ] }
```

Kody form: `pl` liczba mnoga, `past` czas przeszły, `pp` imiesłów przeszły, `ing` forma -ing, `3sg` 3. osoba, `comp`/`sup` stopień wyższy/najwyższy, `part` imiesłów, `arch` archaiczna, `alt` wariant pisowni.

## Wcześniej: v0.5

- **Trudne słówka**: w oknie tłumaczenia przy każdym wyniku jest przycisk **„☆ Trudne”** (dodaje hasło podstawowe albo wyrażenie, ze zdaniem z książki i tytułem). Lista: ⚙ → Rozgrzewka → **Trudne słówka…** (słowo, tłumaczenie, zdanie, usuwanie).
- **Rozgrzewka przed czytaniem**: po dotknięciu okładki pytanie „Co oznacza to słowo?” (4 odpowiedzi + „Nie wiem”). Pierwsze słowo pochodzi z Twojej listy trudnych (ze zdaniem z książki); **dobra odpowiedź otwiera książkę**, a przy złej odpowiedzi (albo „Nie wiem”) aplikacja pokazuje poprawną i **losuje inne słowo ze słownika**. Złe odpowiedzi (zmyłki) pochodzą z innych haseł tej samej części mowy i podobnej częstości, nigdy nie są tłumaczeniem pytanego słowa.
- **Ustawienia** (⚙ → Rozgrzewka): włączona domyślnie, **liczba pytań** (1–5, domyślnie 1), **kiedy pytać** (przy każdym otwarciu / raz na 12 godzin — domyślnie / raz na dobę), **trudność słów ze słownika** (łatwe / średnie — domyślnie / trudne). Przycisk × albo „Wstecz” wraca do biblioteki bez czytania. Gdy nie da się ułożyć pytania (np. brak słownika Krumeto), książka otwiera się bez bramki.
- Do **trudności** używana jest częstość słów z bazy Krumeto (`zipf`); bez niej tylko poziomy CEFR (mała pula ok. 7 tys. słów).
- **Kopia zapasowa** obejmuje listę trudnych słówek i ustawienia Rozgrzewki (scalanie po haśle, bez duplikatów).
- Baza przeglądarki: wersja 4 (magazyn `hardWords`), migracja automatyczna.
- **Podgląd pytań ze słownika** przed użyciem: `npm run quiz-sample` (niżej).

Zasady projektu: w punkcie 14 założeń dopuszczono jeden wyjątek — opcjonalną bramkę słówek (bez punktów, rankingów, osiągnięć, statystyk i „serii”); patrz `ROADMAP.md`.

### Aktualizacja do v0.5 (krok po kroku)

1. `cd ~/reup`, sprawdź `node -v` (≥ 22.13), potem `npm install`.
2. Sprawdź surową bazę: `ls -lh data-source/krumeto/krumeto.sqlite`. Jeśli jej nie ma: `npm run setup -- /ścieżka/do/krumeto-data-RRRR-MM-DD.sqlite.zst --no-start` (i pomiń krok 3).
3. `npm run remap` — powinno wypisać m.in. „Częstość słów (zipf): kolumna zipf”.
4. `npm run build-dictionary` — słownik zyska pole `z` (częstość) i formy odmienione; sprawdź rozmiar: `ls -lh public/dictionary/krumeto.json`.
5. **Oceń jakość pytań**: `npm run quiz-sample -- --n 30 --difficulty medium` (też `easy`, `hard`). Skrypt wypisuje wielkość puli oraz pytania; poprawna odpowiedź ma `*`. Jeśli coś wygląda źle (dziwne tłumaczenia, zbyt łatwe zmyłki), wklej mi kilka linii.
6. `npm run dev`: dodaj kilka słów przyciskiem „☆ Trudne”, otwórz książkę i przejdź Rozgrzewkę.
7. Wdróż: `npm run deploy -- --repo git@github.com:TWOJ_LOGIN/reup.git`, po 2 minutach `npm run check-site -- https://TWOJ_LOGIN.github.io/reup/`, a na telefonie dotknij „Odśwież” przy banerze nowej wersji.

## Wcześniej: v0.4

- **Prawdziwe formy odmienione z Krumeto** (`things`, `went`, `gone`, `remembered`, `children`…) zamiast zgadywania regułami; wyniki podpisane („Forma podstawowa: thing (liczba mnoga)”). Wymaga przebudowy słownika (niżej).
- **Motywy**: jasny, sepia, ciemny, **czarny (OLED)** i Auto (według systemu). Dotyczą całej aplikacji i tekstu książki.
- **Wygląd tekstu** (przycisk **Aa**): krój, interlinia, marginesy, rozmiar; zmiany na żywo, zapamiętywane i zapisywane w kopii zapasowej.
- **Spis treści** (☰) i nazwa bieżącego rozdziału na pasku; **suwak postępu** do szybkiego skoku w książce.
- **Przycisk „Wstecz”** Androida zamyka kolejno tłumaczenie, spis, wygląd lub ustawienia, a z czytnika wraca do biblioteki.
- **Ekran nie gaśnie podczas czytania** (można wyłączyć w ⚙).
- Z v0.3 bez zmian: instalacja jako aplikacja, czytanie bez pasków systemu, przesunięcie palcem, okładki, kopia zapasowa, Wiktionary, wyrażenia, offline.

Plan kolejnych wersji i odłożone pomysły: `ROADMAP.md`.

### Aktualizacja do v0.4: formy odmienione (krok po kroku)

1. `cd ~/reup` (lub folder projektu) i ustaw Node ≥ 22.13 (`node -v`).
2. `npm install`.
3. Sprawdź, czy masz surową bazę: `ls -lh data-source/krumeto/krumeto.sqlite` (ok. 3 GB). Jeśli nie ma pliku: `npm run setup -- /ścieżka/do/krumeto-data-RRRR-MM-DD.sqlite.zst --no-start`.
4. `npm run remap` — powinno wypisać „Formy odmienione: tabela forms + form_lead”.
5. `npm run build-dictionary` — powinno wypisać „Formy odmienione: zapisano N” (kilkadziesiąt do kilkuset tysięcy) oraz rozmiar pliku. Linia „Tagi bez podpisu” pokazuje tagi Wiktionary, które nie dostały polskiego opisu (forma i tak działa, tylko bez podpisu w nawiasie).
6. `npm run dev` i sprawdź słowa: `things`, `went`, `gone`, `remembered`, `children` — pod wynikiem ma być „Forma podstawowa: … (…)”.

## Szybki start na komputerze

Wymagania: **Node.js ≥ 22.13** (`node -v`) i npm.

```bash
npm install                  # po aktualizacji z v0.2 trzeba to powtórzyć (nowa zależność: jszip)
npm run setup -- "/ścieżka/do/krumeto-data-RRRR-MM-DD.sqlite.zst"    # jednorazowo: buduje słownik i uruchamia czytnik
npm run dev                  # kolejne uruchomienia → http://localhost:5173
```

Szczegóły przygotowania słownika (w tym `check-word`, `remap`, ręczne mapowanie): sekcja „Słowniki”.

**Aktualizacja z v0.2 / v0.1:** dane (książki, postęp) są przypisane do **adresu strony** (np. `localhost:5173`), nie do folderu. Uruchom v0.3 pod tym samym adresem, a biblioteka przeniesie się automatycznie (baza przejdzie na wersję 3). Przed aktualizacją **zrób kopię plików EPUB**. Po aktualizacji przebuduj słownik: `npm run remap && npm run build-dictionary` (linki do Wiktionary z danych źródłowych; bez tego działają adresy standardowe).

## Instalacja na telefonie / tablecie z Androidem

Aplikację trzeba wystawić pod adresem **HTTPS** (Chrome nie instaluje PWA ani nie uruchamia service workera na zwykłym `http://` w sieci lokalnej).

1. `npm run build` — powstaje katalog `dist/` (aplikacja + słownik).
2. Wystaw `dist/` na dowolnym **hostingu statycznym** z HTTPS, np. Netlify (przeciągnij `dist/` na stronę „Deploy manually”), Cloudflare Pages lub GitHub Pages. Aplikacja używa ścieżek względnych, więc może stać też w podkatalogu. Serwer nie przetwarza żadnych danych.
3. Na telefonie otwórz adres w **Chrome**, poczekaj chwilę (pobierze się aplikacja i słownik, 2–3 MB), potem menu ⋮ → **Zainstaluj aplikację** (albo „Dodaj do ekranu głównego”). Ikona REUP pojawi się na ekranie głównym; od teraz aplikacja działa offline.
4. Aktualizacja: po wystawieniu nowej wersji aplikacja pokaże baner „Dostępna nowa wersja REUP — Odśwież”.

### Instalacja nie jest oferowana? (diagnoza)

1. **Menu Chrome ⋮**: powinna być pozycja **„Zainstaluj aplikację”**. Samo „Dodaj do ekranu głównego” (bez słowa „aplikację”) zwykle oznacza zwykły skrót, a nie instalację. Chrome **nie zawsze sam pokazuje okienko** instalacji, dlatego REUP ma też własny przycisk **„Zainstaluj”** na ekranie biblioteki (pojawia się, gdy Chrome uzna aplikację za instalowalną; znika po instalacji i w trybie zainstalowanej aplikacji).
2. Używaj **Chrome** na Androidzie (nie przeglądarki wbudowanej w inną aplikację, np. Messenger) i adresu **https**.
3. Sprawdź stronę z zewnątrz: `npm run check-site -- https://TWOJ_LOGIN.github.io/reup/` — wypisze, czego brakuje (manifest, ikony 192/512, service worker, słownik, dokumenty licencyjne).
4. Dokładna przyczyna z poziomu Chrome: na komputerze otwórz stronę w Chrome → F12 → **Application → Manifest**; sekcja *Installability* wymienia powody, dla których instalacja jest niedostępna (albo `chrome://inspect` z telefonu).
5. Po zmianach na stronie wyczyść dane witryny w Chrome na telefonie (⋮ → Informacje → Ustawienia witryny) i otwórz adres ponownie — Chrome może pamiętać stary manifest.

**Test przed hostingiem (bez publikowania):** podłącz telefon kablem, włącz debugowanie USB, w Chrome na komputerze otwórz `chrome://inspect` → „Port forwarding”, dodaj `4173 → localhost:4173`, uruchom `npm run build && npm run preview`, a na telefonie otwórz `http://localhost:4173`. Dla Chrome to adres „bezpieczny”, więc instalacja i tryb offline działają.

### Publikacja na GitHub Pages jednym poleceniem

Wymagania: zainstalowany `git`, konto na github.com i **puste, publiczne repozytorium** (np. `reup`), do którego Twój komputer ma prawo zapisu (zalogowanie: dla HTTPS **token osobisty** zamiast hasła albo klucz SSH). Słownik musi być już zbudowany, a w `data-source/krumeto/` muszą leżeć dokumenty licencyjne Krumeto (potem `npm run build-dictionary`): **`THIRD_PARTY_NOTICES.txt`** (na serwerze Krumeto: `https://krumeto.com/third-party-notices.txt`, link „third-party notices” na stronie Sources; nazwa z małych liter i myślnikami też jest rozpoznawana) oraz **`LICENSE-DATA.md`** (wg strony Data leży „obok” pliku `.sqlite.zst`, czyli w `https://krumeto.com/dumps/`; dokładny adres do potwierdzenia). Pobranie: `cd data-source/krumeto && curl -fLO https://krumeto.com/third-party-notices.txt && curl -fLO https://krumeto.com/dumps/LICENSE-DATA.md`.

```bash
npm run deploy -- --repo TWOJ_LOGIN/reup          # pierwszy raz
npm run deploy                                    # kolejne razy
```

Skrypt: sprawdza `dist` (w tym obecność słownika i dokumentów licencyjnych — bez nich **odmawia**, chyba że dodasz `--allow-missing-notices`), buduje aplikację, pyta o potwierdzenie (strona jest publiczna), opcjonalnie wysyła kod źródłowy na `main` (pomija duże dane: surowy `.sqlite`, `krumeto.json`; blokuje pliki >100 MB), wysyła `dist` na gałąź `gh-pages` (z `.nojekyll`; ta gałąź jest za każdym razem nadpisywana) i wypisuje adres `https://TWOJ_LOGIN.github.io/reup/`. Przy skrócie `login/repo` skrypt wykrywa działający klucz SSH do GitHuba i używa adresu `git@github.com:login/repo.git` (wymuszenie: `--ssh` / `--https`); można też podać pełny adres. Samo SSH **nie pozwala założyć repozytorium** — utwórz je na github.com albo użyj `--create` (wymaga `gh`). Opcje: `--source` / `--no-source`, `--create` (utworzy repozytorium przez GitHub CLI `gh`, jeśli jest zalogowane), `--dry-run` (pokazuje plan, niczego nie zapisuje), `--yes`, `--no-build`.

Jednorazowo musisz **włączyć Pages**: repozytorium → Settings → Pages → Source „Deploy from a branch”, gałąź `gh-pages`, katalog `/ (root)` (skrypt spróbuje zrobić to sam, jeśli masz `gh`; nie jest to sprawdzone). Po minucie–dwóch strona jest dostępna; na telefonie: Chrome → ⋮ → Zainstaluj aplikację. Skrypt przetestowano na lokalnym repozytorium udającym GitHuba (gałąź, `.nojekyll`, nadpisywanie, blokady), **nie na prawdziwym GitHubie**.

> **Uwaga prawna:** wystawienie aplikacji publicznie oznacza **rozpowszechnianie zredukowanej bazy Krumeto** (CC BY-SA 4.0): atrybucja, pliki `THIRD_PARTY_NOTICES.txt` i `LICENSE-DATA.md` (muszą trafić do `public/dictionary/` — robi to `build-dictionary`, jeśli leżą obok pobranego pliku), oznaczenie zmian i udostępnienie adaptacji na tej samej licencji. Ekran „Licencje i źródła” w aplikacji wyświetla te dokumenty i ostrzega, gdy ich brakuje. Możliwość komercyjnego użycia nie zwalnia z tych warunków. Nie jestem prawnikiem; przed publicznym udostępnieniem sprawdź obowiązki w dokumentach źródła.

## Kopia zapasowa i przenoszenie biblioteki

⚙ (w bibliotece) → **Kopia zapasowa**. Dane są tylko na tym urządzeniu: wyczyszczenie danych przeglądarki, odinstalowanie Chrome albo utrata telefonu oznacza utratę biblioteki, a przeglądarka może też sama usunąć dane przy braku miejsca. Ekran pokazuje, czy przeglądarka obiecała trwałe przechowywanie (`Poproś o trwałe przechowywanie`), i ile miejsca zajmują dane.

- **Zapisz kopię lekką** → `reup-kopia-lekka-RRRR-MM-DD.json` (kilka KB): lista książek (tytuł, autor, odcisk pliku), postęp i rozmiar tekstu. Bez plików EPUB.
- **Zapisz kopię pełną** → `reup-kopia-pelna-RRRR-MM-DD.zip`: dodatkowo pliki EPUB. Może być duża (setki MB); na telefonie bywa, że brakuje pamięci — aplikacja ostrzega powyżej 150 MB.
- **Wczytaj kopię…**: przyjmuje oba formaty. Książka, którą już masz, dostaje postęp z kopii tylko jeśli jest on **nowszy** (późniejszy czas czytania; przy równym — większy postęp). Brakujące książki z kopii pełnej są dodawane (po sprawdzeniu sumy kontrolnej). Przy kopii lekkiej postęp **czeka** na książkę: lista „Czekają na książki” w ustawieniach, a po dodaniu pliku EPUB postęp zostaje przypisany automatycznie (rozpoznanie po odcisku pliku, nie po nazwie).

Pliki trafiają do folderu **Pobrane** na Androidzie; przenieś je e-mailem, przez dysk w chmurze albo kablem.

## Słowniki

Kolejność w oknie tłumaczenia: **baza własna → Krumeto**. Etykieta pokazuje, z którego źródła pochodzi wynik.

### Krumeto (EN → PL)

Krumeto (krumeto.com) deklaruje dane adaptowane m.in. z Wiktionary i innych źródeł, udostępnione na licencji **CC BY-SA 4.0**; składowe (m.in. Tatoeba, Open English WordNet, CEFR-J, Octanove, wordfreq, CMUdict) mają własne licencje.

> **Archiwum v0.2 nie zawiera danych Krumeto.** Dane Krumeto to plik **SQLite skompresowany zstd** (wg krumeto.com/data: ok. 793 tys. haseł, 998 tys. tłumaczeń na różne języki), którego nie widziałem, więc **nie znam jego schematu ani zakresu tłumaczeń EN→PL**. Import jest sterowany zapytaniem SQL w `mapping.json` (`npm run setup` próbuje je wygenerować automatycznie — patrz „Szybki start”; ręcznie poniżej). W v0.1 skrypt pobierał dane z innego repozytorium (`dict-eng-pol-json`, GPL); nie ma podstaw, by uznawać je za Krumeto (inna licencja niż w założeniach), więc v0.2 już go nie pobiera.

Przygotowanie bazy ręcznie (Node.js ≥ 22.13 dla SQLite; plik `.zst` rozpakuj `zstd -d`):

1. Skopiuj plik SQLite do `data-source/krumeto/` (np. `krumeto.sqlite`) wraz z jego dokumentami licencyjnymi (`LICENSE`, `README.md`).
2. `npm run inspect-dictionary -- data-source/krumeto/krumeto.sqlite` — wypisze tabele, kolumny, liczby wierszy i przykładowe wiersze.
3. Skopiuj `mapping.example.json` jako `mapping.json` i wpisz w `query` zapytanie `SELECT`, które wybiera tylko tłumaczenia EN→PL i zwraca kolumny `word`, `meaning` oraz opcjonalnie `pos`, `level` (może być jeden wiersz na tłumaczenie — znaczenia tego samego hasła są scalane). Przykład w pliku używa **wymyślonego** schematu.
4. Skopiuj `SOURCE.example.json` jako `SOURCE.json` i uzupełnij autorów, licencję, datę pobrania.
5. `npm run build-dictionary`.

Do przeglądarki trafia tylko wynik (`public/dictionary/krumeto.json`), nie sam plik SQLite, więc rozmiar aplikacji zależy od tego, ile haseł EN→PL zwróci zapytanie — skrypt wypisuje liczbę haseł i rozmiar. Zapytanie jest wykonywane na bazie otwartej tylko do odczytu; dopuszczane są wyłącznie `SELECT`/`WITH`.

Build zostawia pojedyncze słowa angielskie oraz wyrażenia 2–4-wyrazowe, każde z co najmniej jednym polskim tłumaczeniem (do 8 znaczeń), częścią mowy i poziomem; zachowuje wyrażenia 2–4-wyrazowe na osobnej liście, odrzuca hasła bez tłumaczenia i rekordy niepoprawne, scala duplikaty, wypisuje statystyki, zapisuje `SOURCE.json` jako `meta` w `krumeto.json` i kopiuje `LICENSE`/`README.md` źródła do `public/dictionary/`.

Alternatywnie (pliki JSON, jak w v0.1) wrzuć do tego katalogu `*.json` — tablica lub obiekt rekordów:

```json
{ "word": "enter", "meaning": ["wchodzić", "wpisywać"], "partOfSpeech": ["verb"], "level": "A1" }
```

Aliasy pól i `normalizeEntry()`: `scripts/lib/build.mjs`.

### Formy odmienione

Krumeto zawiera tylko hasła w formie podstawowej (w Twoim pliku: 43 247 haseł, bez `things`, `went`, `remembered`). Dlatego czytnik rozpoznaje formy sam (`src/lemma.js`):

- **czasowniki nieregularne** — tablica ok. 200 form (`went, gone, was, been, had, written, thought, found…`);
- **reguły**: liczba mnoga / 3. os. (`-s, -es, -ies, -ves`), `-ed`, `-ing` (także `lying → lie`, `running → run`, `hoping → hope`), stopniowanie (`-er, -est`), przysłówki (`-ly, -ily, -ically, -ably → -able`), skróty (`'s`, `n't`), nieregularne rzeczowniki/przymiotniki (`men, children, better…`).

Żeby nie zgadywać na ślepo: dopasowanie jest uznawane tylko, gdy hasło **istnieje w słowniku i ma zgodną część mowy** (`-ed`/`-ing` → czasownik; `news` nie jest formą od `new`). Jeśli słowo istnieje wprost i może być też formą innego hasła (`running`, `left`, `found`, `saw`), pokazywane są **oba odczyty**. Przysłówek lub stopień wyższy istniejący wprost (`quickly`) nie dostaje dodatkowego odczytu. Kolejność źródeł: baza własna (to samo słowo) → Krumeto (słowo i formy podstawowe) → baza własna (formy podstawowe, rezerwa).

Czego to **nie** załatwia: jeśli hasła podstawowego nie ma w Krumeto EN→PL, tłumaczenia nie będzie — np. `suitable` nie ma polskiego tłumaczenia w źródle, więc `suitably` też go nie dostanie. Sprawdzisz to poleceniem `npm run check-word -- suitable` (pokazuje, jakie języki ma hasło w bazie źródłowej). Brak hasła w słowniku to dane, nie błąd rozpoznawania.

### Wyrażenia wielowyrazowe

Po kliknięciu słowa czytnik sprawdza kontekst akapitu i szuka wyrażeń, w których to słowo uczestniczy (2–4 wyrazy):

- wyrazy obok siebie, z odmienionym czasownikiem: `looked after`, `finds out`, `looking after`, `gave up`, `takes care of`;
- czasowniki frazowe z dopełnieniem w środku: `look it up`, `look the word up` (dopełnienie to zaimek albo rodzajnik + słowo; kliknięcie samego „it” wyrażenia nie pokazuje);
- nie łączy wyrazów przez granicę zdania (`Look. After that…` ≠ `look after`) ani przez dłuższy odstęp (`look at the sky up there` ≠ `look up`).

W oknie tłumaczenia wyrażenie jest pokazane **przed** samym słowem („Wyrażenie: look after (w tekście: „looked after”)”), a tłumaczenie samego słowa pozostaje poniżej — nic nie jest wybierane za Ciebie. Możesz też **zaznaczyć kilka słów** (2–4), by wyszukać wyrażenie wprost. Wyrażenia pochodzą z Krumeto (osobna lista `phrases` w `krumeto.json`) oraz z bazy własnej (wpisy z `word` złożonym z kilku słów, np. `"give up"`); baza własna ma pierwszeństwo.

**Po aktualizacji przebuduj słownik** (stary `krumeto.json` nie ma listy wyrażeń; aplikacja z nim działa, ale wyrażeń nie rozpozna):

```bash
node --no-warnings scripts/build-dictionary.mjs
```

Skrypt wypisze „Wyrażenia wielowyrazowe: N”. Jeśli N = 0, w źródle nie ma wyrażeń z polskim tłumaczeniem albo zapytanie w `mapping.json` ich nie zwraca — sprawdź `npm run check-word -- "look after"`. Bez surowego pliku SQLite w `data-source/krumeto/` trzeba najpierw uruchomić ponownie `npm run setup`. Czego **nie** obejmuje: wyrażeń z lukami dłuższymi niż dopełnienie (`look the old dusty word up`), wyrażeń dłuższych niż 4 wyrazy oraz idiomów, których nie ma w źródle.

### Linki do Wiktionary

Krumeto prosi o zachowanie odnośnika do hasła w Wiktionary. Przy każdym wyniku z Krumeto (słowo, forma podstawowa, wyrażenie) jest link „Wiktionary ↗”: adres z danych (jeśli `npm run build-dictionary` znalazł w bazie kolumnę z adresem i różni się od standardowego), a w przeciwnym razie standardowy `https://en.wiktionary.org/wiki/<hasło>#English`. Akceptowane są tylko adresy `https` w domenie `wiktionary.org`. Link otwiera zewnętrzną stronę dopiero po dotknięciu (aplikacja sama niczego stamtąd nie pobiera). Po zmianie schematu: `npm run remap`, potem `npm run build-dictionary`. **Sprawdź w `THIRD_PARTY_NOTICES.txt` od Krumeto, czy ten sposób spełnia wymóg w Twoim przypadku** — nie rozstrzygam tego prawnie.

### Baza własna

`public/dictionary/own.json` — przykładowe tłumaczenia ze zdaniami (47 haseł, napisane na potrzeby projektu), oddzielona od Krumeto. Dopisywanie haseł = edycja tego pliku; nie wymaga ruszania Krumeto. Format:

```json
{ "word": "bank", "translations": ["bank", "brzeg (rzeki)"], "pos": ["noun"],
  "examples": [{ "en": "We sat on the bank of the river.", "pl": "Siedzieliśmy na brzegu rzeki." }] }
```

## Testy

```bash
npm test                      # jednostkowe (m.in. analiza książek, scalanie uzupełnień): formy, wyrażenia, słownik, SQLite, odcisk SHA-256, kopia zapasowa, Wiktionary
npx playwright install chromium
npm run test:browser          # PWA (instalowalność wg Chrome), offline + aktualizacja, smoke (desktop), mobile (Pixel 7, dotyk), wygląd/spis/suwak/„Wstecz”, Rozgrzewka i trudne słówka
npm run test:e2e              # na prawdziwych epub.js/idb (patrz niżej)
```

| Obszar | Jak sprawdzone | Status w tym archiwum |
|---|---|---|
| Wyszukiwanie, formy odmienione, wyrażenia, kolejność źródeł, linki Wiktionary | `tests/unit` | uruchomione, przechodzą |
| Import SQLite, automatyczne rozpoznanie schematu, `.zst`, `setup` | `tests/unit` | uruchomione, przechodzą (na bazach testowych o wymyślonych schematach i na Twoim pliku `krumeto.json` przy teście `real-data`) |
| Odcisk SHA-256 (zapasowa implementacja = `node:crypto`), plan scalania kopii, walidacja manifestu | `tests/unit/backup.test.mjs` | uruchomione, przechodzą |
| Offline (service worker, cache, serwer wyłączony), baner „Dostępna nowa wersja” | `offline.test.mjs` w Chromium | uruchomione, przechodzą |
| Import, otwarcie, kliknięcie słowa, zapis pozycji, migracje bazy v1→v3 i v2→v3 | `smoke.test.mjs` (Chromium, **atrapy `epubjs`/`idb`**) | uruchomione, przechodzą |
| Wygląd (motywy, krój, interlinia, marginesy, rozmiar), spis treści, suwak, przycisk „Wstecz”, Wake Lock, kopia z wyglądem (Pixel 7, atrapy epubjs/idb) | `reader-ui.test.mjs` | uruchomione, przechodzą |
| Formy odmienione: import tabel forms/form_lead z bazy o układzie jak u Ciebie, użycie w słowniku i wyrażeniach | `forms.test.mjs` | uruchomione, przechodzą (na **danych testowych**; prawdziwa baza: patrz „Otwarte kwestie”) |
| Trudne słówka i Rozgrzewka: dodawanie z tłumaczenia, lista, pytania (dobra/zła/„Nie wiem”), pierwsze słowo z listy, kolejne ze słownika, 2 pytania, odstępy czasu, Anuluj/Wstecz, kopia zapasowa, brak słownika, migracja bazy v3→v4 | `gate.test.mjs`, `tests/unit/quiz.test.mjs` | uruchomione, przechodzą (kontrola negatywna: bez bramki test pada) |
| Emulowany Android (Pixel 7): pełny ekran, przesunięcia, panel tłumaczenia, okładki, duplikaty, kopia lekka/pełna na „czystych urządzeniach”, linki Wiktionary, manifest | `mobile.test.mjs` (Chromium, **atrapy `epubjs`/`idb`, prawdziwy JSZip**) | uruchomione, przechodzą |
| To samo na **prawdziwych** `epubjs`/`idb`/Vite (w tym `book.coverUrl()`) | `tests/e2e` | **nie uruchomione** |
| Instalacja PWA, działanie na **prawdziwym telefonie/tablecie** | ręcznie (lista niżej) | **niesprawdzone** |

### Lista kontrolna na prawdziwym urządzeniu (Android)

1. `npm run build && npm run preview` działa; strona pokazuje „Słownik offline: Krumeto N haseł, M wyrażeń”.
2. Instalacja z Chrome (menu ⋮ → Zainstaluj aplikację); ikona REUP na ekranie głównym; start bez paska przeglądarki.
3. Import EPUB; **okładka** pojawia się w bibliotece (jeśli nie — wyślij mi plik EPUB lub nazwę książki, `book.coverUrl()` bywa kapryśne).
4. Czytanie: przesunięcie w lewo/prawo zmienia stronę; dotknięcie słowa → tłumaczenie; panel nie zasłania słowa; dotknięcie góry/dołu ekranu przywołuje pasek; obrót ekranu nie gubi miejsca w książce.
5. Tryb samolotowy: aplikacja uruchamia się z ikony, książka otwiera się, tłumaczenia działają.
6. ⚙ → kopia lekka i pełna zapisują się w Pobranych; na drugim urządzeniu (albo po wyczyszczeniu danych) wczytanie kopii działa.
7. Ponowne dodanie tej samej książki → „Ta książka jest już w bibliotece.”
8. Po wystawieniu nowej wersji: baner „Dostępna nowa wersja” i przeładowanie po „Odśwież”.

## Struktura

```
src/main.js        interfejs, biblioteka, czytnik, dotyk, ustawienia i kopia zapasowa (UI)
src/backup.js      format kopii zapasowej, scalanie (czyste funkcje)
src/hash.js        SHA-256 pliku (odcisk książki)
src/wiki.js        linki do Wiktionary
src/db.js          IndexedDB (books · files · covers · settings), migracje v1→v3
src/dictionary.js  ładowanie baz i wyszukiwanie lokalne
src/lemma.js       normalizacja słów, formy podstawowe, słowo/zdanie wokół kursora
src/phrases.js     wyrażenia wielowyrazowe: indeks i dopasowanie w tekście
src/offline.js     rejestracja service workera i zapis zasobów do cache
public/sw.js       service worker (sieć najpierw, cache jako zapas; tylko własny origin)
public/dictionary/ own.json (+ krumeto.json i dokumenty licencyjne po budowie)
scripts/           download-dictionary, build-dictionary
tests/             unit · browser · e2e · fixtures · helpers
```

## Licencje

Zobacz `LICENSE-THIRD-PARTY.md` (w aplikacji: ⚙ → O aplikacji → Licencje i źródła). Ikona REUP jest oryginalnym rysunkiem projektu. Dane Krumeto: CC BY-SA 4.0 oraz licencje składowych — **zachowaj dokumenty licencyjne razem z danymi** i przed rozpowszechnianiem aplikacji z wbudowaną (zredukowaną, czyli zmodyfikowaną) bazą sprawdź obowiązki wynikające z CC BY-SA 4.0 (m.in. wskazanie autorów i źródeł, oznaczenie zmian, udostępnienie adaptacji na tej samej licencji). Możliwość komercyjnego użycia nie zwalnia z tych warunków. Baza własna (`own.json`) jest oddzielnym plikiem; jej licencję ustala autor projektu.

## Otwarte kwestie

00. **Jakość pytań na prawdziwych danych.** Podgląd (`npm run quiz-sample`) na Twoim dotychczasowym słowniku wyglądał sensownie, ale był oparty tylko o poziomy CEFR. Po przebudowie z częstością słów trzeba ocenić, czy przedziały trudności (łatwe: zipf ≥ 5, średnie: 4–5, trudne: 3–4) pasują do Twojego poziomu — progi łatwo zmienić w `bandOf()` (`src/quiz.js`). Pierwsza opcja odpowiedzi to pierwsze krótkie tłumaczenie hasła; hasła wieloznaczne (np. `house` → „dom, izba, ród”) mogą dawać pytania, w których inne znaczenie też jest poprawne, ale nie ma go wśród opcji.

0. **Formy z prawdziwej bazy Krumeto** — nie widziałem samych danych w tabeli `forms`, tylko jej schemat. Kody podpisów (liczba mnoga, czas przeszły…) zakładają popularne tagi Wiktionary; po przebudowie sprawdź w wyniku „Tagi bez podpisu” i wyślij mi tę linię, jeśli jest długa. Nie sprawdziłem też rozmiaru wyniku: jeśli `krumeto.json` urośnie ponad ok. 6 MB, da się go zmniejszyć.

1. **Prawdziwy epub.js na urządzeniu** — okładki (`book.coverUrl()`), gesty i obrót ekranu były sprawdzone tylko na atrapach; wymaga przejścia listy kontrolnej na telefonie.
2. **Linki do Wiktionary** — zgodność z wymogiem Krumeto (`THIRD_PARTY_NOTICES.txt`) do potwierdzenia przez Ciebie; jeśli wymaga adresów z kolumny bazy, a automatyczne rozpoznanie jej nie znalazło, prześlij wynik `npm run inspect-dictionary`.
3. **Licencja bazy własnej (`own.json`)** i ewentualna licencja całego projektu — do ustalenia.
4. **Dalsze kroki, jeśli będą potrzebne**: synchronizacja (np. przez własną chmurę użytkownika), aplikacja do Google Play (opakowanie Capacitor), iPhone/iPad (zachowanie zapisanych danych w Safari wymaga osobnego sprawdzenia).

## Ograniczenia

- Tylko EPUB; tylko Android w zakresie v3 (iPhone/iPad poza zakresem).
- Brak kont i synchronizacji: każde urządzenie ma osobną bibliotekę; przenoszenie przez kopię zapasową.
- Kopia pełna jest wczytywana do pamięci (JSZip) — duże biblioteki (setki MB) mogą nie zmieścić się na słabszym telefonie; wtedy użyj kopii lekkiej i dodaj książki ręcznie (postęp zostanie przypisany).
- Formy odmienione rozpoznawane są regułami i tablicą form nieregularnych, nie pełną lematyzacją; hasło podstawowe musi istnieć w słowniku. Wyłączenie: `useInflections: false` w `src/dictionary.js`.
- Wieloznaczność nie jest rozstrzygana z kontekstu — pokazywane są wszystkie znaczenia (zdanie z książki jako kontekst).
- Wyrażenia: do 4 wyrazów, z dopełnieniem w środku tylko dla czasowników frazowych (zaimek lub rodzajnik + słowo).
- Linki do Wiktionary wymagają internetu dopiero po dotknięciu; offline strona się nie otworzy.
- Aktualizacja słownika dochodzi do użytkownika razem z nową wersją aplikacji (baner „Dostępna nowa wersja”); osobnego kanału nie ma.
- Zaznaczanie tekstu bywa różne zależnie od EPUB-a i przeglądarki; dotknięcie słowa nie działa na linkach.
