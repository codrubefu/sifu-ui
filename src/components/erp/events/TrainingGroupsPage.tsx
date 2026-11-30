import { Edit3, Save, Trash2, UserMinus, UserPlus, UsersRound } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { eventService, type ApiValidationError, type EventUser, type TrainingGroup, type TrainingGroupPayload } from '../../../services/eventService';
import { Button, ButtonLink, FilterBar, FilterField, FilterInput, FilterSelect, Modal, SectionCard, Toast } from '../../primitives';
import { invalidateTrainingGroupsCache } from './hooks';
import { fieldError } from './helpers';
import { DeleteConfirmModal, Pagination, StatusBadge, TextField, TrainingGroupBadges } from './ui';

const emptyForm: TrainingGroupPayload = {
  name: '',
  color: '#16a34a',
  description: '',
  is_active: true,
  sort_order: 0,
};

function memberLabel(user: EventUser) {
  const name = user.name || [user.first_name, user.last_name].filter(Boolean).join(' ');
  return [name || user.email, user.user_code].filter(Boolean).join(' · ');
}

// Club training groups ("grupe": Începători, Adulți, Avansați...). They are the audience of
// events (`training_group_ids` on the event), not permission groups.
export function TrainingGroupsPage() {
  const { t } = useTranslation();
  const [filters, setFilters] = useState({ page: 1, per_page: 15, search: '', is_active: '' });
  const [groups, setGroups] = useState<TrainingGroup[]>([]);
  const [meta, setMeta] = useState({ current_page: 1, last_page: 1, per_page: 15, total: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<TrainingGroup | null>(null);
  const [deleting, setDeleting] = useState<TrainingGroup | null>(null);
  const [membersOf, setMembersOf] = useState<TrainingGroup | null>(null);
  const [form, setForm] = useState<TrainingGroupPayload>(emptyForm);
  const [serverErrors, setServerErrors] = useState<Record<string, string[]> | undefined>();
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await eventService.getTrainingGroups(filters);
      setGroups(payload.data ?? []);
      setMeta(payload.meta ?? { current_page: payload.current_page ?? 1, last_page: payload.last_page ?? 1, per_page: payload.per_page ?? 15, total: payload.total ?? payload.data?.length ?? 0 });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('events.trainingGroupsLoadError'));
    } finally {
      setLoading(false);
    }
  }, [filters, t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const resetForm = () => {
    setEditing(null);
    setForm(emptyForm);
    setServerErrors(undefined);
    setClientErrors({});
  };

  const startEdit = (group: TrainingGroup) => {
    setEditing(group);
    setForm({ name: group.name, color: group.color ?? '#16a34a', description: group.description ?? '', is_active: group.is_active, sort_order: group.sort_order });
    setServerErrors(undefined);
    setClientErrors({});
  };

  const save = async () => {
    if (saving) return;
    const nextErrors: Record<string, string> = {};
    if (!form.name.trim()) nextErrors.name = t('events.trainingGroupNameRequired');
    setClientErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    setServerErrors(undefined);
    setError('');
    try {
      const payload = { ...form, name: form.name.trim(), color: form.color || null, description: form.description || null, sort_order: Number(form.sort_order) || 0 };
      if (editing) await eventService.updateTrainingGroup(editing.id, payload);
      else await eventService.createTrainingGroup(payload);
      invalidateTrainingGroupsCache();
      setToast({ type: 'success', message: t('events.trainingGroupSaved') });
      resetForm();
      await reload();
    } catch (err) {
      const apiError = err as ApiValidationError;
      setServerErrors(apiError.errors);
      setToast({ type: 'error', message: apiError.message || t('events.trainingGroupSaveError') });
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    try {
      await eventService.deleteTrainingGroup(deleting.id);
      invalidateTrainingGroupsCache();
      setToast({ type: 'success', message: t('events.trainingGroupDeleted') });
      setDeleting(null);
      await reload();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : t('events.trainingGroupDeleteError') });
    }
  };

  return (
    <div className="space-y-6">
      {toast ? <Toast {...toast} onClose={() => setToast(null)} /> : null}
      <SectionCard title={t('events.trainingGroups')} action={<ButtonLink to="/erp/events" variant="secondary">{t('events.backToEvents')}</ButtonLink>}>
        <p className="mb-4 text-sm text-slate-600">{t('events.trainingGroupsIntro')}</p>
        <form onSubmit={(eventSubmit) => { eventSubmit.preventDefault(); void save(); }} className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_110px_1fr_110px_auto]">
          <TextField label={t('events.trainingGroupName')} value={form.name} onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))} error={clientErrors.name || fieldError(serverErrors, 'name')} />
          <TextField label={t('events.categoryColor')} type="color" value={form.color ?? '#16a34a'} onChange={(e) => setForm((prev) => ({ ...prev, color: e.target.value }))} error={fieldError(serverErrors, 'color')} />
          <TextField label={t('events.description')} value={form.description ?? ''} onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))} error={fieldError(serverErrors, 'description')} />
          <TextField label={t('events.trainingGroupOrder')} type="number" min={0} value={form.sort_order ?? 0} onChange={(e) => setForm((prev) => ({ ...prev, sort_order: Number(e.target.value) }))} error={fieldError(serverErrors, 'sort_order')} />
          <label className="mt-7 flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-3 text-sm font-medium text-slate-700"><input type="checkbox" checked={form.is_active ?? true} onChange={(e) => setForm((prev) => ({ ...prev, is_active: e.target.checked }))} className="accent-indigo-600" />{t('users.statusActive')}</label>
          <div className="flex gap-2 md:col-span-5">
            <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"><Save className="h-4 w-4" />{saving ? t('common.saving') : editing ? t('events.updateTrainingGroup') : t('common.add')}</button>
            {editing ? <button type="button" onClick={resetForm} className="rounded-lg border px-4 py-2 text-sm font-medium">{t('events.cancelCategoryEdit')}</button> : null}
          </div>
        </form>
      </SectionCard>
      <SectionCard title={t('events.trainingGroupsListTitle')}>
        <FilterBar
          className="mb-4"
          onReset={() => setFilters((prev) => ({ ...prev, search: '', is_active: '', page: 1 }))}
          hasActiveFilters={Boolean(filters.search || filters.is_active)}
          actions={<Button size="sm" variant="dark" onClick={() => void reload()}>{t('common.search')}</Button>}
        >
          <FilterField label={t('common.search')} width="search"><FilterInput value={filters.search} onChange={(e) => setFilters((prev) => ({ ...prev, search: e.target.value, page: 1 }))} /></FilterField>
          <FilterField label={t('common.status')} width="md"><FilterSelect value={filters.is_active} onChange={(e) => setFilters((prev) => ({ ...prev, is_active: e.target.value, page: 1 }))}><option value="">{t('common.all')}</option><option value="1">{t('users.statusActive')}</option><option value="0">{t('users.statusInactive')}</option></FilterSelect></FilterField>
        </FilterBar>
        {error ? <p className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p> : null}
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead><tr className="border-b text-slate-500"><th className="pb-3">{t('events.trainingGroup')}</th><th className="pb-3">{t('events.description')}</th><th className="pb-3">{t('events.trainingGroupMembersCount')}</th><th className="pb-3">{t('events.eventsCount')}</th><th className="pb-3">{t('common.status')}</th><th className="pb-3 text-right">{t('common.actions')}</th></tr></thead>
            <tbody>{groups.length ? groups.map((group) => (
              <tr key={group.id} className="border-b border-slate-100">
                <td className="py-4"><TrainingGroupBadges groups={[group]} /></td>
                <td className="py-4 text-slate-600">{group.description || '-'}</td>
                <td className="py-4">{group.members_count ?? 0}</td>
                <td className="py-4">{group.events_count ?? 0}</td>
                <td className="py-4"><StatusBadge status={group.is_active ? 'active' : 'inactive'} /></td>
                <td className="py-4"><div className="flex justify-end gap-2">
                  <button onClick={() => setMembersOf(group)} title={t('events.trainingGroupMembers')} aria-label={t('events.trainingGroupMembers')} className="rounded-lg border px-3 py-2"><UsersRound className="h-4 w-4" /></button>
                  <button onClick={() => startEdit(group)} aria-label={t('common.edit')} className="rounded-lg border px-3 py-2"><Edit3 className="h-4 w-4" /></button>
                  <button onClick={() => setDeleting(group)} aria-label={t('common.delete')} className="rounded-lg border border-red-100 px-3 py-2 text-red-600"><Trash2 className="h-4 w-4" /></button>
                </div></td>
              </tr>
            )) : <tr><td colSpan={6} className="py-10 text-center text-slate-500">{loading ? t('common.loading') : t('events.noTrainingGroups')}</td></tr>}</tbody>
          </table>
        </div>
        <div className="mt-4"><Pagination page={meta.current_page} lastPage={meta.last_page} onPage={(page) => setFilters((prev) => ({ ...prev, page }))} /></div>
      </SectionCard>
      {deleting ? <DeleteConfirmModal label={deleting.name} onCancel={() => setDeleting(null)} onConfirm={() => void remove()} /> : null}
      {membersOf ? (
        <TrainingGroupMembersModal
          group={membersOf}
          onClose={() => setMembersOf(null)}
          onSaved={(message) => { setToast({ type: 'success', message }); invalidateTrainingGroupsCache(); void reload(); }}
          onError={(message) => setToast({ type: 'error', message })}
        />
      ) : null}
    </div>
  );
}

