import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { eventService, type EventCategory, type EventFilters, type EventItem, type EventOccurrence, type EventParticipant, type EventUser, type OccurrenceFilters, type Paginated, type PaginationMeta, type TrainingGroupSummary, type EventLocation } from '../../../services/eventService';
import { erpApiService } from '../../../services/ErpApiService';
import { invalidateLookup, peekLookup } from '../../../api/lookupCache';
import { useAuth } from '../../../context/useAuth';

export function usePermissions() {
  const { hasAnyRight } = useAuth();
  return {
    canViewEvents: hasAnyRight(['events.view', 'events.manage']),
    canManageEvents: hasAnyRight(['events.manage']),
    canViewParticipants: hasAnyRight(['event_participants.view', 'event_participants.manage']),
    canManageParticipants: hasAnyRight(['event_participants.manage']),
    // Same right as the check-in override: lets the operator force-enroll members that
    // don't meet the event's service requirement.
    canForceParticipants: hasAnyRight(['checkins.override']),
  };
}

function metaFrom<T>(payload: Paginated<T>): PaginationMeta {
  return payload.meta ?? {
    current_page: payload.current_page ?? 1,
    last_page: payload.last_page ?? 1,
    per_page: payload.per_page ?? payload.data?.length ?? 15,
    total: payload.total ?? payload.data?.length ?? 0,
  };
}

export function useEvents(params: EventFilters) {
  const { t } = useTranslation();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ current_page: 1, last_page: 1, per_page: 15, total: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await eventService.getEvents(params);
      setEvents(payload.data ?? []);
      setMeta(metaFrom(payload));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('events.loadEventsError'));
    } finally {
      setLoading(false);
    }
  }, [params, t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { events, meta, loading, error, reload };
}

export function useEvent(id?: number) {
  const { t } = useTranslation();
  const [event, setEvent] = useState<EventItem | null>(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      setEvent(await eventService.getEvent(id));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('events.loadEventError'));
    } finally {
      setLoading(false);
    }
  }, [id, t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { event, loading, error, reload };
}

export function useEventOccurrences(eventId?: number, params: OccurrenceFilters = {}) {
  const { t } = useTranslation();
  const [occurrences, setOccurrences] = useState<EventOccurrence[]>([]);
  const [loading, setLoading] = useState(Boolean(eventId));
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    if (!eventId) return;
    setLoading(true);
    setError('');
    try {
      const payload = await eventService.getEventOccurrences(eventId, params);
      setOccurrences(payload.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('events.loadOccurrencesError'));
    } finally {
      setLoading(false);
    }
  }, [eventId, params, t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { occurrences, loading, error, reload };
}

export function useEventParticipants(occurrenceId?: number) {
  const { t } = useTranslation();
  const [participants, setParticipants] = useState<EventParticipant[]>([]);
  const [loading, setLoading] = useState(Boolean(occurrenceId));
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    if (!occurrenceId) return;
    setLoading(true);
    setError('');
    try {
      const payload = await eventService.getOccurrenceParticipants(occurrenceId);
      setParticipants(Array.isArray(payload) ? payload : payload.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('events.loadParticipantsError'));
    } finally {
      setLoading(false);
    }
  }, [occurrenceId, t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { participants, loading, error, reload };
}

// Reference data (categories, locations, instructors, groups) shared across the events
// module. Previously `EventsPage`, `EventForm`, and `EventCalendarPage` each fetched
// categories independently on mount. This hook centralizes those fetches with a simple
export type EventReferenceOption = { id: number; name: string };

function instructorLabel(user: EventUser) {
  return user.name || `${user.first_name ?? ''} ${user.last_name ?? ''}`.trim() || user.email || `#${user.id}`;
}

// Reference lists come from the shared lookup cache (api/lookupCache.ts), under the same keys
// other screens use (Members, Reports), so they are fetched once per TTL across the app.
const CATEGORY_PARAMS = { per_page: 100, is_active: '1' };
const LOCATION_PARAMS = { per_page: 100 };
const GROUP_PARAMS = { is_active: '1' };

const toOption = (item: { id: number; name: string }): EventReferenceOption => ({ id: item.id, name: item.name });
const toInstructorOption = (item: EventUser): EventReferenceOption => ({ id: item.id, name: instructorLabel(item) });
// Active club training groups (audience of events), already ordered by sort_order/name.
const toGroupSummary = (item: TrainingGroupSummary): TrainingGroupSummary => ({ id: item.id, name: item.name, color: item.color });

const loadCategories = () => erpApiService.listCached<EventCategory>('event-categories', CATEGORY_PARAMS);
const loadLocations = () => erpApiService.listCached<EventLocation>('locations', LOCATION_PARAMS);
const loadInstructors = () => erpApiService.listCached<EventUser>('administrators');
const loadGroups = () => erpApiService.listCached<TrainingGroupSummary>('training-groups', GROUP_PARAMS);

// Categories and training groups are managed from this module (`EventCategoriesPage`,
// `TrainingGroupsPage`) through eventService, which does not go through ErpApiService's
// automatic invalidation: call these after a successful CRUD.
export function invalidateEventCategoriesCache() {
  invalidateLookup('event-categories');
}

export function invalidateTrainingGroupsCache() {
  invalidateLookup('training-groups');
}

export function useEventReferenceData() {
  const [categories, setCategories] = useState<EventCategory[]>(() => peekLookup<EventCategory[]>('event-categories', CATEGORY_PARAMS) ?? []);
  const [locations, setLocations] = useState<EventReferenceOption[]>(() => (peekLookup<EventLocation[]>('locations', LOCATION_PARAMS) ?? []).map(toOption));
  const [instructors, setInstructors] = useState<EventReferenceOption[]>(() => (peekLookup<EventUser[]>('administrators', {}) ?? []).map(toInstructorOption));
  const [groups, setGroups] = useState<TrainingGroupSummary[]>(() => (peekLookup<TrainingGroupSummary[]>('training-groups', GROUP_PARAMS) ?? []).map(toGroupSummary));
  const [loading, setLoading] = useState(() => !peekLookup('event-categories', CATEGORY_PARAMS) || !peekLookup('locations', LOCATION_PARAMS) || !peekLookup('administrators', {}) || !peekLookup('training-groups', GROUP_PARAMS));

  useEffect(() => {
    let active = true;
    // `loading`'s initial value (above) already reflects whether every resource is cached,
    // so it doesn't need to be re-set to `true` here on every mount.
    Promise.all([
      loadCategories().then((data) => { if (active) setCategories(data); }).catch(() => { if (active) setCategories([]); }),
      loadLocations().then((data) => { if (active) setLocations(data.map(toOption)); }).catch(() => { if (active) setLocations([]); }),
      loadInstructors().then((data) => { if (active) setInstructors(data.map(toInstructorOption)); }).catch(() => { if (active) setInstructors([]); }),
      loadGroups().then((data) => { if (active) setGroups(data.map(toGroupSummary)); }).catch(() => { if (active) setGroups([]); }),
    ]).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  return { categories, locations, instructors, groups, loading };
}
