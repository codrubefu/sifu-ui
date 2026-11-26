import { AlertTriangle, CheckCircle2, CreditCard, Loader2, Search, ShieldAlert, UserCheck, Users, XCircle } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../context/useAuth';
import { checkInService, type CheckInCandidate, type CheckInResult, type RecentCheckIn } from '../../../services/checkInService';
import type { EventOccurrence } from '../../../services/eventService';
import { formatApiDate } from '../../../utils/erp/formatters';
import { PageShell } from '../shared/PageShell';
import { describeMissingServiceGroups } from '../events/serviceGroups';

function statusStyles(verdict?: string | null) {
  if (verdict === 'allowed' || verdict === 'override_allowed') return { icon: CheckCircle2, className: 'border-emerald-200 bg-emerald-50 text-emerald-800' };
  if (verdict === 'already_present') return { icon: UserCheck, className: 'border-sky-200 bg-sky-50 text-sky-800' };
  if (verdict === 'requires_payment') return { icon: CreditCard, className: 'border-amber-200 bg-amber-50 text-amber-800' };
  if (verdict === 'document_expired') return { icon: ShieldAlert, className: 'border-orange-200 bg-orange-50 text-orange-800' };
  if (verdict === 'multiple_matches') return { icon: Users, className: 'border-indigo-200 bg-indigo-50 text-indigo-900' };
  if (verdict === 'not_found') return { icon: Search, className: 'border-slate-200 bg-slate-50 text-slate-700' };
  return { icon: XCircle, className: 'border-red-200 bg-red-50 text-red-800' };
}

