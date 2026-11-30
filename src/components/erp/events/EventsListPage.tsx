import { CalendarClock, Edit3, Eye, MapPin, Plus, Search, Tags, Trash2, UsersRound } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { eventService, type EventFilters, type EventItem } from '../../../services/eventService';
import { Alert, Button, ButtonLink, DataTable, EmptyTableRow, FilterBar, FilterField, FilterInput, FilterSelect, SectionCard, TableCell, TableHeadCell, TableRow, TableShell, Toast } from '../../primitives';
import { useEventReferenceData, useEvents, usePermissions } from './hooks';
import { eventLocationLabel, eventStatuses, INSTRUCTOR_FILTER_MINE, instructorFilterParams, instructorFilterValue, formatEventPrice, timeToHourMinute } from './helpers';
import { formatDeviceDate } from '../../../utils/erp/formatters';
import { CategoryBadge, DeleteConfirmModal, Pagination, RecurrenceBadge, ServiceRequirementBadge, StatusBadge, TrainingGroupBadges } from './ui';

const eventsFilterDefaults: Record<string, string> = { page: '1', search: '', category_id: '', instructor_id: '', mine: '', training_group_id: '', status: '', recurrence_type: '', requires_active_service: '', requires_payment: '', sort: 'created_at', direction: 'desc' };
const eventsResetPatch: Partial<EventFilters> = { page: 1, search: '', category_id: '', instructor_id: '', mine: '', training_group_id: '', status: '', recurrence_type: '', requires_active_service: '', requires_payment: '', sort: 'created_at', direction: 'desc' };
const recurrenceTypes = ['once', 'weekly', 'monthly'] as const;
const sortOptions = ['created_at', 'start_date', 'title'] as const;
const eventsMoreFilterKeys = ['recurrence_type', 'requires_active_service', 'requires_payment', 'sort', 'direction'] as const;

