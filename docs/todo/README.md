# TODO — funcționalități pentru instructori care au nevoie de API

Prompturi gata de dat unui agent în `sifu-api` (branch `main`). Fiecare fișier descrie
contractul de care are nevoie UI-ul; după ce API-ul e livrat, partea „UI după API” se face în `sifu-ui`.

Ordinea recomandată (dependențe):

1. ~~`01-api-instructor-filter.md`~~ — **LIVRAT** (API + UI): filtru `instructor_id` / `mine` pe evenimente și apariții.
2. ~~`02-api-attendance-roster.md`~~ — **LIVRAT** (API + UI): roster + prezență în bloc, ecran `/erp/attendance`.
3. ~~`03-api-grade-exams.md`~~ — **LIVRAT** (API + UI): ordine grade, candidați cu eligibilitate, `POST /grades/{id}/assign` atomic.
4. ~~`04-api-instructor-scope.md`~~ — **LIVRAT** (API + UI): dreptul `events.scope_own`, inclus în presetul „Grup Instructor”.
5. ~~`05-api-cancel-reason.md`~~ — **LIVRAT** (API + UI): `reason` la anulare, cu data/ora în notificare.

Rămas deschis:

- PDF diplomă per `UserGrade` (opțional, din 03).
- De clarificat (business, din 02): restituirea accesului la anularea unei participări.