function TrainingGroupMembersModal({ group, onClose, onSaved, onError }: { group: TrainingGroup; onClose: () => void; onSaved: (message: string) => void; onError: (message: string) => void }) {
  const { t } = useTranslation();
  const [members, setMembers] = useState<EventUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<EventUser[]>([]);

  // The sync endpoint replaces the whole list, so every page is loaded before editing.
  useEffect(() => {
    let active = true;
    const loadAll = async () => {
      const all: EventUser[] = [];
      let page = 1;
      let lastPage = 1;
      do {
        const payload = await eventService.getTrainingGroupMembers(group.id, { page, per_page: 100 });
        all.push(...(payload.data ?? []));
        lastPage = payload.meta?.last_page ?? payload.last_page ?? 1;
        page += 1;
      } while (page <= lastPage);
      return all;
    };
    loadAll()
      .then((all) => { if (active) setMembers(all); })
      .catch((err) => { if (active) onError(err instanceof Error ? err.message : t('events.trainingGroupsLoadError')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [group.id, onError, t]);

  const searchTerm = search.trim();
  useEffect(() => {
    if (searchTerm.length < 2) return undefined;
    let active = true;
    const timer = window.setTimeout(() => {
      eventService.searchUsers(searchTerm, 1, 10)
        .then((payload) => { if (active) setResults(Array.isArray(payload) ? payload : payload.data ?? []); })
        .catch(() => { if (active) setResults([]); });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [searchTerm]);
  // Results of a previous, longer query are hidden once the term gets too short.
  const visibleResults = searchTerm.length >= 2 ? results : [];

  const memberIds = new Set(members.map((member) => member.id));

  const save = async () => {
    setSaving(true);
    try {
      await eventService.syncTrainingGroupMembers(group.id, members.map((member) => member.id));
      onSaved(t('events.trainingGroupMembersSaved'));
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : t('events.trainingGroupSaveError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={t('events.trainingGroupMembersTitle', { name: group.name })} maxWidthClassName="max-w-2xl">
      <div className="space-y-4">
        <TextField label={t('events.trainingGroupAddMember')} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('events.trainingGroupSearchPlaceholder')} />
        {visibleResults.length ? (
          <ul className="divide-y rounded-lg border border-slate-200">
            {visibleResults.map((user) => (
              <li key={user.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span>{memberLabel(user)}</span>
                {memberIds.has(user.id)
                  ? <span className="text-xs text-slate-500">{t('events.trainingGroupAlreadyMember')}</span>
                  : <button type="button" onClick={() => setMembers((prev) => [...prev, user])} className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium"><UserPlus className="h-3.5 w-3.5" />{t('common.add')}</button>}
              </li>
            ))}
          </ul>
        ) : null}
        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">{t('events.trainingGroupMembersCountLabel', { count: members.length })}</p>
          {loading ? <p className="text-sm text-slate-500">{t('common.loading')}</p> : members.length ? (
            <ul className="max-h-80 divide-y overflow-y-auto rounded-lg border border-slate-200">
              {members.map((member) => (
                <li key={member.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span>{memberLabel(member)}</span>
                  <button type="button" onClick={() => setMembers((prev) => prev.filter((item) => item.id !== member.id))} aria-label={t('events.trainingGroupRemoveMember')} className="rounded-lg border border-red-100 px-2 py-1 text-red-600"><UserMinus className="h-3.5 w-3.5" /></button>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-slate-500">{t('events.trainingGroupNoMembers')}</p>}
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium">{t('common.cancel')}</button>
          <button type="button" onClick={() => void save()} disabled={saving || loading} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"><Save className="h-4 w-4" />{saving ? t('common.saving') : t('common.save')}</button>
        </div>
      </div>
    </Modal>
  );
}
