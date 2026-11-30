import type { AttendancePayload, AttendanceResult, CheckInResult, RosterEntry } from '../../../services/checkInService';

export type AttendanceRow = RosterEntry & {
  checked: boolean;
  override: boolean;
  result?: AttendanceResult;
};

export function rosterToRows(entries: RosterEntry[]): AttendanceRow[] {
  return entries.map((entry) => ({ ...entry, checked: entry.participant_status === 'attended', override: false }));
}

export function memberName(row: Pick<AttendanceRow, 'user'>) {
  return [row.user.last_name, row.user.first_name].filter(Boolean).join(' ') || `#${row.user.id}`;
}

/** Refused rows can only be ticked through an explicit override. */
export function needsOverride(row: AttendanceRow) {
  return !row.access_allowed && row.verdict !== 'already_present';
}

export function canTick(row: AttendanceRow, canOverride: boolean) {
  return !needsOverride(row) || (canOverride && row.override);
}

export function buildAttendancePayload(rows: AttendanceRow[]): AttendancePayload {
  const attended = rows.filter((row) => row.checked).map((row) => row.user.id);
  const absent = rows
    .filter((row) => !row.checked && (row.participant_status === 'registered' || row.participant_status === 'attended'))
    .map((row) => row.user.id);
  const allowOverride = rows.filter((row) => row.checked && row.override).map((row) => row.user.id);
  return { attended, absent, allow_override: allowOverride };
}

/** Number of changes the save would send (new ticks + new absences). */
export function pendingChanges(rows: AttendanceRow[]) {
  return rows.filter((row) => (row.checked ? row.participant_status !== 'attended' : row.participant_status === 'registered' || row.participant_status === 'attended')).length;
}

export function applyResults(rows: AttendanceRow[], results: AttendanceResult[]): AttendanceRow[] {
  const byUser = new Map(results.map((result) => [result.user_id, result]));
  return rows.map((row) => {
    const result = byUser.get(row.user.id);
    if (!result) return row;
    const status = result.result === 'attended' || result.result === 'already_present' ? 'attended' : result.result === 'no_show' ? 'no_show' : row.participant_status;
    return {
      ...row,
      result,
      participant_status: status,
      access_override: row.access_override || result.reason === 'override_allowed',
      checked: status === 'attended',
      override: false,
      ...(result.result === 'refused'
        ? { verdict: 'refused' as const, access_allowed: false, reason: result.reason ?? row.reason, missing_service_groups: result.missing_service_groups ?? row.missing_service_groups }
        : {}),
    };
  });
}

/** A member found through the check-in search, appended to the roster when not already listed. */
export function rowFromCheckIn(result: CheckInResult): AttendanceRow | null {
  const member = result.member;
  if (!result.member_found || !member?.id) return null;
  const verdict = result.verdict === 'override_allowed' || result.verdict === 'not_found' || result.verdict === 'multiple_matches' ? 'refused' : result.verdict;
  return {
    user: {
      id: Number(member.id),
      first_name: member.first_name ?? null,
      last_name: member.last_name ?? null,
      user_code: member.user_code ?? null,
      current_grade: null,
    },
    participant_status: result.verdict === 'already_present' ? 'attended' : null,
    access_override: false,
    verdict,
    access_allowed: result.access_allowed,
    reason: result.reason,
    missing_service_groups: result.missing_service_groups ?? [],
    checked: result.access_allowed,
    override: false,
  };
}
