# Zmiany

## 0.5.7
- **Naprawa: suwak postępu przy 100% mógł przenieść na początek książki.** `epub.js` dzieli książkę na „lokalizacje” (ok. 1600 znaków) i dla 100% zwraca początek ostatniej; w bardzo krótkiej książce jest tylko jedna lokalizacja, więc skok lądował na początku. Lokalizacji używamy teraz tylko wtedy, gdy jest ich **więcej niż sekcji**; inaczej skok idzie do początku odpowiedniej sekcji (rezerwa, której dotąd używaliśmy tylko, dopóki lokalizacje się liczyły).
- Wykryte przez test e2e na prawdziwym `epub.js` (wynik zależał od tego, czy lokalizacje zdążyły się policzyć, więc test raz przechodził, raz padał). Nowe testy: obie ścieżki skoku (atrapa `epubjs` ma sterowaną liczbę lokalizacji).
- Potwierdzone w tym samym raporcie: poprawka Service Workera z 0.5.6 działa — test offline na prawdziwych bibliotekach przechodzi.

## 0.5.6
- **Naprawa: aplikacja nie ładowała się offline, gdy serwer wysyłał `Vary: Origin`** (tak robi serwer podglądu Vite, który uruchamia testy e2e na GitHubie; część hostów robi podobnie). Zasoby z atrybutem `crossorigin` (skrypt i style aplikacji) trafiały do pamięci podręcznej, ale `cache.match` nie dopasowywał ich do żądania strony, więc po przeładowaniu bez sieci widać było sam szkielet HTML i pustą bibliotekę. Service Worker dopasowuje teraz z opcją `ignoreVary`.
- Wykryte dzięki pierwszemu przebiegowi testów e2e na prawdziwych bibliotekach (raport z GitHub Actions); odtworzone doświadczalnie w Chromium. Nowy test regresyjny `sw-vary.test.mjs` (4 warianty nagłówka `Vary`; ze starym Service Workerem padają dwa z nich).
- Test e2e „offline” czeka na zapis każdego skryptu i stylu strony w pamięci podręcznej (wcześniejszy wyścig w teście).

## 0.5.5
- **Słownik: fałszywe „formy” z danych Wiktionary.** Prawdziwa tabela form wiązała np. `news` jako liczbę mnogą przymiotnika `new`, więc przy `news` pokazywały się dwa odczyty (wiadomości i „nowy”). Odczyty z danych o formach przechodzą teraz kontrolę **zgodności z częścią mowy hasła** (liczba mnoga wymaga rzeczownika, czas przeszły i -ing czasownika, stopnie przymiotnika lub przysłówka), tak jak wcześniej odczyty z reguł. Dodatkowo mała lista znanych błędnych par (`news>new`). Działa bez przebudowy słownika.
- Test e2e „offline” (GitHub Actions): czeka teraz, aż w pamięci podręcznej będzie **każdy skrypt i arkusz stylów strony**, a nie tylko `own.json` (wcześniej odcinał sieć, zanim Service Worker zapisał plik JS aplikacji). To był wyścig w teście, nie błąd aplikacji.
- Test „prawdziwe Krumeto” wykrył to na danych użytkownika; nowe testy: `forms.test.mjs` (kontrola części mowy, lista błędnych form).

## 0.5.4
- **Naprawa testów** (aplikacja bez zmian funkcjonalnych). Cztery testy jednostkowe zależały od środowiska i zaczęły padać po wczytaniu uzupełnień do bazy własnej oraz na komputerach z działającym kluczem SSH:
  - testy słownika czytają teraz **zamrożoną kopię** bazy własnej (`tests/fixtures/own-base.json`), a nie żywy `public/dictionary/own.json`, który rośnie wraz z uzupełnieniami; format żywej bazy sprawdza osobny, tolerancyjny test (przykłady opcjonalne, wpisy automatyczne, formy);
  - test „prawdziwe Krumeto” sprawdza samo Krumeto (bez bazy własnej), zbiera **wszystkie** niezgodności naraz, a formy o niegwarantowanej zgodności (`was`, `were`, `written`…) raportuje informacyjnie;
  - test wdrożenia nie zakłada protokołu: bez flagi akceptuje SSH albo HTTPS, a dla HTTPS używa `--https`;
  - przeglądarkowy harness używa tej samej zamrożonej bazy.

