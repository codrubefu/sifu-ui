# 04 — Instructorul vede doar grupele lui

## Stare actuală

`GroupsRightsView` are butonul „Grup Instructor”, care precompletează un grup cu drepturile:
`events.view`, `event_participants.view`, `event_participants.manage`, `checkins.manage`,
`grades.view`, `grades.manage`, `users.view` (fără plăți, rapoarte, `checkins.override`).
Asta limitează **modulele**, nu **datele**: instructorul vede toate evenimentele și toți membrii clubului.

## Prompt pentru agentul `sifu-api`

Lucrezi în `sifu-api` (branch `main`). Adaugă un drept nou `events.scope_own` (în `config/organization-access.php`,
grupul `events`, plus seeder/migrare de date pentru drepturi, după convenția existentă):

1. Când utilizatorul are `events.scope_own` și **nu** are `events.manage`:
   - `GET /events`, `GET /event-occurrences`, `GET /events/{e}/occurrences`, `GET /check-ins/occurrences/current`
     returnează doar evenimentele cu `instructor_id = user.id`;
   - acțiunile pe participanți (`/event-occurrences/{o}/participants*`, check-in confirm, prezența din 02)
     pe apariții străine ⇒ 403;
   - `GET /users` (pentru acest utilizator) returnează doar membrii care au participat la evenimentele lui
     sau sunt în grupul (`group_id`) acestor evenimente.
2. Implementează ca scope reutilizabil (policy / query scope), nu `if`-uri împrăștiate prin controllere.
3. Teste Feature: instructor cu scope vs. fără scope vs. admin; multi-tenant.
4. OpenAPI (mențiune la endpoint-urile afectate) + `docs/functionality-explainer-agent.md`.

Validare: `php artisan test --filter=Event`, `--filter=CheckIn`, `--filter=User`. Atinge autorizarea ⇒ suita completă la final.

## UI după API (`sifu-ui`)

- Adaugă `events.scope_own` în `INSTRUCTOR_PRESET_RIGHTS` din `GroupsRightsView.tsx`.
- `src/permissions/permissions.ts`: fără implicări noi; UI-ul nu filtrează local, se bazează pe API.
- Explainer: secțiunea Authorization.
