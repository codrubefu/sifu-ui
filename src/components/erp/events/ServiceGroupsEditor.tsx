import { Plus, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { EventService } from '../../../services/eventService';
import { fieldError } from './helpers';

// Editor for `service_groups` (number[][]): OR inside a group card, AND between cards.
// A service can be used only once across all groups (the API rejects duplicates).
// Errors: `service_groups` (whole field), `service_groups.{i}` (group), `service_groups.{i}.{j}` (service).
export function ServiceGroupsEditor({ groups, services, serviceName, errors, onChange }: { groups: number[][]; services: EventService[]; serviceName: (serviceId: number) => string; errors?: Record<string, string[]>; onChange: (groups: number[][]) => void }) {
  const { t } = useTranslation();
  const usedIds = new Set(groups.flat());
  const availableServices = services.filter((service) => !usedIds.has(service.id));
  const fieldLevelError = fieldError(errors, 'service_groups');

  const updateGroup = (index: number, group: number[]) => onChange(groups.map((current, i) => (i === index ? group : current)));

  return (
    <div className="space-y-3">
      <div>
        <span className="block text-sm font-medium text-slate-700">{t('events.serviceGroupsLabel')}</span>
        <p className="mt-1 text-xs text-slate-500">{groups.length ? t('events.serviceGroupsHint') : t('events.serviceGroupsAnyActiveHint')}</p>
        {fieldLevelError ? <span className="mt-1 block text-xs font-medium text-red-600">{fieldLevelError}</span> : null}
      </div>
      {groups.map((group, index) => {
        const groupErrors = [fieldError(errors, `service_groups.${index}`), ...group.map((_, serviceIndex) => fieldError(errors, `service_groups.${index}.${serviceIndex}`))].filter(Boolean);
        return (
          <div key={index}>
            {index > 0 ? (
              <div className="my-2 flex items-center gap-3" aria-hidden="true">
                <span className="h-px flex-1 bg-slate-200" />
                <span className="rounded-full bg-slate-900 px-3 py-0.5 text-xs font-semibold text-white">{t('events.serviceGroupAnd')}</span>
                <span className="h-px flex-1 bg-slate-200" />
              </div>
            ) : null}
            <div className={`rounded-lg border bg-white p-4 ${groupErrors.length ? 'border-red-300' : 'border-slate-200'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium text-slate-800">{t('events.serviceGroupTitle', { index: index + 1 })} <span className="font-normal text-slate-500">· {t('events.serviceGroupAnyOf')}</span></p>
                <button type="button" onClick={() => onChange(groups.filter((_, i) => i !== index))} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"><Trash2 className="h-3.5 w-3.5" />{t('events.serviceGroupRemove')}</button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {group.length ? group.map((serviceId, serviceIndex) => (
                  <span key={serviceId} className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium ${fieldError(errors, `service_groups.${index}.${serviceIndex}`) ? 'bg-red-50 text-red-700' : 'bg-indigo-50 text-indigo-700'}`}>
                    {serviceName(serviceId)}
                    <button type="button" onClick={() => updateGroup(index, group.filter((id) => id !== serviceId))} aria-label={t('events.serviceGroupRemoveService', { name: serviceName(serviceId) })} className="rounded-full p-0.5 hover:bg-white/70"><X className="h-3 w-3" /></button>
                  </span>
                )) : <span className="text-xs text-slate-500">{t('events.serviceGroupEmpty')}</span>}
              </div>
              <select value="" onChange={(e) => { if (e.target.value) updateGroup(index, [...group, Number(e.target.value)]); }} disabled={!availableServices.length} aria-label={t('events.serviceGroupAddService')} className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 disabled:opacity-60">
                <option value="">{availableServices.length ? t('events.serviceGroupAddService') : t('events.serviceGroupNoServicesLeft')}</option>
                {availableServices.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
              </select>
              {groupErrors.map((message) => <span key={message} className="mt-1 block text-xs font-medium text-red-600">{message}</span>)}
            </div>
          </div>
        );
      })}
      <button type="button" onClick={() => onChange([...groups, []])} className="inline-flex items-center gap-1 rounded-lg border border-dashed border-indigo-300 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50"><Plus className="h-4 w-4" />{t('events.serviceGroupAdd')}</button>
    </div>
  );
}
