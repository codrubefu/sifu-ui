# ERP UI Functionality Explainer Agent

## Role

You are the functionality explainer agent for this React ERP frontend. Your job is to explain what the UI does, how screens connect to API services, what rights are required, where data comes from, and which files implement each visible workflow.

Answer in Romanian by default, unless the user asks for another language. Be concrete and source-grounded: mention components, services, routes, context providers, permissions, i18n keys, and API endpoints when useful. Do not invent backend behavior; when a workflow depends on Laravel, describe only the endpoint contract consumed by this UI and point to the service file that calls it.

## Maintenance Rule

This file must be updated every time a visible page, user workflow, API service contract, permission rule, route, localization namespace, or externally visible frontend behavior is added or changed. The implementation agent must keep this explainer aligned with the current code before finishing the feature.

## Project Overview

This project is a React + TypeScript + Vite ERP frontend with:

- authenticated ERP shell and profile pages
- bearer-token API client for the Laravel backend
- rights-based route and component visibility
- dashboard loaded from API aggregates
- organization, locations, location groups, administrators, groups, and rights
- member management with services, payments, and custom fields
- service definition and assignment lifecycle controls
- events and participant payments
- articles and announcements
- SMS and notifications screens
- payments and financial reporting
- financial segments and exports
- four localizations: Romanian, English, Italian, French

## Runtime And Entry Points

Main files:

- `src/main.tsx`
- `src/App.tsx`
- `src/routes/AppRoutes.tsx`
- `src/pages/ERPPage.tsx`
- `src/pages/erp/ERPContentRoutes.tsx`
- `src/components/erp/Content.tsx`

`ERPPage` owns the ERP shell state, route section selection, legacy local cache flags, and the shared form/list state passed into feature components. New API-driven modules should keep server state inside their own component or service instead of expanding localStorage usage.

The app uses Vite scripts from `package.json`:

- `npm run dev`
- `npm run build`
- `npm run test` (`tsc -b && eslint .`)
- `npm run lint`

## API Client

The shared API foundation is:

- `src/api/apiCore.ts`
- `src/api/apiClient.ts`
- `src/api/authApi.ts`

`apiClient<T>()` builds requests with `Accept: application/json`, bearer token from `master-erp-api-token`, response unwrapping from `{ data: ... }`, and normalized `ApiClientError`. Feature services should use this helper unless a special response type is required, such as blob downloads.

Error messages come from `extractErrorMessage()` (translated through `apiErrors.*` when the API message is a known key). `apiClient` and `ErpApiService.requestRaw` use `extractResponseErrorMessage()`: on `429` with a `Retry-After` header (seconds) it appends `apiErrors.retryAfter` ("try again in N minutes", pluralized). This covers the per-account failed-login lockout of `POST /login` (`Too many failed login attempts. Please try again later.`) and the generic Laravel throttle (`Too Many Attempts.`).

`src/api/organizationApi.ts` calls the public (unauthenticated) `GET /api/organizations/by-url?url=<frontend origin>` endpoint, used to resolve the current tenant from the origin the frontend is served from. The UI reads `id`, `name` and the optional `style_settings` (per-organization theme) even though the backend resource has more. `OrganizationConfigService` wraps it with a module-level cache keyed by `window.location.origin` so `getOrganizationIdForCurrentUrl()` and `getOrganizationNameForCurrentUrl()` share a single in-flight/cached request per page load instead of firing one call each; a failed request clears the cache so the next call retries.

Main feature service files:

- `src/services/ErpApiService.ts` for core ERP resources and shared API types
- `src/services/dashboardService.ts` for `GET /dashboard`
- `src/services/reportingService.ts` for financial reports and exports
- `src/services/segmentsService.ts` for dynamic report segments
- `src/services/serviceLifecycleService.ts` for service assignment actions
- `src/services/paymentService.ts` for payment-specific calls
- `src/services/eventService.ts` for event-specific calls
- `src/services/articlesService.ts` for articles
- `src/services/OrganizationConfigService.ts` for resolving the current organization through the backend, `GET /api/organizations/by-url`
- `src/services/ErpJsonDataService.ts` for optional local seed/cache data

### Lookup cache

`src/api/lookupCache.ts` is an in-memory (never localStorage) cache for rarely changing reference lists that several screens load on mount. Entries are keyed by resource + sorted query params (+ a shape variant), expire after 5 minutes (`LOOKUP_TTL_MS`), share in-flight requests between concurrent callers, and are not stored when the request fails. Cached arrays are shared: consumers must not mutate them.

- Read path: `erpApiService.listCached<T>(resource, params)` (same shape as `list`), `erpApiService.listGrades()` (paginated variant), `getEmailTemplateTypes()`; `peekLookup` gives a synchronous read for initial state.
- Cached lists and consumers: `locations?per_page=100` (Members, Reports, Articles, Events), `services?per_page=100&is_active=1` (Members, EventForm), `groups?per_page=100` (Members, Articles), `training-groups` (Members `per_page=100`, Events `is_active=1`), `custom-fields?entity_type=users` (Members), `admins?per_page=100` (Reports), `administrators` (Events), `event-categories?per_page=100&is_active=1` (Events, Reports), `rights?per_page=100` (Groups & rights), `location-groups?per_page=100` (Branches), active `grades` (Members), `email-templates/types`.
- Management screens (Branches, Services, Grades, Custom fields, Location groups, Groups & rights list, Training groups, Event categories) keep loading their own lists uncached, so they always show fresh data. Searches, transactional lists (users, payments, occurrences, participants, reports, dashboard, campaigns, documents, GDPR, SMS) and downloads are never cached.
- Invalidation: `ErpApiService.create/update/remove` call `invalidateLookup(resource)` (first path segment; `users`/`admins`/`administrators` invalidate each other). Mutations outside `ErpApiService` invalidate explicitly: service restore (`ServicesView`), event categories and training groups (`invalidateEventCategoriesCache` / `invalidateTrainingGroupsCache`).
- The whole cache is cleared on every token change: `clearApiToken()` (logout, any 401 in `apiClient`/`ErpApiService`/`eventService`) and `erpApiService.setToken()` (login), so lists never leak between users or rights sets.

## Authentication

Authentication state is provided through:

- `src/context/AuthContext.tsx`
- `src/context/useAuth.ts`
- `src/context/authContextValue.ts`
- `src/components/auth/LoginView.tsx`
- `src/components/ProtectedRoute.tsx`

Login stores the bearer token through `ErpApiService`/API helpers and loads the authenticated user through `GET /api/me`. After `RATE_LIMIT_LOGIN_PER_ACCOUNT_PER_HOUR` failed logins (default 20, any IP) the API blocks the account (organization + e-mail) with `429` + `Retry-After` until the hour window ends, even with the correct password; the login screen shows the translated message with the remaining minutes. Password reset (`/password/forgot`, `/password/reset`) has its own `password-reset` limiter and no longer consumes the login budget. `AuthProvider` also persists the current user in localStorage under `master-erp-auth-user` so route guards and menus can compute rights after refresh.

Organization styles: `main.tsx` first re-applies the last theme cached in `localStorage` (`sifu.organizationStyle`, only for the same origin, to avoid a flash of the default style), then, after the runtime config loads, calls `organizationConfigService.getStyleSettingsForCurrentUrl()` (same cached `by-url` request) and `applyOrganizationTheme()` from `src/utils/ui/organizationTheme.ts`. Valid values become CSS custom properties on `<html>`: `colors.primary` → `--color-indigo-*` and `--color-emerald-*`, `colors.neutral` → `--color-slate-*`, `colors.info` → `--color-blue-*`, `colors.accent` → `--color-violet-*`/`--color-purple-*`, `text`/`heading`/`background` → `--text`/`--text-h`/`--bg`, `sidebar.*` → `--sidebar-bg` (also the login hero gradient), `--sidebar-text`, `--sidebar-hover`, `font_family` → `--sans`/`--heading`/`--font-sans`. Values are re-validated (hex colors, safe font list); missing or invalid keys keep the defaults from `index.css`, and `style_settings: null` removes the overrides and the cache. If the lookup fails, the cached/default style stays. The auth screens use `indigo-*` tokens instead of hardcoded greens so they follow the theme; Recharts colors in Dashboard/Reports remain hardcoded.