export function EventsListPage() {
  const { t } = useTranslation();
  const permissions = usePermissions();
  const [searchParams, setSearchParams] = useSearchParams();
  const filters: Required<EventFilters> = useMemo(() => ({
    page: Number(searchParams.get('page')) || 1,
    per_page: 15,
    search: searchParams.get('search') ?? '',
    category_id: searchParams.get('category_id') ?? '',
    instructor_id: searchParams.get('instructor_id') ?? '',
    mine: searchParams.get('mine') ?? '',
    training_group_id: searchParams.get('training_group_id') ?? '',
    status: searchParams.get('status') ?? '',
    recurrence_type: searchParams.get('recurrence_type') ?? '',
    requires_active_service: searchParams.get('requires_active_service') ?? '',
    requires_payment: searchParams.get('requires_payment') ?? '',
    sort: (searchParams.get('sort') as EventFilters['sort']) ?? 'created_at',
    direction: (searchParams.get('direction') as EventFilters['direction']) ?? 'desc',
  }), [searchParams]);
  const updateFilters = useCallback((patch: Partial<EventFilters>) => {
    setSearchParams((prev) => {
      const merged = { ...filters, ...patch };
      const next = new URLSearchParams(prev);
      (Object.keys(eventsFilterDefaults) as Array<keyof typeof eventsFilterDefaults>).forEach((key) => {
        const value = String(merged[key as keyof EventFilters] ?? '');
        if (value === eventsFilterDefaults[key]) next.delete(key);
        else next.set(key, value);
      });
      return next;
    });
  }, [filters, setSearchParams]);
  const { events, meta, loading, error, reload } = useEvents(filters);
  const moreActiveCount = eventsMoreFilterKeys.filter((key) => String(filters[key]) !== eventsFilterDefaults[key]).length;
  const hasActiveFilters = moreActiveCount > 0 || Boolean(filters.search || filters.category_id || filters.instructor_id || filters.mine || filters.training_group_id || filters.status);
  const { categories, instructors, groups } = useEventReferenceData();
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [deleting, setDeleting] = useState<EventItem | null>(null);

  if (!permissions.canViewEvents) return <SectionCard title={t('events.title')}><p className="text-sm text-slate-600">{t('events.missingViewRight')}</p></SectionCard>;

  const deleteEvent = async () => {
    if (!deleting) return;
    try {
      await eventService.deleteEvent(deleting.id);
      setToast({ type: 'success', message: t('events.deleted') });
      setDeleting(null);
      await reload();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : t('events.deleteError') });
    }
  };

  return (
    <div className="space-y-6">
      {toast ? <Toast {...toast} onClose={() => setToast(null)} /> : null}
      <SectionCard title={t('events.managementTitle')} action={<div className="flex flex-wrap gap-2"><ButtonLink to="calendar" variant="secondary"><CalendarClock className="h-4 w-4" />{t('events.calendar')}</ButtonLink>{permissions.canManageEvents ? <ButtonLink to="categories" variant="secondary"><Tags className="h-4 w-4" />{t('events.eventCategories')}</ButtonLink> : null}{permissions.canManageEvents ? <ButtonLink to="training-groups" variant="secondary"><UsersRound className="h-4 w-4" />{t('events.trainingGroups')}</ButtonLink> : null}{permissions.canManageEvents ? <ButtonLink to="new" variant="primary"><Plus className="h-4 w-4" />{t('events.create')}</ButtonLink> : null}</div>}>
        <FilterBar
          onReset={() => updateFilters(eventsResetPatch)}
          hasActiveFilters={hasActiveFilters}
          moreActiveCount={moreActiveCount}
          more={<>
            <FilterField label={t('events.recurrence')} width="sm"><FilterSelect value={filters.recurrence_type} onChange={(e) => updateFilters({ recurrence_type: e.target.value, page: 1 })}><option value="">{t('common.all')}</option>{recurrenceTypes.map((type) => <option key={type} value={type}>{t(`events.recurrenceTypes.${type}`)}</option>)}</FilterSelect></FilterField>
            <FilterField label={t('services.service')} width="sm"><FilterSelect value={filters.requires_active_service} onChange={(e) => updateFilters({ requires_active_service: e.target.value, page: 1 })}><option value="">{t('common.all')}</option><option value="1">{t('common.yes')}</option><option value="0">{t('common.no')}</option></FilterSelect></FilterField>
            <FilterField label={t('events.paidEvent')} width="sm"><FilterSelect value={filters.requires_payment} onChange={(e) => updateFilters({ requires_payment: e.target.value, page: 1 })}><option value="">{t('common.all')}</option><option value="1">{t('common.yes')}</option><option value="0">{t('common.no')}</option></FilterSelect></FilterField>
            <FilterField label={t('events.sort')} width="sm"><FilterSelect value={filters.sort} onChange={(e) => updateFilters({ sort: e.target.value as EventFilters['sort'] })}>{sortOptions.map((sort) => <option key={sort} value={sort}>{t(`events.sortOptions.${sort}`)}</option>)}</FilterSelect></FilterField>
            <FilterField label={t('events.direction')} width="xs"><FilterSelect value={filters.direction} onChange={(e) => updateFilters({ direction: e.target.value as EventFilters['direction'] })}><option value="desc">{t('events.directionOptions.desc')}</option><option value="asc">{t('events.directionOptions.asc')}</option></FilterSelect></FilterField>
          </>}
          actions={<Button size="sm" variant="dark" onClick={() => void reload()}><Search className="h-4 w-4" />{t('common.search')}</Button>}
        >
          <FilterField label={t('events.searchTitle')} width="search"><FilterInput value={filters.search} onChange={(e) => updateFilters({ search: e.target.value, page: 1 })} /></FilterField>
          <FilterField label={t('events.category')} width="md"><FilterSelect value={filters.category_id} onChange={(e) => updateFilters({ category_id: e.target.value, page: 1 })}><option value="">{t('common.all')}</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</FilterSelect></FilterField>
          <FilterField label={t('events.instructor')} width="md"><FilterSelect value={instructorFilterValue(filters)} onChange={(e) => updateFilters({ ...instructorFilterParams(e.target.value), page: 1 })}><option value="">{t('common.all')}</option><option value={INSTRUCTOR_FILTER_MINE}>{t('events.onlyMine')}</option>{instructors.map((instructor) => <option key={instructor.id} value={instructor.id}>{instructor.name}</option>)}</FilterSelect></FilterField>
          <FilterField label={t('events.trainingGroup')} width="md"><FilterSelect value={filters.training_group_id} onChange={(e) => updateFilters({ training_group_id: e.target.value, page: 1 })}><option value="">{t('common.all')}</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</FilterSelect></FilterField>
          <FilterField label={t('common.status')} width="sm"><FilterSelect value={filters.status} onChange={(e) => updateFilters({ status: e.target.value, page: 1 })}><option value="">{t('common.all')}</option>{eventStatuses.map((s) => <option key={s} value={s}>{t(`events.statuses.${s}`)}</option>)}</FilterSelect></FilterField>
        </FilterBar>
        {error ? <Alert tone="error" className="mt-4">{error}</Alert> : null}
        <TableShell className="mt-6">
          <DataTable>
            <thead><tr>
              <TableHeadCell>{t('events.event')}</TableHeadCell>
              <TableHeadCell>{t('events.schedule')}</TableHeadCell>
              <TableHeadCell>{t('events.participationCondition')}</TableHeadCell>
              <TableHeadCell>{t('common.status')}</TableHeadCell>
              <TableHeadCell align="right">{t('common.actions')}</TableHeadCell>
            </tr></thead>
            <tbody>
              {events.map((event) => {
                const location = eventLocationLabel(event);
                const timeRange = [timeToHourMinute(event.start_time), timeToHourMinute(event.end_time)].filter(Boolean).join(' – ');
                return (
                  <TableRow key={event.id}>
                    <TableCell label={t('events.event')} className="max-w-[360px]">
                      <Link to={`${event.id}`} className="font-medium text-slate-900 hover:text-indigo-700">{event.title}</Link>
                      {location ? <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500"><MapPin className="h-3 w-3 shrink-0" /><span className="truncate">{location}</span></p> : null}
                      {event.category || event.training_groups?.length ? <div className="mt-2 flex flex-wrap gap-1">{event.category ? <CategoryBadge category={event.category} /> : null}{event.training_groups?.length ? <TrainingGroupBadges groups={event.training_groups} /> : null}</div> : null}
                    </TableCell>
                    <TableCell label={t('events.schedule')} className="whitespace-nowrap">
                      <p className="font-medium text-slate-800">{formatDeviceDate(event.start_date)}</p>
                      {timeRange ? <p className="mt-0.5 text-xs text-slate-500">{timeRange}</p> : null}
                      <div className="mt-2"><RecurrenceBadge type={event.recurrence_type} /></div>
                    </TableCell>
                    <TableCell label={t('events.participationCondition')} className="max-w-[280px]">
                      <div className="flex flex-col items-start gap-1.5">
                        <ServiceRequirementBadge event={event} />
                        {event.requires_payment
                          ? <span className="inline-flex rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium leading-none text-indigo-700">{event.payment_amount != null ? formatEventPrice(event.payment_amount, event.payment_type) : t('events.paidEvent')}</span>
                          : <span className="text-xs text-slate-500">{t('events.free')}</span>}
                      </div>
                    </TableCell>
                    <TableCell label={t('common.status')}><StatusBadge status={event.status} /></TableCell>
                    <TableCell label={t('common.actions')} align="right">
                      <div className="flex flex-wrap gap-2 sm:flex-nowrap sm:justify-end">
                        <ButtonLink to={`${event.id}`} size="sm"><Eye className="h-4 w-4" />{t('common.details')}</ButtonLink>
                        <ButtonLink to={`${event.id}?tab=occurrences`} size="sm" className="w-9 px-0" title={t('events.tabOccurrences')} aria-label={t('events.tabOccurrences')}><CalendarClock className="h-4 w-4" /></ButtonLink>
                        {permissions.canManageEvents ? <ButtonLink to={`${event.id}/edit`} size="sm" className="w-9 px-0" title={t('common.edit')} aria-label={t('common.edit')}><Edit3 className="h-4 w-4" /></ButtonLink> : null}
                        {permissions.canManageEvents ? <Button variant="danger" size="sm" className="w-9 px-0" onClick={() => setDeleting(event)} title={t('common.delete')} aria-label={t('common.delete')}><Trash2 className="h-4 w-4" /></Button> : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
              {events.length === 0 ? <EmptyTableRow colSpan={5}>{loading ? t('events.loadingList') : t('events.empty')}</EmptyTableRow> : null}
            </tbody>
          </DataTable>
        </TableShell>
        <div className="mt-4"><Pagination page={meta.current_page} lastPage={meta.last_page} onPage={(page) => updateFilters({ page })} /></div>
      </SectionCard>
      {deleting ? <DeleteConfirmModal label={deleting.title} onCancel={() => setDeleting(null)} onConfirm={() => void deleteEvent()} /> : null}
    </div>
  );
}
