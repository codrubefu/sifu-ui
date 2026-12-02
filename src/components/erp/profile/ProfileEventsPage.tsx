import { CalendarCheck, CalendarDays, CalendarX, TrendingUp } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getAuthenticatedUserAttendanceSummary,
  getAuthenticatedUserEvents,
  getAuthenticatedUserTrainingGroups,
  type AuthenticatedUserAttendanceSummary,
  type AuthenticatedUserEvent,
  type AuthenticatedUserEventsPeriod,
} from '../../../api/authApi';
import type { ApiTrainingGroup } from '../../../services/ErpApiService';
import { formatDeviceDateTime, formatDeviceTime } from '../../../utils/erp/formatters';
import { Alert, DataTable, EmptyTableRow, SectionCard, TableCell, TableHeadCell, TableRow, TableShell } from '../../primitives';
import { StatusBadge, TrainingGroupBadges } from '../events/ui';

const PER_PAGE = 15;

type EventsPageState = {
  key: string;
  events: AuthenticatedUserEvent[];
  lastPage: number;
  error: string;
};

type SummaryState = {
  key: string;
  summary: AuthenticatedUserAttendanceSummary | null;
};

function sessionTitle(session: AuthenticatedUserEvent) {
  return session.event?.title || `#${session.event_id ?? session.id}`;
}

function sessionWhen(session: AuthenticatedUserEvent) {
  if (!session.start_datetime) return '-';
  const end = session.end_datetime ? ` - ${formatDeviceTime(session.end_datetime)}` : '';
  return `${formatDeviceDateTime(session.start_datetime)}${end}`;
}

function sessionPlace(session: AuthenticatedUserEvent) {
  return session.event?.location?.name || session.event?.location_text || '-';
}

function errorMessage(err: unknown, fallback: string) {
  return err instanceof Error && err.message ? err.message : fallback;
}

function SummaryTile({ icon, label, value, hint }: { icon: ReactNode; label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-lg border border-slate-100 bg-slate-50 p-4">
      <div className="flex items-center gap-2 text-sm font-medium text-slate-600">{icon}{label}</div>
      <div className="mt-2 text-2xl font-semibold text-slate-900">{value}</div>
      {hint ? <div className="mt-1 text-xs text-slate-500">{hint}</div> : null}
    </div>
  );
}

/**
 * Read-only activity of the member (or of a child): attendance summary, upcoming sessions and
 * attendance history. Data comes from `GET /me/attendance-summary` and `GET /me/events?period=`.
 */