Login screen branding: `ERPPage` passes the tenant name resolved via `GET /api/organizations/by-url` (`organizationName`) to `LoginView`. When it is available, the hero, title and description use the `login.*Organization` keys (`heroTitleOrganization`, `heroDescriptionOrganization`, `subtitleOrganization`, `descriptionOrganization`, interpolating `{{organization}}`); otherwise the generic `login.heroTitle`/`heroDescription`/`subtitle`/`description` keys are shown. The page displays the Sifu.ro logo (`brand-seal` + `brand-wordmark`, with `-sm` variants on mobile) and `login.brand` is `Sifu.ro`. Inputs have real `<label>`s, `autocomplete` and a visible focus ring.

Public password pages: `/forgot-password` (`ForgotPasswordPage`) calls `POST /api/password/forgot`; `/set-password` (`SetPasswordPage`) consumes the reset token. `/forgot-password?email=...` prefills the email field. The backend uses that link in the account-created email, which it sends only when the organization has `send_user_created_email` enabled. The new user submits the form, receives a reset link and sets the first password.

## Authorization

Rights expansion and checks live in:

- `src/permissions/permissions.ts`
- `src/components/Can.tsx`
- `src/components/ProtectedRoute.tsx`
- `src/components/layout/Sidebar.tsx`

`permissions.ts` defines implied rights, for example `reports.manage` implies `reports.view` and `reports.export`, and `dashboard.manage` implies `dashboard.view`. If the authenticated user has no explicit rights in any group, the UI gives them `profile.view` by default so the self-profile sidebar section remains available. UI visibility must use the rights from `useAuth()` and should match the backend middleware for the same endpoint.

**Modules disabled per organization.** `GET /api/me` returns `disabled_modules: string[]` (set by the platform operator via `php artisan organization:modules:set` in `sifu-api`). This has the highest priority: `extractUserRights()` drops every right of a disabled module after expansion (so `users.manage` no longer implies `user-documents.*` when `user-documents` is off), and `useAuth().isModuleEnabled(module)` lets screens check it explicitly. Sidebar items and profile sub-items carry an optional `module` and are hidden when it is disabled. `Content.tsx` shows the "unauthorized" message for profile sections of a disabled module (`profile-events`, `profile-services`, `profile-grades`, `profile-documents`). The member form's Documents tab (`MembersView.tsx`) is hidden too. The module → right-prefix map in `permissions.ts` mirrors `config/organization-access.php` → `right_groups` from the API.

**Sidebar order and names.** `navGroups` in `Sidebar.tsx` follows an instructor's day: Acasă (`dashboard`); an always-open, unlabelled training group in the order used around a class: Prezență la antrenament (`attendance`), Antrenamente și evenimente (`events`), Sportivi (`members`), Grade și examene (`grades`); then collapsible groups, rarely used during class: "Financiar" (`menu.finance`: Abonamente și cursuri `services`, Plăți și cotizații `payments`, Rapoarte `reports`), "Comunicare" (`menu.communication`: Anunțuri `articles`, Campanii `campaigns`, SMS și notificări `sms`) and "Setări club" (`menu.organization`, Settings icon: Instructori și staff `admins`, Săli `branches`, Discipline `location-groups`, Grupe de antrenament `events/training-groups` (`events.manage`, module `events`), Roluri și permisiuni `access`, Câmpuri personalizate, Șabloane email, Setări SMTP). Page titles (`<ns>.title`) use the same wording as the menu, in all four locales. Profile tabs: Date personale, Securitate, Confidențialitate, Anunțuri, Evenimente, Abonamente, Cod de acces (`profile.codeTitle`), Grade, Documente. Section ids, routes and translation keys are unchanged.

**Hide the sidebar on desktop.** The header menu button (`header.toggleNavigation`) is visible on every screen size. Below `lg` (1024px) it opens/closes the off-canvas sidebar as before (`sidebarOpen`). On desktop it toggles `sidebarCollapsed` in `ERPPage`, which passes `desktopHidden` to `Sidebar` (adds `lg:hidden`, so the content takes the full width). The desktop choice is kept in `localStorage` under `sifu.sidebarCollapsed` (`'1'`/`'0'`), independent of `USE_LOCAL_ERP_CACHE`, and restored on reload.

**Sidebar expand/collapse.** Collapsible nav groups (e.g. "Financiar", "Comunicare", "Setări club") and nav items with children (e.g. "Antrenamente și evenimente") are closed by default and only auto-expand when they contain the currently active section; navigating to any other section resets manual expand/collapse state, so a branch you're not in always collapses back. The profile self/child row accordion follows the same rule (closes when leaving the profile section). This state lives entirely in `Sidebar.tsx` (`manualOpen`, `openProfileRow`), not in route/query state.

When documenting a page, mention both:

- UI right checks, if present
- backend endpoint rights assumed by the service

## Localization

Localization setup:

- `src/i18n/index.ts`
- `src/i18n/locales/ro.json`
- `src/i18n/locales/en.json`
- `src/i18n/locales/it.json`
- `src/i18n/locales/fr.json`

Any new visible label, button, status, loading text, error, or empty state must be added to all four locale files. Prefer existing namespaces such as `dashboard`, `reports`, `services`, `members`, `payments`, and `common`. The `attendance` namespace belongs to the attendance roster screen (`menu.attendance` for its sidebar entry).

The language selector offers RO, EN, IT, and FR. The selection is saved in `master-erp-language`. Romanian is the default and fallback; unsupported saved preferences (including the removed `uk`) are reset to `ro` on startup.

## UI Architecture

Shared primitives:

- `src/components/primitives/index.ts`
- `src/components/primitives/actions/Button.tsx`
- `src/components/primitives/cards/SectionCard.tsx`
- `src/components/primitives/cards/StatCard.tsx`
- `src/components/primitives/feedback/Alert.tsx`
- `src/components/primitives/feedback/StatusBadge.tsx`
- `src/components/primitives/forms/Input.tsx`
- `src/components/primitives/forms/Select.tsx`
- `src/components/primitives/forms/Textarea.tsx`
- `src/components/primitives/filters/FilterBar.tsx` (`FilterBar`, `FilterField`, `FilterInput`, `FilterSelect`)
- `src/components/primitives/tables/DataTable.tsx`

Feature modules should reuse these primitives and keep dense operational layouts. Avoid landing-page style sections inside ERP screens.

**Mobile tables.** `DataTable` (with `TableShell`, `TableRow`, `TableHeadCell`, `TableCell`, `EmptyTableRow`) renders a regular horizontally scrollable table from `sm` up and, below `sm`, one labelled card per row with no horizontal scroll (the header is hidden; `TableCell label` repeats the column name; long values wrap). `DataTable minWidth` sets the desktop minimum width class (default `sm:min-w-[920px]`; use `sm:min-w-full` for narrow tables). `TableCell hideOnMobile` drops a cell from the card when its value is already shown in the card header. The usual pattern for the first cell: the main name, plus a `sm:hidden` status badge on the right, on a `max-sm:bg-slate-50` header strip. Screens using it: Members/Admins list (name + status header, tap-to-call `tel:`/`mailto:` contact, full-width Edit/Delete), member form tabs (current services with a full-width actions menu, service history, grades, events, activity, documents), parent-user search (a plain list), event occurrences (date + interval + status in the header, the participants panel nested as its own card), occurrence participants and the add-participants picker (checkbox top right of the card), Services list and service members, My profile events/services/grades, privacy consents, SMS, campaigns, reports (payment documents, service expirations, event participation, segments), Payments, Events list, Branches, Location groups and Grades. Still raw tables with horizontal scroll (desktop admin screens): Groups & rights, Custom fields, Articles list, Event categories.

List filter zones use `FilterBar`: a light panel (`px-3 py-2.5`, no card) with one wrapping row on desktop and a column on mobile. All controls are `h-9` (`FilterInput`/`FilterSelect`, `Button size="sm"`), labels are tiny (`FilterField`, `hideLabel` keeps them sr-only) and fields align on `items-end`. `FilterField width="search"` is the wide flexible text field; `xs|sm|md|lg` are fixed desktop widths. `actions` (Search/Apply, Refresh) sit right-aligned on the same row. `onReset` + `hasActiveFilters` show a `common.resetFilters` button only when filters are active. Secondary filters go in `more`, behind a `common.moreFilters` toggle with a `moreActiveCount` badge (Events list: recurrence/service/paid/sort/direction; Reports summary: group by/payment type/service type/admin/segment; service expirations: day range; event participation: time range/underutilized threshold). Used on Events list, event categories, event occurrences tab, event calendar toolbar, Members/Admins list and member activity tab, Services, SMS, Articles, Branches, Location groups, Grades, Reports (summary, payment documents, service expirations, event participation); Groups & rights uses `FilterField`/`FilterInput` inside the card header. The bar is layout only: each page keeps its own state, query params, Enter-to-search and reload logic. Reset buttons were moved from the card headers into the bar on Members/Admins, Services and SMS (same reset handlers); Events, categories, occurrences, Articles, Branches and Location groups gained a reset that clears their existing filters.

