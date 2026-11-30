import { Save } from 'lucide-react';
import type React from 'react';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { eventService, type ApiValidationError, type EventItem, type EventPayload, type EventService, type EventStatus, type RecurrenceType } from '../../../services/eventService';
import { erpApiService } from '../../../services/ErpApiService';
import { ButtonLink, SectionCard, Toast } from '../../primitives';
import { useEvent, useEventReferenceData } from './hooks';
import { dateToDateInput, eventStatuses, fieldError, timeToHourMinute, weekdayLabelKeys, weekdays } from './helpers';
import { SelectField, TextField } from './ui';
import { ServiceGroupsEditor } from './ServiceGroupsEditor';

type FormValues = EventPayload;

const emptyEventForm: FormValues = {
  category_id: null,
  location_id: null,
  instructor_id: null,
  training_group_ids: [],
  title: '',
  description: '',
  location: '',
  start_time: '',
  end_time: '',
  recurrence_type: 'once',
  recurrence_days: [],
  monthly_day: null,
  start_date: '',
  end_date: null,
  requires_active_service: false,
  service_groups: [],
  requires_payment: false,
  payment_amount: null,
  payment_type: 'RON',
  max_participants: null,
  status: 'active',
};

type EventFormTab = 'general' | 'schedule' | 'locationParticipants' | 'accessPayment';

const eventFormTabOrder: EventFormTab[] = ['general', 'schedule', 'locationParticipants', 'accessPayment'];

// Which form tab renders each payload field (error keys like `service_groups.0.1` match by prefix).
const fieldTabs: Record<string, EventFormTab> = {
  title: 'general',
  category_id: 'general',
  description: 'general',
  status: 'general',
  start_date: 'schedule',
  end_date: 'schedule',
  start_time: 'schedule',
  end_time: 'schedule',
  recurrence_type: 'schedule',
  recurrence_days: 'schedule',
  monthly_day: 'schedule',
  location_id: 'locationParticipants',
  location: 'locationParticipants',
  instructor_id: 'locationParticipants',
  training_group_ids: 'locationParticipants',
  max_participants: 'locationParticipants',
  requires_active_service: 'accessPayment',
  service_groups: 'accessPayment',
  requires_payment: 'accessPayment',
  payment_amount: 'accessPayment',
  payment_type: 'accessPayment',
};

function countErrorsByTab(errors: Record<string, string[]> | undefined): Record<EventFormTab, number> {
  const counts: Record<EventFormTab, number> = { general: 0, schedule: 0, locationParticipants: 0, accessPayment: 0 };
  Object.entries(errors ?? {}).forEach(([key, messages]) => {
    const tab = fieldTabs[key.split('.')[0]];
    if (tab && messages?.length) counts[tab] += 1;
  });
  return counts;
}

// Keeps fields that depend on a toggle/recurrence type consistent (cleared when hidden).
function normalizeDependentFields(form: FormValues): FormValues {
  const next = { ...form };
  if (next.recurrence_type === 'once') {
    next.recurrence_days = [];
    next.monthly_day = null;
  }
  if (next.recurrence_type === 'weekly') next.monthly_day = null;
  if (next.recurrence_type === 'monthly') next.recurrence_days = [];
  if (!next.requires_active_service) next.service_groups = [];
  if (!next.requires_payment) {
    next.payment_amount = null;
    next.payment_type = 'RON';
  }
  return next;
}

function formFromEvent(event: EventItem, overrides: Partial<FormValues> = {}): FormValues {
  return normalizeDependentFields({
    category_id: event.category_id ?? null,
    location_id: event.location_id ?? null,
    instructor_id: event.instructor_id ?? null,
    training_group_ids: (event.training_groups ?? []).map((group) => group.id),
    title: event.title,
    description: event.description ?? '',
    location: event.location_text ?? '',
    start_time: timeToHourMinute(event.start_time),
    end_time: timeToHourMinute(event.end_time),
    recurrence_type: event.recurrence_type,
    recurrence_days: event.recurrence_days ?? [],
    monthly_day: event.monthly_day,
    start_date: dateToDateInput(event.start_date) ?? '',
    end_date: dateToDateInput(event.end_date),
    requires_active_service: event.requires_active_service,
    service_groups: (event.service_groups ?? []).map((group) => group.map((service) => service.id)),
    requires_payment: event.requires_payment,
    payment_amount: event.payment_amount ?? null,
    payment_type: event.payment_type ?? 'RON',
    max_participants: event.max_participants,
    status: event.status,
    ...overrides,
  });
}

