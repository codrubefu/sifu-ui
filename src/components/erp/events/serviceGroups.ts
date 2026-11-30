import type { useTranslation } from 'react-i18next';
import type { ApiValidationError, EventItem, EventService, FutureOccurrenceUpdate } from '../../../services/eventService';
import { flattenApiErrors } from './helpers';

type Translate = ReturnType<typeof useTranslation>['t'];

// `service_groups` semantics: OR inside a group, AND between groups.
// Renders e.g. "(Taxa lunara sau Taxa anuala) si Taxa FRAM".
export function formatServiceGroups(groups: EventService[][] | null | undefined, t: Translate) {
  const nonEmpty = (groups ?? []).filter((group) => group.length > 0);
  const or = ` ${t('events.serviceGroupsOr')} `;
  return nonEmpty
    .map((group) => {
      const names = group.map((service) => service.name).join(or);
      return nonEmpty.length > 1 && group.length > 1 ? `(${names})` : names;
    })
    .join(` ${t('events.serviceGroupsAnd')} `);
}

export function serviceRequirementLabel(event: Pick<EventItem, 'requires_active_service' | 'service_groups'>, t: Translate) {
  if (!event.requires_active_service) return t('events.noRequiredService');
  const groups = formatServiceGroups(event.service_groups, t);
  return groups ? t('events.requiresService', { name: `: ${groups}` }) : t('events.requiresAnyActiveService');
}

// One line per unmet group, from the API's `missing_service_groups` indexes:
// "Lipseste: Taxa FRAM" / "Lipseste unul dintre: Taxa lunara / Taxa anuala".
export function describeMissingServiceGroups(groups: EventService[][] | null | undefined, missing: number[] | null | undefined, t: Translate) {
  return (missing ?? []).flatMap((index) => {
    const group = groups?.[index];
    if (!group?.length) return [];
    if (group.length === 1) return [t('events.missingServiceGroupSingle', { name: group[0].name })];
    return [t('events.missingServiceGroupAnyOf', { names: group.map((service) => service.name).join(' / ') })];
  });
}

// Error text for add/reactivate participant: API message (or 422 field errors) plus the
// unmet service groups when the 403 refusal comes from missing services, and the
// training-group refusal (alone or together with missing services).
export function participantErrorMessage(error: ApiValidationError, groups: EventService[][] | null | undefined, t: Translate) {
  const onlyTrainingGroup = error.reason === 'not_in_training_group';
  const base = onlyTrainingGroup ? '' : error.status === 422 ? flattenApiErrors(error.errors) || error.message || t('events.userNotEligible') : error.message;
  const outsideCount = error.not_in_training_group_user_ids?.length ?? (error.not_in_training_group ? 1 : 0);
  const groupLine = outsideCount ? t('events.notInTrainingGroupError', { count: outsideCount }) : '';
  return [base, ...describeMissingServiceGroups(groups, error.missing_service_groups, t), groupLine].filter(Boolean).join('\n');
}

// Bulk add with `apply_to_future_occurrences`: one line per unmet-group description with
// how many (occurrence, member) pairs were skipped for it.
export function futureSkipServiceLines(updates: FutureOccurrenceUpdate[], groups: EventService[][] | null | undefined, t: Translate) {
  const counts = new Map<string, number>();
  updates.flatMap((update) => update.skipped).forEach((skip) => {
    describeMissingServiceGroups(groups, skip.missing_service_groups, t).forEach((line) => counts.set(line, (counts.get(line) ?? 0) + 1));
  });
  const outsideGroup = updates.flatMap((update) => update.skipped).filter((skip) => skip.reason === 'not_in_training_group').length;
  if (outsideGroup) counts.set(t('events.notInTrainingGroupShort'), outsideGroup);
  return [...counts].map(([description, count]) => t('events.futureSkippedMissingService', { description, count }));
}
