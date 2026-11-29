# 05 — Motiv la anularea unui antrenament

## Stare actuală

`PATCH /api/event-occurrences/{occurrence}/cancel` notifică deja participanții activi
(`NotificationRequested::OCCURRENCE_CANCELLED`, template `config/notifications.php`:
„Ședința pentru :event a fost anulată.”), iar modalul din UI (`CancelOccurrenceConfirmModal`) spune asta.
Lipsesc data/ora în mesaj și un motiv sau o informație de la instructor („ne vedem joi”).

## Prompt pentru agentul `sifu-api`

Lucrezi în `sifu-api` (branch `main`).

1. `PATCH /event-occurrences/{occurrence}/cancel` acceptă opțional `reason` (string, max 500), validat
   printr-un FormRequest nou; salvat pe apariție (coloană `cancellation_reason`, nullable) și expus în `EventOccurrenceResource`.
2. Template `occurrence.cancelled`: include data/ora apariției și, dacă există, motivul
   (ex. „Ședința pentru :event din :date :time a fost anulată. :reason”). Payload-ul notificării primește `date`, `time`, `reason`.
3. Teste Feature: anulare cu/fără motiv, conținutul notificării, cheia de idempotență neschimbată.
4. OpenAPI + `docs/functionality-explainer-agent.md`.

Validare: `php artisan test --filter=EventOccurrence`. Conține migrare ⇒ suita completă la final.

## UI după API (`sifu-ui`)

- `CancelOccurrenceConfirmModal` (`src/components/erp/events/ui.tsx`): textarea opțională „Mesaj pentru participanți”,
  trimisă ca `reason` din `eventService` la cancel; i18n în ro/en/it/fr.
- `EventOccurrencesTab`: afișează `cancellation_reason` sub badge-ul „Anulată”.
