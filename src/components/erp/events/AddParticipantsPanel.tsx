import { AlertTriangle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { eventService, type ApiValidationError, type EventItem, type EventUser, type ParticipantStatus } from '../../../services/eventService';
import { participantStatuses } from './helpers';
import { usePermissions } from './hooks';
import { hasActiveService, summarizeFutureOccurrences, userLabel, usersFromPayload } from './participantHelpers';
import { Alert, Button, DataTable, EmptyTableRow, Modal, TableCell, TableHeadCell, TableRow, TableShell } from '../../primitives';
import { Pagination, SelectField, TextField, TrainingGroupBadges } from './ui';
import { describeMissingServiceGroups, futureSkipServiceLines, participantErrorMessage } from './serviceGroups';

const isEligible = (user: EventUser) => user.eligible !== false;
// API limit of POST /event-occurrences/{occurrence}/participants/bulk (`user_ids` max 200, else 422).
const MAX_BULK_PARTICIPANTS = 200;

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
  // Events addressed to training groups start with only their members listed (still switchable).
  const hasTrainingGroups = Boolean(event?.training_groups?.length);
  const [groupMembersOnly, setGroupMembersOnly] = useState(hasTrainingGroups);
  const [error, setError] = useState('');
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [saving, setSaving] = useState(false);
  const blocked = availableSlots !== null && availableSlots !== undefined && availableSlots <= 0;
  const { canForceParticipants } = usePermissions();
  const selectedUserIds = Object.keys(selected).map(Number);
  const ineligibleSelectedCount = Object.values(selected).filter((eligible) => !eligible).length;
  const needsForce = ineligibleSelectedCount > 0;
  const overBulkLimit = selectedUserIds.length > MAX_BULK_PARTICIPANTS;
  const canSelect = (user: EventUser) => isEligible(user) || canForceParticipants;
  const selectableUsers = users.filter(canSelect);

  useEffect(() => {
    setUsersPage(1);
  }, [search, groupMembersOnly]);

  useEffect(() => {
    const query = search.trim();
    let active = true;
    setLoadingUsers(true);
    const timeout = window.setTimeout(() => {
      eventService.getEligibleOccurrenceParticipants(occurrenceId, { search: query, page: usersPage, per_page: usersMeta.per_page, include_ineligible: 1, training_group_only: hasTrainingGroups && groupMembersOnly ? 1 : undefined }).then((payload) => {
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
  }, [occurrenceId, search, usersMeta.per_page, usersPage, hasTrainingGroups, groupMembersOnly]);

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
    if (blocked || !selectedUserIds.length || overBulkLimit || saving || (needsForce && !forceConfirmed)) return;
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
      // `eligible=false` also covers members outside the event's training groups.
      const outsideGroup = hasTrainingGroups && !u.in_training_group;
      const servicesOk = !missing.length && (!event?.requires_active_service || hasActiveService(u));
      const lines = [...(servicesOk ? [] : missing.length ? missing : [t('events.noActiveServiceShort')]), ...(outsideGroup ? [t('events.notInTrainingGroupShort')] : [])];
      return <div><span className="inline-flex rounded-full bg-red-50 px-3 py-1 text-xs font-medium text-red-700">{t('events.notMeetingRequirements')}</span>{lines.map((line) => <p key={line} className="mt-1 text-xs text-red-700">{line}</p>)}</div>;
    }
    return hasActiveService(u) ? <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">{t('users.statusActive')}</span> : <span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">{t('events.eligible')}</span>;
  };

  return (
    <Modal open onClose={onClose} title={t('events.addParticipant')} subtitle={t('events.selectEligibleUsersHint')} maxWidthClassName="max-w-4xl">
      <div className="space-y-4">
        {event?.requires_active_service ? <Alert tone="warning"><AlertTriangle className="mr-2 inline h-4 w-4" />{t('events.eventNeedsActiveService')}</Alert> : null}
        {blocked ? <Alert tone="error">{t('events.noAvailablePlaces')}</Alert> : null}
        {error ? <Alert tone="error" className="whitespace-pre-line">{error}</Alert> : null}
        {overBulkLimit ? <Alert tone="warning">{t('events.bulkParticipantsLimit', { max: MAX_BULK_PARTICIPANTS, count: selectedUserIds.length })}</Alert> : null}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_200px]">
          <TextField label={t('events.searchUser')} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('events.searchUserPlaceholder')} autoFocus />
          <SelectField label={t('events.participantStatus')} value={status} onChange={(e) => setStatus(e.target.value as ParticipantStatus)} disabled={blocked}>{participantStatuses.map((s) => <option key={s} value={s}>{t(`events.statuses.${s}`)}</option>)}</SelectField>
        </div>
        {hasTrainingGroups ? <label className="flex flex-wrap items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={groupMembersOnly} onChange={(e) => setGroupMembersOnly(e.target.checked)} className="h-4 w-4 accent-indigo-600" />{t('events.trainingGroupMembersOnly')}<TrainingGroupBadges groups={event?.training_groups} /></label> : null}
        <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={applyToFuture} onChange={(e) => setApplyToFuture(e.target.checked)} className="h-4 w-4 accent-indigo-600" />{t('events.applyToFutureOccurrences')}</label>
        <TableShell>
          <DataTable minWidth="sm:min-w-full">
            <thead><tr>
              <TableHeadCell className="w-12"><input type="checkbox" checked={allPageSelected} onChange={(e) => setUsersSelected(selectableUsers, e.target.checked)} disabled={!selectableUsers.length || blocked} aria-label={t('events.selectAllOnPage')} className="h-4 w-4 accent-indigo-600" /></TableHeadCell>
              <TableHeadCell>{t('users.user')}</TableHeadCell>
              <TableHeadCell>{t('members.phone')}</TableHeadCell>
              <TableHeadCell>{t('services.service')}</TableHeadCell>
            </tr></thead>
            <tbody>
              {users.length ? users.map((u) => (
                <TableRow key={u.id} onClick={() => { if (!blocked && canSelect(u)) setUsersSelected([u], !(u.id in selected)); }} className={`relative ${canSelect(u) && !blocked ? 'cursor-pointer' : ''} ${u.id in selected ? 'bg-indigo-50/60 max-sm:border-indigo-300' : !isEligible(u) ? 'bg-red-50/30' : ''}`}>
                  <TableCell className="absolute right-0 top-0 max-sm:border-b-0 sm:static"><span onClick={(e) => e.stopPropagation()} className="block"><input type="checkbox" checked={u.id in selected} onChange={(e) => setUsersSelected([u], e.target.checked)} disabled={blocked || !canSelect(u)} title={canSelect(u) ? undefined : t('events.forceNotAllowedHint')} aria-label={userLabel(u)} className="h-5 w-5 accent-indigo-600 disabled:cursor-not-allowed sm:h-4 sm:w-4" /></span></TableCell>
                  <TableCell className="max-sm:pr-12"><p className="font-medium text-slate-900">{userLabel(u)}{u.in_training_group ? <span className="ml-2 inline-flex rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">{t('events.inTrainingGroup')}</span> : null}</p>{u.email ? <p className="text-xs text-slate-500">{u.email}</p> : null}</TableCell>
                  <TableCell label={t('members.phone')} className="text-slate-600 sm:whitespace-nowrap">{u.phone || '-'}</TableCell>
                  <TableCell label={t('services.service')}>{serviceCell(u)}</TableCell>
                </TableRow>
              )) : <EmptyTableRow colSpan={4}>{loadingUsers ? t('events.loadingUsers') : t('events.noUsers')}</EmptyTableRow>}
            </tbody>
          </DataTable>
        </TableShell>
        <div className="flex flex-col gap-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
          <span>{usersMeta.total ? t('events.usersCount', { count: usersMeta.total }) : t('events.noResults')} · <span className="font-medium text-slate-900">{t('events.selected', { count: selectedUserIds.length })}</span></span>
          <Pagination page={usersMeta.current_page} lastPage={usersMeta.last_page} onPage={setUsersPage} />
        </div>
        {needsForce ? <label className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900"><input type="checkbox" checked={forceConfirmed} onChange={(e) => setForceConfirmed(e.target.checked)} className="mt-0.5 h-4 w-4 accent-amber-600" /><span>{t('events.forceAttendanceConfirm', { count: ineligibleSelectedCount })}{applyToFuture ? <span className="mt-1 block text-xs font-normal">{t('events.forceNotAppliedToFuture')}</span> : null}</span></label> : null}
        <label className="block"><span className="mb-2 block text-sm font-medium text-slate-700">{t('events.notes')}</span><textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="w-full rounded-lg border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100" /></label>
        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <Button onClick={() => { setSelected({}); setForceConfirmed(false); }} disabled={!selectedUserIds.length || saving}>{t('events.clearSelection')}</Button>
          <Button variant="primary" onClick={() => void save()} disabled={!selectedUserIds.length || overBulkLimit || blocked || saving || (needsForce && !forceConfirmed)}>{saving ? t('events.adding') : t('events.addParticipantsCount', { count: selectedUserIds.length })}</Button>
        </div>
      </div>
    </Modal>
  );
}
