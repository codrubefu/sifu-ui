import { apiClient } from '../api/apiClient';
import { erpApiService, type ApiUserGrade } from './ErpApiService';

export type GradeMissing = 'months' | 'attendances';

// GET /grades/{id}/candidates: members whose current grade is the previous one (by position).
export type GradeCandidate = {
  id: number;
  first_name: string | null;
  last_name: string | null;
  user_code: string | null;
  email: string | null;
  current_grade: { id: number; name: string } | null;
  current_grade_obtained_at: string | null;
  attendances_since: number;
  eligible: boolean;
  missing: GradeMissing[];
  missing_amounts: Partial<Record<GradeMissing, number>>;
};

export type GradeAssignPayload = { user_ids: number[]; obtained_at: string; description: string | null };

export const gradeExamService = {
  candidates: (gradeId: number, params: { search?: string; page?: number; per_page?: number }) =>
    erpApiService.listPaginated<GradeCandidate>(`grades/${gradeId}/candidates`, params),
  // Atomic on the API: either every member gets the grade or none (422 with `user_ids.N` keys).
  assign: (gradeId: number, payload: GradeAssignPayload) =>
    apiClient<ApiUserGrade[]>(`/grades/${gradeId}/assign`, { method: 'POST', body: JSON.stringify(payload) }),
};
