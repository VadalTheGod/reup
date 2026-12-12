# Plan rozwoju REUP

Dokument zapisuje ustalenia dotyczące kolejnych wersji, żeby nie zginęły. Zakres każdej wersji wymaga Twojej wyraźnej zgody przed rozpoczęciem prac.

## Wersja 5 — ZREALIZOWANA (v0.5.0): lista trudnych słówek i „Rozgrzewka” przed czytaniem

Zatwierdzone przez Ciebie (wszystkie rekomendacje przyjęte):

| Decyzja | Przyjęte |
|---|---|
| Zmiana punktu 14 założeń | **tak** — wyjątek dla opcjonalnej bramki słówek (bez punktów, rankingów, osiągnięć, statystyk, „serii” i historii odpowiedzi) |
| Bramka | obowiązkowa, ale z ustawieniem „wyłącz” |
| Liczba pytań | domyślnie 1, do ustawienia 1–5 |
| Format | wybór z 4 opcji + „Nie wiem” |
| Kiedy pytać | raz na 12 godzin (do ustawienia: przy każdym otwarciu / raz na dobę) |
| Usuwanie z listy | ręcznie |
| Zakres trudności słów ze słownika | ustawiany ręcznie, domyślnie średni |
| Dodatki (wymowa, podkreślanie w tekście, wyszukiwanie w książce) | nie w v5 |

**Proponowane brzmienie punktu 14 (do wpisania w dokumencie założeń):** *„Aplikacja pozostaje czytnikiem książek z wygodnym tłumaczeniem słów. Wyjątek: opcjonalna „Rozgrzewka” — pytanie o znaczenie słowa przed czytaniem, oparte na liście trudnych słówek użytkownika. Nadal bez kont, logowania, funkcji społecznościowych, rankingów, osiągnięć, grywalizacji, rozbudowanych statystyk, automatycznych streszczeń i reklam.”*

**Co zapisujemy przy słowie z listy (i tylko to):** hasło, zdanie z książki, tytuł, forma widziana w tekście, data dodania oraz — do ważenia losowania — czas i wynik ostatniego pytania (`lastAskedAt`, `lastCorrect`). Nie ma liczników, serii ani historii.

**Znane ograniczenia / pomysły do ewentualnej v6 (bez zgody nie robię):**
- Odpowiedź przez wpisywanie (wymaga oceny odmiany i synonimów).
- Wymiana progu „2 dobre z rzędu” zamiast jednej dobrej (zgadywanie 25%).
- Automatyczne usuwanie z listy po kilku dobrych odpowiedziach.
- Wymowa przy pytaniu (zapis fonetyczny + odsłuch głosem systemowym) — dane są w bazie Krumeto (`pron`).
- Podkreślanie w tekście słów z listy trudnych.
- Pytanie z kontekstu: wybór właściwego znaczenia dla hasła wieloznacznego.

## Utwardzenie (v5.3) — zrealizowane

Testy na GitHubie (w tym e2e na prawdziwych bibliotekach), ekran diagnostyczny, bezpieczeństwo danych (udostępnianie kopii, status, przypomnienie), podział `main.js` na moduły.
Pozostaje do zweryfikowania na prawdziwym telefonie: Web Share (menu „Udostępnij”), kopiowanie do schowka i przypomnienie o kopii. Wyniki pierwszego przebiegu e2e na GitHubie pokażą ewentualne różnice względem atrap.

## Uzupełnienia z książek (v5.1) — zrealizowane

Ustalenia: sposób B (analiza lokalna), uzupełnienia w `own.json`, imiona własne pomijane, oznaczenie „tłumaczenie automatyczne”, wyłączone z Rozgrzewki, próg ≥ 2 wystąpienia.
Pomysły na później (bez zgody nie robię): zatwierdzanie uzupełnień (po zatwierdzeniu mogłyby wejść do Rozgrzewki), widok przeglądu uzupełnień w aplikacji (usuń/popraw), uzupełnianie wyrażeń wielowyrazowych z książek, import listy z innego urządzenia.

## Odłożone z planowania v4 (nie zrobione, bo nie wybrałeś lub jeszcze nie zdecydowałeś)

| Pomysł | Uwagi |
|---|---|
| Wymowa: zapis fonetyczny i „odsłuchaj” | W bazie Krumeto jest tabela wymowy (`pron`); odsłuch przez głos systemowy Androida działa offline, jeśli ma pobrany głos. |
| Udostępnianie do REUP z menedżera plików Androida | Wymaga `share_target` w manifeście i obsługi pliku; do sprawdzenia na prawdziwym telefonie. |
| Wyszukiwanie tekstu w książce | Przydatne, nie wykluczone punktem 14. |
| Zmiany layoutu biblioteki („Kontynuuj czytanie”, sortowanie, wyszukiwanie po tytule, widok listy) | Odłożone na Twoją prośbę. |
| Notatki i podkreślenia | Duży obszar (dane, kopie, widoki). |
| Przykładowe zdania z bazy | Atrybucja autorów zdań (Tatoeba, CC BY 2.0 FR). |
| Sklep Google Play, iPhone/iPad, synchronizacja | Poza zakresem do odwołania. |