## 0.5.3
- **Kopia zapasowa:** status „ostatnia kopia” w ustawieniach, **udostępnianie kopii przez systemowe menu** (Web Share; z automatycznym powrotem do zapisu w Pobranych), **przypomnienie w bibliotece** (po 7 dniach bez kopii, potem co 30 dni; „Później” = 7 dni).
- **Ekran diagnostyczny** (⚙ → Diagnostyka): raport bez tytułów i tekstów, dziennik ostatnich błędów (zapisywany w bazie), kopiowanie do schowka.
- **Testy na GitHubie** (`.github/workflows/test.yml`): kontrola modułów, jednostkowe, przeglądarkowe, `vite build`, **e2e na prawdziwych bibliotekach**; nowe scenariusze e2e (spis treści, motyw, suwak, diagnostyka).
- **Podział `main.js` na 18 modułów** (`state`, `dom`, `env`, `layers`, `library`, `reader`, …) bez zmiany działania; wspólny stan w jednym obiekcie `S`.
- `npm run check`: kontrola niezdefiniowanych nazw i brakujących eksportów (TypeScript, tylko analiza).
- Testy: `diagnostics`, `backup` (przypomnienia), `check-modules`, przeglądarkowy `safety.test.mjs`.

## 0.5.2
- **Naprawa: słowa tuż przy górnej i dolnej krawędzi ekranu nie dawały się przetłumaczyć** (dotknięcie górnych i dolnych 12% ekranu zawsze przywoływało pasek, nawet na słowie). Teraz słowo pod palcem zawsze się tłumaczy.
- Pasek przy czytaniu bez pasków przywołuje (i chowa) dotknięcie **pustego miejsca** (przerwa między liniami, margines) albo dotknięcie **stopki z postępem** pod tekstem. Gdy pasek jest widoczny, stopka służy suwakowi postępu.
- Drobna poprawka: informacja o liczbie trudnych słówek w ustawieniach odświeża się od razu po otwarciu (wcześniej przez chwilę mogła pokazywać starą liczbę).
- Testy: nowe kroki dla słów przy górnej i dolnej krawędzi (z kontrolą negatywną); pomocniki `tapFooter`/`revealChrome` zamiast dotknięcia „górnej strefy”; stabilniejsze testy czasowe.

## 0.5.1
- `npm run analyze-book`: lokalna analiza słownictwa książki EPUB względem słownika (pokrycie, brakujące słowa z częstością i zdaniem przykładowym, formy jednego słowa grupowane, imiona własne pomijane, próg powtórzeń, paczki do tłumaczenia).
- `npm run merge-own`: bezpieczne dopisywanie tłumaczeń do bazy własnej (bez nadpisywania wpisów ręcznych, bez słów znanych Krumeto, bez form zasłaniających Krumeto, z kopią i trybem `--dry-run`).
- Baza własna: pole `auto` (etykieta „Uzupełnienie · tłumaczenie automatyczne”) i `forms` (odmienione formy wskazują wpis); wpisy własne nie trafiają do puli Rozgrzewki.
- Naprawa: odczyt EPUB w Node pomijał ścieżkę pliku OPF (wyrażenie dopasowywało `<rootfiles>`); wykryte testem.
- Testy przeglądarkowe: asercje stanu pełnego ekranu i pamięci podręcznej czekają teraz na zmianę (były czasowo niestabilne).
- `.gitignore`/deploy: `data-source/analysis/`, `extra/`, `backups/` nie są wysyłane na GitHub.

