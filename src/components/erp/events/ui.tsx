import { ChevronLeft, ChevronRight } from 'lucide-react';
import type React from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EventCategory, EventItem, EventOccurrence, RecurrenceType, TrainingGroupSummary } from '../../../services/eventService';
import { Modal } from '../../primitives';
import { serviceRequirementLabel } from './serviceGroups';

export function TextField({ label, error, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-medium text-slate-700">{label}</span>
      <input {...props} className="w-full rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100" />
      {error ? <span className="mt-1 block text-xs font-medium text-red-600">{error}</span> : null}
    </label>
  );
}

export function SelectField({ label, error, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-medium text-slate-700">{label}</span>
      <select {...props} className="w-full rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100">{children}</select>
      {error ? <span className="mt-1 block text-xs font-medium text-red-600">{error}</span> : null}
    </label>
  );
}

const statusTones: Record<string, string> = {
  active: 'bg-emerald-100 text-emerald-700',
  scheduled: 'bg-violet-100 text-violet-700',
  completed: 'bg-slate-200 text-slate-700',
  registered: 'bg-cyan-100 text-cyan-700',
  attended: 'bg-emerald-100 text-emerald-700',
  inactive: 'bg-slate-200 text-slate-700',
  cancelled: 'bg-rose-100 text-rose-700',
  no_show: 'bg-amber-100 text-amber-700',
};

// Event, occurrence and participant statuses share one badge; unknown values fall back
// to the raw API string so a new backend status is still visible.
export function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation();
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium leading-none ${statusTones[status] ?? 'bg-slate-100 text-slate-700'}`}>{t(`events.statuses.${status}`, { defaultValue: status })}</span>;
}

export function RecurrenceBadge({ type }: { type: RecurrenceType }) {
  const { t } = useTranslation();
  return <span className="inline-flex whitespace-nowrap rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium leading-none text-indigo-700">{t(`events.recurrenceTypes.${type}`, { defaultValue: type })}</span>;
}

export function CategoryBadge({ category }: { category?: EventCategory | null }) {
  if (!category) return <span className="text-xs text-slate-400">-</span>;
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium leading-none text-slate-700"><span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: category.color ?? '#64748b' }} />{category.name}</span>;
}

export function TrainingGroupBadges({ groups }: { groups?: Array<Pick<TrainingGroupSummary, 'id' | 'name'> & { color?: string | null }> | null }) {
  if (!groups?.length) return <span className="text-xs text-slate-400">-</span>;
  return <span className="inline-flex flex-wrap gap-1">{groups.map((group) => <span key={group.id} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium leading-none text-slate-700"><span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: group.color ?? '#64748b' }} />{group.name}</span>)}</span>;
}

export function ServiceRequirementBadge({ event }: { event: Pick<EventItem, 'requires_active_service' | 'service_groups'> }) {
  const { t } = useTranslation();
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium leading-tight ${event.requires_active_service ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>{serviceRequirementLabel(event, t)}</span>;
}

export function DeleteConfirmModal({ label, loading, onCancel, onConfirm }: { label: string; loading?: boolean; onCancel: () => void; onConfirm: () => void }) {
  const { t } = useTranslation();
  return (
    <Modal open onClose={onCancel} title={t('events.deleteConfirmTitle')} maxWidthClassName="max-w-md">
      <p className="text-sm text-slate-600">{t('events.deleteConfirm', { label })}</p>
      <div className="mt-6 flex justify-end gap-2">
        <button onClick={onCancel} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium">{t('common.cancel')}</button>
        <button onClick={onConfirm} disabled={loading} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{t('common.delete')}</button>
      </div>
    </Modal>
  );
}

const CANCEL_REASON_MAX_LENGTH = 500;

export function CancelOccurrenceConfirmModal({ occurrence, loading, onCancel, onConfirm }: { occurrence: EventOccurrence; loading?: boolean; onCancel: () => void; onConfirm: (reason: string) => void }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  return (
    <Modal open onClose={onCancel} title={t('events.cancelOccurrenceConfirmTitle')} maxWidthClassName="max-w-md">
      <p className="text-sm text-slate-600">{t('events.cancelOccurrenceConfirm', { date: occurrence.occurrence_date })}</p>
      <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="cancel-occurrence-reason">{t('events.cancelReasonLabel')}</label>
      <textarea
        id="cancel-occurrence-reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={CANCEL_REASON_MAX_LENGTH}
        rows={3}
        placeholder={t('events.cancelReasonPlaceholder')}
        className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
      />
      <p className="mt-1 text-xs text-slate-500">{t('events.cancelReasonHint', { count: CANCEL_REASON_MAX_LENGTH - reason.length })}</p>
      <div className="mt-6 flex justify-end gap-2">
        <button onClick={onCancel} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium">{t('common.cancel')}</button>
        <button onClick={() => onConfirm(reason.trim())} disabled={loading} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{t('events.cancelOccurrenceConfirmButton')}</button>
      </div>
    </Modal>
  );
}

export function Pagination({ page, lastPage, onPage }: { page: number; lastPage: number; onPage: (page: number) => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-end gap-2">
      <button disabled={page <= 1} onClick={() => onPage(page - 1)} className="rounded-lg border border-slate-200 p-2 disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
      <span className="text-sm text-slate-600">{t('events.pageOf', { page, lastPage })}</span>
      <button disabled={page >= lastPage} onClick={() => onPage(page + 1)} className="rounded-lg border border-slate-200 p-2 disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
    </div>
  );
}
