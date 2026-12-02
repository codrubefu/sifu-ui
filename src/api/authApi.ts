import { apiClient, apiClientRaw } from './apiClient';
import { apiHeaders, endpoint, extractErrorMessage, parseJsonResponse } from './apiCore';
import type { ApiCustomFieldValue, ApiPaginated, ApiService, ApiTrainingGroup, ApiUserDocument, ApiUserGrade, AuthenticatedUser } from '../services/ErpApiService';

type MeResponse = AuthenticatedUser | {
  user?: AuthenticatedUser;
};

export type UpdateAuthenticatedUserPasswordPayload = {
  current_password: string;
  password: string;
  password_confirmation: string;
};

function withChildId(path: string, childId?: number) {
  return childId ? `${path}?child_id=${childId}` : path;
}

export function getAuthenticatedUser(childId?: number) {
  return apiClient<MeResponse>(withChildId('/me', childId)).then((payload) => {
    if (payload && typeof payload === 'object' && 'user' in payload && payload.user) {
      return payload.user;
    }
    return payload as AuthenticatedUser;
  });
}

export function updateAuthenticatedUserPassword(payload: UpdateAuthenticatedUserPasswordPayload) {
  return apiClient('/me/password', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

/** One session (event occurrence) of the member, as returned by `GET /me/events`. */
export type AuthenticatedUserEvent = {
  id: number;
  event_id?: number;
  occurrence_date?: string | null;
  start_datetime?: string | null;
  end_datetime?: string | null;
  /** Session status: scheduled, cancelled, completed. */
  status?: string | null;
  cancellation_reason?: string | null;
  /** The member's own status: registered, attended, no_show, cancelled. */
  participant_status?: string | null;
  registered_at?: string | null;
  notes?: string | null;
  event?: {
    id?: number;
    title?: string;
    location_text?: string | null;
    location?: { id: number; name: string } | null;
    instructor?: { id: number; name: string } | null;
  } | null;
};

export type AuthenticatedUserEventsPeriod = 'upcoming' | 'past';

export type AuthenticatedUserEventsPage = {
  data: AuthenticatedUserEvent[];
  meta?: { current_page: number; last_page: number; per_page: number; total: number };
};

function withQuery(path: string, params: Record<string, string | number | undefined>) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== '') query.set(key, String(value));
  });
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

export function getAuthenticatedUserEvents(params: { childId?: number; period?: AuthenticatedUserEventsPeriod; page?: number; perPage?: number } = {}) {
  return apiClientRaw<AuthenticatedUserEventsPage>(withQuery('/me/events', {
    child_id: params.childId,
    period: params.period,
    page: params.page,
    per_page: params.perPage,
  }));
}

/** `GET /me/attendance-summary`: counts cover sessions already started; cancelled sessions excluded. */
export type AuthenticatedUserAttendanceSummary = {
  attended: number;
  no_show: number;
  cancelled: number;
  unmarked: number;
  attendance_rate: number | null;
  attended_last_30_days: number;
  last_attended_at: string | null;
  next_occurrence: AuthenticatedUserEvent | null;
};

export function getAuthenticatedUserAttendanceSummary(childId?: number) {
  return apiClient<AuthenticatedUserAttendanceSummary>(withChildId('/me/attendance-summary', childId));
}

// Training groups ("grupe") the subject belongs to (`GET /me/training-groups`, module `events`).
export function getAuthenticatedUserTrainingGroups(childId?: number) {
  return apiClient<ApiPaginated<ApiTrainingGroup> | ApiTrainingGroup[]>(withChildId('/me/training-groups', childId));
}

export function getAuthenticatedUserServices(childId?: number) {
  return apiClient<ApiPaginated<ApiService> | ApiService[]>(withChildId('/me/services', childId));
}

export function getAuthenticatedUserCustomFields(childId?: number) {
  return apiClient<ApiCustomFieldValue[]>(withChildId('/me/custom-fields', childId));
}

export type AuthenticatedUserChild = {
  id: number;
  first_name: string;
  last_name: string;
  active?: boolean;
};

export function getAuthenticatedUserChildren() {
  return apiClient<ApiPaginated<AuthenticatedUserChild> | AuthenticatedUserChild[]>('/me/children').then((payload) =>
    Array.isArray(payload) ? payload : payload.data ?? []
  );
}

export function getAuthenticatedUserGrades(childId?: number) {
  return apiClient<ApiPaginated<ApiUserGrade> | ApiUserGrade[]>(withChildId('/me/grades', childId));
}

export function getAuthenticatedUserDocuments(childId?: number) {
  return apiClient<ApiPaginated<ApiUserDocument> | ApiUserDocument[]>(withChildId('/me/documents', childId));
}

export async function downloadAuthenticatedUserDocument(documentId: number, childId?: number) {
  const response = await fetch(endpoint(withChildId(`/me/documents/${documentId}/download`, childId)), {
    headers: apiHeaders(),
  });
  if (!response.ok) {
    const payload = await parseJsonResponse(response);
    throw new Error(extractErrorMessage(payload, `Cererea a esuat (${response.status}).`));
  }
  return response.blob();
}
