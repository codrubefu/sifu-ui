import { CheckCircle2, CheckSquare, Loader2, Search, ShieldAlert, Square, UserPlus, X, XCircle } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../context/useAuth';
import { checkInService, type CheckInCandidate, type CheckInResult } from '../../../services/checkInService';
import type { EventOccurrence } from '../../../services/eventService';
import { formatDeviceTime } from '../../../utils/erp/formatters';
import { describeMissingServiceGroups } from '../events/serviceGroups';
import { PageShell } from '../shared/PageShell';
import {
  applyResults,
  buildAttendancePayload,
  canTick,
  memberName,
  needsOverride,
  pendingChanges,
  rosterToRows,
  rowFromCheckIn,
  type AttendanceRow,
} from './attendanceHelpers';

type Scope = 'mine' | 'all';
type ClubResult = { candidate: CheckInCandidate; preview?: CheckInResult };

function candidateFromMember(result: CheckInResult): CheckInCandidate {
  const member = result.member!;
  return {
    id: Number(member.id),
    first_name: member.first_name ?? null,
    last_name: member.last_name ?? null,
    user_code: member.user_code ?? null,
    phone: member.phone ?? null,
    email: member.email ?? null,
    active: member.active ?? true,
  };
}

// Not an instructor of any class today: fall back to the whole club instead of an empty screen.
async function fetchOccurrences(scope: Scope, fallbackToAll: boolean): Promise<{ list: EventOccurrence[]; scope: Scope }> {
  const list = await checkInService.currentOccurrences(scope === 'mine');
  if (fallbackToAll && scope === 'mine' && list.length === 0) {
    return { list: await checkInService.currentOccurrences(false), scope: 'all' };
  }
  return { list, scope };
}

