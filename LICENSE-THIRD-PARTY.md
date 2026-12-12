# Informacje o komponentach zewnętrznych

## Dane słownikowe Krumeto

Źródło: https://krumeto.com/data (plik `krumeto-data-RRRR-MM-DD.sqlite.zst`). Według strony źródła baza jest adaptacją Wiktionary, Tatoeba, Open English WordNet, profili CEFR-J i Octanove, Wikipedii i Google Books Ngram (zliczenia słów), wordfreq i CMUdict, udostępnioną na licencji **CC BY-SA 4.0**; części składowe zachowują własne licencje (m.in. Tatoeba CC BY 2.0 FR, Open English WordNet CC BY 4.0, CEFR-J — wolne użycie z cytowaniem, CMUdict — licencja BSD).

Zalecane przez Krumeto wskazanie źródła (zapisywane w `SOURCE.json`/`krumeto.json` i pokazywane w aplikacji): „Data from Krumeto (CC BY-SA 4.0), compiled from Wiktionary, Tatoeba, Open English WordNet, CEFR-J/Octanove, Wikipedia and Google Books Ngram word counts, wordfreq and CMUdict.”

Wymogi wskazane na stronie źródła, o których pamiętaj:
- do każdej kopii danych dołączaj `THIRD_PARTY_NOTICES.txt` i `LICENSE-DATA.md` (build kopiuje je do `public/dictionary/` jako `krumeto-THIRD_PARTY_NOTICES.txt`, `krumeto-LICENSE-DATA.md`);
- przy ponownym użyciu danych zachowuj link do Wiktionary przy każdym haśle (`wiki_url`) — **zredukowany `krumeto.json` obecnie go nie zawiera (otwarta kwestia do decyzji)**; zdania z Tatoeba nie są używane;
- poziomy CEFR-J zachowują warunki CEFR-J (cytowanie wg strony Sources), nie są przemianowane na CC BY-SA.

`npm run build-dictionary` tworzy z danych zredukowaną **adaptację** (`public/dictionary/krumeto.json`: tylko EN→PL, pojedyncze hasła, do 8 znaczeń, scalone duplikaty). CC BY-SA wymaga m.in. wskazania autorów i licencji, oznaczenia zmian oraz udostępnienia adaptacji na tej samej licencji. Możliwość komercyjnego wykorzystania aplikacji nie zwalnia z tych obowiązków — sprawdź je przed dystrybucją.

Archiwum v0.2 **nie zawiera danych Krumeto**; ich zawartość i warunki zweryfikowałem wyłącznie na podstawie opisu na stronie źródła.

## Baza własna

`public/dictionary/own.json` — przykładowe hasła i zdania napisane na potrzeby projektu; licencję ustala autor projektu. Plik jest oddzielony od danych Krumeto.

## Biblioteki aplikacji

epub.js (renderowanie EPUB), idb (IndexedDB), JSZip (kopia zapasowa), Vite (serwer deweloperski i build), Playwright (tylko testy). Szczegóły licencji w pakietach npm po instalacji — sprawdź je przed dystrybucją.

## Dane testowe

`tests/fixtures/krumeto-sample/` zawiera dane **syntetyczne** (nie są fragmentem żadnego prawdziwego słownika), wyłącznie do testów.

## Ikona i nazwa

Ikona REUP (`public/icons/`) jest oryginalnym rysunkiem wykonanym na potrzeby projektu (SVG w `public/icons/icon.svg`). Nie dotyczy jej żadna licencja zewnętrzna.

## Linki do Wiktionary

Aplikacja wyświetla odnośniki do haseł w Wiktionary (en.wiktionary.org; treść na CC BY-SA). Odnośniki prowadzą do zewnętrznej strony i są otwierane tylko po dotknięciu przez użytkownika.