export function ProfileEventsPage({ childId }: { childId?: number } = {}) {
  const { t } = useTranslation();
  const [period, setPeriod] = useState<AuthenticatedUserEventsPeriod>('upcoming');
  // The page belongs to one child: switching child starts again from page 1.
  const [pageFor, setPageFor] = useState<{ childId?: number; page: number }>({ childId, page: 1 });
  const page = pageFor.childId === childId ? pageFor.page : 1;
  const [reloadToken, setReloadToken] = useState(0);
  const [eventsState, setEventsState] = useState<EventsPageState | null>(null);
  const [summaryState, setSummaryState] = useState<SummaryState | null>(null);
  const [trainingGroups, setTrainingGroups] = useState<ApiTrainingGroup[]>([]);

  const eventsKey = `${childId ?? ''}|${period}|${page}|${reloadToken}`;
  const summaryKey = `${childId ?? ''}|${reloadToken}`;
  const eventsLoading = eventsState?.key !== eventsKey;
  const summaryLoading = summaryState?.key !== summaryKey;
  const summary = summaryState?.summary ?? null;
  // Rows of another child (previous selection) are never shown, even while loading.
  const events = eventsState?.key.startsWith(`${childId ?? ''}|`) ? eventsState.events : [];
  const lastPage = Math.max(eventsState?.lastPage ?? 1, 1);

  useEffect(() => {
    let cancelled = false;
    getAuthenticatedUserEvents({ childId, period, page, perPage: PER_PAGE })
      .then((payload) => {
        if (cancelled) return;
        setEventsState({ key: eventsKey, events: payload.data ?? [], lastPage: payload.meta?.last_page ?? 1, error: '' });
      })
      .catch((err: unknown) => {
        if (!cancelled) setEventsState({ key: eventsKey, events: [], lastPage: 1, error: errorMessage(err, t('profile.eventsLoadError')) });
      });
    return () => {
      cancelled = true;
    };
  }, [childId, period, page, eventsKey, t]);

  useEffect(() => {
    let cancelled = false;
    // The summary and the groups are secondary: a failure must not hide the sessions list.
    getAuthenticatedUserAttendanceSummary(childId)
      .then((next) => {
        if (!cancelled) setSummaryState({ key: summaryKey, summary: next });
      })
      .catch(() => {
        if (!cancelled) setSummaryState({ key: summaryKey, summary: null });
      });
    getAuthenticatedUserTrainingGroups(childId)
      .then((payload) => {
        if (!cancelled) setTrainingGroups(Array.isArray(payload) ? payload : payload.data ?? []);
      })
      .catch(() => {
        if (!cancelled) setTrainingGroups([]);
      });
    return () => {
      cancelled = true;
    };
  }, [childId, summaryKey]);

  const changePeriod = (next: AuthenticatedUserEventsPeriod) => {
    setPeriod(next);
    setPageFor({ childId, page: 1 });
  };

  const goToPage = (next: number) => setPageFor({ childId, page: Math.min(Math.max(next, 1), lastPage) });

  const next = summary?.next_occurrence ?? null;
  const placeholder = summaryLoading ? '…' : '-';

  return (
    <div className="space-y-6">
      <SectionCard title={t('profile.activityTitle')} action={<button onClick={() => setReloadToken((value) => value + 1)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700">{t('common.refresh')}</button>}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <SummaryTile
            icon={<CalendarCheck className="h-4 w-4 text-emerald-600" />}
            label={t('profile.attendedSessions')}
            value={summary ? summary.attended : placeholder}
            hint={summary ? t('profile.attendedLast30', { count: summary.attended_last_30_days }) : null}
          />
          <SummaryTile
            icon={<TrendingUp className="h-4 w-4 text-indigo-600" />}
            label={t('profile.attendanceRate')}
            value={summary ? (summary.attendance_rate === null ? '-' : `${summary.attendance_rate}%`) : placeholder}
            hint={summary?.unmarked ? t('profile.unmarkedSessions', { count: summary.unmarked }) : t('profile.attendanceRateHint')}
          />
          <SummaryTile
            icon={<CalendarX className="h-4 w-4 text-amber-600" />}
            label={t('profile.absences')}
            value={summary ? summary.no_show : placeholder}
            hint={summary?.last_attended_at ? t('profile.lastAttended', { date: formatDeviceDateTime(summary.last_attended_at) }) : null}
          />
          <SummaryTile
            icon={<CalendarDays className="h-4 w-4 text-indigo-600" />}
            label={t('profile.nextSession')}
            value={<span className="text-base">{next ? sessionTitle(next) : summary ? t('profile.noNextSession') : placeholder}</span>}
            hint={next ? `${sessionWhen(next)} · ${sessionPlace(next)}` : null}
          />
        </div>
        {trainingGroups.length ? (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium text-slate-700">{t('profile.myTrainingGroups')}:</span>
            <TrainingGroupBadges groups={trainingGroups} />
          </div>
        ) : null}
      </SectionCard>

      <SectionCard
        title={t('profile.eventsTitle')}
        action={
          <div className="inline-flex rounded-lg border border-slate-200 p-1 text-sm" role="tablist">
            {(['upcoming', 'past'] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={period === value}
                onClick={() => changePeriod(value)}
                className={`rounded-md px-3 py-1.5 font-medium ${period === value ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
              >
                {value === 'upcoming' ? t('profile.upcomingSessions') : t('profile.pastSessions')}
              </button>
            ))}
          </div>
        }
      >
        {eventsState?.error && !eventsLoading ? <Alert tone="error" className="mb-4">{eventsState.error}</Alert> : null}
        <TableShell>
          <DataTable minWidth="sm:min-w-[760px]">
            <thead>
              <tr>
                <TableHeadCell>{t('profile.event')}</TableHeadCell>
                <TableHeadCell>{t('profile.sessionDate')}</TableHeadCell>
                <TableHeadCell>{t('profile.location')}</TableHeadCell>
                <TableHeadCell>{t('profile.instructor')}</TableHeadCell>
                <TableHeadCell>{t('profile.myAttendance')}</TableHeadCell>
              </tr>
            </thead>
            <tbody>
              {events.length ? events.map((session) => (
                <TableRow key={session.id}>
                  <TableCell className="font-medium text-slate-900">
                    <span><CalendarDays className="mr-2 inline h-4 w-4 text-indigo-600" />{sessionTitle(session)}</span>
                    {session.status === 'cancelled' ? (
                      <p className="mt-1 text-xs font-normal text-rose-600">
                        <StatusBadge status="cancelled" />
                        {session.cancellation_reason ? <span className="ml-2">{session.cancellation_reason}</span> : null}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell label={t('profile.sessionDate')} className="text-slate-600">{sessionWhen(session)}</TableCell>
                  <TableCell label={t('profile.location')} className="text-slate-600">{sessionPlace(session)}</TableCell>
                  <TableCell label={t('profile.instructor')} className="text-slate-600">{session.event?.instructor?.name || '-'}</TableCell>
                  <TableCell label={t('profile.myAttendance')}>{session.participant_status ? <StatusBadge status={session.participant_status} /> : '-'}</TableCell>
                </TableRow>
              )) : (
                <EmptyTableRow colSpan={5}>{eventsLoading ? t('common.loading') : period === 'upcoming' ? t('profile.noUpcomingEvents') : t('profile.noPastEvents')}</EmptyTableRow>
              )}
            </tbody>
          </DataTable>
        </TableShell>
        {lastPage > 1 ? (
          <div className="mt-4 flex items-center justify-end gap-2 text-sm text-slate-600">
            <button type="button" onClick={() => goToPage(page - 1)} disabled={eventsLoading || page <= 1} className="rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-40">{t('users.previousPage')}</button>
            <span>{t('users.pageOf', { page, lastPage })}</span>
            <button type="button" onClick={() => goToPage(page + 1)} disabled={eventsLoading || page >= lastPage} className="rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-40">{t('users.nextPage')}</button>
          </div>
        ) : null}
      </SectionCard>
    </div>
  );
}
