import { erpApiService, type ApiUser, type ApiUserService } from './ErpApiService';
import type { EventOccurrence, EventParticipant } from './eventService';

export type CheckInVerdict =
  | 'allowed'
  | 'already_present'
  | 'requires_payment'
  | 'document_expired'
  | 'refused'
  | 'not_found'
  | 'multiple_matches'
  | 'override_allowed';

export type CheckInCandidate = {
  id: number;
  first_name: string | null;
  last_name: string | null;
  user_code: string | null;
  phone: string | null;
  email: string | null;
  active: boolean;
};

export type RecentCheckIn = {
  user_id: number;
  first_name: string | null;
  last_name: string | null;
  user_code: string | null;
  occurrence_id: number;
  event_title: string | null;
  registered_at: string | null;
};

export type CheckInResult = {
  member_found: boolean;
  member: ApiUser | null;
  verdict: CheckInVerdict;
  access_allowed: boolean;
  reason: string | null;
  // Unmet `occurrence.event.service_groups` indexes; always present, `[]` unless the
  // refusal comes from missing services.
  missing_service_groups: number[];
  requires_payment: boolean;
  document_expired: boolean;
  active_subscription: boolean;
  eligible_services: ApiUserService[];
  last_check_in: { occurrence_id: number; event_title?: string | null; registered_at?: string | null; status?: string | null } | null;
  occurrence: EventOccurrence | null;
  participant?: EventParticipant | null;
  candidates: CheckInCandidate[];
  candidates_truncated: boolean;
};

export const checkInService = {
  recent: () => erpApiService.list<RecentCheckIn>('check-ins/recent'),
  currentOccurrences: () => erpApiService.list<EventOccurrence>('check-ins/occurrences/current'),
  search: (query: string, occurrenceId?: number | null, userId?: number | null) => erpApiService.create<CheckInResult>('check-ins/search', { query, occurrence_id: occurrenceId ?? null, user_id: userId ?? null }),
  confirm: (userId: number, occurrenceId: number, allowOverride = false) => erpApiService.create<CheckInResult>('check-ins/confirm', { user_id: userId, occurrence_id: occurrenceId, allow_override: allowOverride }),
};