## 0.5.0
- **Trudne słówka** (przycisk „☆ Trudne” w oknie tłumaczenia, lista w ⚙; hasło podstawowe lub wyrażenie, zdanie z książki, tytuł).
- **Rozgrzewka przed czytaniem**: pytanie z 4 opcjami + „Nie wiem”; pierwsze słowo z listy trudnych, po błędzie losowane inne ze słownika; dobra odpowiedź otwiera książkę. Ustawienia: włącz/wyłącz, liczba pytań (1–5), częstotliwość (każde otwarcie / 12 h / doba), trudność słów ze słownika. Anuluj (×) i „Wstecz” wracają do biblioteki. Bez słownika bramka się nie pojawia.
- Silnik pytań `src/quiz.js`: pula ze słownika (rzeczowniki, czasowniki, przymiotniki, przysłówki; bez imion własnych i „nieczystych” tłumaczeń), przedziały trudności z częstości (`zipf`) lub CEFR, zmyłki z tej samej części mowy i podobnej częstości, ważone losowanie z listy (źle odpowiedziane i dawno niepytane częściej).
- Słownik zyskuje pole `z` (częstość słowa, zipf×10); `npm run remap` wykrywa kolumnę `zipf`. `npm run quiz-sample` — podgląd pytań na prawdziwym słowniku.
- Kopia zapasowa: lista trudnych słówek i ustawienia Rozgrzewki (scalanie po haśle).
- Baza przeglądarki: wersja 4 (magazyn `hardWords`), migracja z v1–v3.
- Testy: `quiz.test.mjs`, `quiz-sample.test.mjs`, `gate.test.mjs`; starsze testy wyłączają bramkę pomocnikiem `noGate`.

## 0.4.0
- **Prawdziwe formy odmienione z Krumeto**: import tabel `forms` i `form_lead` do `krumeto.json` (`forms`), z podpisem w oknie tłumaczenia (np. „Forma podstawowa: thing (liczba mnoga)”). Gdy słownik ma formy, reguły odmiany są wyłączone, a zostają tylko słowotwórstwo (-ly) i skróty; bez form (np. sama baza własna) działają reguły jak dotąd. Formy działają też w wyrażeniach (looked after). `npm run remap` wykrywa tabelę forms, `build-dictionary` wypisuje statystyki i tagi bez podpisu.
- **Motywy**: jasny, sepia, ciemny, **czarny (OLED)** i Auto (według systemu); kolor paska przeglądarki dostosowany do motywu; motyw ustawiany w `<head>` bez „mrugnięcia”. Wszystkie kolory aplikacji przeniesione na zmienne CSS.
- **Wygląd tekstu** (przycisk „Aa” w czytniku i w ⚙): krój (szeryfowy/bezszeryfowy), interlinia, marginesy, rozmiar; zmiany widać na żywo; zapisywane w ustawieniach i w kopii zapasowej.
- **Spis treści** (☰) z zaznaczonym bieżącym rozdziałem; tytuł rozdziału na górnym pasku.
- **Suwak postępu** w stopce: przeciągnięcie pokazuje procent, puszczenie przenosi do miejsca w książce.
- **Przycisk „Wstecz” Androida** zamyka najwyższą warstwę (tłumaczenie, spis, wygląd, ustawienia), a z czytnika wraca do biblioteki zamiast zamykać aplikację.
- **Ekran nie gaśnie podczas czytania** (Wake Lock; przełącznik w ⚙).
- Zmiana układu: przyciski A−/A+ przeniesione do panelu wyglądu; stopka ma stałą wysokość (bez „skakania” układu przy przywoływaniu paska).
- Dokument `ROADMAP.md` (plan v5: lista trudnych słówek z „bramką” przed czytaniem; odłożone pomysły).
- Testy: nowe `reader-ui.test.mjs`, `forms.test.mjs`, `appearance.test.mjs`; atrapa `epubjs` z spisem treści.

## 0.3.1
- Na dotyku tekst książki jest niezaznaczalny (`user-select: none`, bez menu kontekstowego): koniec z systemowym „Szukaj w Google” po dotknięciu słowa. Tłumaczenie działa z dotknięcia (bez zaznaczenia); zaznaczanie myszą na komputerze bez zmian.
- Pełny ekran podczas czytania (Fullscreen API z `navigationUI: "hide"`): ukrywa pasek stanu i przyciski nawigacji Androida po otwarciu książki; wyłączany po powrocie do biblioteki; przełącznik w ⚙ → Czytanie.