export function AttendanceView() {
  const { t } = useTranslation();
  const { hasRight } = useAuth();
  const canOverride = hasRight('checkins.override');

  const [scope, setScope] = useState<Scope>('mine');
  const [occurrences, setOccurrences] = useState<EventOccurrence[]>([]);
  const [occurrenceId, setOccurrenceId] = useState<number | null>(null);
  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [loadingOccurrences, setLoadingOccurrences] = useState(true);
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  // Club-wide search results; `preview` is set when the API already returned the verdict (single match).
  const [clubResults, setClubResults] = useState<ClubResult[] | null>(null);
  const [addingId, setAddingId] = useState<number | null>(null);
  const [highlightId, setHighlightId] = useState<number | null>(null);

  const occurrence = occurrences.find((item) => item.id === occurrenceId) ?? null;
  const serviceGroups = occurrence?.event?.service_groups;

  const loadRoster = useCallback(async (id: number | null) => {
    setNotice('');
    setClubResults(null);
    setQuery('');
    if (!id) {
      setRows([]);
      return;
    }
    setLoadingRoster(true);
    try {
      setRows(rosterToRows(await checkInService.roster(id)));
    } catch (err) {
      setRows([]);
      setError(err instanceof Error ? err.message : t('attendance.loadError'));
    } finally {
      setLoadingRoster(false);
    }
  }, [t]);

  const applyOccurrences = useCallback((list: EventOccurrence[], usedScope: Scope, currentId: number | null) => {
    setScope(usedScope);
    setOccurrences(list);
    const nextId = currentId && list.some((item) => item.id === currentId) ? currentId : list[0]?.id ?? null;
    setOccurrenceId(nextId);
    setLoadingOccurrences(false);
    void loadRoster(nextId);
  }, [loadRoster]);

  const failOccurrences = useCallback((err: unknown) => {
    setError(err instanceof Error ? err.message : t('attendance.loadError'));
    setLoadingOccurrences(false);
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    fetchOccurrences('mine', true)
      .then(({ list, scope: usedScope }) => { if (!cancelled) applyOccurrences(list, usedScope, null); })
      .catch((err: unknown) => { if (!cancelled) failOccurrences(err); });
    return () => { cancelled = true; };
  }, [applyOccurrences, failOccurrences]);

  const changeScope = (next: Scope) => {
    setScope(next);
    setError('');
    setLoadingOccurrences(true);
    fetchOccurrences(next, false)
      .then(({ list, scope: usedScope }) => applyOccurrences(list, usedScope, occurrenceId))
      .catch(failOccurrences);
  };

  const selectOccurrence = (id: number) => {
    if (id === occurrenceId) return;
    setOccurrenceId(id);
    setError('');
    void loadRoster(id);
  };

  const updateRow = (userId: number, patch: (row: AttendanceRow) => Partial<AttendanceRow>) => {
    setRows((current) => current.map((row) => (row.user.id === userId ? { ...row, ...patch(row), result: undefined } : row)));
  };

  const toggle = (row: AttendanceRow) => {
    if (!row.checked && !canTick(row, canOverride)) return;
    updateRow(row.user.id, (current) => ({ checked: !current.checked }));
  };

  const toggleOverride = (row: AttendanceRow) => {
    updateRow(row.user.id, (current) => ({ override: !current.override, checked: !current.override }));
  };

  const markAllPresent = () => {
    setRows((current) => current.map((row) => (canTick(row, canOverride) ? { ...row, checked: true, result: undefined } : row)));
  };

  const searchClub = async () => {
    const trimmed = query.trim();
    if (!occurrenceId || !trimmed) return;
    setSearching(true);
    setError('');
    setNotice('');
    try {
      const result = await checkInService.search(trimmed, occurrenceId);
      if (result.verdict === 'multiple_matches') setClubResults(result.candidates.map((candidate) => ({ candidate })));
      else if (result.member_found && result.member) setClubResults([{ candidate: candidateFromMember(result), preview: result }]);
      else setClubResults([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('checkIn.searchError'));
    } finally {
      setSearching(false);
    }
  };

  const focusRow = (userId: number) => {
    setHighlightId(userId);
    window.setTimeout(() => document.getElementById(`attendance-row-${userId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  };

  const addClubResult = async ({ candidate, preview }: ClubResult) => {
    if (!occurrenceId) return;
    const existing = rows.find((item) => item.user.id === candidate.id);
    if (existing) {
      if (canTick(existing, canOverride)) setRows((current) => current.map((item) => (item.user.id === candidate.id ? { ...item, checked: true } : item)));
      finishAdd(memberName(existing), canTick(existing, canOverride), existing.reason);
      focusRow(candidate.id);
      return;
    }
    setAddingId(candidate.id);
    setError('');
    try {
      const result = preview ?? await checkInService.search(query.trim() || String(candidate.id), occurrenceId, candidate.id);
      const row = rowFromCheckIn(result);
      if (!row) {
        setError(t('checkIn.reasons.member_not_found'));
        return;
      }
      setRows((current) => [row, ...current]);
      finishAdd(memberName(row), row.checked, row.reason);
      focusRow(row.user.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('checkIn.searchError'));
    } finally {
      setAddingId(null);
    }
  };

  const finishAdd = (name: string, ticked: boolean, reason: string | null) => {
    setClubResults(null);
    setQuery('');
    setNotice(ticked
      ? t('attendance.addedTicked', { name })
      : t('attendance.addedRefused', { name, reason: reason ? t(`checkIn.reasons.${reason}`, { defaultValue: reason }) : '' }));
  };

  const needle = query.trim().toLowerCase();
  const visibleRows = needle
    ? rows.filter((row) => `${memberName(row)} ${row.user.first_name ?? ''} ${row.user.user_code ?? ''}`.toLowerCase().includes(needle))
    : rows;

  const changes = useMemo(() => pendingChanges(rows), [rows]);
  const presentCount = rows.filter((row) => row.checked).length;

  const save = async () => {
    if (!occurrenceId) return;
    const payload = buildAttendancePayload(rows);
    if (payload.attended.length === 0 && payload.absent.length === 0) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const results = await checkInService.recordAttendance(occurrenceId, payload);
      setRows((current) => applyResults(current, results));
      const refused = results.filter((result) => result.result === 'refused').length;
      setNotice(refused ? t('attendance.savedWithRefusals', { count: refused }) : t('attendance.saved'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('attendance.saveError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageShell title={t('attendance.title')} subtitle={t('attendance.subtitle')}>
      <div className="space-y-4 pb-24">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-sm font-medium" role="group" aria-label={t('attendance.scopeLabel')}>
            {(['mine', 'all'] as const).map((value) => (
              <button key={value} type="button" onClick={() => changeScope(value)} aria-pressed={scope === value} className={`min-h-10 rounded-lg px-3 ${scope === value ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>
                {t(value === 'mine' ? 'attendance.onlyMine' : 'attendance.wholeClub')}
              </button>
            ))}
          </div>
        </div>

        {loadingOccurrences ? (
          <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />{t('common.loading')}</p>
        ) : occurrences.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{t('attendance.noOccurrences')}</p>
        ) : (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {occurrences.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => selectOccurrence(item.id)}
                aria-pressed={item.id === occurrenceId}
                className={`min-h-14 shrink-0 rounded-xl border px-4 py-2 text-left ${item.id === occurrenceId ? 'border-indigo-500 bg-indigo-50 text-indigo-900' : 'border-slate-200 bg-white text-slate-700'}`}
              >
                <span className="block text-sm font-semibold">{item.event?.title ?? t('checkIn.untitledClass')}</span>
                <span className="block text-xs">{formatDeviceTime(item.start_datetime)}–{formatDeviceTime(item.end_datetime)}</span>
              </button>
            ))}
          </div>
        )}

        {error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
        {notice ? <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p> : null}

        {occurrenceId ? (
          <>
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                void searchClub();
              }}
            >
              <label className="block text-sm font-medium text-slate-700" htmlFor="attendance-search">{t('attendance.searchLabel')}</label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input
                  id="attendance-search"
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); setClubResults(null); }}
                  placeholder={t('attendance.searchPlaceholder')}
                  className="min-h-12 w-full rounded-xl border border-slate-200 pl-10 pr-10 text-base"
                  autoComplete="off"
                />
                {query ? (
                  <button type="button" onClick={() => { setQuery(''); setClubResults(null); }} aria-label={t('common.clear', { defaultValue: 'Clear' })} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400">
                    <X className="h-4 w-4" />
                  </button>
                ) : null}
              </div>
              {needle ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="text-slate-600">{t('attendance.filteredCount', { count: visibleRows.length })}</span>
                  <button type="submit" disabled={searching} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 font-medium text-indigo-700 disabled:opacity-50">
                    {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                    {t('attendance.searchClub', { query: query.trim() })}
                  </button>
                </div>
              ) : null}
            </form>

            {clubResults ? (
              <section className="rounded-xl border-2 border-indigo-300 bg-white" aria-live="polite">
                <header className="flex items-center justify-between gap-2 border-b border-indigo-100 px-4 py-2">
                  <h3 className="text-sm font-semibold text-indigo-900">{clubResults.length ? t('attendance.clubResultsTitle') : t('attendance.clubNoResults')}</h3>
                  <button type="button" onClick={() => setClubResults(null)} className="rounded-lg px-2 py-1 text-xs font-medium text-slate-500">{t('common.cancel')}</button>
                </header>
                {clubResults.length ? (
                  <ul className="divide-y divide-slate-100">
                    {clubResults.map((item) => {
                      const inList = rows.some((row) => row.user.id === item.candidate.id);
                      const refusal = item.preview && !item.preview.access_allowed ? item.preview.reason : null;
                      return (
                        <li key={item.candidate.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium text-slate-900">{[item.candidate.last_name, item.candidate.first_name].filter(Boolean).join(' ')}</span>
                            <span className="block truncate text-xs text-slate-500">
                              {[item.candidate.user_code, item.candidate.phone, inList ? t('attendance.alreadyInList') : null].filter(Boolean).join(' · ')}
                            </span>
                            {refusal ? <span className="block text-xs font-medium text-red-700">{t(`checkIn.reasons.${refusal}`, { defaultValue: refusal })}</span> : null}
                          </span>
                          <button
                            type="button"
                            onClick={() => void addClubResult(item)}
                            disabled={addingId !== null}
                            className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white disabled:opacity-50"
                          >
                            {addingId === item.candidate.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                            {inList ? t('attendance.tick') : t('attendance.add')}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : <p className="px-4 py-3 text-sm text-slate-500">{t('attendance.clubNoResultsHint')}</p>}
              </section>
            ) : null}

            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-slate-600">{t('attendance.presentOf', { present: presentCount, total: rows.length })}</p>
              <button type="button" onClick={markAllPresent} disabled={!rows.length} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium disabled:opacity-50">
                <CheckSquare className="h-4 w-4" />{t('attendance.allPresent')}
              </button>
            </div>

            {loadingRoster ? (
              <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />{t('common.loading')}</p>
            ) : visibleRows.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{needle ? t('attendance.noFilterMatch') : t('attendance.emptyRoster')}</p>
            ) : (
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
                {visibleRows.map((row) => {
                  const blocked = needsOverride(row);
                  const tickable = canTick(row, canOverride);
                  const missingLines = describeMissingServiceGroups(serviceGroups, row.missing_service_groups, t);
                  return (
                    <li key={row.user.id} id={`attendance-row-${row.user.id}`} className={`${row.checked ? 'bg-emerald-50/60' : ''} ${highlightId === row.user.id ? 'ring-2 ring-inset ring-indigo-400' : ''}`}>
                      <div className="flex min-h-14 items-center gap-3 px-3 py-2">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={row.checked}
                          aria-label={memberName(row)}
                          onClick={() => toggle(row)}
                          disabled={!row.checked && !tickable}
                          className="flex min-h-12 flex-1 items-center gap-3 text-left disabled:cursor-not-allowed"
                        >
                          {row.checked ? <CheckSquare className="h-7 w-7 shrink-0 text-emerald-600" /> : <Square className={`h-7 w-7 shrink-0 ${tickable ? 'text-slate-400' : 'text-slate-200'}`} />}
                          <span className="min-w-0">
                            <span className="flex min-w-0 items-center gap-2">
                              <span className="truncate text-base font-medium text-slate-900">{memberName(row)}</span>
                              {row.access_override ? (
                                <span title={t('events.forcedParticipantHint')} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                                  <ShieldAlert className="h-3.5 w-3.5" />{t('events.forcedParticipant')}
                                </span>
                              ) : null}
                            </span>
                            <span className="block truncate text-xs text-slate-500">
                              {[row.user.current_grade?.name, row.participant_status ? t(`attendance.status.${row.participant_status}`) : t('attendance.notRegistered')].filter(Boolean).join(' · ')}
                            </span>
                          </span>
                        </button>
                        {blocked && canOverride ? (
                          <button type="button" onClick={() => toggleOverride(row)} aria-pressed={row.override} className={`inline-flex min-h-10 items-center gap-1 rounded-lg border px-2 text-xs font-medium ${row.override ? 'border-amber-400 bg-amber-100 text-amber-900' : 'border-slate-200 text-slate-600'}`}>
                            <ShieldAlert className="h-4 w-4" />{t('attendance.exception')}
                          </button>
                        ) : null}
                      </div>
                      {blocked || row.result ? (
                        <div className="space-y-0.5 px-3 pb-2 pl-14 text-xs">
                          {blocked ? <p className="font-medium text-red-700">{row.reason ? t(`checkIn.reasons.${row.reason}`, { defaultValue: row.reason }) : t(`checkIn.verdicts.${row.verdict}`)}</p> : null}
                          {blocked ? missingLines.map((line) => <p key={line} className="text-red-700">{line}</p>) : null}
                          {row.result ? (
                            <p className={`inline-flex items-center gap-1 ${row.result.result === 'refused' ? 'text-red-700' : 'text-emerald-700'}`}>
                              {row.result.result === 'refused' ? <XCircle className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                              {t(`attendance.result.${row.result.result}`)}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        ) : null}
      </div>

      {occurrenceId ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 p-3 backdrop-blur lg:left-auto lg:right-6 lg:bottom-6 lg:rounded-2xl lg:border lg:shadow-lg">
          <button type="button" onClick={() => void save()} disabled={saving || changes === 0} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 text-base font-semibold text-white disabled:opacity-50 lg:w-auto">
            {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <CheckCircle2 className="h-5 w-5" />}
            {t('attendance.save', { count: changes })}
          </button>
        </div>
      ) : null}
    </PageShell>
  );
}
