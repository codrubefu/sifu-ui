# 03 — Examene de grad: atribuire în bloc atomică + eligibilitate

## Stare actuală

În UI există deja `GradeBulkAssignPanel` (în `GradesView`), care trimite câte un
`POST /api/users/{user}/grades` per membru selectat. Funcționează, dar:

- nu e atomic (eșecurile parțiale sunt raportate și rămân selectate pentru reîncercare);
- N requesturi pentru o sesiune de 30 de candidați;
- `GradesView` încarcă doar primii 100 de membri (`GET /users?per_page=100`);
- nu se poate vedea cine e eligibil pentru gradul următor.

## Prompt pentru agentul `sifu-api`

Lucrezi în `sifu-api` (branch `main`), modulul de grade (`GradeController`, `UserGrade`, `StoreUserGradeRequest`).

1. Ordine între grade: coloană `position` (int, nullable) pe `grades` + câmpuri opționale de eligibilitate:
   `min_months_in_previous_grade` (int, nullable), `min_attendances_since_previous_grade` (int, nullable).
   Expune-le în `GradeResource` și în Store/Update request. Migrare + backfill `position` după `id`.
2. `POST /api/grades/{grade}/assign` (drept `grades.manage`), body
   `{ "user_ids": [..], "obtained_at": "YYYY-MM-DD", "description": "..." }`, validare ca `StoreUserGradeRequest`
   (`obtained_at` ≤ azi), toți membrii din aceeași organizație, într-o singură tranzacție; 422 cu chei
   `user_ids.N` pentru id-urile invalide. Răspuns: lista `UserGradeResource` create. `created_by` = actorul.
3. `GET /api/grades/{grade}/candidates` (drept `grades.view`), paginat, `search`: membrii al căror grad curent
   este gradul anterior (după `position`), cu `current_grade`, `current_grade_obtained_at`,
   `attendances_since` (participări `attended` de la acea dată) și `eligible: bool` + `missing: string[]`
   (`months`, `attendances`). Fără N+1.
4. Teste Feature pentru assign (atomicitate, multi-tenant, 422) și candidates (calcul eligibilitate).
5. OpenAPI + `docs/functionality-explainer-agent.md`.

Validare: `php artisan test --filter=Grade`. Conține migrare ⇒ suita completă la final.

## UI după API (`sifu-ui`)

- `GradeBulkAssignPanel`: sursa listei devine `GET /grades/{id}/candidates` (paginat, căutare pe server),
  cu badge „Eligibil” / „Lipsește: 2 luni, 6 prezențe”; „Selectează eligibilii”; trimiterea devine
  un singur `POST /grades/{id}/assign`.
- Formularul de grad: câmpurile `position`, `min_months_in_previous_grade`, `min_attendances_since_previous_grade`.
- Ulterior (opțional): PDF diplomă per `UserGrade`.