export function CheckInView({ embedded = false }: { embedded?: boolean } = {}) {
  const { t } = useTranslation();
  const { hasRight } = useAuth();
  const [occurrences, setOccurrences] = useState<EventOccurrence[]>([]);
  const [occurrenceId, setOccurrenceId] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<CheckInResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const canOverride = hasRight('checkins.override');

  const [recent, setRecent] = useState<RecentCheckIn[]>([]);

  const loadOccurrences = useCallback(async () => {
    setError('');
    try {
      const rows = await checkInService.currentOccurrences();
      setOccurrences(rows);
      setOccurrenceId((current) => current ?? rows[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('checkIn.loadError'));
    }
  }, [t]);

  const loadRecent = useCallback(() => checkInService.recent().then(setRecent).catch(() => setRecent([])), []);

  useEffect(() => {
    void loadRecent();
  }, [loadRecent]);

  useEffect(() => {
    void loadOccurrences();
    inputRef.current?.focus();
  }, [loadOccurrences]);

  const search = useCallback(async () => {
    const trimmed = query.trim();
    if (!trimmed) return;
    setLoading(true);
    setError('');
    try {
      setResult(await checkInService.search(trimmed, occurrenceId));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('checkIn.searchError'));
    } finally {
      setLoading(false);
    }
  }, [occurrenceId, query, t]);

  const selectCandidate = useCallback(async (candidate: CheckInCandidate) => {
    setLoading(true);
    setError('');
    try {
      setResult(await checkInService.search(query.trim() || String(candidate.id), occurrenceId, candidate.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('checkIn.searchError'));
    } finally {
      setLoading(false);
    }
  }, [occurrenceId, query, t]);

  const confirm = useCallback(async (allowOverride = false) => {
    if (!result?.member?.id || !occurrenceId) return;
    setConfirming(true);
    setError('');
    try {
      setResult(await checkInService.confirm(result.member.id, occurrenceId, allowOverride));
      setQuery('');
      void loadRecent();
      inputRef.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('checkIn.confirmError'));
    } finally {
      setConfirming(false);
    }
  }, [loadRecent, occurrenceId, result?.member?.id, t]);

  const styles = statusStyles(result?.verdict);
  const StatusIcon = styles.icon;
  const canConfirm = Boolean(result?.member?.id && occurrenceId && result.access_allowed && result.verdict !== 'already_present');
  const canConfirmOverride = Boolean(result?.member?.id && occurrenceId && !result.access_allowed && canOverride && result.verdict !== 'already_present' && result.verdict !== 'not_found' && result.verdict !== 'multiple_matches');

  const content = (
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(22rem,0.7fr)]">
        <section className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <label className="text-sm font-medium text-slate-700" htmlFor="check-in-occurrence">{t('checkIn.currentClass')}</label>
            <select
              id="check-in-occurrence"
              value={occurrenceId ?? ''}
              onChange={(event) => setOccurrenceId(event.target.value ? Number(event.target.value) : null)}
              className="mt-2 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            >
              {occurrences.length === 0 ? <option value="">{t('checkIn.noOccurrences')}</option> : null}
              {occurrences.map((occurrence) => (
                <option key={occurrence.id} value={occurrence.id}>
                  {occurrence.event?.title ?? t('checkIn.untitledClass')} · {formatApiDate(occurrence.start_datetime)}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
            <label className="text-sm font-medium text-slate-700" htmlFor="check-in-search">{t('checkIn.searchLabel')}</label>
            <div className="mt-2 flex gap-2">
              <input
                ref={inputRef}
                id="check-in-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter') void search(); }}
                placeholder={t('checkIn.searchPlaceholder')}
                className="h-14 min-w-0 flex-1 rounded-lg border border-slate-200 px-4 text-lg font-medium text-slate-950 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
              <button onClick={() => void search()} disabled={loading || !query.trim()} className="inline-flex h-14 items-center gap-2 rounded-lg bg-indigo-600 px-5 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">
                {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Search className="h-5 w-5" />}
                {t('checkIn.search')}
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500">{t('checkIn.scannerHint')}</p>
          </div>

          {error ? <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"><AlertTriangle className="mr-2 inline h-4 w-4" />{error}</div> : null}

          {loading || result ? (
          <div className={`min-h-[13rem] rounded-lg border p-6 shadow-sm ${styles.className}`}>
            {loading ? (
              <div className="flex h-40 items-center justify-center gap-3 text-lg font-medium"><Loader2 className="h-6 w-6 animate-spin" />{t('checkIn.loading')}</div>
            ) : result ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center gap-4">
                  <StatusIcon className="h-14 w-14 shrink-0" />
                  <div>
                    <p className="text-3xl font-black">{t(`checkIn.verdicts.${result.verdict}`)}</p>
                    <p className="mt-1 text-sm font-medium opacity-80">{result.reason ? t(`checkIn.reasons.${result.reason}`, { defaultValue: result.reason }) : t('checkIn.accessReady')}</p>
                    {describeMissingServiceGroups(result.occurrence?.event?.service_groups, result.missing_service_groups, t).map((line) => <p key={line} className="mt-1 text-sm font-semibold">{line}</p>)}
                  </div>
                </div>
                {result.member ? (
                  <div className="grid gap-3 rounded-lg bg-white/70 p-4 text-slate-800 md:grid-cols-3">
                    <div><p className="text-xs font-medium normal-case text-slate-500">{t('checkIn.member')}</p><p className="text-lg font-medium">{result.member.first_name} {result.member.last_name}</p></div>
                    <div><p className="text-xs font-medium normal-case text-slate-500">{t('checkIn.code')}</p><p className="font-medium">{result.member.user_code ?? '-'}</p></div>
                    <div><p className="text-xs font-medium normal-case text-slate-500">{t('checkIn.subscription')}</p><p className="font-medium">{result.active_subscription ? t('checkIn.active') : t('checkIn.inactive')}</p></div>
                  </div>
                ) : null}
                {result.verdict === 'multiple_matches' && result.candidates.length ? (
                  <div className="rounded-lg bg-white/80 p-2 text-slate-800">
                    <p className="px-2 pb-2 pt-1 text-xs font-medium text-slate-500">{t('checkIn.candidatesTitle')}</p>
                    <ul className="divide-y divide-slate-100">
                      {result.candidates.map((candidate) => (
                        <li key={candidate.id}>
                          <button
                            type="button"
                            onClick={() => void selectCandidate(candidate)}
                            className="flex w-full items-center gap-4 rounded-lg px-3 py-3 text-left hover:bg-indigo-50 focus:bg-indigo-50 focus:outline-none"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-base font-medium text-slate-950">
                                {candidate.first_name} {candidate.last_name}
                                {!candidate.active ? <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 text-xs font-medium text-slate-600">{t('checkIn.memberInactive')}</span> : null}
                              </p>
                              <p className="truncate text-xs text-slate-500">{[candidate.user_code, candidate.phone, candidate.email].filter(Boolean).join(' · ') || '-'}</p>
                            </div>
                            <span className="shrink-0 text-sm font-medium text-indigo-700">{t('checkIn.selectCandidate')}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    {result.candidates_truncated ? <p className="px-2 pb-1 pt-2 text-xs text-slate-500">{t('checkIn.candidatesTruncated')}</p> : null}
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  {canConfirm ? <button onClick={() => void confirm(false)} disabled={confirming} className="inline-flex h-12 items-center gap-2 rounded-lg bg-emerald-700 px-5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"><UserCheck className="h-5 w-5" />{confirming ? t('checkIn.confirming') : t('checkIn.confirm')}</button> : null}
                  {canConfirmOverride ? <button onClick={() => void confirm(true)} disabled={confirming} className="inline-flex h-12 items-center gap-2 rounded-lg bg-amber-600 px-5 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-50"><ShieldAlert className="h-5 w-5" />{t('checkIn.override')}</button> : null}
                </div>
              </div>
            ) : null}
          </div>
          ) : null}
        </section>

        <aside className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="font-medium text-slate-950">{t('checkIn.lastCheckIn')}</h3>
            {result?.member ? (
              <div className="mt-2 rounded-lg bg-slate-50 px-3 py-2">
                <p className="text-sm text-slate-600">{result.last_check_in?.event_title ?? t('checkIn.noLastCheckIn')}</p>
                {result.last_check_in?.registered_at ? <p className="mt-0.5 text-xs text-slate-500">{formatApiDate(result.last_check_in.registered_at)}</p> : null}
              </div>
            ) : null}
            <p className="mt-4 text-xs font-medium text-slate-500">{t('checkIn.recentCheckIns')}</p>
            {recent.length ? (
              <ul className="mt-1 divide-y divide-slate-100">
                {recent.map((item) => (
                  <li key={`${item.occurrence_id}-${item.user_id}`}>
                    <button
                      type="button"
                      onClick={() => void selectCandidate({ id: item.user_id, first_name: item.first_name, last_name: item.last_name, user_code: item.user_code, phone: null, email: null, active: true })}
                      className="flex w-full items-center gap-3 rounded-md px-1 py-2 text-left hover:bg-slate-50"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-900">{item.first_name} {item.last_name}</p>
                        <p className="truncate text-xs text-slate-500">{item.event_title ?? t('checkIn.untitledClass')}</p>
                      </div>
                      <span className="shrink-0 text-xs text-slate-500">{item.registered_at ? formatApiDate(item.registered_at) : '-'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-1 text-sm text-slate-500">{t('checkIn.noRecentCheckIns')}</p>}
          </div>
        </aside>
      </div>
  );

  if (embedded) {
    return (
      <section className="space-y-3" aria-labelledby="dashboard-check-in-title">
        <div>
          <h2 id="dashboard-check-in-title" className="text-lg font-medium text-slate-950">{t('checkIn.title')}</h2>
          <p className="text-sm text-slate-500">{t('checkIn.subtitle')}</p>
        </div>
        {content}
      </section>
    );
  }

  return (
    <PageShell title={t('checkIn.title')} subtitle={t('checkIn.subtitle')}>
      {content}
    </PageShell>
  );
}
