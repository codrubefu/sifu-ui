import { AlertTriangle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { eventService, type ApiValidationError, type EventItem, type EventUser, type ParticipantStatus } from '../../../services/eventService';
import { participantStatuses } from './helpers';
import { usePermissions } from './hooks';
import { hasActiveService, summarizeFutureOccurrences, userLabel, usersFromPayload } from './participantHelpers';
import { Pagination, SelectField, TextField } from './ui';
import { describeMissingServiceGroups, futureSkipServiceLines, participantErrorMessage } from './serviceGroups';

const isEligible = (user: EventUser) => user.eligible !== false;

export function AddParticipantsPanel({ occurrenceId, event, availableSlots, onClose, onSaved }: { occurrenceId: number; event?: EventItem; availableSlots?: number | null; onClose: () => void; onSaved: (summaryMessage?: string) => void }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState<EventUser[]>([]);
  const [usersMeta, setUsersMeta] = useState({ current_page: 1, last_page: 1, per_page: 10, total: 0 });
  const [usersPage, setUsersPage] = useState(1);
  // Selected user id -> eligible flag, kept across pages so the force confirmation knows
  // how many ineligible members are in the selection.
  const [selected, setSelected] = useState<Record<number, boolean>>({});
  const [forceConfirmed, setForceConfirmed] = useState(false);
  const [status, setStatus] = useState<ParticipantStatus>('registered');
  const [notes, setNotes] = useState('');
  const [applyToFuture, setApplyToFuture] = useState(false);
  const [error, setError] = useState('');
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [saving, setSaving] = useState(false);
  const blocked = availableSlots !== null && availableSlots !== undefined && availableSlots <= 0;
  const { canForceParticipants } = usePermissions();
  const selectedUserIds = Object.keys(selected).map(Number);
  const ineligibleSelectedCount = Object.values(selected).filter((eligible) => !eligible).length;
  const needsForce = ineligibleSelectedCount > 0;
  const canSelect = (user: EventUser) => isEligible(user) || canForceParticipants;
  const selectableUsers = users.filter(canSelect);

  useEffect(() => {
    setUsersPage(1);
  }, [search]);

  useEffect(() => {
    const query = search.trim();
    let active = true;
    setLoadingUsers(true);
    const timeout = window.setTimeout(() => {
      eventService.getEligibleOccurrenceParticipants(occurrenceId, { search: query, page: usersPage, per_page: usersMeta.per_page, include_ineligible: 1 }).then((payload) => {
        if (!active) return;
        setUsers(usersFromPayload(payload));
        if (!Array.isArray(payload)) {
          setUsersMeta({
            current_page: payload.meta?.current_page ?? payload.current_page ?? usersPage,
            last_page: payload.meta?.last_page ?? payload.last_page ?? 1,
            per_page: payload.meta?.per_page ?? payload.per_page ?? usersMeta.per_page,
            total: payload.meta?.total ?? payload.total ?? payload.data?.length ?? 0,
          });
        } else {
          setUsersMeta({ current_page: 1, last_page: 1, per_page: payload.length, total: payload.length });
        }
      }).catch(() => {
        if (active) setUsers([]);
      }).finally(() => {
        if (active) setLoadingUsers(false);
      });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [occurrenceId, search, usersMeta.per_page, usersPage]);

  const setUsersSelected = (items: EventUser[], checked: boolean) => {
    setSelected((prev) => {
      const next = { ...prev };
      items.forEach((user) => {
        if (checked) next[user.id] = isEligible(user);
        else delete next[user.id];
      });
      return next;
    });
  };

  const save = async () => {
    if (blocked || !selectedUserIds.length || saving || (needsForce && !forceConfirmed)) return;
    setError('');
    setSaving(true);
    try {
      // `force` only when the selection holds ineligible members: the API refuses it (403)
      // without `checkins.override` even if everyone is eligible.
      const response = await eventService.bulkAddOccurrenceParticipants(occurrenceId, { user_ids: selectedUserIds, force: needsForce || undefined, status, notes: notes || null, apply_to_future_occurrences: applyToFuture || undefined });
      const futureUpdates = response.future_occurrences_updated;
      const forcedCount = response.forced_user_ids?.length ?? 0;
      const lines = [
        ...(forcedCount ? [t('events.forcedParticipantsSummary', { count: forcedCount })] : []),
        ...(futureUpdates
          ? (() => {
              const { occurrencesWithAdds, skippedCount } = summarizeFutureOccurrences(futureUpdates);
              return [t('events.futureOccurrencesSummary', { count: occurrencesWithAdds, skipped: skippedCount }), ...futureSkipServiceLines(futureUpdates, event?.service_groups, t)];
            })()
          : []),
      ];
      onSaved(lines.length ? lines.join('\n') : undefined);
    } catch (err) {
      setError(participantErrorMessage(err as ApiValidationError, event?.service_groups, t));
    } finally {
      setSaving(false);
    }
  };

  const allPageSelected = selectableUsers.length > 0 && selectableUsers.every((user) => user.id in selected);

  const serviceCell = (u: EventUser) => {
    if (!isEligible(u)) {
      const missing = describeMissingServiceGroups(event?.service_groups, u.missing_service_groups, t);
      return <div><span className="inline-flex rounded-full bg-red-50 px-3 py-1 text-xs font-medium text-red-700">{t('events.notMeetingRequirements')}</span>{(missing.length ? missing : [t('events.noActiveServiceShort')]).map((line) => <p key={line} className="mt-1 text-xs text-red-700">{line}</p>)}</div>;
    }
    return hasActiveService(u) ? <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">{t('users.statusActive')}</span> : <span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">{t('events.eligible')}</span>;
  };

  return <div className="mb-6 rounded-lg border border-slate-200 bg-white p-5"><div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between"><div><h3 className="text-lg font-medium">{t('events.addParticipant')}</h3><p className="mt-1 text-sm text-slate-500">{t('events.selectEligibleUsersHint')}</p></div><button onClick={onClose} className="rounded-lg border px-4 py-2 text-sm font-medium">{t('common.close')}</button></div>{event?.requires_active_service ? <p className="mt-3 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800"><AlertTriangle className="mr-2 inline h-4 w-4" />{t('events.eventNeedsActiveService')}</p> : null}{blocked ? <p className="mt-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{t('events.noAvailablePlaces')}</p> : null}{error ? <p className="mt-3 whitespace-pre-line rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p> : null}<div className="mt-4 space-y-4"><div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_180px]"><TextField label={t('events.searchUser')} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('events.searchUserPlaceholder')} autoFocus /><SelectField label={t('common.status')} value={status} onChange={(e) => setStatus(e.target.value as ParticipantStatus)} disabled={blocked}>{participantStatuses.map((s) => <option key={s}>{s}</option>)}</SelectField></div><label className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-700"><input type="checkbox" checked={applyToFuture} onChange={(e) => setApplyToFuture(e.target.checked)} className="h-4 w-4 accent-indigo-600" />{t('events.applyToFutureOccurrences')}</label><div className="overflow-hidden rounded-lg border border-slate-200"><table className="min-w-full text-left text-sm"><thead className="bg-slate-50 text-slate-500"><tr><th className="w-12 px-4 py-3"><input type="checkbox" checked={allPageSelected} onChange={(e) => setUsersSelected(selectableUsers, e.target.checked)} disabled={!selectableUsers.length || blocked} className="h-4 w-4 accent-indigo-600" /></th><th className="px-4 py-3">{t('users.user')}</th><th className="px-4 py-3">{t('members.email')}</th><th className="px-4 py-3">{t('members.phone')}</th><th className="px-4 py-3">{t('services.service')}</th></tr></thead><tbody>{users.length ? users.map((u) => <tr key={u.id} className={`border-t border-slate-100 ${u.id in selected ? 'bg-indigo-50/60' : !isEligible(u) ? 'bg-red-50/30' : ''}`}><td className="px-4 py-3"><input type="checkbox" checked={u.id in selected} onChange={(e) => setUsersSelected([u], e.target.checked)} disabled={blocked || !canSelect(u)} title={canSelect(u) ? undefined : t('events.forceNotAllowedHint')} className="h-4 w-4 accent-indigo-600 disabled:cursor-not-allowed" /></td><td className="px-4 py-3 font-medium text-slate-900">{userLabel(u)}</td><td className="px-4 py-3 text-slate-600">{u.email}</td><td className="px-4 py-3 text-slate-600">{u.phone || '-'}</td><td className="px-4 py-3">{serviceCell(u)}</td></tr>) : <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">{loadingUsers ? t('events.loadingUsers') : t('events.noUsers')}</td></tr>}</tbody></table></div><div className="flex flex-col gap-3 text-sm text-slate-600 md:flex-row md:items-center md:justify-between"><span>{usersMeta.total ? t('events.usersCount', { count: usersMeta.total }) : t('events.noResults')} - {t('events.selected', { count: selectedUserIds.length })}</span><Pagination page={usersMeta.current_page} lastPage={usersMeta.last_page} onPage={setUsersPage} /></div>{needsForce ? <label className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900"><input type="checkbox" checked={forceConfirmed} onChange={(e) => setForceConfirmed(e.target.checked)} className="mt-0.5 h-4 w-4 accent-amber-600" /><span>{t('events.forceAttendanceConfirm', { count: ineligibleSelectedCount })}{applyToFuture ? <span className="mt-1 block text-xs font-normal">{t('events.forceNotAppliedToFuture')}</span> : null}</span></label> : null}<label><span className="mb-2 block text-sm font-medium">{t('events.notes')}</span><textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-lg border px-4 py-3 text-sm" /></label></div><div className="mt-6 flex justify-end gap-2"><button onClick={() => { setSelected({}); setForceConfirmed(false); }} disabled={!selectedUserIds.length || saving} className="rounded-lg border px-4 py-2 text-sm font-medium disabled:opacity-50">{t('events.clearSelection')}</button><button onClick={() => void save()} disabled={!selectedUserIds.length || blocked || saving || (needsForce && !forceConfirmed)} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{saving ? t('events.adding') : t('events.addParticipantsCount', { count: selectedUserIds.length })}</button></div></div>;
}
