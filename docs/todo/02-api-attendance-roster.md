# 02 — Prezență în bloc pe o apariție („bife” de pe telefon)

## Problema

Instructorul vrea, pe tatami, de pe telefon: lista grupei pentru antrenamentul de acum, bifează
prezenții, salvează. Contractul de azi nu permite asta corect:

- `POST /api/check-ins/confirm` lucrează **un membru o dată** și doar pentru membri **neînscriși**
  (face `attach`; un participant deja `registered` ⇒ `already_present`).
- Accesul din abonament (`ServiceLifecycleService::consumeEventAccess`) se consumă **la înscriere**
  (`EventParticipantController@store`/`bulkStore`/înscriere recurentă și `CheckInService::confirm`), nu la prezență.
  Un participant `registered` și-a consumat deja accesul ⇒ `registered → attended` **nu trebuie** să mai consume.
- De clarificat (business): `PATCH .../participants/{user}` care reactivează din `no_show`/`cancelled` verifică
  eligibilitatea și capacitatea, dar nu consumă din nou și nici nu se restituie accesul la anulare.
- Nu există noțiunea de „lista grupei” (cine se așteaptă să vină) pentru apariții recurente.

De aceea UI-ul **nu** a fost construit peste PATCH.

## Prompt pentru agentul `sifu-api`

Lucrezi în `sifu-api` (branch `main`). Implementează prezența în bloc pe o apariție:

1. `GET /api/event-occurrences/{occurrence}/roster` (drept `checkins.manage` sau `event_participants.manage`):
   lista „așteptată” = participanții existenți ai apariției ∪ membrii care au participat la ultimele N
   (config, implicit 8) apariții ale aceluiași eveniment ∪ membrii grupului evenimentului (`group_id`), fără duplicate.
   Pentru fiecare: `user` (id, nume, poză dacă există, grad curent), `participant_status` (null/registered/attended/no_show),
   `verdict` de check-in calculat cu aceeași logică ca `CheckInService::verdict` (allowed / refused / requires_payment /
   document_expired, plus `missing_service_groups`). Fără N+1 (eager loading, testează numărul de query-uri).
2. `POST /api/event-occurrences/{occurrence}/attendance` cu body
   `{ "attended": [user_id...], "absent": [user_id...], "allow_override": [user_id...] }`:
   - pentru fiecare din `attended`: dacă nu e participant ⇒ același flux ca `CheckInService::confirm`
     (eligibilitate, consum acces, `access_override`; extrage logica comună într-o metodă a serviciului, nu o duplica);
     dacă e `registered` ⇒ doar trece în `attended`, **fără consum** (accesul a fost consumat la înscriere);
   - `absent` ⇒ `no_show` pentru participanții `registered` (fără consum);
   - `allow_override` cere `checkins.override`, altfel 403 pe acele id-uri;
   - răspuns per membru: `{ user_id, result: attended|no_show|refused|already_present, reason?, missing_service_groups? }`;
     o tranzacție per membru (un refuz nu anulează restul), cu `lockForUpdate` pe apariție ca în `confirm`;
   - audit log ca la check-in (`AuditLog::CHECKIN_*`).
3. Opțional, dacă 01 e livrat: `GET /api/check-ins/occurrences/current?mine=1` pentru selectorul „antrenamentul de acum”.
4. Teste Feature: consum acces doar pentru neînscriși, `registered → attended` fără consum, idempotență (a doua trimitere nu mai consumă),
   refuz fără override, override cu drept, izolare multi-tenant.
5. OpenAPI + `docs/functionality-explainer-agent.md`.

Validare: `php artisan test --filter=CheckIn` și `--filter=EventParticipant`. Atinge consumul de acces
(cotizații) ⇒ rulează la final și suita completă.

## UI după API (`sifu-ui`)

Ecran nou, mobile-first, `/erp/attendance` (drept `checkins.manage` sau `event_participants.manage`), intrare în sidebar
„Prezență”, plus card „Antrenamentele mele azi” pe dashboard:

- selector apariție (azi, `mine=1`), apoi lista `roster` cu rânduri mari (≥ 48px), bifă per membru,
  „Toți prezenți”, badge pentru verdict (roșu = refuzat, cu motivul din `missing_service_groups`);
- buton fix jos „Salvează prezența (N)”; rezultatul per membru afișat inline; refuzații rămân nebifați,
  cu acțiune „Excepție” doar pentru `checkins.override`;
- căutare rapidă pentru un membru care nu e în listă (reutilizează `POST /check-ins/search`).