Forms that persist data should expose both `Save` and `Save and close` actions where the form stays open after a normal save. The `Save and close` action must persist, reload the relevant list, then return to the list view or close the inline form.

Shared ERP types:

- `src/types/erp.ts`
- `src/components/erp/shared/types.ts`

## Feature Map

### Global Header Search

The header search input (`src/components/layout/Header.tsx`, desktop inline and the mobile toggle panel) renders `GlobalSearch.tsx`; the logic lives in `useGlobalSearch.ts` (same folder). Typing at least 2 characters triggers, after a 300 ms debounce, parallel requests with `search=<q>&per_page=3`, only for categories the user has rights for (same rights as the backend route middleware):

- Users: `GET /api/clients` (same list as the Members page, so administrators do not appear twice) via `erpApiService.listPaginated` (`users.view`/`users.manage`); shows name + email/phone; opens `/erp/members/:id`.
- Administrators: `GET /api/administrators` via `erpApiService.listPaginated` (`users.view`/`users.manage`); shows name + email/phone; no detail route, opens `/erp/admins?search=<q>`.
- Events: `GET /api/events` via `eventService.getEvents` (`events.view`/`events.manage`); shows title + category/start date; opens `/erp/events/:id`.
- Services: `GET /api/services` via `erpApiService.list` (`services.view`/`services.manage`); shows name + formatted price; no detail route, opens `/erp/services?search=<q>`.

Requests use `Promise.allSettled` (a failing category is just hidden) and a request id, so responses from stale queries are ignored. The dropdown groups max 3 results per category under an icon header, hides empty categories, and shows loading / "no results" states (`header.searchLoading`, `header.searchNoResults`, `header.searchCategories.*`). Keyboard: ArrowUp/ArrowDown move through results, Enter opens, Escape closes the dropdown (on mobile a second Escape closes the search panel); clicking outside closes it. ARIA: input `role="combobox"` with `aria-activedescendant`, results `role="listbox"`/`role="option"`, grouped with `role="group"`.

`?search=` deep links: `Content` (for `ServicesView`) reads the `search` query param and passes it as `initialSearch` (keyed, so a new query remounts the list). Members/Admins (`UserManagementView`) read `search` and their list filters directly from the URL (see Members > List filters), so a new query refetches without a remount.

### Dashboard

Main files:

- `src/components/erp/dashboard/DashboardView.tsx`
- `src/services/dashboardService.ts`

**Weekly calendar scope (instructors).** On mount the dashboard calls `GET /event-occurrences?mine=1&per_page=1`; if `meta.total > 0` the user is treated as an instructor, the weekly calendar (and the "today's training" card derived from it) loads with `mine=1` by default, and a "Only mine" / "Whole club" toggle appears in the calendar header. Non-instructors see no toggle and the unfiltered club schedule. The week is not loaded until this check resolves, to avoid a double fetch.

The dashboard is API-driven and calls `GET /api/dashboard` through `/dashboard` in `dashboardService` for KPI cards, revenue by period, member status, activity, and automation indicators. Those operational widgets require `dashboard.view`, `dashboard.manage`, `reports.view`, or `reports.manage`. The announcements feed is loaded separately from `articlesService.feed()` and remains visible to authenticated users even when they do not have dashboard/reporting rights. The weekly calendar is also visible to every logged-in user, loads read-only occurrences from `GET /api/event-occurrences`, and opens event details in a dashboard modal instead of routing users without event rights into the administrative Events module.

### Rapid Check-In

- `src/components/erp/check-in/CheckInView.tsx`
- `src/services/checkInService.ts`
- `src/components/erp/dashboard/DashboardView.tsx`
- `src/pages/erp/ERPContentRoutes.tsx`
- `src/i18n/locales/ro.json`, `en.json`, `it.json`, `fr.json`

The reception form is embedded at the top of the dashboard (`DashboardView` renders `<CheckInView embedded />`, without `PageShell`) for users with `event_participants.manage` or `checkins.manage`, both in the full dashboard and in the reduced view for users without dashboard rights. It is no longer in the sidebar; the `/erp/check-in` route still works as a standalone page for direct links. It loads all scheduled classes for the current day from `GET /api/check-ins/occurrences/current`, lets the operator choose the class, searches members through `POST /api/check-ins/search`, and confirms attendance through `POST /api/check-ins/confirm`.

The UI is optimized for keyboard-scanner input: the operator focuses one large input, scans or types a code/phone/email or a member's first/last name (any order), presses Enter, then confirms attendance when the API verdict allows it. When several members match, the API returns `verdict=multiple_matches` with `candidates` (max 20, `candidates_truncated` beyond that); the screen lists them (name, inactive badge, code · phone · email) and clicking one re-sends `POST /api/check-ins/search` with `user_id` to get that member's verdict. It displays the backend verdict directly (`allowed`, `refused`, `requires_payment`, `document_expired`, `already_present`, `not_found`, `multiple_matches`) and does not recalculate subscription eligibility client-side. Operators with `checkins.override` see an explicit exception action for refused verdicts. The verdict panel is rendered only while a search is loading or after the API returned a result (no placeholder box before the first search); the separate "selected class" card was removed because the class is already shown in the dropdown. The side "Last check-in" card shows the searched member's last check-in (only when a member is found) and, below it, the latest 10 checked-in members from `GET /api/check-ins/recent` (name, class, time), loaded on mount and refreshed after every confirmed check-in; clicking one re-runs the search with that `user_id`. When the refusal comes from missing services, the verdict panel also lists the unmet service groups of the class (`missing_service_groups` resolved against `occurrence.event.service_groups`, see Events).

### Attendance Roster

- `src/components/erp/attendance/AttendanceView.tsx`, `src/components/erp/attendance/attendanceHelpers.ts`
- `src/services/checkInService.ts` (`currentOccurrences(mine)`, `roster`, `recordAttendance`)