export function EventForm({ mode }: { mode: 'create' | 'edit' }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { eventId } = useParams();
  const id = Number(eventId);
  const { event, loading } = useEvent(mode === 'edit' ? id : undefined);
  const duplicateFromId = mode === 'create' ? (location.state as { duplicateFromId?: number } | null | undefined)?.duplicateFromId : undefined;
  const [duplicateSourceTitle, setDuplicateSourceTitle] = useState<string | null>(null);
  const [duplicateLoading, setDuplicateLoading] = useState(Boolean(duplicateFromId));
  const [duplicateError, setDuplicateError] = useState('');
  const { categories, locations, instructors, groups } = useEventReferenceData();
  const [services, setServices] = useState<EventService[]>([]);
  // Services referenced by the loaded event's groups (may include services no longer in
  // the active `/services` list), used to label chips.
  const [sourceGroupServices, setSourceGroupServices] = useState<EventService[]>([]);
  const [loadedEvent, setLoadedEvent] = useState<EventItem | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string[]> | undefined>();
  const [clientErrors, setClientErrors] = useState<Record<string, string[]>>({});
  const errors = { ...serverErrors, ...clientErrors };
  // The API reports a foreign/unknown group as `training_group_ids.N`.
  const trainingGroupsError = fieldError(errors, 'training_group_ids') || Object.entries(errors).find(([key]) => key.startsWith('training_group_ids.'))?.[1]?.[0] || '';
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [form, setForm] = useState<FormValues>(emptyEventForm);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [closeAfterSave, setCloseAfterSave] = useState(false);
  const recurrenceType = form.recurrence_type;
  const needsService = form.requires_active_service;
  const serviceNames = new Map([...sourceGroupServices, ...services].map((service) => [service.id, service.name]));
  const needsPayment = form.requires_payment;
  // Local UI state only (not a URL param): the details page owns `?tab=` for its own tabs.
  const [activeTab, setActiveTab] = useState<EventFormTab>('general');
  const tabErrorCounts = countErrorsByTab(errors);
  const formTabs: Array<[EventFormTab, string]> = [
    ['general', t('events.formTabGeneral')],
    ['schedule', t('events.formTabSchedule')],
    ['locationParticipants', t('events.formTabLocationParticipants')],
    ['accessPayment', t('events.formTabAccessPayment')],
  ];

  // Called from the submit handler (not an effect): stay on the active tab if it has errors,
  // otherwise jump to the first tab that does.
  const focusTabWithErrors = (nextErrors: Record<string, string[]> | undefined) => {
    const counts = countErrorsByTab(nextErrors);
    if (counts[activeTab] > 0) return;
    const firstTab = eventFormTabOrder.find((tab) => counts[tab] > 0);
    if (firstTab) setActiveTab(firstTab);
  };

  useEffect(() => {
    erpApiService.listCached<EventService>('services', { per_page: 100, is_active: '1' }).then(setServices).catch(() => setServices([]));
  }, []);

  // Duplicate-event flow: mode is always 'create' here; prefill everything from the
  // source event except id/status-relevant dates, which the operator must pick fresh.
  useEffect(() => {
    if (!duplicateFromId) return;
    let active = true;
    eventService.getEvent(duplicateFromId).then((sourceEvent) => {
      if (!active) return;
      setForm(formFromEvent(sourceEvent, { title: `${sourceEvent.title}${t('events.duplicateCopySuffix')}`, start_date: '', end_date: null }));
      setSourceGroupServices((sourceEvent.service_groups ?? []).flat());
      setDuplicateSourceTitle(sourceEvent.title);
    }).catch((err: unknown) => {
      if (active) setDuplicateError(err instanceof Error ? err.message : t('events.duplicateLoadError'));
    }).finally(() => {
      if (active) setDuplicateLoading(false);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [duplicateFromId]);

  // Edit flow: sync the form when the loaded event changes (state adjusted during render,
  // not in an effect).
  if (event && event !== loadedEvent) {
    setLoadedEvent(event);
    setForm(formFromEvent(event));
    setSourceGroupServices((event.service_groups ?? []).flat());
  }

  const updateField = <K extends keyof FormValues>(field: K, value: FormValues[K]) => {
    setForm((prev) => normalizeDependentFields({ ...prev, [field]: value }));
  };

  const validate = () => {
    const nextErrors: Record<string, string[]> = {};
    if (!form.title.trim()) nextErrors.title = [t('events.titleRequired')];
    if (!form.start_time) nextErrors.start_time = [t('events.startTimeRequired')];
    if (!form.end_time) nextErrors.end_time = [t('events.endTimeRequired')];
    if (!form.start_date) nextErrors.start_date = [t('events.startDateRequired')];
    if (form.requires_payment && !form.payment_amount) nextErrors.payment_amount = [t('events.paymentAmountRequired')];
    if (form.requires_payment && !form.payment_type) nextErrors.payment_type = [t('events.paymentTypeRequired')];
    setClientErrors(nextErrors);
    focusTabWithErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const onSubmit = async (eventSubmit: React.FormEvent<HTMLFormElement>) => {
    eventSubmit.preventDefault();
    if (!validate()) return;
    setIsSubmitting(true);
    setServerErrors(undefined);
    // Empty groups are dropped server-side; drop them here too so the `service_groups.{i}`
    // error indexes match what the operator sees.
    const serviceGroups = form.requires_active_service ? form.service_groups.filter((group) => group.length > 0) : [];
    setForm((prev) => ({ ...prev, service_groups: serviceGroups }));
    const payload: EventPayload = {
      category_id: form.category_id ? Number(form.category_id) : null,
      location_id: form.location_id ? Number(form.location_id) : null,
      instructor_id: form.instructor_id ? Number(form.instructor_id) : null,
      training_group_ids: form.training_group_ids ?? [],
      title: form.title,
      description: form.description || null,
      location: form.location || null,
      start_time: timeToHourMinute(form.start_time),
      end_time: timeToHourMinute(form.end_time),
      recurrence_type: form.recurrence_type,
      recurrence_days: form.recurrence_days ?? [],
      monthly_day: form.monthly_day ? Number(form.monthly_day) : null,
      start_date: dateToDateInput(form.start_date) ?? '',
      end_date: dateToDateInput(form.end_date),
      requires_active_service: form.requires_active_service,
      service_groups: serviceGroups,
      requires_payment: form.requires_payment,
      payment_amount: form.requires_payment ? Number(form.payment_amount) : null,
      payment_type: form.requires_payment ? form.payment_type : null,
      max_participants: form.max_participants ? Number(form.max_participants) : null,
      status: form.status,
    };
    try {
      const savedEvent = mode === 'edit' ? await eventService.updateEvent(id, payload) : await eventService.createEvent(payload);
      setForm(formFromEvent(savedEvent));
      setSourceGroupServices((savedEvent.service_groups ?? []).flat());
      setToast({ type: 'success', message: t('events.saved') });
      if (closeAfterSave) {
        navigate('/erp/events');
      } else if (mode === 'create') {
        navigate(`/erp/events/${savedEvent.id}/edit`, { replace: true });
      }
    } catch (err) {
      const apiError = err as ApiValidationError;
      setServerErrors(apiError.errors);
      focusTabWithErrors(apiError.errors);
      setToast({ type: 'error', message: apiError.message });
    } finally {
      setIsSubmitting(false);
      setCloseAfterSave(false);
    }
  };

  if (loading) return <SectionCard title={t('events.event')}><p className="text-sm text-slate-500">{t('common.loading')}</p></SectionCard>;

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      {toast ? <Toast {...toast} onClose={() => setToast(null)} /> : null}
      <SectionCard title={mode === 'create' ? t('events.createEvent') : t('events.editEvent')} action={<ButtonLink to="/erp/events" variant="secondary">{t('common.back')}</ButtonLink>}>
        {duplicateFromId && duplicateLoading ? <p className="mb-4 rounded-lg bg-indigo-50 px-4 py-3 text-sm font-medium text-indigo-700">{t('common.loading')}</p> : null}
        {duplicateError ? <p className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{duplicateError}</p> : null}
        {duplicateSourceTitle ? <p className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">{t('events.duplicatedFromNotice', { title: duplicateSourceTitle })}</p> : null}
        <div className="mb-5 flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1" role="tablist">
          {formTabs.map(([tab, label]) => {
            const errorCount = tabErrorCounts[tab];
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={activeTab === tab}
                onClick={() => setActiveTab(tab)}
                className={`inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium transition ${activeTab === tab ? 'bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200' : 'text-slate-500 hover:text-slate-900'}`}
              >
                {label}
                {errorCount > 0 ? <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white" title={t('events.formTabErrors', { count: errorCount })} aria-label={t('events.formTabErrors', { count: errorCount })}>{errorCount}</span> : null}
              </button>
            );
          })}
        </div>
        <div>
          <div role="tabpanel" className={`${activeTab === 'general' ? 'grid' : 'hidden'} grid-cols-1 gap-4 md:grid-cols-2`}>
            <TextField label={t('common.title')} value={form.title} onChange={(e) => updateField('title', e.target.value)} error={fieldError(errors, 'title')} />
            <SelectField label={t('events.category')} value={form.category_id ?? ''} onChange={(e) => updateField('category_id', e.target.value ? Number(e.target.value) : null)} error={fieldError(errors, 'category_id')}><option value="">{t('events.noCategory')}</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</SelectField>
            <SelectField label={t('common.status')} value={form.status} onChange={(e) => updateField('status', e.target.value as EventStatus)} error={fieldError(errors, 'status')}>{eventStatuses.map((status) => <option key={status}>{status}</option>)}</SelectField>
            <label className="md:col-span-2"><span className="mb-2 block text-sm font-medium text-slate-700">{t('events.description')}</span><textarea value={form.description ?? ''} onChange={(e) => updateField('description', e.target.value)} rows={4} className="w-full rounded-lg border border-slate-200 px-4 py-3 text-sm outline-none" />{fieldError(errors, 'description') ? <span className="text-xs text-red-600">{fieldError(errors, 'description')}</span> : null}</label>
          </div>
          <div role="tabpanel" className={`${activeTab === 'schedule' ? 'grid' : 'hidden'} grid-cols-1 gap-4 md:grid-cols-2`}>
            <TextField label={t('events.startDate')} type="date" value={form.start_date} onChange={(e) => updateField('start_date', e.target.value)} error={fieldError(errors, 'start_date')} />
            <TextField label={t('events.endDate')} type="date" value={form.end_date ?? ''} onChange={(e) => updateField('end_date', e.target.value || null)} error={fieldError(errors, 'end_date')} />
            <TextField label={t('events.startTime')} type="time" value={form.start_time} onChange={(e) => updateField('start_time', e.target.value)} error={fieldError(errors, 'start_time')} />
            <TextField label={t('events.endTime')} type="time" value={form.end_time} onChange={(e) => updateField('end_time', e.target.value)} error={fieldError(errors, 'end_time')} />
            <SelectField label={t('events.recurrence')} value={form.recurrence_type} onChange={(e) => updateField('recurrence_type', e.target.value as RecurrenceType)} error={fieldError(errors, 'recurrence_type')}><option value="once">once</option><option value="weekly">weekly</option><option value="monthly">monthly</option></SelectField>
            {recurrenceType === 'monthly' ? <TextField label={t('events.monthlyDay')} type="number" min={1} max={31} value={form.monthly_day ?? ''} onChange={(e) => updateField('monthly_day', e.target.value ? Number(e.target.value) : null)} error={fieldError(errors, 'monthly_day')} /> : null}
            {recurrenceType === 'weekly' ? <div><span className="mb-2 block text-sm font-medium text-slate-700">{t('events.recurrenceDays')}</span><div className="grid grid-cols-2 gap-2">{weekdays.map((day) => <label key={day} className="rounded-lg border px-3 py-2 text-sm"><input type="checkbox" checked={(form.recurrence_days ?? []).includes(day)} onChange={(e) => updateField('recurrence_days', e.target.checked ? [...(form.recurrence_days ?? []), day] : (form.recurrence_days ?? []).filter((item) => item !== day))} className="mr-2 accent-indigo-600" />{t(weekdayLabelKeys[day])}</label>)}</div>{fieldError(errors, 'recurrence_days') ? <span className="mt-1 block text-xs text-red-600">{fieldError(errors, 'recurrence_days')}</span> : null}</div> : null}
          </div>
          <div role="tabpanel" className={`${activeTab === 'locationParticipants' ? 'grid' : 'hidden'} grid-cols-1 gap-4 md:grid-cols-2`}>
            <SelectField label={t('events.location')} value={form.location_id ?? ''} onChange={(e) => updateField('location_id', e.target.value ? Number(e.target.value) : null)} error={fieldError(errors, 'location_id')}><option value="">{t('events.noLocation')}</option>{locations.map((loc) => <option key={loc.id} value={loc.id}>{loc.name}</option>)}</SelectField>
            <TextField label={t('events.locationText')} value={form.location ?? ''} onChange={(e) => updateField('location', e.target.value)} error={fieldError(errors, 'location')} />
            <SelectField label={t('events.instructor')} value={form.instructor_id ?? ''} onChange={(e) => updateField('instructor_id', e.target.value ? Number(e.target.value) : null)} error={fieldError(errors, 'instructor_id')}><option value="">{t('events.noInstructor')}</option>{instructors.map((instructor) => <option key={instructor.id} value={instructor.id}>{instructor.name}</option>)}</SelectField>
            <div className="md:col-span-2">
              <span className="mb-2 block text-sm font-medium text-slate-700">{t('events.trainingGroups')}</span>
              {groups.length ? (
                <div className="flex flex-wrap gap-2">
                  {groups.map((group) => {
                    const checked = form.training_group_ids.includes(group.id);
                    return (
                      <label key={group.id} className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${checked ? 'border-indigo-300 bg-indigo-50 text-indigo-800' : 'border-slate-200 text-slate-700'}`}>
                        <input type="checkbox" checked={checked} onChange={(e) => updateField('training_group_ids', e.target.checked ? [...form.training_group_ids, group.id] : form.training_group_ids.filter((id) => id !== group.id))} className="accent-indigo-600" />
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: group.color ?? '#64748b' }} />
                        {group.name}
                      </label>
                    );
                  })}
                </div>
              ) : <p className="text-sm text-slate-500">{t('events.noTrainingGroupsDefined')}</p>}
              <span className="mt-1 block text-xs text-slate-500">{t('events.trainingGroupsHint')}</span>
              {trainingGroupsError ? <span className="mt-1 block text-xs font-medium text-red-600">{trainingGroupsError}</span> : null}
            </div>
            <TextField label={t('events.maxParticipants')} type="number" min={1} value={form.max_participants ?? ''} onChange={(e) => updateField('max_participants', e.target.value ? Number(e.target.value) : null)} error={fieldError(errors, 'max_participants')} />
          </div>
          <div role="tabpanel" className={`${activeTab === 'accessPayment' ? 'grid' : 'hidden'} grid-cols-1 gap-4 md:grid-cols-2`}>
            <label className="flex items-center gap-3 rounded-lg border px-4 py-3 text-sm font-medium text-slate-700"><input type="checkbox" checked={form.requires_active_service} onChange={(e) => updateField('requires_active_service', e.target.checked)} className="accent-indigo-600" />{t('events.requiresActiveService')}</label>
            {needsService ? <div className="md:col-span-2"><ServiceGroupsEditor groups={form.service_groups} services={services} serviceName={(serviceId) => serviceNames.get(serviceId) ?? `#${serviceId}`} errors={errors} onChange={(groups) => updateField('service_groups', groups)} /></div> : null}
            <div className="md:col-span-2 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <label className="flex items-center gap-3 text-sm font-medium text-slate-800"><input type="checkbox" checked={form.requires_payment} onChange={(e) => updateField('requires_payment', e.target.checked)} className="accent-indigo-600" />{t('events.paidEvent')}</label>
              {needsPayment ? <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2"><TextField label={t('events.paymentAmount')} type="number" min={0} step="0.01" value={form.payment_amount ?? ''} onChange={(e) => updateField('payment_amount', e.target.value ? Number(e.target.value) : null)} error={fieldError(errors, 'payment_amount')} /><TextField label={t('services.currency')} maxLength={3} value={form.payment_type ?? 'RON'} onChange={(e) => updateField('payment_type', e.target.value.toUpperCase())} error={fieldError(errors, 'payment_type')} placeholder="RON" /></div> : <p className="mt-2 text-sm text-slate-500">{t('events.paymentFieldsClearedHint')}</p>}
            </div>
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2"><button type="button" onClick={() => navigate('/erp/events')} className="rounded-lg border px-4 py-2 text-sm font-medium">{t('common.cancel')}</button><button type="submit" onClick={() => setCloseAfterSave(false)} disabled={isSubmitting} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"><Save className="h-4 w-4" />{t('common.save')}</button><button type="submit" onClick={() => setCloseAfterSave(true)} disabled={isSubmitting} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"><Save className="h-4 w-4" />{t('common.saveAndClose')}</button></div>
      </SectionCard>
    </form>
  );
}