## 0.3.0 — REUP (Android)
- Nazwa **REUP — Read English. Understand Polish.**, ikona, manifest PWA, instalacja z Chrome na Androidzie; baner „Dostępna nowa wersja”.
- Czytanie na dotyku: czytnik na cały ekran, pasek wysuwany dotknięciem (góra/dół/puste miejsce), przesunięcie palcem zmienia stronę (jedna strona), panel tłumaczenia po przeciwnej stronie ekranu niż słowo, zaznaczenie 2–4 słów szuka wyrażenia.
- Okładki książek (miniatury; dla książek z v0.2 po pierwszym otwarciu).
- Duplikaty niedozwolone — odcisk SHA-256 pliku (z implementacją zapasową na `http://`).
- Kopia zapasowa lekka (JSON) i pełna (ZIP z EPUB), wczytywanie ze scalaniem po czasie czytania, „oczekujący postęp” dla książek, których jeszcze nie dodano.
- Linki do Wiktionary (adres z danych lub standardowy; tylko https do wiktionary.org); ekran „Licencje i źródła” z dokumentami Krumeto; informacja o ochronie danych (`storage.persisted`, zajęte miejsce).
- Baza IndexedDB v3 (magazyn okładek, odcisk i czas czytania w metadanych) z migracją z v1 i v2.
- `npm run remap` (ponowne rozpoznanie schematu bazy z adresami Wiktionary), `check-word`.
- Komunikat (toast) nie przechwytuje dotyku. Nowe zależności: `jszip`.
- Przycisk „Zainstaluj” w aplikacji (zdarzenie `beforeinstallprompt`) i wskazówka w ustawieniach; `npm run check-site` (kontrola opublikowanej strony); test `pwa.test.mjs` (instalowalność wg diagnostyki Chromium pod `/reup/`).
- `npm run deploy`: publikacja na GitHub Pages jednym poleceniem (kontrola dist i licencji, build, gałąź gh-pages, opcjonalnie kod na main).
- Testy: nowe `mobile.test.mjs` (emulacja Pixel 7), aktualizacja offline (nowa wersja), unit: `backup`, SHA-256, Wiktionary.

## 0.2.0
- Krumeto ograniczone do EN→PL (`npm run build-dictionary` → `public/dictionary/krumeto.json`, z metadanymi licencyjnymi); osobna baza własna z przykładowymi zdaniami (`own.json`). Kolejność wyszukiwania: własna → Krumeto. Dane Krumeto NIE są w archiwum.
- `npm run setup -- <plik .sqlite.zst>`: rozpakowanie, automatyczne rozpoznanie schematu, budowa słownika i start czytnika (przy nierozpoznanym schemacie — raport i przerwanie).
- Import Krumeto z pliku SQLite (zapytanie w `mapping.json`, `npm run inspect-dictionary`); schemat nie jest zgadywany.
- Komunikaty błędów w brzmieniu z założeń projektu.
- Wyrażenia wielowyrazowe (look after, find out, look it up, in front of): osobna lista `phrases` w `krumeto.json` (wymaga przebudowy), dopasowanie w kontekście akapitu, zaznaczanie 2–4 słów, wyrażenia w `own.json`.
- Formy odmienione (things, went, remembered, -ing, -ed, nieregularne, przysłówki od przymiotników) rozpoznawane z kontrolą części mowy i oznaczeniem „Forma podstawowa”; `npm run check-word` do diagnozy brakujących haseł.
- Kliknięcie/dotknięcie słowa; poprawne ignorowanie kliknięć w puste miejsce i linki.
- Service worker i tryb offline; usunięto zewnętrzne czcionki.
- Zapis pozycji tylko w metadanych (debounce), osobny magazyn danych EPUB, migracja IndexedDB v1→v2.
- Prawdziwy postęp % (lokalizacje epub.js, zapamiętywane), zapamiętywany rozmiar tekstu.
- Naprawa: brakujące pliki słownika w Vite zwracają HTML z kodem 200 — teraz rozpoznawane jako „brak pliku”.
- Testy: jednostkowe, przeglądarkowe (offline, smoke z atrapami), e2e (nieuruchomione).
- Skrypt pobierania wymaga jawnych adresów (`--url`), zapisuje do `data-source/krumeto/`; nie wskazuje już repozytorium z v0.1, które — według licencji — nie wygląda na Krumeto.

## 0.1.0
- Biblioteka i czytnik EPUB (epub.js, idb), zmiana rozmiaru tekstu, słownik wczytywany z 26 plików JSON.
