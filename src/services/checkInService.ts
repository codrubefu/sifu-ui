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

export type RosterVerdict = 'allowed' | 'refused' | 'requires_payment' | 'document_expired' | 'already_present';
export type RosterParticipantStatus = 'registered' | 'attended' | 'no_show' | 'cancelled';

// GET /event-occurrences/{id}/roster: participants ∪ recent attendees ∪ event group members.
export type RosterEntry = {
  user: {
    id: number;
    first_name: string | null;
    last_name: string | null;
    user_code: string | null;
    current_grade: { id: number; name: string; obtained_at: string } | null;
  };
  participant_status: RosterParticipantStatus | null;
  /** Participation forced past the access checks (override / forced add). */
  access_override: boolean;
  verdict: RosterVerdict;
  access_allowed: boolean;
  reason: string | null;
  missing_service_groups: number[];
};

export type AttendanceResultCode = 'attended' | 'no_show' | 'refused' | 'already_present' | 'skipped';

export type AttendanceResult = {
  user_id: number;
  result: AttendanceResultCode;
  reason?: string | null;
  missing_service_groups?: number[];
};

export type AttendancePayload = {
  attended: number[];
  absent: number[];
  allow_override: number[];
};

export const checkInService = {
  recent: () => erpApiService.list<RecentCheckIn>('check-ins/recent'),
  currentOccurrences: (mine = false) => erpApiService.list<EventOccurrence>('check-ins/occurrences/current', { mine: mine ? 1 : undefined }),
  roster: (occurrenceId: number) => erpApiService.list<RosterEntry>(`event-occurrences/${occurrenceId}/roster`),
  recordAttendance: (occurrenceId: number, payload: AttendancePayload) => erpApiService.create<AttendanceResult[]>(`event-occurrences/${occurrenceId}/attendance`, payload),
  search: (query: string, occurrenceId?: number | null, userId?: number | null) => erpApiService.create<CheckInResult>('check-ins/search', { query, occurrence_id: occurrenceId ?? null, user_id: userId ?? null }),
  confirm: (userId: number, occurrenceId: number, allowOverride = false) => erpApiService.create<CheckInResult>('check-ins/confirm', { user_id: userId, occurrence_id: occurrenceId, allow_override: allowOverride }),
};
