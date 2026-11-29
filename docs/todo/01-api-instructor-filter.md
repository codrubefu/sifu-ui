# 01 — Filtru după instructor pe evenimente și apariții

> **LIVRAT.** API: `Event::instructorFilterFrom()` + scope `forInstructor`, folosite în `EventController@index`,
> `EventOccurrenceController@all`, `CheckInService::currentOccurrences` (`mine`); test `tests/Feature/Events/EventInstructorFilterTest.php`.
> `event.instructor` are forma `{id, name}` (nu `first_name`/`last_name`). UI: select „Instructor” cu opțiunea „Doar ale mele”
> (un singur select → `mine` / `instructor_id` în URL), comutator „Doar ale mele / Tot clubul” pe dashboard.

## Prompt pentru agentul `sifu-api`

Lucrezi în `sifu-api` (branch `main`). Evenimentele au deja `instructor_id` (migrarea
`2026_08_29_000001_add_reporting_dimensions_to_events_table`, `EventResource`, `StoreEventRequest`),
dar niciun endpoint de listare nu permite filtrarea după el. UI-ul are nevoie de o vedere
„antrenamentele mele” pentru instructori.

Implementează:

1. `GET /api/events` (`EventController@index`): parametru opțional `instructor_id` (int) și `mine=1`
   (= `instructor_id` al utilizatorului autentificat). Combinat cu AND cu filtrele existente.
2. `GET /api/event-occurrences` (`EventOccurrenceController@all`): aceiași parametri, aplicați prin
   `whereHas('event', ...)`. Folosit de calendarul din UI (lună/săptămână).
3. `GET /api/check-ins/occurrences/current` (`CheckInService::currentOccurrences`): parametru opțional
   `mine=1`; fără el comportamentul rămâne neschimbat (recepția vede tot).
4. Verifică că `EventOccurrenceResource` include `event.instructor_id` și un obiect minimal
   `event.instructor` (`id`, `first_name`, `last_name`), ca UI-ul să afișeze numele fără alt request.
5. Teste Feature: filtrare `instructor_id`, `mine=1`, izolare multi-tenant (instructor din altă organizație ⇒ 0 rezultate).
6. OpenAPI (`app/OpenApi/Schemas/EventSchemas.php` + atributele controller-elor) și `docs/functionality-explainer-agent.md`.

Validare: `php artisan test --filter=Event` și `--filter=CheckIn`.

## UI după API (`sifu-ui`)

- `EventCalendarPage` + `EventsListPage`: select „Instructor” (din `useEventReferenceData().instructors`)
  și comutator „Doar ale mele”, sincronizate în URL (`instructor_id`, `mine`), conform regulii existente
  „filtrele sunt în URL”.
- Dashboard: calendarul săptămânal read-only primește implicit `mine=1` când utilizatorul este instructor
  al cel puțin unui eveniment, cu comutator „Tot clubul”.
- Actualizează explainer-ul (secțiunea Events / Dashboard).