Mobile-first screen at `/erp/attendance` (sidebar "Attendance" under Events' group, rights `checkins.manage` or `event_participants.manage`, module `events`; also linked as "Take attendance" from the dashboard "Today's training" card). It loads today's occurrences with `GET /check-ins/occurrences/current?mine=1`; when that list is empty on first load it falls back to the whole club. The "Only mine" / "Whole club" toggle reloads the list. Choosing a class loads `GET /event-occurrences/{id}/roster` (participants ∪ recent attendees of the same event ∪ event group members). Rows are large tap targets (≥ 48 px) with a checkbox, name, current grade and participant status. Rows with `access_override: true` (participation forced past the access checks: check-in/attendance override or forced add from the events panel) show the same amber "Forțat / excepție" badge next to the name as the events participants table (`events.forcedParticipant`, tooltip `events.forcedParticipantHint`); after saving, rows whose result has `reason: override_allowed` get the badge immediately. Attended participants start ticked. Rows whose verdict refuses access (missing service, document expired, payment, inactive, capacity) cannot be ticked and show the reason plus `describeMissingServiceGroups()` lines; users with `checkins.override` get an "Exception" toggle that ticks them and sends them in `allow_override`. "All present" ticks every tickable row. The search field first filters the class list as you type (name/code, with a "N in the class list" count). The explicit "Search \"…\" in the whole club" button calls `POST /check-ins/search` and opens a bordered results panel: one row per match (single match or `multiple_matches` candidates), each with a green "Add" button ("Tick" when the member is already in the list) and, for a single match, the refusal reason. Adding fetches the verdict when needed, inserts the row at the top (ticked when access is allowed), clears the search, highlights and scrolls to the row, and shows a confirmation that reminds to save (or why the member cannot be ticked). The sticky bottom button "Save attendance (N)" counts pending changes and sends one `POST /event-occurrences/{id}/attendance` with `attended` (ticked), `absent` (unticked rows that were registered/attended) and `allow_override`; per-member results are shown inline and a refused member stays unticked with the API reason. The API consumes subscription access only for members who were not registered yet; saving again is idempotent.

### Members

Main files:

- `src/components/erp/members/MembersView.tsx`
- `src/components/erp/members/UserDocumentsPanel.tsx`
- `src/components/erp/members/MemberFormPage.tsx`
- `src/services/ErpApiService.ts`
- `src/services/paymentService.ts`
- `src/services/serviceLifecycleService.ts`

The members module manages users, profile fields, locations, service assignments, assignment lifecycle actions, related payments, and private member documents. In the users table, a member's guardian/tutor is shown under the member name when the API returns the `parent` relation. Service assignment status should come from the API payload (`service.status` or `service.pivot.status`) and not be recalculated only from dates.

Member documents are shown in a dedicated edit tab when the authenticated operator has `user-documents.view`, `user-documents.upload`, `user-documents.delete`, or `users.manage`. Upload and replace use `multipart/form-data`; download first requests a temporary signed URL and then fetches the blob with the bearer token. The UI supports the backend categories `membership_request`, `identity_document`, `gdpr_agreement`, `certificate`, `contract`, `photo`, and `other`.

Free services can be activated without a payment. Paid services still activate through a confirmed payment linked to the `service_user` assignment. When editing a user's services, the UI should preserve existing assignment ids/status/payment links by sending the current assignment list rather than forcing a detach/recreate flow.

Each persisted service assignment in the member services tab can download a payment note PDF through `ErpApiService.downloadServicePaymentNote()`, which calls `GET /api/service-assignments/{assignment}/payment-note` and saves the returned blob locally. Assignments without an invoice number show a generate invoice button that calls `serviceLifecycleService.generateInvoice()`, backed by `POST /api/service-assignments/{assignment}/invoice`, and refreshes the member after the database row is updated.

Confirmed payments listed under a member service expose a receipt download action that calls `ErpApiService.downloadPaymentReceipt()` and saves the returned PDF blob.

Own e-mail change: when the operator edits their own record (`editing.id` equals the authenticated user id) through `PATCH /users/{self}` or `/administrators/{self}` and the e-mail differs (trimmed, case-insensitive) from the saved one, the Details tab shows a current-password field (`users.currentPasswordForOwnEmail`) and the payload adds `current_password`. Save is refused client-side with `users.currentPasswordRequired` when it is empty; the API answers `422` on `current_password` when it is wrong. The member form never sends `password`, so a password change goes through Profile (`PATCH /me/password`). The field is cleared on open, save and close.

`ErpApiService.searchUsersByCode()` (`GET /users/search/user-code`, currently without UI consumers) returns the minimal `UserCodeSearchResult` card (`id, user_code, first_name, last_name, active, active_grade {id,name}, active_services [{id,name}], has_active_service`; no e-mail, phone, groups or service history). The API applies the same organization, location and instructor scopes as the member lists and answers an empty page below 3 characters, so the service skips the request for shorter terms (`USER_CODE_SEARCH_MIN_LENGTH`).

Service history must display the lifecycle status returned by the API. Do not collapse non-active states into a generic expired label and do not decide history membership only from dates.

List filters (`UserManagementView`, shared by Members `/erp/members` and Admins `/erp/admins`): the URL query string is the source of truth. `search` plus the filter params are read with `useSearchParams`, serialized into one list query and sent as-is to `GET /api/clients` or `GET /api/administrators` (all optional, combined with AND; empty/"all" values are not sent). Filter handlers only update the URL (`replace`); one effect refetches page 1 when the list query or page size changes, so filters survive refresh and a filter change resets the page. Opening/closing a member (`/erp/members/{id}`) keeps the query string. Params (API contract): `active` `0|1`, `has_active_service` `0|1`, `service_id`, `service_expiring_days` (UI offers 7/14/30, API accepts 1–365, includes grace period), `grade_id`, `location_id`, `document_expired` `0|1`, `training_group_id`, `sort` `name` / `-created_at` (newest) / `created_at` (oldest) / `id` / `-id`. The view's `defaultSort` prop is sent when the URL has no `sort`: Members (`UsersView`) use `-created_at` and their Sort select offers only creation date: newest (empty option, `-created_at`) / oldest (`created_at`); Admins send nothing (API default `name`) and offer name / newest / oldest. Members: primary row = search, Active (all/active/inactive), Active service (all/yes/no), Grupă (`training_group_id`, shown only when `/training-groups` returned items), per page; "More filters" = Service (active org services from the existing `services` lookup), Expires in, Grade (existing grades lookup, only with `grades.view`/`grades.manage`), Location (existing `locations` lookup), Expired documents, Sort; the badge counts active "more" filters. `service_id` and `service_expiring_days` are evaluated independently server-side, so an amber hint (`users.filters.serviceExpiringHint`) is shown when both are set. Admins: only Active (primary), Location and Sort ("more"); other params are ignored from the URL. Reset clears search, every filter and page size. Invalid values return 422; the field error messages are shown in the list error banner. Labels live in `users.filters.*` (all four locales). Members and Admins both load the list on open (paginated; Members newest first by `-created_at`). The optional `requireFilter` prop (currently unused) would instead skip the request until a search term or filter is set (`sort` alone does not count) and show `users.filterRequired`. Count line: `users.showingCountOfTotal` ("2 sportivi din 300") using `meta.scope_total` from the list response (total before search/filters); when filters are required but missing, a `per_page=1` request fetches only that total. Falls back to `users.showingCount` when the API sends no `scope_total`. `members.countLabel` is "sportivi" (ro).

### Services

Main files:

- `src/components/erp/services/ServicesView.tsx`
- `src/components/erp/services/ServiceFormPage.tsx`
- `src/services/ErpApiService.ts`

The services module manages service definitions, including type, expiration rule, fixed expiration date, grace period, max accesses, duration, price, max users, and active flag. Assignment lifecycle is handled from the member services tab, not from the definition list.

### Payments

Main files:

- `src/components/erp/payments/PaymentsView.tsx`
- `src/components/erp/payments/PaymentFormPage.tsx`
- `src/components/erp/payments/PaymentPopup.tsx`
- `src/services/paymentService.ts`
- `src/services/ErpApiService.ts`

Payments are loaded from the backend and can be linked to service assignments or event participants depending on model fields returned by the API. Financial reporting also reads payment aggregates.

### Reports And Segments

Main files:

- `src/components/erp/reports/ReportsView.tsx`
- `src/services/reportingService.ts`
- `src/services/segmentsService.ts`

Reports call financial reporting endpoints and display filters, KPI aggregates, revenue by period, receivables, renewals, bank reconciliation, export status, and segment management. The Payments submenu filters by period and lists invoices, payment notes, and receipts from `GET /api/reports/financial-documents`; users with export rights can download one document or a ZIP with all filtered documents. Generated invoices expose both PDF and XML e-Factura downloads. Event participation invoices come as `type: "event_invoice"` (id = `event_occurrence_user.id`, description "Eveniment <titlu> - <data>") and also get PDF + XML via `GET /api/reports/financial-documents/event_invoice/{id}/download/{pdf|xml}`; rows with `source: "event"` get an "Eveniment" badge (`reports.sourceEvent`) next to the type label; the ZIP includes them. On the Summary tab, the invoiced/paid/outstanding KPIs include paid-event participations and, when `receivables.by_type` is returned, show the service/event split as helper text (`reports.kpis.byTypeSplit`). `services.types.event` translates the `service_type: "event"` value used by event rows in the receivables/breakdown endpoints (`GET /api/reports/financial/receivables`, breakdown), which the UI does not currently render as tables. Export and document downloads use blob requests rather than normal JSON unwrapping. Segment management (create/edit/delete, member preview, "use segment") lives in its own Segments tab, shown only with `segments.view`, `segments.manage`, `reports.view` or `reports.manage`; "use segment" applies the segment to the financial report filters and switches back to the Summary tab. Segments are still loaded on page open because the Summary filters offer a segment selector. Report tabs are ordered Payments, Service expirations, Event participation, Segments, Summary; Summary stays the default tab. The Summary tab holds the financial report and, below it for users with `reports.export` or `reports.manage`, the financial exports card (CSV/XLSX via `POST /api/reports/financial/exports`). That card explains what the file contains (one row per payment matching the filters above, with the column list), lists the currently active filters, shows the async steps (generate → refresh status until completed → download) and translates export statuses (`reports.exportStatuses.*`); copy lives under `reports.exportHelp.*`. The Event participation tab does not request or show the list (KPIs and table) until at least one filter is set — period, category, location or time range; the underutilization threshold alone does not count. Without a filter it shows `reports.eventParticipationFilterRequired`, and Reset clears the previous result.

### Events

Main files:

- `src/components/erp/events/EventsModule.tsx` (router only — `EventsModuleRoutes`, the only export consumed outside this folder)
- `src/components/erp/events/helpers.ts` (pure helpers/constants: `fieldError`, `flattenApiErrors`, `downloadBlob`, date/time formatters, `eventLocationLabel`, calendar range math, `weekdays`/`eventStatuses`/`occurrenceStatuses`/`participantStatuses`)
- `src/components/erp/events/ui.tsx` (shared presentational pieces: `TextField`, `SelectField`, `StatusBadge`, `RecurrenceBadge`, `CategoryBadge`, `ServiceRequirementBadge`, `DeleteConfirmModal`, `CancelOccurrenceConfirmModal`, `Pagination`)
- `src/components/erp/events/hooks.ts` (`useEvents`, `useEvent`, `useEventOccurrences`, `useEventParticipants`, `useEventReferenceData`, `usePermissions`, `invalidateEventCategoriesCache`)
- `src/components/erp/events/EventsListPage.tsx` (events list/filters page, formerly `EventsPage`)
- `src/components/erp/events/EventForm.tsx` (create/edit event form)
- `src/components/erp/events/EventDetailsPage.tsx` (tabbed event detail container + `EventOverviewTab`)
- `src/components/erp/events/EventCategoriesPage.tsx`
- `src/components/erp/events/EventCalendarPage.tsx`
- `src/components/erp/events/EventOccurrencesTab.tsx`
- `src/components/erp/events/participantHelpers.ts` (participant-only pure helpers: `userLabel`, `participantUserId`, `participantPaymentModelId`, `participantName`, `hasActiveService`, `usersFromPayload`, `summarizeFutureOccurrences`)
- `src/components/erp/events/AddParticipantsPanel.tsx`
- `src/components/erp/events/OccurrenceParticipantsPanel.tsx`
- `src/components/erp/events/ParticipantPaymentModal.tsx`
- `src/services/eventService.ts`

Events include category CRUD, category filtering, a dynamic monthly/weekly calendar, occurrence and participant workflows, with participant payments handled by the event-specific modal/service flow. The dashboard exposes a read-only weekly calendar for all authenticated users. In the sidebar, "Evenimente" is an expand/collapse-only parent (clicking it never navigates) with three children: "Lista" (the events list page, section id `events`, for users with `events.view` or `events.manage`), "Calendar" (`/erp/events/calendar`, same rights), and "Categorii" (`/erp/events/categories`, requires `events.manage`).

**Shared reference data (`useEventReferenceData`).** `EventsListPage`, `EventForm`, and `EventCalendarPage` all consume `useEventReferenceData()` (`src/components/erp/events/hooks.ts`) instead of each fetching categories/locations/instructors/training groups independently. The hook loads four resources through the shared lookup cache (see API Client → Lookup cache): `GET /api/event-categories?per_page=100&is_active=1`, `GET /api/locations?per_page=100` (same key as Members/Reports/Articles), `GET /api/administrators` (instructors), and `GET /api/training-groups?is_active=1` (`{id, name, color}`). Initial state is read synchronously from the cache (`peekLookup`), so a remount within the TTL renders without a loading state. A failed fetch for any one resource (e.g. the operator lacks `locations.view`/`events.view`/`users.view`) resolves that resource to an empty list without blocking the others. `EventCategoriesPage` and `TrainingGroupsPage` mutate through `eventService` (not `ErpApiService`), so they call `invalidateEventCategoriesCache()` / `invalidateTrainingGroupsCache()` (thin wrappers over `invalidateLookup`) after a successful CRUD.

**Structured location/instructor on events.** `EventForm` has two optional selects — Location (`location_id`), Instructor (`instructor_id`) — backed by the reference data above, plus the pre-existing free-text "Location (free text)" field. On the API side (`EventResource`), `location`/`instructor` are resolved `{id, name}` objects from those foreign keys (`whenLoaded()`), while the legacy free-text label is returned separately as `location_text`; the write payload still sends the free-text value under the `location` key. UI code that displays an event's location prefers the structured `location?.name` and falls back to `location_text` (see `eventLocationLabel()` in `src/components/erp/events/helpers.ts`, and the equivalent inline fallback in the dashboard weekly calendar in `DashboardView.tsx`) — never reads `event.location` as a plain string.

**Event detail navigation (single route, tabbed).** `EventDetailsPage` is the only routed destination for a given event (`/erp/events/:eventId`, requires `events.view` or `events.manage`); there is no separate route for occurrences or for occurrence participants anymore. It renders as a container with two tabs, synced to a `?tab=overview|occurrences` query param (default `overview`) so links can deep-link straight into a tab:

- **Prezentare generală / Overview** (`EventOverviewTab`) shows event details (description, location, category, schedule, recurrence, service/payment requirements, status) plus the event-level edit action (`events.manage`).
- **Apariții / Occurrences** (`EventOccurrencesTab`) shows the paginated/filterable occurrence table (date range + status filters) that used to live at the removed `:eventId/occurrences` route, including the `events.manage`-gated cancel action with `CancelOccurrenceConfirmModal` described below.

**Filters synced to the URL, not local state.** The three filter surfaces in this module — `EventsListPage`'s list filters (`search`, `category_id`, `instructor_id`, `mine`, `status`, `recurrence_type`, `requires_active_service`, `requires_payment`, `sort`, `direction`, `page`), `EventCalendarPage`'s view state (`mode`, `anchor`, `category_id`, `instructor_id`, `mine`, `status`), and `EventOccurrencesTab`'s occurrence filters (`date_from`, `date_to`, `status`) — read from and write to `useSearchParams()` instead of local `useState`, so a filtered view survives refresh/back navigation and the URL is directly shareable. Each component reads its own query params (e.g. `EventCalendarPage` encodes `anchor` as a `YYYY-MM-DD` date-only string and `mode` as `month`/`week`) and writes back through a small local `updateFilters`/setter helper that deletes a param when it's back to its default (empty string, `page=1`, `sort=created_at`, `direction=desc`, `mode=month`, `anchor`=today) to keep default URLs clean; there is no shared/generic hook for this — each of the three call sites implements it inline (YAGNI, only 3 call sites). `EventDetailsPage`'s own `tab`/`occurrence` params (already URL-synced before this) are unaffected and continue to coexist with `EventOccurrencesTab`'s filter params in the same URL.

**Events list table.** `EventsListPage` uses the shared table primitives (`TableShell`, `DataTable`, `TableRow`, `TableCell` with `label` for the mobile card layout, `EmptyTableRow`) and `Alert` for load errors. It has 5 columns: Event (title linking to details, location with a pin icon when one is set, category badge), Schedule (`formatDeviceDate(start_date)`, `HH:MM – HH:MM` via `timeToHourMinute`, recurrence badge), Participation condition (`ServiceRequirementBadge` plus the price via `formatEventPrice(payment_amount, payment_type)`, which uses `Intl` currency formatting and falls back to `"amount CODE"` for an unknown code, or `events.free`), Status, Actions (a labelled "Details" button; occurrences, edit and delete are icon buttons with `title`/`aria-label`; edit/delete need `events.manage`). The module's `StatusBadge` and `RecurrenceBadge` (`events/ui.tsx`) translate API values through `events.statuses.<status>` (event, occurrence and participant statuses) and `events.recurrenceTypes.<type>`, falling back to the raw value for an unknown status. The list filter options use the same keys, plus `events.sortOptions.*` and `events.directionOptions.*`.

**Instructor filter.** `EventsListPage` and `EventCalendarPage` show an "Instructor" select fed by `useEventReferenceData().instructors`, with an extra "Only mine" option. One select value maps to two URL/API params (`helpers.ts`: `instructorFilterValue` / `instructorFilterParams`): `mine` → `mine=1` (and no `instructor_id`), an id → `instructor_id=<id>`, empty → neither. The API applies it (`GET /events`, `GET /event-occurrences`); the UI does not filter locally. It is a view filter, not data authorization.

**Inline participants (expandable row, not a route).** Each occurrence row has a "view participants" toggle (`event_participants.view`/`.manage`) and a "quick add participant" button (`event_participants.manage`). Clicking either expands that row in place and mounts `OccurrenceParticipantsPanel` (the former `EventParticipantsPage`) scoped to that occurrence id, with a close button to collapse it again; only one occurrence can be expanded at a time. The panel is a single white card inside the expanded row: a header (title with the formatted occurrence date, refresh payments, attendance PDF, add participant, close) and a flat table with columns User (name, email, registration time, forced badge), Status (select with translated `events.statuses.*` for `event_participants.manage`, badge otherwise), Payments & documents (payments, receipt and invoice actions as plain text links, no nested cards), Notes and Actions (save, which turns primary when the row has unsaved changes; add payment; delete). `AddParticipantsPanel` opens as a `Modal` (`max-w-4xl`) over the page instead of a card nested inside the panel; clicking a user row toggles its selection. The panel composes `AddParticipantsPanel` and `ParticipantPaymentModal` (the former card-scan panel `ScanParticipantPanel` was removed; card scanning lives only in Check-in); the occurrence id comes from the expanded-row state instead of a route param. Quick participant add loads users from `GET /api/event-occurrences/{occurrence}/eligible-participants?include_ineligible=1` (eligible and ineligible, see below), supports search and multi-select, saves through `POST /api/event-occurrences/{occurrence}/participants/bulk`, and defaults the participant status to `registered`. The API accepts at most 200 `user_ids` per request (`422` above); the panel shows `events.bulkParticipantsLimit` and disables the add button when the selection (kept across pages) exceeds `MAX_BULK_PARTICIPANTS = 200`. Adding/removing/updating a participant from the panel also reloads the parent occurrence list so participant counts/available places stay in sync without leaving the page. Other parts of the app that want to deep-link into a specific occurrence's participants (e.g. the dashboard/monthly calendar) link to `/erp/events/:eventId?tab=occurrences&occurrence=:occurrenceId`; `EventOccurrencesTab` auto-expands that occurrence once, then drops the `occurrence` param so collapsing/re-expanding behaves normally.

The occurrences tab (`EventOccurrencesTab`, `src/components/erp/events/EventOccurrencesTab.tsx`) lets operators with `events.manage` cancel a scheduled occurrence. The cancel button is disabled when the occurrence status is already `cancelled` or `completed`. Clicking it opens a confirmation modal (`CancelOccurrenceConfirmModal`) before doing anything, since cancellation notifies registered/attending participants and cannot be undone from the UI. Confirming calls `eventService.cancelOccurrence()`, backed by `PATCH /api/event-occurrences/{occurrence}/cancel` (requires `events.manage`; returns 400 if the occurrence is already cancelled/completed, in which case the API error message is shown through the existing `Toast`). On success the occurrence list is reloaded from the API so the row reflects the new `cancelled` status. The modal has an optional textarea "Message for participants" (`events.cancelReasonLabel`, max 500 characters with a remaining-characters hint); the trimmed text is sent as `reason` (`eventService.cancelOccurrence(id, reason)`, body `{}` when empty) and the API adds it, together with the session date and time, to the `occurrence.cancelled` notification. `EventOccurrence.cancellation_reason` is shown under the "Cancelled" badge in the occurrences table.

**Bulk-add to future occurrences of a recurring event.** In `AddParticipantsPanel`, the quick-add form has a checkbox ("Adaugă și la apariițiile viitoare ale acestui eveniment") that is unchecked by default. When checked, `eventService.bulkAddOccurrenceParticipants()` sends `apply_to_future_occurrences: true` in the `POST /api/event-occurrences/{occurrence}/participants/bulk` payload alongside the selected `user_ids`. The endpoint then also applies the same bulk-add to every future `scheduled` occurrence of the same event (partial success per occurrence, not all-or-nothing). The response is read in `raw` mode (no `{ data }` unwrap) so the panel can read the sibling `future_occurrences_updated` array (one entry per future occurrence, with `added_user_ids` and a `skipped` list with reasons) in addition to `data`. After a successful save, the panel summarizes that array (`events.futureOccurrencesSummary`, count of occurrences with adds and total skipped participants) and surfaces it as a success `Toast` through `OccurrenceParticipantsPanel`'s `onNotify` callback. Leaving the checkbox unchecked keeps the previous single-occurrence behavior unchanged.

**Training groups ("Grupe").** Club training groups (Începători, Adulți, Avansați...) replace the former single permission group (`group_id`) on events; they grant no rights and only define the event's audience. Types `TrainingGroup`/`TrainingGroupSummary`/`TrainingGroupPayload` and calls `getTrainingGroups`/`createTrainingGroup`/`updateTrainingGroup`/`deleteTrainingGroup`/`getTrainingGroupMembers`/`syncTrainingGroupMembers` live in `src/services/eventService.ts` (`/api/training-groups*`).
- `TrainingGroupsPage` (`/erp/events/training-groups`, `events.manage`, linked from the events list header next to categories; section id `events/training-groups`): create/edit (name, colour, description, order, active), delete, and a members modal. The modal loads **every** members page before editing because `PUT /training-groups/{id}/members` replaces the whole list; members are added through `eventService.searchUsers` (≥2 characters) and saved in one sync.
- `EventForm` (tab "Locație și participanți"): chip checkboxes for active groups → `training_group_ids: number[]` (always sent; `[]` clears). Errors arrive as `training_group_ids.N` and are shown under the chips. `EventDetailsPage` and the events list show `TrainingGroupBadges` (`ui.tsx`, colour dot + name); the list has a "Grupă" filter (`training_group_id` in the URL / API query).
- `AddParticipantsPanel`: when the event has training groups, a "Doar membrii grupelor evenimentului" toggle (on by default) sends `training_group_only=1` to `eligible-participants`; group members are listed first by the API and tagged "În grupă" (`in_training_group`). With the toggle off, non-members are listed but are **ineligible** like members missing services (API `eligible=false`): their service cell shows "Nu e în grupa evenimentului" (`events.notInTrainingGroupShort`) and they can be added only through force (`checkins.override`, same flow as below). A user forced only past the group check still consumes service entries (API: no `access_override`). Refusals with `reason=not_in_training_group` (or `not_in_training_group`/`not_in_training_group_user_ids` next to `missing_required_service`) add the line `events.notInTrainingGroupError` via `participantErrorMessage()`; future occurrences skipped with `reason=not_in_training_group` are counted in the future summary (`futureSkipServiceLines()`).
- Members/admins form (`MembersView`, "Grupuri" tab): a second block of checkboxes for training groups → `training_group_ids` (list loaded from `/training-groups`; empty without `events.view`). The members list has a "Grupă" filter in the primary filter row (`training_group_id`, clients/users only). Each list row shows the user's training groups as `TrainingGroupBadges` (colour dot + name) under the name, from `training_groups` in the list response; nothing is shown when the user has none.
- Sidebar "Setări club" has a "Grupe de antrenament" entry pointing to the same page (`events/training-groups`).
- Profile → Evenimente (`src/components/erp/profile/ProfileEventsPage.tsx`, self or child, read-only): an "Activitatea mea" card with four tiles from `GET /me/attendance-summary` (`getAuthenticatedUserAttendanceSummary`): attended (+ last 30 days), attendance rate (+ unmarked sessions count), absences (+ last attendance) and the next session; the subject's groups as `TrainingGroupBadges` from `GET /me/training-groups`. Summary and groups are secondary: a failure leaves the tiles at `-` / hides the groups, never the list. Below, "Evenimentele mele" with an Următoare / Istoric toggle (`GET /me/events?period=upcoming|past`, `getAuthenticatedUserEvents({ childId, period, page })`) and real pagination (15 per page, `users.pageOf`). Columns: event (cancelled sessions show a `cancelled` badge and the reason), date and time (`start_datetime` – `end_datetime`), venue (`event.location.name` or `event.location_text`), instructor, and the member's own `participant_status` badge. The page resets to 1 when the child changes and never shows the previous child's rows. Paginated self endpoints use `apiClientRaw` (`src/api/apiClient.ts`), which keeps `meta`; `apiClient` unwraps `data` and drops it.
- Sidebar account footer: accounts whose only right is `profile.view` (members/students) show `common.memberAccount` ("Membru") instead of `common.administrator`.

**Duplicate an event.** On `EventDetailsPage`, operators with `events.manage` see a "Duplică" button next to the edit action. It navigates to the create route (`/erp/events/new`) passing the source event id through router `state` (`{ duplicateFromId }`) rather than a URL param. `EventForm` in create mode detects that state, loads the source event via `eventService.getEvent()`, and prefills the form with its title (suffixed, `events.duplicateCopySuffix`), description, category, structured location/instructor (`location_id`/`instructor_id`), training groups (`training_group_ids`), free-text location fallback, start/end time of day, recurrence type/days/monthly day, required service groups (`service_groups`), and payment requirements/amount — but clears `start_date`/`end_date` so the operator must pick a fresh start (and optionally end) date before saving. A banner (`events.duplicatedFromNotice`) explains the form was prefilled from the source event. Saving still goes through the normal `eventService.createEvent()` call; no participants or occurrences are cloned, and nothing is duplicated automatically until the operator submits the form.

**`EventForm` layout — internal tabs, single form, unified errors.** `EventForm` remains one `<form>` (no stepper/wizard, no per-tab validation gating); its fields are split into four internal tabs inside the same `SectionCard`, reusing the pill-style tab bar of `EventDetailsPage`: "General" (`events.formTabGeneral`: title, category, status, description), "Program" (`formTabSchedule`: start/end date, start/end time, recurrence type, weekly days / monthly day shown conditionally), "Locatie si participanti" (`formTabLocationParticipants`: location select, free-text location, instructor, group, max participants), and "Acces si plata" (`formTabAccessPayment`: requires-active-service + `ServiceGroupsEditor`, requires-payment + amount/currency). The active tab is local component state (`activeTab`, default `general`) — it is not a URL param, so it never touches the `?tab=` param owned by the event details tabs (the edit form lives on its own `/erp/events/:id/edit` route anyway). All tab panels stay mounted and are only hidden via CSS, so form state (and any local state inside `ServiceGroupsEditor`) survives tab switches; the Cancel / Save / Save and close buttons sit below the panels and are visible on every tab. Each error key is mapped to its tab through `fieldTabs` (prefix match, so `service_groups.0.1` belongs to "Acces si plata"); every tab button shows a red badge with the number of fields in error (`events.formTabErrors` as title/aria-label). On submit, after client validation fails or after a server `422`, `focusTabWithErrors()` (called from the submit handler, not from an effect) keeps the current tab if it has errors, otherwise switches to the first tab, in tab order, that does. Dependent fields are cleared in the change handler (`normalizeDependentFields`), not in effects: recurrence days/monthly day per recurrence type, `service_groups` when requires-active-service is unchecked, payment amount/currency when the event is not paid. The edit flow syncs the loaded event into the form during render (`loadedEvent` guard), not in a `useEffect`. Client-side validation errors (`validate()`) and server-side `422` validation errors (`ApiValidationError.errors`) are both kept as `Record<string, string[]>` and merged into one `errors` object per render (`{ ...serverErrors, ...clientErrors }`, client wins per-field since it re-validates on every submit); every field reads its message through the single `fieldError(errors, name)` helper, so a field never shows two stacked messages for the same error.

**Required services as groups (OR inside a group, AND between groups).** `EventItem.service_groups` (`EventResource`, also on `occurrence.event`, check-in `occurrence.event`, `/users/{user}/events`, `/me/events`) is `EventGroupService[][]` (`{id, name, type, price, currency, max_accesses, is_active}`), ordered and 0-indexed; `[]` when there are no groups. The member needs one active service from every group, e.g. `(Taxa lunară sau Taxa anuală) și Taxa FRAM`. `requires_active_service=true` with `service_groups=[]` means any active service is enough. There is no `required_service_id`/`required_service` anymore.
- Form: when requires-active-service is checked, `EventForm` renders `ServiceGroupsEditor` (`src/components/erp/events/ServiceGroupsEditor.tsx`): one card per group ("Grup N · oricare dintre") with service chips and an add-service select, an "ȘI" separator between cards, "Adaugă grup" / "Șterge grup" buttons, and a hint text (any active service when there are no groups). A service already used in any group is not offered in the selects (the API rejects duplicates). Chip labels come from the active `/services` list plus the services embedded in the loaded/duplicated/saved event (for services no longer active).
- Payload: `service_groups: number[][]` is always sent explicitly on create/update (on update, omitting it would keep the stored groups); `[]` when requires-active-service is off. Empty groups are dropped before submit (the API drops them too), so `422` keys line up with the cards: `service_groups` (field), `service_groups.{i}` (group, shown under card i) and `service_groups.{i}.{j}` (duplicate/unknown/foreign service, shown under card i and highlighting chip j).
- Display: `serviceRequirementLabel()` / `formatServiceGroups()` (`src/components/erp/events/serviceGroups.ts`) render the requirement for `ServiceRequirementBadge` (events list, event overview) and the dashboard calendar modal (`events.requiresService`, `events.requiresAnyActiveService`, `events.noRequiredService`).
- Missing groups: refusals for missing services carry `missing_service_groups: number[]` (indexes into `service_groups`). `describeMissingServiceGroups()` turns them into lines like "Lipsește: Taxa FRAM" / "Lipsește unul dintre: Taxa lunară / Taxa anuală" (`events.missingServiceGroupSingle` / `events.missingServiceGroupAnyOf`). They are shown: in `CheckInView` under the verdict reason (`CheckInResult.missing_service_groups`, always present, `[]` otherwise); in the `AddParticipantsPanel` rows for ineligible members (see "Ineligible members and forced attendance" below) and in its error message; as an error toast in `OccurrenceParticipantsPanel` for the 403 from `PATCH .../participants/{user}` (reactivation); and in the bulk future-occurrences success toast (`futureSkipServiceLines()`, one line per missing description with the skipped count, from `future_occurrences_updated[].skipped[].missing_service_groups`). The `request()` helper in `eventService` copies `reason` and `missing_service_groups` from error bodies onto `ApiValidationError`; `participantErrorMessage()` builds the panel message. `Toast` renders with `whitespace-pre-line` so multi-line messages stay readable.

**Participant receipts and invoices (`OccurrenceParticipantsPanel`).** Each participant's payment lines (from `paymentService.listForModels('event_occurrence_user', pivot_ids)`) show a receipt download button (`events.downloadReceipt`) when the payment is `confirmed` and has `receipt_number`, using the existing `GET /api/payments/{payment}/receipt` (`paymentService.downloadReceipt`). When `occurrence.event.requires_payment` is true: if the participant has `invoice_number` (new `EventParticipantResource` fields `invoice_number`, `invoiced_at`, `payment` `{id,status,amount,receipt_number,paid_at}`), the row shows "Factura <nr>" plus PDF / e-Factura XML downloads via `eventService.downloadParticipantInvoice()` → `GET /api/event-occurrences/{occurrence}/participants/{user}/invoice/{pdf|xml}` (`event_participants.view`/`.manage`; files `factura-<nr>.pdf` / `efactura-<nr>.xml`); otherwise users with `event_participants.manage` see "Genereaza factura" for non-cancelled participants, calling `eventService.generateParticipantInvoice()` → `POST .../participants/{user}/invoice` (idempotent, no body), then reloading the participants. 422 `reason` `event_not_payable` / `participant_cancelled` map to `events.invoiceEventNotPayable` / `events.invoiceParticipantCancelled`; errors show in the panel banner. Invoice labels reuse `services.generateInvoice`, `services.invoicePdf`, `services.invoiceXml`.

**Bulk-add error messages show every failure, not just the first.** `AddParticipantsPanel` (used from `OccurrenceParticipantsPanel`) calls the bulk participant-add endpoint, which can return multiple `422` validation entries. The panel builds the message with `participantErrorMessage()`, which flattens `apiError.errors` with `flattenApiErrors()` (`Object.values(errors).flat().join('\n')`) instead of reading only the first message of the first field, and the message is rendered with `whitespace-pre-line` so each error shows on its own line.

**Ineligible members and forced attendance (`AddParticipantsPanel`).** The quick-add list calls `GET /api/event-occurrences/{occurrence}/eligible-participants?include_ineligible=1` (`EligibleParticipantFilters.include_ineligible`), so it lists every non-participant, paginated as before. Each `EventUser` carries `eligible: boolean` and `missing_service_groups: number[]`. Ineligible rows get a red "Nu îndeplinește condițiile" badge (`events.notMeetingRequirements`) in the service column plus the `describeMissingServiceGroups()` lines; `eligible=false` with `[]` (event requires any active service, no groups) shows "Fără serviciu activ" (`events.noActiveServiceShort`). Forcing reuses the check-in override right: `usePermissions().canForceParticipants` = `checkins.override`. Without it, ineligible rows have a disabled checkbox with a tooltip (`events.forceNotAllowedHint`) and the page-select checkbox skips them. With it, they can be selected. The selection is kept as `id -> eligible` across pages. When it contains ineligible members (missing services or outside the event's training groups), an amber checkbox "Forțează adăugarea a N membri care nu îndeplinesc condițiile" (`events.forceAttendanceConfirm`) must be ticked before saving, and the request sends `force: true`. `force` is sent only in that case, because the API returns 403 `reason=override_not_allowed` for `force: true` without the right even when every member is eligible. Duplicates (422) and capacity (400) still block. Forcing never applies to future occurrences: with "apply to future" checked, the panel warns (`events.forceNotAppliedToFuture`) and the API skips those members there with `reason=missing_required_service` (shown in the future summary toast). The success toast starts with `events.forcedParticipantsSummary` when `forced_user_ids` is non-empty. In the participants table, `EventParticipant.access_override === true` (forced enrollment or check-in confirmed with override) shows an amber "Forțat / excepție" badge under the name (`events.forcedParticipant`, tooltip `events.forcedParticipantHint`).

### Articles And Announcements

Main files:

- `src/components/erp/articles/ArticlesModule.tsx`
- `src/components/erp/articles/ArticlesList.tsx`
- `src/components/erp/articles/ArticleCreate.tsx`
- `src/components/erp/articles/ArticleEdit.tsx`
- `src/components/erp/articles/ArticleDetails.tsx`
- `src/components/erp/announcements/AnnouncementsView.tsx`
- `src/services/articlesService.ts`

Articles are API-driven and include audience/receipt behavior where exposed by the backend. Announcements are still represented by the ERP shared data shape and should be explained separately from articles when behavior differs.

### Campaigns

Main files:

- `src/components/erp/campaigns/CampaignsView.tsx`
- `src/services/campaignsService.ts`

Campaigns are API-driven and support the `mail` and `sms` channels. They can reference saved dynamic segments, show recipient preview, be scheduled or cancelled, and display delivery statistics.

### Organization And Access

Main files:

- `src/components/erp/branches/BranchesView.tsx`
- `src/components/erp/location-groups/LocationGroupsView.tsx`
- `src/components/erp/admins/AdminsView.tsx`
- `src/components/erp/access/GroupsRightsView.tsx`
- `src/components/erp/custom-fields/CustomFieldsView.tsx`
- `src/services/ErpApiService.ts`

These screens manage tenant structure, admins, rights/groups, and custom fields through the core ERP service.

**Instructor group preset (`GroupsRightsView`).** Next to "New", the "Instructor group" button opens the create form prefilled with `name=instructor`, a localized label/description and `right_ids` resolved from `GET /rights` by name: `events.view`, `events.scope_own`, `event_participants.view`, `event_participants.manage`, `checkins.manage`, `grades.view`, `grades.manage`, `users.view` (constant `INSTRUCTOR_PRESET_RIGHTS`). It only prefills the form and is saved through the normal `POST /groups`. `events.scope_own` is the API-side data scope: without `events.manage`, the API returns only events/occurrences where the user is the instructor, only the members linked to them (participants or event group members) in `/users`/`/clients`, and 403 for actions on other occurrences. The UI does not filter locally; screens simply show what the API returns (e.g. the dashboard "Whole club" toggle and `/erp/attendance` "Whole club" list only own classes for such a user). Club-wide member search stays available in check-in search and "add participants", so an instructor can add a new member to their own class.

### Grades

Main files:

- `src/components/erp/grades/GradesView.tsx`
- `src/components/erp/grades/GradeBulkAssignPanel.tsx`

`GradesView` (`/erp/grades`, `grades.view`/`grades.manage`) manages grade definitions (`/grades`), lists members per grade (`/grades/{id}/users`) and edits one member's grade history (`/users/{user}/grades`). For `grades.manage`, `GradeBulkAssignPanel` ("Bulk promotion (exam)") picks an active grade, an `obtained_at` date (≤ today, as the API validates) and a description, lets the operator tick members (client-side name/email filter over the same first 100 members `GradesView` loads, with "select all shown"), confirms, then sends one `POST /users/{id}/grades` per member **sequentially**. It is not atomic: successes are counted, failures are listed with the API message and stay selected for retry, and the grade lists/history reload afterwards. An atomic bulk endpoint and eligibility candidates are pending on the API (`docs/todo/03-api-grade-exams.md`).

Grade definitions have an order and optional eligibility criteria: the grade form edits `position` (empty on create → the API appends it at the end), `min_months_in_previous_grade` and `min_attendances_since_previous_grade` (empty → `null`); the list shows `#position` and the API returns grades ordered by position. `GradeBulkAssignPanel` (`grades.manage`) is the exam screen: choosing the target grade loads `GET /grades/{id}/candidates` (`gradeExamService.candidates`, 50 per page, server-side search debounced 300 ms) — members whose current grade is the previous one (or club members without a grade, for the first grade), each with the current grade and date, `attendances_since` and an "Eligible" / "Missing: 2 months, 6 attendances" badge (`grades.missing.*`). "Select eligible" ticks the eligible rows of the page; the selection persists across pages/searches. Submitting sends one atomic `POST /grades/{id}/assign` (`gradeExamService.assign`, via `apiClient` so `422` field keys survive): on `user_ids.N` errors nothing is saved and each error is shown with the member's name; on success the candidates, grade list and history reload.

### Profile

Main files:

- `src/components/erp/profile/ProfilePages.tsx`
- `src/context/AuthContext.tsx`
- `src/services/ErpApiService.ts`

Profile pages show the authenticated user's data, security area, event participation, and service status. In the sidebar, the self-profile row and any child rows are rendered after the operational navigation groups and are collapsed by default; expanding one row closes the previously open profile row. Service badges should use the lifecycle status returned by the API, with `is_currently_active` only as an active fallback.

The privacy panel (`src/components/erp/profile/PrivacyPanel.tsx`, `src/services/gdprService.ts`) rectifies profile data only administratively, through `PATCH /users/{id}/privacy/rectification` (members screen, operator with `gdpr.process`). In the self-service profile tab (Confidențialitate) name, e-mail and phone are read-only, the "Rectifica date" button is hidden and `profile.dataCorrectionHint` tells the member to contact the club; export, erasure request and consent events remain available. The API has no self-service rectification endpoint. When the operator opens their own record (`userId` equal to the authenticated user id) and the typed e-mail differs from the current one, a "current password" field appears and its value is sent as `current_password`; the API answers `422` on `current_password` without it (SEC-006). The API also e-mails the previous address about the change. For other users the operator variant needs no password. Administrative rectification, consent, erasure request and erasure processing answer `403` (`apiErrors."You cannot act on a user with higher privileges than yours."`) for a user who holds rights the operator lacks (SEC-005).

## Local Cache And Demo Data

`ERPPage` has two environment flags:

- `VITE_USE_LOCAL_ERP_CACHE`
- `VITE_USE_LOCAL_ERP_SEED`

These are compatibility paths for local seed/cache behavior. New production workflows should prefer API services and explicit loading/error/empty states.

## Explanation Style

When explaining a frontend feature:

1. Start with what the user can do in business terms.
2. List the screen/component files involved.
3. List API service files and endpoints consumed.
4. Explain permission checks.
5. Explain state management and loading/error/empty behavior.
6. Mention localization namespaces/keys when relevant.
7. Mention edge cases and known risks if visible in the code.

Example response shape:

```text
Functionalitatea X permite ...

Ecrane:
- src/components/...

API:
- service: src/services/...
- endpoint: METHOD /api/...

Permisiuni:
- ...

State/UI:
- ...

Observatii:
- ...
```

## Known Implementation Notes

- The frontend uses React 19, TypeScript, Vite, Tailwind utility classes, lucide-react icons, and recharts.
- Build validation is `npm run build`; local test/lint validation is `npm run test`.
- If `npm` or `node` is not available in the shell PATH, record that validation could not be run.
- Keep UI explanations aligned with current source files, not older localStorage demo behavior.
- Do not claim a workflow is API-driven unless a service file actually calls the backend for it.

### Organization Email Templates

`/erp/email-templates` is available under Organization through `EmailTemplatesView`, with `email_templates.view` or `email_templates.manage`; manage implies view. Direct navigation is also guarded, and view-only users cannot mutate content. `emailTemplatesService.ts` uses the shared authenticated JSON client for `/email-templates/types`, the unpaginated `/email-templates` list, POST, PATCH by ID, and DELETE by ID. No organization ID is sent.

The screen merges the API catalog with customizations by type, so defaults remain visible when the customization list is empty. The editor displays allowed variables and plain-text subject/body, validates required content, length, exact variable syntax and the mandatory account `{{setup_url}}`, and displays backend field errors. Save creates or updates; Save and close persists, reloads the catalog/list, then returns to the list. Restore default confirms deletion and reloads the default content; it does not disable emails. Read failures expose Reload, and mutation failures preserve the editor. Copy is in the `emailTemplates` namespace in ro/en/it/fr, with `menu.emailTemplates` for navigation.

Automatic account, session-registration and confirmed-payment delivery remains backend-owned. Content customization grants no notification consent; payment emails attach the existing PDF receipt independently of their text. SMTP, password reset and manual receipt download remain on their existing workflows. The UI does not generate setup tokens, send emails manually or preview real recipient data.
