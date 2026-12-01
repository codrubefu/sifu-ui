import { relationLabels, mergeById, todayDate, serviceAssignmentsFromUser, serviceUserIdForAssignment, hasActiveService, addDays, serviceExpiresAt, serviceAssignmentStatus, assignmentValue, assignmentStatusLabel, serviceHistoryRows, userServiceLabels } from './memberServiceAssignments';
import { ChevronLeft, ChevronRight, Download, Edit3, Eye, EyeOff, FileText, MoreVertical, Plus, RefreshCw, Save, ScanLine, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ApiClientError } from '../../../api/apiClient';
import { TrainingGroupBadges } from '../events/ui';
import { Button, DataTable, EmptyTableRow, FilterBar, FilterField, FilterInput, FilterSelect, Input, SectionCard, StatusBadge, SuccessMessage, TableCell, TableHeadCell, TableRow, TableShell, Textarea } from '../../primitives';
import { erpApiService, type ApiActivity, type ApiCustomField, type ApiCustomFieldValue, type ApiCustomFieldValues, type ApiGrade, type ApiGroup, type ApiLocation, type ApiTrainingGroup, type ApiPaginated, type ApiPayment, type ApiService, type ApiUser, type ApiUserEvent, type ApiUserGrade, type ApiUserService, type ApiUserServiceAssignment } from '../../../services/ErpApiService';
import { PageShell } from '../shared/PageShell';
import { PaymentPopup, type PaymentPopupValues } from '../payments/PaymentPopup';
import { serviceLifecycleService } from '../../../services/serviceLifecycleService';
import { useAuth } from '../../../context/useAuth';
import { PrivacyPanel } from '../profile/PrivacyPanel';
import { UserDocumentsPanel } from './UserDocumentsPanel';
import { formatDeviceDate, formatDeviceDateTime } from '../../../utils/erp/formatters';

type UserFormTab = 'details' | 'code' | 'information' | 'groups' | 'locations' | 'services' | 'grades' | 'events' | 'documents' | 'privacy' | 'activity';

type UserForm = {
  user_code: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  parent_user_id: string;
  active: boolean;
  notification_consents: {
    sms: boolean;
    mail: boolean;
  };
  group_ids: string;
  training_group_ids: string;
  location_ids: string;
  services: ApiUserServiceAssignment[];
  custom_fields: Record<string, unknown>;
};

type ServicePaymentForm = {
  id: number | null;
  first_name: string;
  last_name: string;
  service_id: string;
  service_reference: string;
  service_name: string;
  service_description: string;
  amount: string;
  currency: string;
  payment_type_id: string;
  paid_at: string;
};

export type UserManagementViewProps = {
  resource: string;
  title?: string;
  addLabel?: string;
  countLabel?: string;
  singularLabel?: string;
  entityLabel?: string;
  newEntityLabel?: string;
  showGroupsInList?: boolean;
  useRelationTabs?: boolean;
  // When set, nothing is listed until at least one filter or a search term is applied (sort alone does not count).
  requireFilter?: boolean;
  // Sort sent to the API when the URL has no `sort` (e.g. '-created_at'); defaults to the API default (name).
  defaultSort?: string;
};

// List filters live in the URL query string (next to `?search=`), so they survive refresh.
// Param names/values mirror the API contract on GET /clients, /users, /administrators.
const LIST_FILTER_KEYS = ['active', 'has_active_service', 'service_id', 'service_expiring_days', 'grade_id', 'training_group_id', 'location_id', 'document_expired', 'sort'] as const;
type ListFilterKey = typeof LIST_FILTER_KEYS[number];
type ListQuery = Partial<Record<ListFilterKey | 'search', string>>;
// Administrators only get the filters that make sense for staff accounts.
const ADMIN_FILTER_KEYS: readonly ListFilterKey[] = ['active', 'location_id', 'sort'];
// Filters rendered under "More filters" (counted in the badge).
const MORE_FILTER_KEYS: readonly ListFilterKey[] = ['service_id', 'service_expiring_days', 'grade_id', 'location_id', 'document_expired', 'sort'];
const EXPIRING_DAY_OPTIONS = ['7', '14', '30'];

function hasListFilter(query: ListQuery) {
  return Object.entries(query).some(([key, value]) => key !== 'sort' && Boolean(value));
}

function listQueryFromParams(params: URLSearchParams, allowedKeys: readonly ListFilterKey[]) {
  const query = new URLSearchParams();
  const search = params.get('search')?.trim();
  if (search) query.set('search', search);
  allowedKeys.forEach((key) => {
    const value = params.get(key);
    if (value) query.set(key, value);
  });
  return query.toString();
}

function apiErrorMessage(err: unknown, fallback: string) {
  if (err instanceof ApiClientError && err.errors) {
    const details = Object.values(err.errors).flat().filter(Boolean);
    if (details.length) return details.join(' ');
  }
  return err instanceof Error ? err.message : fallback;
}

const emptyForm: UserForm = {
  user_code: '',
  first_name: '',
  last_name: '',
  email: '',
  phone: '',
  parent_user_id: '',
  active: true,
  notification_consents: { sms: false, mail: false },
  group_ids: '',
  training_group_ids: '',
  location_ids: '',
  services: [],
  custom_fields: {},
};

const emptyPaymentForm: ServicePaymentForm = {
  id: null,
  first_name: '',
  last_name: '',
  service_id: '',
  service_reference: '',
  service_name: '',
  service_description: '',
  amount: '',
  currency: '',
  payment_type_id: '',
  paid_at: '',
};

function toIdList(value: string) {
  return value
    .split(',')
    .map((part) => Number(part.trim()))
    .filter(Boolean);
}

function relationIds(items?: Array<{ id?: number }>) {
  return items?.map((item) => item.id).filter(Boolean).join(', ') ?? '';
}

function selectedIds(value: string) {
  return toIdList(value).map(String);
}

function idsFromSelect(options: HTMLCollectionOf<HTMLOptionElement>) {
  return Array.from(options)
    .filter((option) => option.selected)
    .map((option) => option.value)
    .join(', ');
}

function toggleId(value: string, id: number, checked: boolean) {
  const ids = new Set(toIdList(value));
  if (checked) {
    ids.add(id);
  } else {
    ids.delete(id);
  }
  return Array.from(ids).join(', ');
}

function toggleIds(value: string, idsToToggle: number[], checked: boolean) {
  const ids = new Set(toIdList(value));
  idsToToggle.forEach((id) => {
    if (checked) {
      ids.add(id);
    } else {
      ids.delete(id);
    }
  });
  return Array.from(ids).join(', ');
}

function userName(user: ApiUser) {
  return `${user.last_name ?? ''} ${user.first_name ?? ''}`.trim() || user.email || `#${user.id}`;
}

function formatDate(value?: string | null) {
  return formatDeviceDate(value);
}

function normalizeDateInput(value: string) {
  const trimmed = value.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(trimmed);
  const localMatch = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(trimmed);
  const match = isoMatch
    ? { year: Number(isoMatch[1]), month: Number(isoMatch[2]), day: Number(isoMatch[3]) }
    : localMatch
      ? { year: Number(localMatch[3]), month: Number(localMatch[2]), day: Number(localMatch[1]) }
      : null;

  if (!match) return '';

  const date = new Date(match.year, match.month - 1, match.day);
  if (
    date.getFullYear() !== match.year
    || date.getMonth() !== match.month - 1
    || date.getDate() !== match.day
  ) {
    return '';
  }

  return [
    String(match.year).padStart(4, '0'),
    String(match.month).padStart(2, '0'),
    String(match.day).padStart(2, '0'),
  ].join('-');
}

function DateWithTextInput({
  label,
  value,
  disabled,
  inline = false,
  onChange,
}: {
  label: string;
  value: string;
  disabled?: boolean;
  inline?: boolean;
  onChange: (value: string) => void;
}) {
  const normalizedValue = normalizeDateInput(value);

  return (
    <div className={inline ? 'grid grid-cols-1 gap-2 sm:grid-cols-2' : 'grid grid-cols-1 gap-2'}>
      <Input
        label={label}
        type="date"
        value={normalizedValue}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
      />
    </div>
  );
}

function currentDateTimeLocal() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 16);
}

function dateTimeLocalToApi(value: string) {
  if (!value) return '';
  return value.length === 16 ? `${value.replace('T', ' ')}:00` : value.replace('T', ' ');
}

function apiDateTimeToLocal(value?: string | null) {
  if (!value) return '';
  return value.replace(' ', 'T').slice(0, 16);
}

function amountFromService(service?: ApiService | ApiUserService | null) {
  if (service?.price === undefined || service.price === null) return '';
  return String(service.price);
}

function moneyToCents(value: unknown) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return null;
  return Math.round(amount * 100);
}

function centsToMoney(value: number) {
  return Number((value / 100).toFixed(2));
}

function payablePayment(payment: ApiPayment) {
  return !['failed', 'refunded', 'cancelled'].includes(payment.status ?? '');
}

function paymentFormFromSelection(form: UserForm, service?: ApiService | ApiUserService | null): ServicePaymentForm {
  if (!service) {
    return {
      ...emptyPaymentForm,
      first_name: form.first_name,
      last_name: form.last_name,
      paid_at: currentDateTimeLocal(),
    };
  }

  return {
    id: null,
    first_name: form.first_name,
    last_name: form.last_name,
    service_id: String(service.id),
    service_reference: String(service.id),
    service_name: service.name ?? '',
    service_description: service.description ?? '',
    amount: amountFromService(service),
    currency: service.currency ?? '',
    payment_type_id: '',
    paid_at: currentDateTimeLocal(),
  };
}

function paymentFormFromPayment(payment: ApiPayment, form: UserForm, service?: ApiService | ApiUserService | null): ServicePaymentForm {
  return {
    id: payment.id,
    first_name: payment.first_name ?? form.first_name,
    last_name: payment.last_name ?? form.last_name,
    service_id: String(payment.service_id ?? service?.id ?? ''),
    service_reference: String(payment.service_id ?? service?.id ?? ''),
    service_name: service?.name ?? payment.service?.name ?? '',
    service_description: service?.description ?? payment.service?.description ?? '',
    amount: String(payment.amount ?? ''),
    currency: service?.currency ?? payment.service?.currency ?? '',
    payment_type_id: String(payment.payment_type_id ?? ''),
    paid_at: apiDateTimeToLocal(payment.paid_at),
  };
}

function paymentPopupValuesFromServiceForm(form: ServicePaymentForm): PaymentPopupValues {
  return {
    first_name: form.first_name,
    last_name: form.last_name,
    amount: form.amount,
    currency: form.currency,
    payment_type_id: form.payment_type_id,
    paid_at: form.paid_at,
    reference_id: form.service_id,
    reference_label: 'Service ID',
    reference_name: form.service_name,
    reference_description: form.service_description,
  };
}

function paymentMethodLabel(payment: ApiPayment) {
  if (payment.payment_type_id === 1) return 'Cash';
  if (payment.payment_type_id === 2) return 'Card';
  if (payment.payment_type_id === 3) return 'Bank transfer';
  return payment.payment_type ?? '-';
}

function buildPayload(form: UserForm) {
  const payload: Record<string, unknown> = {
    user_code: form.user_code.trim() || null,
    first_name: form.first_name,
    last_name: form.last_name,
    email: form.email || null,
    phone: form.phone || null,
    parent_user_id: form.parent_user_id ? Number(form.parent_user_id) : null,
    notification_consents: form.notification_consents,
    active: form.active,
    group_ids: toIdList(form.group_ids),
    training_group_ids: toIdList(form.training_group_ids),
    location_ids: toIdList(form.location_ids),
    services: form.services.map((service) => ({
      id: service.id,
      start_date: service.start_date || todayDate(),
    })),
  };

  return payload;
}

function buildCreatePayload(form: UserForm, includeCustomFields: boolean) {
  return {
    ...buildPayload(form),
    ...(includeCustomFields ? { custom_fields: form.custom_fields } : {}),
  };
}

function customFieldValuesFromUser(user: ApiUser) {
  const source = user.custom_fields ?? user.custom_field_values;
  return customFieldValuesFromPayload(source);
}

function customFieldValuesFromPayload(source?: ApiCustomFieldValues | null) {
  if (!source) return {};
  if (!Array.isArray(source)) return source;

  return source.reduce<Record<string, unknown>>((values, item: ApiCustomFieldValue) => {
    const key = item.slug ?? item.custom_field?.slug ?? item.custom_field_id ?? item.field_id ?? item.custom_field?.id;
    if (key !== undefined) values[String(key)] = item.value ?? '';
    return values;
  }, {});
}

function paginationFrom<T>(payload: ApiPaginated<T>, fallbackPage: number, fallbackPerPage: number) {
  return {
    current_page: payload.meta?.current_page ?? payload.current_page ?? fallbackPage,
    last_page: payload.meta?.last_page ?? payload.last_page ?? 1,
    per_page: payload.meta?.per_page ?? payload.per_page ?? fallbackPerPage,
    total: payload.meta?.total ?? payload.total ?? payload.data.length,
  };
}

function formFromUser(user: ApiUser): UserForm {
  return {
    user_code: user.user_code ?? '',
    first_name: user.first_name ?? '',
    last_name: user.last_name ?? '',
    email: user.email ?? '',
    phone: user.phone ?? '',
    parent_user_id: user.parent_user_id ? String(user.parent_user_id) : '',
    active: Boolean(user.active),
    notification_consents: {
      sms: Boolean(user.notification_consents?.sms),
      mail: Boolean(user.notification_consents?.mail),
    },
    group_ids: relationIds(user.groups),
    training_group_ids: relationIds(user.training_groups),
    location_ids: relationIds(user.locations),
    services: serviceAssignmentsFromUser(user),
    custom_fields: customFieldValuesFromUser(user),
  };
}

async function loadUserCustomFieldValues(user: ApiUser) {
  try {
    return customFieldValuesFromPayload(await erpApiService.getEntityCustomFieldValues('users', user.id));
  } catch {
    return customFieldValuesFromUser(user);
  }
}

function sortedCustomFields(fields: ApiCustomField[]) {
  return [...fields].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name));
}

function customFieldValueKey(field: ApiCustomField) {
  return field.slug || String(field.id);
}

function arrayValue(value: unknown) {
  return Array.isArray(value) ? value.map(String) : value ? String(value).split(',').map((item) => item.trim()).filter(Boolean) : [];
}

function groupLocationsByBranch(locations: ApiLocation[]) {
  const groups = new Map<string, { id: string; name: string; locations: ApiLocation[] }>();

  locations.forEach((location) => {
    const groupId = location.location_group?.id ?? location.location_group_id ?? 'none';
    const id = String(groupId);
    const name = location.location_group?.name ?? 'Fara filiala';
    const current = groups.get(id) ?? { id, name, locations: [] };
    current.locations.push(location);
    groups.set(id, current);
  });

  return Array.from(groups.values())
    .map((group) => ({
      ...group,
      locations: [...group.locations].sort((left, right) => left.name.localeCompare(right.name)),
    }))
    .sort((left, right) => (left.id === 'none' ? 1 : right.id === 'none' ? -1 : left.name.localeCompare(right.name)));
}

export function UserManagementView({
  resource,
  title,
  addLabel,
  countLabel,
  singularLabel,
  entityLabel,
  showGroupsInList = false,
  useRelationTabs = false,
  requireFilter = false,
  defaultSort,
}: UserManagementViewProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { id: routeParamUserId } = useParams();
  const routePathUserId = location.pathname.match(/^\/erp\/members\/(\d+)$/)?.[1];
  const routeUserId = routeParamUserId ?? routePathUserId;
  const { hasAnyRight, isModuleEnabled, user: authUser } = useAuth();
  const [users, setUsers] = useState<ApiUser[]>([]);
  // Users in this list before search/filters (API meta.scope_total); null until known.
  const [scopeTotal, setScopeTotal] = useState<number | null>(null);
  const [groups, setGroups] = useState<ApiGroup[]>([]);
  const [trainingGroups, setTrainingGroups] = useState<ApiTrainingGroup[]>([]);
  const [locations, setLocations] = useState<ApiLocation[]>([]);
  const [services, setServices] = useState<ApiService[]>([]);
  const [grades, setGrades] = useState<ApiGrade[]>([]);
  const [gradeHistory, setGradeHistory] = useState<ApiUserGrade[]>([]);
  const [gradeForm, setGradeForm] = useState({ grade_id: '', obtained_at: todayDate(), description: '' });
  const [editingGrade, setEditingGrade] = useState<ApiUserGrade | null>(null);
  const [gradeSaving, setGradeSaving] = useState(false);
  const [gradeError, setGradeError] = useState('');
  const [userEvents, setUserEvents] = useState<ApiUserEvent[]>([]);
  const [userEventsPage, setUserEventsPage] = useState(1);
  const [userEventsLastPage, setUserEventsLastPage] = useState(1);
  const [userEventsLoading, setUserEventsLoading] = useState(false);
  const [userEventsError, setUserEventsError] = useState('');
  const [customFields, setCustomFields] = useState<ApiCustomField[]>([]);
  const [searchParams, setSearchParams] = useSearchParams();
  const filterKeys = resource === 'administrators' ? ADMIN_FILTER_KEYS : LIST_FILTER_KEYS;
  // Serialized list query (search + filters) derived from the URL; the single source of truth.
  const listQuery = useMemo(() => listQueryFromParams(searchParams, filterKeys), [searchParams, filterKeys]);
  const listFilters = useMemo<ListQuery>(() => Object.fromEntries(new URLSearchParams(listQuery)), [listQuery]);
  const routeSearch = listFilters.search ?? '';
  const [searchTerm, setSearchTerm] = useState(routeSearch);
  const [syncedRouteSearch, setSyncedRouteSearch] = useState(routeSearch);
  if (syncedRouteSearch !== routeSearch) {
    // `?search=` changed from outside (e.g. global header search): refresh the draft input.
    setSyncedRouteSearch(routeSearch);
    setSearchTerm(routeSearch);
  }
  const lookupsRequestedRef = useRef(false);
  const [perPage, setPerPage] = useState(15);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ current_page: 1, last_page: 1, per_page: 15, total: 0 });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [editing, setEditing] = useState<ApiUser | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<UserForm>(emptyForm);
  // Verified by the API when the authenticated user changes their own e-mail through
  // /users/{self} or /administrators/{self} (otherwise 422 on `current_password`).
  const [currentPassword, setCurrentPassword] = useState('');
  const [activeFormTab, setActiveFormTab] = useState<UserFormTab>('details');
  const [serviceToAdd, setServiceToAdd] = useState('');
  const [serviceStartDate, setServiceStartDate] = useState(todayDate());
  const [serviceSaving, setServiceSaving] = useState(false);
  const [openServiceActionsId, setOpenServiceActionsId] = useState<number | null>(null);
  const [paymentServiceId, setPaymentServiceId] = useState<number | null>(null);
  const [paymentForm, setPaymentForm] = useState<ServicePaymentForm>(emptyPaymentForm);
  const [servicePayments, setServicePayments] = useState<ApiPayment[]>([]);
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [paymentSuccess, setPaymentSuccess] = useState('');
  const [receiptLoadingId, setReceiptLoadingId] = useState<number | null>(null);
  const [lifecycleSavingId, setLifecycleSavingId] = useState<number | null>(null);
  const [paymentNoteLoadingId, setPaymentNoteLoadingId] = useState<number | null>(null);
  const [invoiceLoadingId, setInvoiceLoadingId] = useState<number | null>(null);
  const [invoiceDownloadKey, setInvoiceDownloadKey] = useState<string | null>(null);
  const [suspendAssignmentId, setSuspendAssignmentId] = useState<number | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [suspendResumeAt, setSuspendResumeAt] = useState('');
  const [scanningCode, setScanningCode] = useState(false);
  const [scanBuffer, setScanBuffer] = useState('');
  const scanBufferRef = useRef('');
  const [userCodeVisible, setUserCodeVisible] = useState(false);
  const [activities, setActivities] = useState<ApiActivity[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState('');
  const [activityFilters, setActivityFilters] = useState({ type: '', from: '', to: '' });
  const [selectedParent, setSelectedParent] = useState<ApiUser | null>(null);
  const [parentSearchTerm, setParentSearchTerm] = useState('');
  const [parentSearchResults, setParentSearchResults] = useState<ApiUser[]>([]);
  const [parentSearchLoading, setParentSearchLoading] = useState(false);
  const [parentSearchError, setParentSearchError] = useState('');

  const resolvedTitle = title ?? t('members.title');
  const resolvedAddLabel = addLabel ?? t('members.add');
  const resolvedCountLabel = countLabel ?? t('members.countLabel');
  const resolvedSingularLabel = singularLabel ?? t('members.singularLabel');
  const resolvedEntityLabel = entityLabel ?? t('members.entityLabel');
  const editEntityLabel = editing ? `${resolvedEntityLabel}: ${userName(editing)}` : resolvedEntityLabel;

  const selectedGroupIds = useMemo(() => selectedIds(form.group_ids), [form.group_ids]);
  const selectedLocationIds = useMemo(() => selectedIds(form.location_ids), [form.location_ids]);
  const locationsByBranch = useMemo(() => groupLocationsByBranch(locations), [locations]);
  const selectedServiceIds = useMemo(() => form.services.map((service) => String(service.id)), [form.services]);
  const selectedPaymentService = useMemo(() => {
    const serviceId = Number(paymentServiceId);
    if (!serviceId) return null;
    return services.find((service) => service.id === serviceId)
      ?? mergeById(editing?.services, editing?.active_services).find((service) => service.id === serviceId)
      ?? null;
  }, [editing, paymentServiceId, services]);
  const selectedPaymentMaxAmount = useMemo(() => {
    const servicePriceCents = moneyToCents(selectedPaymentService?.price);
    if (servicePriceCents === null) return null;

    const serviceId = Number(paymentForm.service_id || paymentServiceId);
    if (!serviceId) return centsToMoney(servicePriceCents);

    const assignment = form.services.find((item) => item.id === serviceId);
    const modelId = serviceUserIdForAssignment(assignment, editing, selectedPaymentService);
    const alreadyPaidCents = servicePayments
      .filter((payment) => payablePayment(payment))
      .filter((payment) => payment.id !== paymentForm.id)
      .filter((payment) => (
        modelId
          ? payment.model_id === modelId
          : payment.service_id === serviceId
      ))
      .reduce((total, payment) => total + (moneyToCents(payment.amount) ?? 0), 0);

    return centsToMoney(Math.max(servicePriceCents - alreadyPaidCents, 0));
  }, [editing, form.services, paymentForm.id, paymentForm.service_id, paymentServiceId, selectedPaymentService, servicePayments]);

  const userCustomFields = useMemo(() => sortedCustomFields(customFields), [customFields]);
  const canUseGdpr = hasAnyRight(['gdpr.export', 'gdpr.process']);
  const canExportGdpr = hasAnyRight(['gdpr.export', 'gdpr.process']);
  const canProcessGdpr = hasAnyRight(['gdpr.process']);
  // A module disabled for the organization wins over every right (users.manage included).
  const documentsEnabled = isModuleEnabled('user-documents');
  const canViewDocuments = documentsEnabled && hasAnyRight(['user-documents.view', 'user-documents.upload', 'user-documents.delete', 'users.manage']);
  const canUploadDocuments = documentsEnabled && hasAnyRight(['user-documents.upload', 'users.manage']);
  const canDeleteDocuments = documentsEnabled && hasAnyRight(['user-documents.delete', 'users.manage']);
  const canViewGrades = hasAnyRight(['grades.view', 'grades.manage']);
  const canManageGrades = hasAnyRight(['grades.manage']);
  const canViewUserEvents = hasAnyRight(['users.view']);
  const formTabs = useMemo<Array<[UserFormTab, string]>>(() => {
    const tabs: Array<[UserFormTab, string]> = [
      ['details', 'Date utilizator'],
      ['code', t('users.userCode')],
      ['information', t('users.information')],
    ];

    if (useRelationTabs) {
      tabs.push(['groups', t('users.groups')], ['locations', t('articles.locations')]);
    }

    tabs.push(['services', t('users.services')]);
    if (editing && canViewGrades) tabs.push(['grades', t('users.grades')]);
    if (editing && canViewUserEvents) tabs.push(['events', t('users.events')]);
    if (editing && canViewDocuments) tabs.push(['documents', 'Documente']);
    if (editing && canUseGdpr) tabs.push(['privacy', 'GDPR']);
    if (editing) tabs.push(['activity', 'Activity']);
    return tabs;
  }, [canUseGdpr, canViewDocuments, canViewGrades, canViewUserEvents, editing, t, useRelationTabs]);

  useEffect(() => {
    if (!scanningCode || activeFormTab !== 'code') return undefined;

    const handleScanKey = (event: KeyboardEvent) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        const code = scanBufferRef.current.trim();
        if (code) {
          setForm((prev) => ({ ...prev, user_code: code }));
        }
        scanBufferRef.current = '';
        setScanBuffer('');
        setScanningCode(false);
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        scanBufferRef.current = '';
        setScanBuffer('');
        setScanningCode(false);
        return;
      }

      if (event.key === 'Backspace') {
        event.preventDefault();
        scanBufferRef.current = scanBufferRef.current.slice(0, -1);
        setScanBuffer(scanBufferRef.current);
        return;
      }

      if (event.key.length === 1) {
        event.preventDefault();
        scanBufferRef.current = `${scanBufferRef.current}${event.key}`.slice(0, 32);
        setScanBuffer(scanBufferRef.current);
      }
    };

    window.addEventListener('keydown', handleScanKey);
    return () => window.removeEventListener('keydown', handleScanKey);
  }, [activeFormTab, scanningCode]);

  useEffect(() => {
    if (activeFormTab === 'code') return;
    scanBufferRef.current = '';
    setScanBuffer('');
    setScanningCode(false);
  }, [activeFormTab]);

  const loadLookups = useCallback(async () => {
    try {
      const [groupData, locationData, serviceData] = await Promise.all([
        erpApiService.listCached<ApiGroup>('groups', { per_page: 100 }),
        erpApiService.listCached<ApiLocation>('locations', { per_page: 100 }),
        erpApiService.listCached<ApiService>('services', { per_page: 100, is_active: '1' }),
      ]);
      setGroups(groupData);
      setLocations(locationData);
      setServices(serviceData);
    } catch {
      setGroups([]);
      setLocations([]);
      setServices([]);
    }

    try {
      // Needs events.view/events.manage; without it the training groups section stays empty.
      setTrainingGroups(await erpApiService.listCached<ApiTrainingGroup>('training-groups', { per_page: 100 }));
    } catch {
      setTrainingGroups([]);
    }

    try {
      setCustomFields(await erpApiService.listCached<ApiCustomField>('custom-fields', { entity_type: 'users' }));
    } catch {
      setCustomFields([]);
    }
  }, []);

  const loadGrades = useCallback(async () => {
    if (!canViewGrades) return;
    try {
      const payload = await erpApiService.listGrades({ per_page: 100, is_active: '1' });
      setGrades(payload.data ?? []);
    } catch {
      setGrades([]);
    }
  }, [canViewGrades]);

  const loadGradeHistory = useCallback(async (userId: number) => {
    if (!canViewGrades) return;
    setGradeError('');
    try {
      const payload = await erpApiService.listUserGrades(userId, { per_page: 100 });
      setGradeHistory(payload.data ?? []);
    } catch (err) {
      setGradeError(err instanceof Error ? err.message : t('users.gradesLoadError'));
      setGradeHistory([]);
    }
  }, [canViewGrades, t]);

  const loadUserEvents = useCallback(async (userId: number, pageNumber = 1) => {
    if (!canViewUserEvents) return;
    setUserEventsLoading(true);
    setUserEventsError('');
    try {
      const payload = await erpApiService.listUserEvents(userId, { page: pageNumber, per_page: 15 });
      setUserEvents(payload.data ?? []);
      setUserEventsPage(payload.meta?.current_page ?? payload.current_page ?? pageNumber);
      setUserEventsLastPage(payload.meta?.last_page ?? payload.last_page ?? 1);
    } catch (err) {
      setUserEventsError(err instanceof Error ? err.message : t('users.eventsLoadError'));
      setUserEvents([]);
    } finally {
      setUserEventsLoading(false);
    }
  }, [canViewUserEvents, t]);

  const fetchUsers = useCallback(async (query: ListQuery, limit: number, nextPage: number) => {
    if (requireFilter && !hasListFilter(query)) {
      setUsers([]);
      setPagination({ current_page: 1, last_page: 1, per_page: limit, total: 0 });
      setPage(1);
      setError('');
      setLoading(false);
      // Only the total is needed here ("0 of N"); the list itself stays empty until a filter is applied.
      erpApiService.listPaginated<ApiUser>(resource, { per_page: 1 })
        .then((payload) => setScopeTotal(payload.meta?.scope_total ?? null))
        .catch(() => setScopeTotal(null));
      return;
    }
    setLoading(true);
    setError('');
    try {
      const payload = await erpApiService.listPaginated<ApiUser>(resource, {
        sort: defaultSort,
        ...query,
        page: nextPage,
        per_page: limit,
      });
      setUsers(payload.data);
      setScopeTotal(payload.meta?.scope_total ?? null);
      setPagination(paginationFrom(payload, nextPage, limit));
      setPage(paginationFrom(payload, nextPage, limit).current_page);
    } catch (err) {
      // Invalid filter values come back as 422 with field errors; show them as-is.
      setError(apiErrorMessage(err, t('users.loadError', { label: resolvedCountLabel })));
    } finally {
      setLoading(false);
    }
  }, [requireFilter, resolvedCountLabel, resource, t, defaultSort]);

  const filterRequiredNotice = requireFilter && !hasListFilter(listFilters);

  const loadUsers = useCallback((nextPage = page) => fetchUsers(listFilters, perPage, nextPage), [fetchUsers, listFilters, perPage, page]);

  useEffect(() => {
    const term = parentSearchTerm.trim();
    if (!term) {
      setParentSearchResults([]);
      setParentSearchError('');
      setParentSearchLoading(false);
      return;
    }
    let cancelled = false;
    setParentSearchLoading(true);
    setParentSearchError('');
    const timer = setTimeout(() => {
      erpApiService.listPaginated<ApiUser>(resource, { search: term, per_page: 50 })
        .then((payload) => {
          if (cancelled) return;
          setParentSearchResults(payload.data.filter((candidate) => candidate.id !== editing?.id));
        })
        .catch((err) => {
          if (cancelled) return;
          setParentSearchError(err instanceof Error ? err.message : t('users.loadError', { label: resolvedCountLabel }));
          setParentSearchResults([]);
        })
        .finally(() => {
          if (!cancelled) setParentSearchLoading(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [parentSearchTerm, resource, editing?.id, resolvedCountLabel, t]);

  const selectParentUser = (candidate: ApiUser) => {
    setForm((prev) => ({ ...prev, parent_user_id: String(candidate.id) }));
    setSelectedParent(candidate);
    setParentSearchTerm('');
    setParentSearchResults([]);
  };

  const clearParentUser = () => {
    setForm((prev) => ({ ...prev, parent_user_id: '' }));
    setSelectedParent(null);
  };

  const loadActivity = useCallback(async (userId = editing?.id) => {
    if (!userId) {
      setActivities([]);
      return;
    }

    setActivityLoading(true);
    setActivityError('');
    try {
      const payload = await erpApiService.userActivity(userId, {
        type: activityFilters.type,
        from: activityFilters.from,
        to: activityFilters.to,
        per_page: 50,
      });
      setActivities(payload.data);
    } catch (err) {
      setActivityError(err instanceof Error ? err.message : 'Nu am putut incarca activitatea.');
      setActivities([]);
    } finally {
      setActivityLoading(false);
    }
  }, [activityFilters.from, activityFilters.to, activityFilters.type, editing?.id]);

  const loadServicePayments = useCallback(async (user: ApiUser | null, assignments: ApiUserServiceAssignment[]) => {
    if (!user || !assignments.length) {
      setServicePayments([]);
      return;
    }

    try {
      const paymentGroups = await Promise.all(assignments.map((assignment) => erpApiService.list<ApiPayment>('payments', {
        model_type: 'service_user',
        model_id: assignment.service_user_id ?? undefined,
        service_id: assignment.id,
        per_page: 100,
      })));
      const merged = mergeById(...paymentGroups).filter((payment) => (
        payment.user_id === undefined
        || payment.user_id === null
        || payment.user_id === user.id
      ));
      setServicePayments(merged);
    } catch {
      setServicePayments([]);
    }
  }, []);

  const reloadEditingUserServices = useCallback(async () => {
    if (!editing) return;
    const savedUser = await erpApiService.get<ApiUser>('users', editing.id);
    const customFieldValues = await loadUserCustomFieldValues(savedUser);
    const savedForm = { ...formFromUser(savedUser), custom_fields: customFieldValues };
    setEditing(savedUser);
    setForm(savedForm);
    await loadServicePayments(savedUser, savedForm.services);
    await loadUsers();
  }, [editing, loadServicePayments, loadUsers]);

  useEffect(() => {
    if (!lookupsRequestedRef.current) {
      lookupsRequestedRef.current = true;
      void loadLookups();
      void loadGrades();
    }
    // Any change of the URL filters or page size reloads the list from page 1.
    void fetchUsers(Object.fromEntries(new URLSearchParams(listQuery)), perPage, 1);
  }, [fetchUsers, listQuery, perPage, loadGrades, loadLookups]);

  useEffect(() => {
    if (!paymentServiceId || paymentForm.id) return;
    setPaymentError('');
    setPaymentSuccess('');
    setPaymentForm(paymentFormFromSelection({
      ...emptyForm,
      first_name: form.first_name,
      last_name: form.last_name,
    }, selectedPaymentService));
  }, [form.first_name, form.last_name, paymentForm.id, paymentServiceId, selectedPaymentService]);

  useEffect(() => {
    if (activeFormTab !== 'activity' || !editing) return;
    void loadActivity(editing.id);
  }, [activeFormTab, editing, loadActivity]);

  useEffect(() => {
    if (activeFormTab !== 'grades' || !editing) return;
    void loadGradeHistory(editing.id);
  }, [activeFormTab, editing, loadGradeHistory]);

  useEffect(() => {
    if (activeFormTab !== 'events' || !editing) return;
    void loadUserEvents(editing.id, userEventsPage);
  }, [activeFormTab, editing, loadUserEvents, userEventsPage]);

  const updateListParams = (changes: ListQuery) => {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      Object.entries(changes).forEach(([key, value]) => {
        if (value) next.set(key, value);
        else next.delete(key);
      });
      return next;
    }, { replace: true });
    setPage(1);
  };

  const submitSearch = () => {
    const term = searchTerm.trim();
    // Same term: the URL does not change, so reload explicitly.
    if (term === routeSearch) void fetchUsers(listFilters, perPage, 1);
    else updateListParams({ search: term });
  };

  const resetFilters = () => {
    setSearchTerm('');
    setPerPage(15);
    updateListParams(Object.fromEntries(['search', ...LIST_FILTER_KEYS].map((key) => [key, ''])));
  };

  const filterValue = (key: ListFilterKey) => listFilters[key] ?? '';
  const visibleMoreKeys = MORE_FILTER_KEYS.filter((key) => filterKeys.includes(key) && (key !== 'grade_id' || canViewGrades));
  const moreActiveCount = visibleMoreKeys.filter((key) => filterValue(key)).length;
  const hasActiveListFilters = Boolean(routeSearch || searchTerm) || perPage !== 15 || filterKeys.some((key) => filterValue(key));
  const listPath = () => ({ pathname: '/erp/members', search: location.search });

  const startCreate = () => {
    if (resource === 'clients') navigate(listPath());
    setEditing(null);
    setForm(emptyForm);
    setCurrentPassword('');
    setSuccess('');
    setActiveFormTab('details');
    setServiceToAdd('');
    setServiceStartDate(todayDate());
    setOpenServiceActionsId(null);
    setPaymentServiceId(null);
    setPaymentForm(emptyPaymentForm);
    setServicePayments([]);
    setActivities([]);
    setGradeHistory([]);
    setGradeError('');
    setEditingGrade(null);
    setGradeForm({ grade_id: '', obtained_at: todayDate(), description: '' });
    setUserEvents([]);
    setUserEventsPage(1);
    setUserEventsLastPage(1);
    setUserEventsError('');
    setActivityError('');
    setActivityFilters({ type: '', from: '', to: '' });
    setPaymentError('');
    setPaymentSuccess('');
    setSuspendAssignmentId(null);
    setSuspendReason('');
    setSuspendResumeAt('');
    setInvoiceLoadingId(null);
    setInvoiceDownloadKey(null);
    setSelectedParent(null);
    setParentSearchTerm('');
    setParentSearchResults([]);
    setFormOpen(true);
  };

  const startEdit = useCallback(async (user: ApiUser, updateUrl = true) => {
    if (updateUrl && resource === 'clients') {
      navigate({ pathname: `/erp/members/${user.id}`, search: location.search });
    }
    let selectedUser = user;
    try {
      selectedUser = await erpApiService.get<ApiUser>('users', user.id);
    } catch {
      selectedUser = user;
    }
    const customFieldValues = await loadUserCustomFieldValues(selectedUser);
    setEditing(selectedUser);
    setForm({ ...formFromUser(selectedUser), custom_fields: customFieldValues });
    setCurrentPassword('');
    setParentSearchTerm('');
    setParentSearchResults([]);
    setSelectedParent(null);
    if (selectedUser.parent_user_id) {
      erpApiService.get<ApiUser>(resource, selectedUser.parent_user_id)
        .then((parentUser) => setSelectedParent(parentUser))
        .catch(() => setSelectedParent(null));
    }
    setSuccess('');
    setActiveFormTab('details');
    setServiceToAdd('');
    setServiceStartDate(todayDate());
    setPaymentServiceId(null);
    setPaymentForm(emptyPaymentForm);
    setServicePayments([]);
    setActivities([]);
    setGradeHistory([]);
    setGradeError('');
    setEditingGrade(null);
    setGradeForm({ grade_id: '', obtained_at: todayDate(), description: '' });
    setUserEvents([]);
    setUserEventsPage(1);
    setUserEventsLastPage(1);
    setUserEventsError('');
    setActivityError('');
    setActivityFilters({ type: '', from: '', to: '' });
    setPaymentError('');
    setPaymentSuccess('');
    setSuspendAssignmentId(null);
    setSuspendReason('');
    setSuspendResumeAt('');
    setInvoiceLoadingId(null);
    setInvoiceDownloadKey(null);
    setFormOpen(true);
    void loadServicePayments(selectedUser, serviceAssignmentsFromUser(selectedUser));
  }, [loadServicePayments, location.search, navigate, resource]);

  const closeForm = () => {
    if (resource === 'clients') navigate(listPath());
    setFormOpen(false);
    setEditing(null);
    setForm(emptyForm);
    setCurrentPassword('');
    setSuccess('');
    setActiveFormTab('details');
    setServiceToAdd('');
    setServiceStartDate(todayDate());
    setPaymentServiceId(null);
    setPaymentForm(emptyPaymentForm);
    setServicePayments([]);
    setActivities([]);
    setGradeHistory([]);
    setGradeError('');
    setEditingGrade(null);
    setUserEvents([]);
    setUserEventsPage(1);
    setUserEventsLastPage(1);
    setUserEventsError('');
    setActivityError('');
    setPaymentError('');
    setPaymentSuccess('');
    setSuspendAssignmentId(null);
    setSuspendReason('');
    setSuspendResumeAt('');
    setInvoiceLoadingId(null);
    setInvoiceDownloadKey(null);
    setSelectedParent(null);
    setParentSearchTerm('');
    setParentSearchResults([]);
  };

  useEffect(() => {
    if (resource !== 'clients' || !routeUserId) return;
    const userId = Number(routeUserId);
    if (!Number.isFinite(userId) || userId <= 0) {
      navigate({ pathname: '/erp/members', search: location.search }, { replace: true });
      return;
    }
    if (editing?.id === userId && formOpen) return;

    let disposed = false;
    const openUserFromRoute = async () => {
      try {
        const selectedUser = await erpApiService.get<ApiUser>('users', userId);
        if (disposed) return;
        await startEdit(selectedUser, false);
      } catch (err) {
        if (!disposed) {
          setError(err instanceof Error ? err.message : t('users.loadError', { label: resolvedSingularLabel }));
          navigate({ pathname: '/erp/members', search: location.search }, { replace: true });
        }
      }
    };

    void openUserFromRoute();
    return () => {
      disposed = true;
    };
  }, [editing?.id, formOpen, location.search, navigate, resolvedSingularLabel, resource, routeUserId, startEdit, t]);

  const persistServiceAssignments = async (nextServices: ApiUserServiceAssignment[]) => {
    if (!editing) return;
    setServiceSaving(true);
    setError('');
    setSuccess('');
    try {
      await erpApiService.syncUserServices<ApiUser>(editing.id, nextServices);
      const savedUser = await erpApiService.get<ApiUser>('users', editing.id);
      const customFieldValues = await loadUserCustomFieldValues(savedUser);
      const savedForm = { ...formFromUser(savedUser), custom_fields: customFieldValues };
      setEditing(savedUser);
      setForm(savedForm);
      await loadServicePayments(savedUser, savedForm.services);
      setSuccess(t('common.saved'));
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('users.saveError', { label: resolvedSingularLabel }));
    } finally {
      setServiceSaving(false);
    }
  };

  const updateServiceStartDate = (serviceId: number, startDate: string) => {
    const nextServices = form.services.map((service) => (
      service.id === serviceId ? { ...service, start_date: startDate } : service
    ));
    setForm((prev) => ({ ...prev, services: nextServices }));
    void persistServiceAssignments(nextServices);
  };

  const addServiceAssignment = () => {
    const serviceId = Number(serviceToAdd);
    if (!serviceId) return;
    if (form.services.some((service) => service.id === serviceId)) return;
    const nextServices = [...form.services, { id: serviceId, start_date: serviceStartDate || todayDate() }];
    setForm((prev) => ({ ...prev, services: nextServices }));
    setServiceToAdd('');
    setServiceStartDate(todayDate());
    void persistServiceAssignments(nextServices);
  };

  const selectServiceForPayment = (serviceId: number) => {
    if (!form.services.some((service) => service.id === serviceId)) return;
    const service = services.find((item) => item.id === serviceId)
      ?? mergeById(editing?.services, editing?.active_services).find((item) => item.id === serviceId)
      ?? null;
    setPaymentServiceId(serviceId);
    setPaymentForm(paymentFormFromSelection(form, service));
    setPaymentError('');
    setPaymentSuccess('');
  };

  const editPayment = (payment: ApiPayment, service?: ApiService | ApiUserService | null) => {
    const serviceId = Number(payment.service_id ?? service?.id);
    if (!serviceId) return;
    setPaymentServiceId(serviceId);
    setPaymentForm(paymentFormFromPayment(payment, form, service));
    setPaymentError('');
    setPaymentSuccess('');
  };

  const updatePaymentForm = (field: keyof ServicePaymentForm, value: string) => {
    setPaymentForm((prev) => ({ ...prev, [field]: value }));
  };

  const updatePaymentPopupForm = <K extends keyof PaymentPopupValues>(field: K, value: PaymentPopupValues[K]) => {
    const mappedFields: Partial<Record<keyof PaymentPopupValues, keyof ServicePaymentForm>> = {
      first_name: 'first_name',
      last_name: 'last_name',
      amount: 'amount',
      currency: 'currency',
      payment_type_id: 'payment_type_id',
      paid_at: 'paid_at',
      reference_id: 'service_id',
      reference_name: 'service_name',
      reference_description: 'service_description',
    };
    const targetField = mappedFields[field];
    if (!targetField) return;
    updatePaymentForm(targetField, String(value ?? ''));
    if (field === 'reference_id') updatePaymentForm('service_reference', String(value ?? ''));
  };

  const savePayment = async () => {
    const serviceId = Number(paymentForm.service_id || paymentServiceId);
    const paymentTypeId = Number(paymentForm.payment_type_id);
    const amount = Number(paymentForm.amount);
    const assignment = form.services.find((item) => item.id === serviceId);
    const modelId = serviceUserIdForAssignment(assignment, editing, selectedPaymentService);

    setPaymentError('');
    setPaymentSuccess('');

    if (!serviceId) {
      setPaymentError('Select a service before creating a payment.');
      return;
    }
    if (!modelId) {
      setPaymentError('Salveaza mai intai subscriptia userului, apoi adauga plata.');
      return;
    }
    if (![1, 2, 3].includes(paymentTypeId)) {
      setPaymentError('Select a valid payment type.');
      return;
    }
    if (!Number.isFinite(amount) || amount < 0) {
      setPaymentError('Payment amount cannot be negative.');
      return;
    }
    const amountCents = moneyToCents(amount);
    const maxAmountCents = moneyToCents(selectedPaymentMaxAmount);
    if (amountCents !== null && maxAmountCents !== null && amountCents > maxAmountCents) {
      const maxAmountLabel = selectedPaymentMaxAmount === null ? '0.00' : selectedPaymentMaxAmount.toFixed(2);
      setPaymentError(`Suma platita nu poate depasi suma ramasa pentru serviciu (${maxAmountLabel} ${paymentForm.currency || selectedPaymentService?.currency || ''}).`);
      return;
    }
    if (!paymentForm.first_name.trim() || !paymentForm.last_name.trim() || !paymentForm.paid_at) {
      setPaymentError('First name, last name, and payment date/time are required.');
      return;
    }

    setPaymentSaving(true);
    try {
      const payload = {
        ...(editing ? { user_id: editing.id } : {}),
        model_type: 'service_user',
        model_id: modelId,
        service_id: serviceId,
        first_name: paymentForm.first_name.trim(),
        last_name: paymentForm.last_name.trim(),
        amount,
        payment_type_id: paymentTypeId,
        paid_at: dateTimeLocalToApi(paymentForm.paid_at),
      };
      let savedPayment: ApiPayment;
      if (paymentForm.id) {
        savedPayment = await erpApiService.update<ApiPayment>('payments', paymentForm.id, payload);
      } else {
        savedPayment = await erpApiService.create<ApiPayment>('payments', payload);
      }
      const currentStatus = serviceAssignmentStatus(selectedPaymentService, assignment);
      if (!paymentForm.id && savedPayment.id && modelId && ['pending', 'reserved', 'expired'].includes(currentStatus ?? '')) {
        try {
          await serviceLifecycleService.activate(modelId, savedPayment.id);
        } catch (activationError) {
          console.warn('Payment saved, but service assignment activation was skipped.', activationError);
        }
      }
      if (editing) {
        await reloadEditingUserServices();
      } else {
        setServicePayments((prev) => {
          const withoutSaved = prev.filter((payment) => payment.id !== savedPayment.id);
          return [...withoutSaved, savedPayment];
        });
      }
      setPaymentServiceId(null);
      setPaymentForm(emptyPaymentForm);
      setPaymentSuccess('');
      setSuccess(paymentForm.id ? 'Payment updated.' : 'Payment saved.');
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : 'Could not save payment.');
    } finally {
      setPaymentSaving(false);
    }
  };

  const removeServiceAssignment = (serviceId: number) => {
    const nextServices = form.services.filter((service) => service.id !== serviceId);
    setForm((prev) => ({ ...prev, services: nextServices }));
    if (paymentServiceId === serviceId) {
      setPaymentServiceId(null);
      setPaymentForm(emptyPaymentForm);
      setPaymentError('');
      setPaymentSuccess('');
    }
    void persistServiceAssignments(nextServices);
  };

  const runLifecycleAction = async (assignmentId: number, action: 'activate' | 'resume' | 'consume') => {
    setLifecycleSavingId(assignmentId);
    setError('');
    setSuccess('');
    try {
      if (action === 'activate') {
        await serviceLifecycleService.activate(assignmentId);
      } else if (action === 'resume') {
        await serviceLifecycleService.resume(assignmentId);
      } else {
        await serviceLifecycleService.consume(assignmentId);
      }
      await reloadEditingUserServices();
      setSuccess(t('services.lifecycleSaved'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('services.lifecycleError'));
    } finally {
      setLifecycleSavingId(null);
    }
  };

  const downloadPaymentNote = async (assignmentId: number) => {
    setPaymentNoteLoadingId(assignmentId);
    setError('');
    setSuccess('');
    try {
      const blob = await erpApiService.downloadServicePaymentNote(assignmentId);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `nota-plata-serviciu-${assignmentId}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('services.paymentNoteError'));
    } finally {
      setPaymentNoteLoadingId(null);
    }
  };

  const generateInvoice = async (assignmentId: number) => {
    setInvoiceLoadingId(assignmentId);
    setError('');
    setSuccess('');
    try {
      await serviceLifecycleService.generateInvoice(assignmentId);
      await reloadEditingUserServices();
      setSuccess(t('services.invoiceGenerated'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('services.invoiceGenerateError'));
    } finally {
      setInvoiceLoadingId(null);
    }
  };

  const downloadServiceInvoice = async (assignmentId: number, invoiceNumber: string | null | undefined, format: 'pdf' | 'xml') => {
    const key = `${assignmentId}-${format}`;
    setInvoiceDownloadKey(key);
    setError('');
    setSuccess('');
    try {
      const blob = await erpApiService.downloadServiceInvoice(assignmentId, format);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${format === 'xml' ? 'efactura' : 'factura'}-${invoiceNumber ?? assignmentId}.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('services.invoiceDownloadError'));
    } finally {
      setInvoiceDownloadKey(null);
    }
  };

  const downloadReceipt = async (payment: ApiPayment) => {
    setReceiptLoadingId(payment.id);
    setError('');
    setSuccess('');
    try {
      const blob = await erpApiService.downloadPaymentReceipt(payment.id);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `chitanta-${payment.receipt_number ?? payment.id}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nu am putut descarca chitanta.');
    } finally {
      setReceiptLoadingId(null);
    }
  };

  const suspendAssignment = async (assignmentId: number) => {
    if (!suspendReason.trim()) {
      setError(t('services.suspendReasonRequired'));
      return;
    }
    setLifecycleSavingId(assignmentId);
    setError('');
    setSuccess('');
    try {
      await serviceLifecycleService.suspend(assignmentId, {
        reason: suspendReason.trim(),
        resume_at: suspendResumeAt ? dateTimeLocalToApi(suspendResumeAt) : null,
      });
      setSuspendAssignmentId(null);
      setSuspendReason('');
      setSuspendResumeAt('');
      await reloadEditingUserServices();
      setSuccess(t('services.lifecycleSaved'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('services.lifecycleError'));
    } finally {
      setLifecycleSavingId(null);
    }
  };

  const updateCustomField = (field: ApiCustomField, value: unknown) => {
    const key = customFieldValueKey(field);
    setForm((prev) => ({
      ...prev,
      custom_fields: { ...prev.custom_fields, [key]: value },
    }));
  };

  const saveUserGrade = async () => {
    if (!editing || !gradeForm.grade_id || !gradeForm.obtained_at) return;
    setGradeSaving(true);
    setGradeError('');
    try {
      const payload = {
        grade_id: Number(gradeForm.grade_id),
        obtained_at: gradeForm.obtained_at,
        description: gradeForm.description || null,
      };
      if (editingGrade) {
        await erpApiService.update<ApiUserGrade>(`users/${editing.id}/grades`, editingGrade.id, payload);
      } else {
        await erpApiService.create<ApiUserGrade>(`users/${editing.id}/grades`, payload);
      }
      setEditingGrade(null);
      setGradeForm({ grade_id: '', obtained_at: todayDate(), description: '' });
      await loadGradeHistory(editing.id);
      setSuccess(t('common.saved'));
    } catch (err) {
      setGradeError(err instanceof Error ? err.message : t('users.gradesSaveError'));
    } finally {
      setGradeSaving(false);
    }
  };

  const deleteUserGrade = async (record: ApiUserGrade) => {
    if (!editing || !window.confirm(t('users.gradesDeleteConfirm'))) return;
    setGradeError('');
    try {
      await erpApiService.remove(`users/${editing.id}/grades`, record.id);
      await loadGradeHistory(editing.id);
      setSuccess(t('common.saved'));
    } catch (err) {
      setGradeError(err instanceof Error ? err.message : t('users.gradesDeleteError'));
    }
  };

  const renderCustomField = (field: ApiCustomField) => {
    const key = customFieldValueKey(field);
    const value = form.custom_fields[key] ?? '';
    const label = `${field.name}${field.is_required ? ' *' : ''}`;
    const choices = field.options?.choices ?? [];

    if (field.type === 'textarea') {
      return <Textarea key={key} label={label} value={String(value)} onChange={(event) => updateCustomField(field, event.target.value)} rows={4} />;
    }

    if (field.type === 'select') {
      return (
        <label key={key} className="block">
          <span className="mb-2 block text-sm font-medium text-slate-700">{label}</span>
          <select value={String(value)} onChange={(event) => updateCustomField(field, event.target.value)} className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100">
            <option value="">{t('common.select')}</option>
            {choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
          </select>
        </label>
      );
    }

    if (field.type === 'multi_select') {
      return (
        <label key={key} className="block">
          <span className="mb-2 block text-sm font-medium text-slate-700">{label}</span>
          <select multiple value={arrayValue(value)} onChange={(event) => updateCustomField(field, Array.from(event.currentTarget.selectedOptions).map((option) => option.value))} className="min-h-36 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100">
            {choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
          </select>
        </label>
      );
    }

    if (field.type === 'checkbox' || field.type === 'boolean') {
      return (
        <label key={key} className="flex h-10 items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-700">
          <input type="checkbox" checked={Boolean(value)} onChange={(event) => updateCustomField(field, event.target.checked)} className="h-4 w-4 accent-indigo-600" />
          {label}
        </label>
      );
    }

    if (field.type === 'file') {
      return <Input key={key} label={label} type="text" value={String(value)} onChange={(event) => updateCustomField(field, event.target.value)} placeholder={t('users.customFilePlaceholder')} />;
    }

    const inputType = field.type === 'datetime' ? 'datetime-local' : field.type === 'phone' ? 'tel' : field.type;
    return <Input key={key} label={label} type={inputType} value={String(value)} onChange={(event) => updateCustomField(field, event.target.value)} />;
  };

  const renderGroupCheckboxes = () => (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {groups.length ? groups.map((group) => (
        <label key={group.id} className="flex h-10 items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-700">
          <input
            type="checkbox"
            checked={selectedGroupIds.includes(String(group.id))}
            onChange={(event) => setForm((prev) => ({ ...prev, group_ids: toggleId(prev.group_ids, group.id, event.target.checked) }))}
            className="h-4 w-4 accent-indigo-600"
          />
          {group.label || group.name}
        </label>
      )) : (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500 md:col-span-2">
          {t('access.empty')}
        </div>
      )}
    </div>
  );

  const selectedTrainingGroupIds = selectedIds(form.training_group_ids);
  const renderTrainingGroupCheckboxes = () => (
    <div>
      <p className="mb-1 text-sm font-semibold text-slate-800">{t('users.trainingGroups')}</p>
      <p className="mb-3 text-xs text-slate-500">{t('users.trainingGroupsHint')}</p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {trainingGroups.length ? trainingGroups.map((group) => (
          <label key={group.id} className="flex h-10 items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              checked={selectedTrainingGroupIds.includes(String(group.id))}
              onChange={(event) => setForm((prev) => ({ ...prev, training_group_ids: toggleId(prev.training_group_ids, group.id, event.target.checked) }))}
              className="h-4 w-4 accent-indigo-600"
            />
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: group.color ?? '#64748b' }} />
            {group.name}
          </label>
        )) : (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500 md:col-span-2">
            {t('users.noTrainingGroups')}
          </div>
        )}
      </div>
    </div>
  );

  const renderLocationCheckboxes = () => (
    <div className="space-y-4">
      {locationsByBranch.length ? locationsByBranch.map((group) => {
        const groupLocationIds = group.locations.map((location) => location.id);
        const selectedCount = groupLocationIds.filter((id) => selectedLocationIds.includes(String(id))).length;
        const allSelected = selectedCount === groupLocationIds.length;
        const partiallySelected = selectedCount > 0 && !allSelected;

        return (
          <div key={group.id} className="rounded-lg border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3">
              <div>
                <h3 className="text-sm font-medium text-slate-900">{group.name}</h3>
                <p className="text-xs text-slate-500">{selectedCount}/{group.locations.length} {t('articles.locations')}</p>
              </div>
              <label className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm">
                <input
                  type="checkbox"
                  checked={allSelected}
                  ref={(input) => {
                    if (input) input.indeterminate = partiallySelected;
                  }}
                  onChange={(event) => setForm((prev) => ({ ...prev, location_ids: toggleIds(prev.location_ids, groupLocationIds, event.target.checked) }))}
                  className="h-4 w-4 accent-indigo-600"
                />
                {t('common.selectAll')}
              </label>
            </div>
            <div className="grid grid-cols-1 gap-3 p-4 md:grid-cols-2">
              {group.locations.map((location) => (
                <label key={location.id} className="flex h-10 items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={selectedLocationIds.includes(String(location.id))}
                    onChange={(event) => setForm((prev) => ({ ...prev, location_ids: toggleId(prev.location_ids, location.id, event.target.checked) }))}
                    className="h-4 w-4 accent-indigo-600"
                  />
                  {location.name}
                </label>
              ))}
            </div>
          </div>
        );
      }) : (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
          {t('branches.empty')}
        </div>
      )}
    </div>
  );

  const editingSelf = Boolean(editing && authUser?.id !== undefined && Number(authUser.id) === editing.id);
  const changesOwnEmail = Boolean(editing && editingSelf
    && form.email.trim().toLowerCase() !== (editing.email ?? '').trim().toLowerCase());

  const saveUser = async (closeAfterSave = false) => {
    if (changesOwnEmail && !currentPassword) {
      setError(t('users.currentPasswordRequired'));
      return;
    }
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      let savedUser: ApiUser;
      const shouldSaveCustomFields = activeFormTab === 'information';
      if (editing) {
        const payload = buildPayload(form);
        savedUser = await erpApiService.update<ApiUser>(resource, editing.id, changesOwnEmail ? { ...payload, current_password: currentPassword } : payload);
        if (shouldSaveCustomFields) {
          await erpApiService.saveEntityCustomFieldValues('users', editing.id, form.custom_fields);
        }
        savedUser = await erpApiService.get<ApiUser>('users', editing.id);
      } else {
        savedUser = await erpApiService.create<ApiUser>(resource, buildCreatePayload(form, shouldSaveCustomFields));
      }
      const customFieldValues = await loadUserCustomFieldValues(savedUser);
      const savedForm = { ...formFromUser(savedUser), custom_fields: customFieldValues };
      setEditing(savedUser);
      setForm(savedForm);
      setCurrentPassword('');
      await loadServicePayments(savedUser, savedForm.services);
      setSuccess(t('common.saved'));
      await loadUsers();
      if (closeAfterSave) closeForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('users.saveError', { label: resolvedSingularLabel }));
    } finally {
      setSaving(false);
    }
  };

  const deleteUser = async (user: ApiUser) => {
    if (!window.confirm(t('users.deleteConfirm', { label: resolvedSingularLabel, name: userName(user) }))) return;
    setError('');
    try {
      await erpApiService.remove(resource, user.id);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('users.deleteError', { label: resolvedSingularLabel }));
    }
  };

  if (formOpen) {
    return (
      <PageShell>
        {error ? <p className="rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p> : null}
        {success ? <SuccessMessage fixed>{success}</SuccessMessage> : null}
        <SectionCard
          title={editing ? t('users.editTitle', { label: editEntityLabel }) : t('users.addCardTitle', { label: resolvedEntityLabel })}
          action={
            <button onClick={closeForm} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 shadow-sm">
              <X className="h-4 w-4" />{t('common.close')}
            </button>
          }
        >
          <label className="mb-5 block sm:hidden">
            <span className="mb-2 block text-sm font-medium text-slate-700">{t('common.section', 'Sectiune')}</span>
            <select
              value={activeFormTab}
              onChange={(event) => setActiveFormTab(event.target.value as UserFormTab)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-base font-medium text-slate-800 shadow-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"
            >
              {formTabs.map(([tab, label]) => <option key={tab} value={tab}>{label}</option>)}
            </select>
          </label>
          <div className="mb-5 hidden flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 sm:flex">
            {formTabs.map(([tab, label]) => (
              <button
                key={tab}
                onClick={() => setActiveFormTab(tab as UserFormTab)}
                className={`h-9 rounded-lg px-3 text-sm font-medium transition ${activeFormTab === tab ? 'bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200' : 'text-slate-500 hover:text-slate-900'}`}
              >
                {label}
              </button>
            ))}
          </div>

          {activeFormTab === 'details' ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Input label={t('users.firstName')} value={form.first_name} onChange={(event) => setForm((prev) => ({ ...prev, first_name: event.target.value }))} placeholder="John" />
              <Input label={t('users.lastName')} value={form.last_name} onChange={(event) => setForm((prev) => ({ ...prev, last_name: event.target.value }))} placeholder="Doe" />
              <Input label={t('members.email')} type="email" value={form.email} onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))} placeholder="john@example.com" />
              {changesOwnEmail ? (
                <Input label={t('users.currentPasswordForOwnEmail')} type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
              ) : null}
              <Input label={t('members.phone')} value={form.phone} onChange={(event) => setForm((prev) => ({ ...prev, phone: event.target.value }))} placeholder="+15550001111" />
              <div className="md:col-span-2">
                <span className="mb-2 block text-sm font-medium text-slate-700">{t('users.parentUser', 'Tutore')}</span>
                {selectedParent ? (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5">
                    <span className="min-w-0 truncate text-sm font-medium text-slate-900">
                      {[selectedParent.first_name, selectedParent.last_name].filter(Boolean).join(' ')}
                      {selectedParent.email ? <span className="ml-2 font-normal text-slate-500">{selectedParent.email}</span> : null}
                      {selectedParent.phone ? <span className="ml-2 font-normal text-slate-500">{selectedParent.phone}</span> : null}
                    </span>
                    <button type="button" onClick={clearParentUser} className="shrink-0 text-sm font-medium text-red-600 hover:text-red-700">
                      {t('users.removeParentUser', 'Elimina')}
                    </button>
                  </div>
                ) : (
                  <>
                    <input
                      value={parentSearchTerm}
                      onChange={(event) => setParentSearchTerm(event.target.value)}
                      placeholder={t('users.parentUserSearchPlaceholder', 'Cauta dupa nume, email sau telefon')}
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"
                    />
                    {parentSearchError ? <p className="mt-2 text-sm font-medium text-red-600">{parentSearchError}</p> : null}
                    {parentSearchTerm.trim() ? (
                      <div className="mt-2 overflow-hidden rounded-lg border border-slate-200">
                        <div className="max-h-64 overflow-y-auto">
                          <ul className="divide-y divide-slate-100 text-sm">
                            {parentSearchResults.map((candidate) => (
                              <li key={candidate.id}>
                                <button type="button" onClick={() => selectParentUser(candidate)} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-slate-50">
                                  <span className="min-w-0">
                                    <span className="block font-medium text-slate-900">{candidate.first_name} {candidate.last_name}</span>
                                    <span className="block break-all text-xs text-slate-500">{[candidate.email, candidate.phone].filter(Boolean).join(' · ') || '-'}</span>
                                  </span>
                                  <span className="shrink-0 text-sm font-medium text-indigo-600">{t('users.selectParentUser', 'Selecteaza')}</span>
                                </button>
                              </li>
                            ))}
                            {!parentSearchLoading && parentSearchResults.length === 0 ? (
                              <li className="px-3 py-4 text-center text-sm text-slate-500">{t('users.noParentUserResults', 'Niciun rezultat')}</li>
                            ) : null}
                            {parentSearchLoading ? (
                              <li className="px-3 py-4 text-center text-sm text-slate-500">{t('common.loading')}</li>
                            ) : null}
                          </ul>
                        </div>
                      </div>
                    ) : null}
                  </>
                )}
              </div>
              <label className="flex h-10 items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-700">
                <input type="checkbox" checked={form.active} onChange={(event) => setForm((prev) => ({ ...prev, active: event.target.checked }))} className="h-4 w-4 accent-indigo-600" />
                {t('users.activeUser')}
              </label>
              <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 md:col-span-2 sm:grid-cols-3">
                {(['sms', 'mail'] as const).map((channel) => (
                  <label key={channel} className="flex h-10 items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.notification_consents[channel]}
                      onChange={(event) => setForm((prev) => ({
                        ...prev,
                        notification_consents: { ...prev.notification_consents, [channel]: event.target.checked },
                      }))}
                      className="h-4 w-4 accent-indigo-600"
                    />
                    Consent {channel}
                  </label>
                ))}
              </div>
              {!useRelationTabs ? (
                <>
                  <label className="block">
                    <span className="mb-2 block text-sm font-medium text-slate-700">{t('users.groups')}</span>
                    <select
                      multiple
                      value={selectedGroupIds}
                      onChange={(event) => {
                        const groupIds = idsFromSelect(event.currentTarget.selectedOptions);
                        setForm((prev) => ({ ...prev, group_ids: groupIds }));
                      }}
                      className="min-h-36 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"
                    >
                      {groups.map((group) => <option key={group.id} value={group.id}>{group.label || group.name}</option>)}
                    </select>
                  </label>
                  <div className="md:col-span-2">
                    <span className="mb-2 block text-sm font-medium text-slate-700">{t('articles.locations')}</span>
                    {renderLocationCheckboxes()}
                  </div>
                </>
              ) : null}
            </div>
          ) : activeFormTab === 'code' ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
                <Input label={t('users.userCode')} type={userCodeVisible ? 'text' : 'password'} value={form.user_code} onChange={(event) => setForm((prev) => ({ ...prev, user_code: event.target.value }))} placeholder="USR00000000000000000000000000001" maxLength={32} />
                <div className="flex flex-wrap items-end gap-2">
                  <Button
                    onClick={() => setUserCodeVisible((prev) => !prev)}
                    variant="secondary"
                    className="w-full py-3 md:w-auto"
                    type="button"
                  >
                    {userCodeVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    {userCodeVisible ? t('users.hideCode') : t('users.showCode')}
                  </Button>
                  <Button
                    onClick={() => {
                      scanBufferRef.current = '';
                      setScanBuffer('');
                      setScanningCode(true);
                    }}
                    variant={scanningCode ? 'secondary' : 'primary'}
                    className="w-full py-3 md:w-auto"
                    type="button"
                  >
                    <ScanLine className="h-4 w-4" />{scanningCode ? t('users.scanning') : t('users.scan')}
                  </Button>
                </div>
              </div>
              <div className={`rounded-lg border px-4 py-3 text-sm ${scanningCode ? 'border-indigo-200 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
                {scanningCode ? (
                  <div className="space-y-1">
                    <p className="font-medium">{t('users.scanWaiting')}</p>
                    <p>{scanBuffer || t('users.scanEmpty')}</p>
                  </div>
                ) : (
                  <p>{form.user_code ? t('users.currentUserCode', { code: userCodeVisible ? form.user_code : '••••••••' }) : t('users.noUserCode')}</p>
                )}
              </div>
            </div>
          ) : activeFormTab === 'information' ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {userCustomFields.length ? userCustomFields.map(renderCustomField) : (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500 md:col-span-2">
                  {t('users.noCustomFields')}
                </div>
              )}
            </div>
          ) : activeFormTab === 'groups' ? (
            <div className="space-y-6">
              {renderGroupCheckboxes()}
              {renderTrainingGroupCheckboxes()}
            </div>
          ) : activeFormTab === 'locations' ? (
            renderLocationCheckboxes()
          ) : activeFormTab === 'grades' && editing ? (
            <div className="space-y-5">
              {gradeError ? <p className="rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{gradeError}</p> : null}
              {canManageGrades ? (
                <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 md:grid-cols-3">
                  <label className="block"><span className="mb-2 block text-sm font-medium text-slate-700">{t('users.grade')}</span><select value={gradeForm.grade_id} onChange={(event) => setGradeForm((prev) => ({ ...prev, grade_id: event.target.value }))} className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"><option value="">{t('users.selectGrade')}</option>{grades.map((grade) => <option key={grade.id} value={grade.id}>{grade.name}</option>)}</select></label>
                  <Input label={t('users.gradeObtainedAt')} type="date" max={todayDate()} value={gradeForm.obtained_at} onChange={(event) => setGradeForm((prev) => ({ ...prev, obtained_at: event.target.value }))} />
                  <Textarea label={t('users.gradeDescription')} value={gradeForm.description} onChange={(event) => setGradeForm((prev) => ({ ...prev, description: event.target.value }))} />
                  <div className="flex items-end gap-2 md:col-span-3"><Button onClick={() => void saveUserGrade()} disabled={gradeSaving || !gradeForm.grade_id || !gradeForm.obtained_at} variant="primary"><Save className="h-4 w-4" />{gradeSaving ? t('common.saving') : editingGrade ? t('common.save') : t('users.addGrade')}</Button>{editingGrade ? <Button onClick={() => { setEditingGrade(null); setGradeForm({ grade_id: '', obtained_at: todayDate(), description: '' }); }}>{t('common.cancel')}</Button> : null}</div>
                </div>
              ) : null}
              <TableShell><DataTable minWidth="sm:min-w-[640px]"><thead><tr><TableHeadCell>{t('users.grade')}</TableHeadCell><TableHeadCell>{t('users.gradeObtainedAt')}</TableHeadCell><TableHeadCell>{t('users.gradeDescription')}</TableHeadCell><TableHeadCell align="right">{t('common.actions')}</TableHeadCell></tr></thead><tbody>{gradeHistory.map((record) => <TableRow key={record.id}><TableCell className="font-medium text-slate-900">{record.grade?.name ?? record.grade_id}{record.id === gradeHistory[0]?.id ? <span className="ml-2 rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-700">{t('users.activeGrade')}</span> : null}</TableCell><TableCell label={t('users.gradeObtainedAt')}>{formatDate(record.obtained_at)}</TableCell><TableCell label={t('users.gradeDescription')}>{record.description || '-'}</TableCell><TableCell align="right" hideOnMobile={!canManageGrades}>{canManageGrades ? <div className="flex gap-2 sm:justify-end"><button onClick={() => { setEditingGrade(record); setGradeForm({ grade_id: String(record.grade_id), obtained_at: record.obtained_at, description: record.description ?? '' }); }} className="inline-flex h-10 flex-1 items-center justify-center rounded-lg border p-2 sm:h-auto sm:flex-none" aria-label={t('common.edit')}><Edit3 className="h-4 w-4" /></button><button onClick={() => void deleteUserGrade(record)} className="inline-flex h-10 flex-1 items-center justify-center rounded-lg border border-red-100 p-2 text-red-600 sm:h-auto sm:flex-none" aria-label={t('common.delete')}><Trash2 className="h-4 w-4" /></button></div> : null}</TableCell></TableRow>)}{gradeHistory.length === 0 ? <EmptyTableRow colSpan={4}>{t('users.noGrades')}</EmptyTableRow> : null}</tbody></DataTable></TableShell>
            </div>
          ) : activeFormTab === 'events' && editing ? (
            <div className="space-y-4">
              {userEventsError ? <p className="rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{userEventsError}</p> : null}
              <TableShell><DataTable minWidth="sm:min-w-[900px]"><thead><tr><TableHeadCell>{t('users.event')}</TableHeadCell><TableHeadCell>{t('users.eventDate')}</TableHeadCell><TableHeadCell>{t('users.eventStatus')}</TableHeadCell><TableHeadCell>{t('users.participantStatus')}</TableHeadCell><TableHeadCell>{t('users.registeredAt')}</TableHeadCell><TableHeadCell>{t('users.eventNotes')}</TableHeadCell></tr></thead><tbody>{userEvents.map((event) => <TableRow key={event.id}><TableCell className="font-medium text-slate-900">{event.event?.title ?? `#${event.event_id}`}</TableCell><TableCell label={t('users.eventDate')}>{formatDeviceDateTime(event.start_datetime)} - {formatDeviceDateTime(event.end_datetime)}</TableCell><TableCell label={t('users.eventStatus')}><StatusBadge status={event.status} /></TableCell><TableCell label={t('users.participantStatus')}><StatusBadge status={event.participant_status ?? '-'} /></TableCell><TableCell label={t('users.registeredAt')}>{formatDeviceDateTime(event.registered_at)}</TableCell><TableCell label={t('users.eventNotes')}>{event.notes || '-'}</TableCell></TableRow>)}{userEvents.length === 0 ? <EmptyTableRow colSpan={6}>{userEventsLoading ? t('common.loading') : t('users.noEvents')}</EmptyTableRow> : null}</tbody></DataTable></TableShell>
              <div className="flex items-center justify-end gap-2 text-sm text-slate-600"><button onClick={() => setUserEventsPage((page) => page - 1)} disabled={userEventsLoading || userEventsPage <= 1} className="rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-40">{t('users.previousPage')}</button><span>{t('users.pageOf', { page: userEventsPage, lastPage: userEventsLastPage })}</span><button onClick={() => setUserEventsPage((page) => page + 1)} disabled={userEventsLoading || userEventsPage >= userEventsLastPage} className="rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-40">{t('users.nextPage')}</button></div>
            </div>
          ) : activeFormTab === 'privacy' && editing ? (
            <PrivacyPanel userId={editing.id} administrative canExport={canExportGdpr} canProcess={canProcessGdpr} />
          ) : activeFormTab === 'documents' && editing ? (
            <UserDocumentsPanel userId={editing.id} locations={locations} canUpload={canUploadDocuments} canDelete={canDeleteDocuments} />
          ) : activeFormTab === 'activity' ? (
            <div className="space-y-4">
              <FilterBar
                actions={<Button size="sm" onClick={() => void loadActivity()} disabled={activityLoading}>
                  <RefreshCw className="h-4 w-4" />{activityLoading ? 'Se incarca...' : 'Filtreaza'}
                </Button>}
              >
                <FilterField label="type" width="search"><FilterInput value={activityFilters.type} onChange={(event) => setActivityFilters((prev) => ({ ...prev, type: event.target.value }))} placeholder="service_assigned" /></FilterField>
                <FilterField label="from" width="md"><FilterInput type="date" value={activityFilters.from} onChange={(event) => setActivityFilters((prev) => ({ ...prev, from: event.target.value }))} /></FilterField>
                <FilterField label="to" width="md"><FilterInput type="date" value={activityFilters.to} onChange={(event) => setActivityFilters((prev) => ({ ...prev, to: event.target.value }))} /></FilterField>
              </FilterBar>
              {activityError ? <p className="rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{activityError}</p> : null}
              <TableShell>
                <DataTable minWidth="sm:min-w-[920px]">
                  <thead>
                    <tr>
                      <TableHeadCell>type</TableHeadCell>
                      <TableHeadCell>model</TableHeadCell>
                      <TableHeadCell>actor</TableHeadCell>
                      <TableHeadCell>created_at</TableHeadCell>
                      <TableHeadCell>new_values</TableHeadCell>
                    </tr>
                  </thead>
                  <tbody>
                    {activities.length ? activities.map((activity) => (
                      <TableRow key={activity.id}>
                        <TableCell className="font-medium text-slate-900 max-sm:rounded-t-lg max-sm:bg-slate-50">{activity.type}</TableCell>
                        <TableCell label="model" className="text-slate-600">{activity.model_type ?? '-'} #{activity.model_id ?? '-'}</TableCell>
                        <TableCell label="actor" className="text-slate-600">{activity.actor_id ?? '-'}</TableCell>
                        <TableCell label="created_at" className="text-slate-600">{formatDate(activity.created_at)}</TableCell>
                        <TableCell label="new_values" className="text-xs text-slate-600 sm:max-w-[360px]"><pre className="whitespace-pre-wrap break-all font-mono">{JSON.stringify(activity.new_values ?? {}, null, 2)}</pre></TableCell>
                      </TableRow>
                    )) : (
                      <EmptyTableRow colSpan={5}>{activityLoading ? 'Se incarca activitatea...' : 'Nu exista activitate.'}</EmptyTableRow>
                    )}
                  </tbody>
                </DataTable>
              </TableShell>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(220px,320px)_minmax(360px,440px)_auto] md:items-end">
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-700">{t('users.addService')}</span>
                  <select value={serviceToAdd} onChange={(event) => setServiceToAdd(event.target.value)} className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100">
                    <option value="">{t('users.selectService')}</option>
                    {services.filter((service) => !selectedServiceIds.includes(String(service.id))).map((service) => (
                      <option key={service.id} value={service.id}>{service.name}</option>
                    ))}
                  </select>
                </label>
                <DateWithTextInput
                  label={t('users.startDate')}
                  value={serviceStartDate}
                  onChange={setServiceStartDate}
                  inline
                />
                <div className="flex items-end">
                  <Button onClick={addServiceAssignment} disabled={!serviceToAdd || serviceSaving} variant="primary" className="w-full py-3 md:w-auto">
                    <Plus className="h-4 w-4" />{serviceSaving ? t('common.saving') : t('common.add')}
                  </Button>
                </div>
              </div>

              {selectedPaymentService ? (
                <PaymentPopup
                  title={paymentForm.id ? `Edit payment #${paymentForm.id}` : 'Adauga plata'}
                  subtitle={selectedPaymentService.name
                    ? `Plata pentru ${selectedPaymentService.name}`
                    : `Plata pentru service #${paymentForm.service_id || selectedPaymentService.id}`}
                  values={paymentPopupValuesFromServiceForm(paymentForm)}
                  maxAmount={selectedPaymentMaxAmount}
                  error={paymentError}
                  success={paymentSuccess}
                  saving={paymentSaving}
                  onChange={updatePaymentPopupForm}
                  onClose={() => {
                    setPaymentServiceId(null);
                    setPaymentForm(emptyPaymentForm);
                    setPaymentError('');
                  }}
                  onSave={() => void savePayment()}
                />
              ) : null}

              <div>
                <h3 className="mb-3 text-sm font-medium text-slate-900">{t('users.currentServices')}</h3>
                <TableShell>
                  <DataTable minWidth="sm:min-w-[980px]">
                    <thead>
                      <tr>
                        <TableHeadCell>{t('services.service')}</TableHeadCell>
                        <TableHeadCell>{t('users.added')}</TableHeadCell>
                        <TableHeadCell>{t('users.expires')}</TableHeadCell>
                        <TableHeadCell>{t('common.status')}</TableHeadCell>
                        <TableHeadCell align="right">{t('common.actions')}</TableHeadCell>
                      </tr>
                    </thead>
                    <tbody>
                      {form.services.length > 0 ? form.services.map((assignment) => {
                        const userService = mergeById(editing?.services, editing?.active_services).find((item) => item.id === assignment.id);
                        const service = services.find((item) => item.id === assignment.id) ?? userService;
                        const persistedExpiresAt = serviceExpiresAt(userService);
                        const expiresAt = persistedExpiresAt ?? addDays(assignment.start_date, service?.duration_days);
                        const serviceUserId = serviceUserIdForAssignment(assignment, editing, service);
                        const lifecycleStatus = serviceAssignmentStatus(userService ?? service, assignment);
                        const accessesUsed = assignmentValue<number>(assignment, userService ?? service, 'accesses_used') ?? 0;
                        const maxAccesses = service?.max_accesses ?? userService?.max_accesses ?? null;
                        const resumeAt = assignmentValue<string>(assignment, userService ?? service, 'resume_at');
                        const statusReason = assignmentValue<string>(assignment, userService ?? service, 'status_reason');
                        const paymentsForService = servicePayments.filter((payment) => (
                          serviceUserId
                            ? payment.model_id === serviceUserId || (payment.model_id === undefined && payment.service_id === assignment.id)
                            : payment.service_id === assignment.id
                        ));
                        return (
                          <TableRow key={assignment.id}>
                            <TableCell>
                              <div className="flex items-start justify-between gap-2">
                                <p className="font-medium text-slate-900">{service?.name ?? `#${assignment.id}`}</p>
                                <span className="shrink-0 sm:hidden"><StatusBadge status={assignmentStatusLabel(lifecycleStatus, t)} /></span>
                              </div>
                              <p className="text-xs text-slate-500">{service?.duration_days ? t('services.days', { count: service.duration_days }) : t('services.noAutoExpiry')}</p>
                              <p className="text-xs text-slate-500">{t('services.invoiceNumber')}: {assignment.invoice_number ?? '-'}</p>
                              <p className="text-xs text-slate-500">{t('services.billNumber')}: {assignment.bill_number ?? '-'}</p>
                              <div className="mt-3 space-y-2">
                                {paymentsForService.length ? paymentsForService.map((payment) => (
                                  <div key={payment.id} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div>
                                        <p className="text-xs font-medium text-slate-900">Payment #{payment.id} - {payment.amount}</p>
                                        <p className="text-xs text-slate-500">{paymentMethodLabel(payment)} - {payment.paid_at ?? '-'}</p>
                                      </div>
                                      <div className="flex flex-wrap justify-end gap-2">
                                        {payment.status === 'confirmed' && payment.receipt_number ? (
                                          <Button onClick={() => void downloadReceipt(payment)} disabled={receiptLoadingId === payment.id} size="sm" className="px-2.5 py-1.5 text-xs">
                                            <Download className="h-3.5 w-3.5" />{t('payments.receipt')}
                                          </Button>
                                        ) : null}
                                        <Button onClick={() => editPayment(payment, service)} size="sm" className="px-2.5 py-1.5 text-xs">
                                          <Edit3 className="h-3.5 w-3.5" />{t('common.edit')}
                                        </Button>
                                      </div>
                                    </div>
                                  </div>
                                )) : (
                                  <p className="text-xs text-slate-500">Nu exista plati atasate.</p>
                                )}
                              </div>
                            </TableCell>
                            <TableCell label={t('users.added')}>
                              <DateWithTextInput
                                label={t('users.startDate')}
                                value={assignment.start_date ?? ''}
                                onChange={(value) => updateServiceStartDate(assignment.id, value)}
                                disabled={serviceSaving}
                              />
                            </TableCell>
                            <TableCell label={t('users.expires')} className="text-slate-600">{expiresAt ? formatDate(expiresAt) : t('services.noAutoExpiry')}</TableCell>
                            <TableCell label={t('common.status')}>
                              <span className="hidden sm:inline"><StatusBadge status={assignmentStatusLabel(lifecycleStatus, t)} /></span>
                              <div className="space-y-1 text-xs text-slate-500 sm:mt-2">
                                <p>{t('services.accesses')}: {maxAccesses ? `${accessesUsed} / ${maxAccesses}` : '-'}</p>
                                {resumeAt ? <p>{t('services.resumeAt')}: {formatDate(resumeAt)}</p> : null}
                                {statusReason ? <p>{t('services.statusReason')}: {statusReason}</p> : null}
                              </div>
                            </TableCell>
                            <TableCell align="right">
                              <div className="relative inline-block w-full text-left sm:w-auto">
                                <button
                                  type="button"
                                  onClick={() => setOpenServiceActionsId((currentId) => (currentId === assignment.id ? null : assignment.id))}
                                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 sm:h-9 sm:w-auto"
                                  aria-expanded={openServiceActionsId === assignment.id}
                                >
                                  <MoreVertical className="h-4 w-4" />
                                  {t('common.actions')}
                                </button>
                                {openServiceActionsId === assignment.id ? (
                                  <div className="absolute left-0 right-0 z-40 mt-2 overflow-hidden sm:left-auto sm:w-56 rounded-lg border border-slate-200 bg-white p-1.5 text-left shadow-xl shadow-slate-900/10">
                                    <button type="button" onClick={() => { setOpenServiceActionsId(null); selectServiceForPayment(assignment.id); }} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                                      <Plus className="h-4 w-4" />Adauga plata noua
                                    </button>
                                    {serviceUserId ? (
                                      <button type="button" onClick={() => { setOpenServiceActionsId(null); void downloadPaymentNote(serviceUserId); }} disabled={paymentNoteLoadingId === serviceUserId} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
                                        <FileText className="h-4 w-4" />{paymentNoteLoadingId === serviceUserId ? t('services.generatingPaymentNote') : t('services.paymentNote')}
                                      </button>
                                    ) : null}
                                    {serviceUserId && !assignment.invoice_number ? (
                                      <button type="button" onClick={() => { setOpenServiceActionsId(null); void generateInvoice(serviceUserId); }} disabled={invoiceLoadingId === serviceUserId} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50">
                                        <FileText className="h-4 w-4" />{invoiceLoadingId === serviceUserId ? t('services.generatingInvoice') : t('services.generateInvoice')}
                                      </button>
                                    ) : null}
                                    {serviceUserId && assignment.invoice_number ? (
                                      <>
                                        <button type="button" onClick={() => { setOpenServiceActionsId(null); void downloadServiceInvoice(serviceUserId, assignment.invoice_number, 'pdf'); }} disabled={invoiceDownloadKey === `${serviceUserId}-pdf`} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
                                          <Download className="h-4 w-4" />{t('services.invoicePdf')}
                                        </button>
                                        <button type="button" onClick={() => { setOpenServiceActionsId(null); void downloadServiceInvoice(serviceUserId, assignment.invoice_number, 'xml'); }} disabled={invoiceDownloadKey === `${serviceUserId}-xml`} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
                                          <Download className="h-4 w-4" />{t('services.invoiceXml')}
                                        </button>
                                      </>
                                    ) : null}
                                    {serviceUserId && service && Number(service.price ?? 0) <= 0 && ['pending', 'reserved', 'expired'].includes(lifecycleStatus ?? '') ? (
                                      <button type="button" onClick={() => { setOpenServiceActionsId(null); void runLifecycleAction(serviceUserId, 'activate'); }} disabled={lifecycleSavingId === serviceUserId} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50">
                                        {t('services.activate')}
                                      </button>
                                    ) : null}
                                    {serviceUserId && ['active', 'reserved'].includes(lifecycleStatus ?? '') ? (
                                      <button type="button" onClick={() => {
                                        setOpenServiceActionsId(null);
                                        setSuspendAssignmentId(serviceUserId);
                                        setSuspendReason('');
                                        setSuspendResumeAt('');
                                      }} disabled={lifecycleSavingId === serviceUserId} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
                                        {t('services.suspend')}
                                      </button>
                                    ) : null}
                                    {serviceUserId && lifecycleStatus === 'suspended' ? (
                                      <button type="button" onClick={() => { setOpenServiceActionsId(null); void runLifecycleAction(serviceUserId, 'resume'); }} disabled={lifecycleSavingId === serviceUserId} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
                                        {t('services.resume')}
                                      </button>
                                    ) : null}
                                    {serviceUserId && lifecycleStatus === 'active' && maxAccesses ? (
                                      <button type="button" onClick={() => { setOpenServiceActionsId(null); void runLifecycleAction(serviceUserId, 'consume'); }} disabled={lifecycleSavingId === serviceUserId} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
                                        {t('services.consume')}
                                      </button>
                                    ) : null}
                                    <div className="my-1 border-t border-slate-100" />
                                    <button type="button" onClick={() => { setOpenServiceActionsId(null); removeServiceAssignment(assignment.id); }} disabled={serviceSaving} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50">
                                      <Trash2 className="h-4 w-4" />{t('common.delete')}
                                    </button>
                                  </div>
                                ) : null}
                              </div>
                              {serviceUserId && suspendAssignmentId === serviceUserId ? (
                                <div className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-left">
                                  <Textarea label={t('services.suspendReason')} value={suspendReason} onChange={(event) => setSuspendReason(event.target.value)} />
                                  <Input label={t('services.resumeAtOptional')} type="datetime-local" value={suspendResumeAt} onChange={(event) => setSuspendResumeAt(event.target.value)} />
                                  <div className="flex justify-end gap-2">
                                    <Button onClick={() => setSuspendAssignmentId(null)}>{t('common.cancel')}</Button>
                                    <Button onClick={() => void suspendAssignment(serviceUserId)} disabled={lifecycleSavingId === serviceUserId} variant="primary">{t('services.suspend')}</Button>
                                  </div>
                                </div>
                              ) : null}
                            </TableCell>
                          </TableRow>
                        );
                      }) : (
                        <EmptyTableRow colSpan={5}>{t('users.noAttachedServices')}</EmptyTableRow>
                      )}
                    </tbody>
                  </DataTable>
                </TableShell>
              </div>

              <div>
                <h3 className="mb-3 text-sm font-medium text-slate-900">{t('users.serviceHistory')}</h3>
                <TableShell>
                  <DataTable minWidth="sm:min-w-[760px]">
                    <thead>
                      <tr>
                        <TableHeadCell>{t('services.service')}</TableHeadCell>
                        <TableHeadCell>{t('users.added')}</TableHeadCell>
                        <TableHeadCell>{t('users.expires')}</TableHeadCell>
                        <TableHeadCell>{t('common.status')}</TableHeadCell>
                      </tr>
                    </thead>
                    <tbody>
                      {serviceHistoryRows(editing).length ? serviceHistoryRows(editing).map((item) => (
                        <TableRow key={`${item.service_id}-${item.id ?? item.start_date}`}>
                          <TableCell className="font-medium text-slate-900">
                            <div className="flex items-start justify-between gap-2">
                              <span>{item.name}</span>
                              <span className="shrink-0 sm:hidden"><StatusBadge status={assignmentStatusLabel(item.status, t)} /></span>
                            </div>
                          </TableCell>
                          <TableCell label={t('users.added')} className="text-slate-600">{formatDate(item.start_date)}</TableCell>
                          <TableCell label={t('users.expires')} className="text-slate-600">{item.expires_at ? formatDate(item.expires_at) : t('services.noAutoExpiry')}</TableCell>
                          <TableCell label={t('common.status')} hideOnMobile><StatusBadge status={assignmentStatusLabel(item.status, t)} /></TableCell>
                        </TableRow>
                      )) : (
                        <EmptyTableRow colSpan={4}>{t('users.noServiceHistory')}</EmptyTableRow>
                      )}
                    </tbody>
                  </DataTable>
                </TableShell>
              </div>
            </div>
          )}
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Button onClick={closeForm}>{t('common.cancel')}</Button>
            {!['services', 'grades', 'events', 'documents', 'privacy', 'activity'].includes(activeFormTab) ? <Button onClick={() => void saveUser()} disabled={saving} variant="primary">
              <Save className="h-4 w-4" />{saving ? t('users.saving') : t('common.save')}
            </Button> : null}
            {!['services', 'grades', 'events', 'documents', 'privacy', 'activity'].includes(activeFormTab) ? <Button onClick={() => void saveUser(true)} disabled={saving} variant="dark">
              <Save className="h-4 w-4" />{saving ? t('users.saving') : t('common.saveAndClose')}
            </Button> : null}
          </div>
        </SectionCard>
      </PageShell>
    );
  }

  return (
    <div className="space-y-6">
      <SectionCard
        title={resolvedTitle}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => void loadUsers()} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50">
              <RefreshCw className="mr-2 inline h-4 w-4" />{t('common.refresh')}
            </button>
            <button onClick={startCreate} className="inline-flex h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white shadow-sm hover:bg-indigo-700">
              <Plus className="mr-2 inline h-4 w-4" />{resolvedAddLabel}
            </button>
          </div>
        }
      >
        <FilterBar
          className="mb-4"
          onReset={resetFilters}
          hasActiveFilters={hasActiveListFilters}
          more={visibleMoreKeys.length ? (
            <>
              {visibleMoreKeys.includes('service_id') ? (
                <FilterField label={t('users.filters.service')} width="lg">
                  <FilterSelect value={filterValue('service_id')} onChange={(event) => updateListParams({ service_id: event.target.value })}>
                    <option value="">{t('users.filters.allServices')}</option>
                    {services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
                  </FilterSelect>
                </FilterField>
              ) : null}
              {visibleMoreKeys.includes('service_expiring_days') ? (
                <FilterField label={t('users.filters.expiringIn')} width="sm">
                  <FilterSelect value={filterValue('service_expiring_days')} onChange={(event) => updateListParams({ service_expiring_days: event.target.value })}>
                    <option value="">{t('users.filters.expiringAny')}</option>
                    {[...new Set([...EXPIRING_DAY_OPTIONS, filterValue('service_expiring_days')].filter(Boolean))].map((days) => (
                      <option key={days} value={days}>{t('users.filters.expiringDays', { count: Number(days) })}</option>
                    ))}
                  </FilterSelect>
                </FilterField>
              ) : null}
              {visibleMoreKeys.includes('grade_id') ? (
                <FilterField label={t('users.filters.grade')}>
                  <FilterSelect value={filterValue('grade_id')} onChange={(event) => updateListParams({ grade_id: event.target.value })}>
                    <option value="">{t('users.filters.allGrades')}</option>
                    {grades.map((grade) => <option key={grade.id} value={grade.id}>{grade.name}</option>)}
                  </FilterSelect>
                </FilterField>
              ) : null}
              {visibleMoreKeys.includes('location_id') ? (
                <FilterField label={t('users.filters.location')}>
                  <FilterSelect value={filterValue('location_id')} onChange={(event) => updateListParams({ location_id: event.target.value })}>
                    <option value="">{t('users.filters.allLocations')}</option>
                    {locations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </FilterSelect>
                </FilterField>
              ) : null}
              {visibleMoreKeys.includes('document_expired') ? (
                <FilterField label={t('users.filters.documentExpired')} width="sm">
                  <FilterSelect value={filterValue('document_expired')} onChange={(event) => updateListParams({ document_expired: event.target.value })}>
                    <option value="">{t('users.filters.activeAll')}</option>
                    <option value="1">{t('common.yes')}</option>
                    <option value="0">{t('common.no')}</option>
                  </FilterSelect>
                </FilterField>
              ) : null}
              {visibleMoreKeys.includes('sort') ? (
                <FilterField label={t('users.filters.sort')} width="sm">
                  <FilterSelect value={filterValue('sort')} onChange={(event) => updateListParams({ sort: event.target.value })}>
                    {defaultSort === '-created_at' ? (
                      <>
                        <option value="">{t('users.filters.sortNewest')}</option>
                        <option value="created_at">{t('users.filters.sortOldest')}</option>
                      </>
                    ) : (
                      <>
                        <option value="">{t('users.filters.sortName')}</option>
                        <option value="-created_at">{t('users.filters.sortNewest')}</option>
                        <option value="created_at">{t('users.filters.sortOldest')}</option>
                      </>
                    )}
                  </FilterSelect>
                </FilterField>
              ) : null}
              {filterValue('service_id') && filterValue('service_expiring_days') ? (
                <p className="basis-full text-xs text-amber-700">{t('users.filters.serviceExpiringHint')}</p>
              ) : null}
            </>
          ) : undefined}
          moreActiveCount={moreActiveCount}
          actions={<Button size="sm" variant="dark" onClick={submitSearch}>{t('common.search')}</Button>}
        >
          <FilterField label={t('common.search')} width="search">
            <FilterInput
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submitSearch();
              }}
              placeholder={t('users.searchPlaceholder')}
            />
          </FilterField>
          <FilterField label={t('users.filters.active')} width="sm">
            <FilterSelect value={filterValue('active')} onChange={(event) => updateListParams({ active: event.target.value })}>
              <option value="">{t('users.filters.activeAll')}</option>
              <option value="1">{t('users.filters.activeYes')}</option>
              <option value="0">{t('users.filters.activeNo')}</option>
            </FilterSelect>
          </FilterField>
          {filterKeys.includes('has_active_service') ? (
            <FilterField label={t('users.filters.hasActiveService')} width="sm">
              <FilterSelect value={filterValue('has_active_service')} onChange={(event) => updateListParams({ has_active_service: event.target.value })}>
                <option value="">{t('users.filters.activeAll')}</option>
                <option value="1">{t('common.yes')}</option>
                <option value="0">{t('common.no')}</option>
              </FilterSelect>
            </FilterField>
          ) : null}
          {filterKeys.includes('training_group_id') && trainingGroups.length ? (
            <FilterField label={t('users.filters.trainingGroup')}>
              <FilterSelect value={filterValue('training_group_id')} onChange={(event) => updateListParams({ training_group_id: event.target.value })}>
                <option value="">{t('users.filters.allTrainingGroups')}</option>
                {trainingGroups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
              </FilterSelect>
            </FilterField>
          ) : null}
          <FilterField label={t('users.perPage')} width="xs">
            <FilterSelect
              value={perPage}
              onChange={(event) => {
                setPerPage(Number(event.target.value));
                setPage(1);
              }}
            >
              {[10, 15, 25, 50].map((value) => <option key={value} value={value}>{value}</option>)}
            </FilterSelect>
          </FilterField>
        </FilterBar>

        {error ? <p className="mb-4 rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p> : null}

        <div className="mb-4 rounded-lg border border-slate-100 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          {scopeTotal !== null
            ? t('users.showingCountOfTotal', { count: pagination.total || users.length, total: scopeTotal, label: resolvedCountLabel })
            : t('users.showingCount', { count: pagination.total || users.length, label: resolvedCountLabel })}
        </div>

        <TableShell>
          <DataTable minWidth="sm:min-w-[1120px]">
            <thead>
              <tr>
                <TableHeadCell>{t('users.user')}</TableHeadCell>
                <TableHeadCell>{t('users.contact')}</TableHeadCell>
                {showGroupsInList ? <TableHeadCell>{t('users.groups')}</TableHeadCell> : null}
                <TableHeadCell>{t('users.services')}</TableHeadCell>
                <TableHeadCell>{t('articles.locations')}</TableHeadCell>
                <TableHeadCell>{t('common.status')}</TableHeadCell>
                <TableHeadCell align="right">{t('common.actions')}</TableHeadCell>
              </tr>
            </thead>
            <tbody>
              {users.length > 0 ? users.map((user) => (
                <TableRow key={user.id}>
                  <TableCell className="max-sm:rounded-t-lg max-sm:bg-slate-50">
                    <div className="flex items-start justify-between gap-2">
                      <button type="button" onClick={() => void startEdit(user)} className="min-w-0 text-left font-medium text-slate-900 hover:text-indigo-700">{userName(user)}</button>
                      <span className="shrink-0 sm:hidden"><StatusBadge status={user.active ? t('users.statusActive') : t('users.statusInactive')} /></span>
                    </div>
                    {user.parent ? (
                      <p className="mt-1 text-xs text-slate-500">{t('users.parentUser')}: {userName(user.parent)}</p>
                    ) : null}
                    {user.training_groups?.length ? (
                      <div className="mt-1.5"><TrainingGroupBadges groups={user.training_groups} /></div>
                    ) : null}
                  </TableCell>
                  <TableCell label={t('users.contact')} className="text-slate-600">
                    {user.email ? <a href={`mailto:${user.email}`} className="block hover:text-indigo-700">{user.email}</a> : <p>-</p>}
                    {user.phone ? <a href={`tel:${user.phone}`} className="mt-0.5 block text-xs text-slate-500 hover:text-indigo-700 max-sm:text-sm max-sm:font-medium max-sm:text-indigo-700">{user.phone}</a> : <p className="text-xs text-slate-500">-</p>}
                  </TableCell>
                  {showGroupsInList ? <TableCell label={t('users.groups')} className="text-slate-600 sm:max-w-[260px]">{relationLabels(user.groups)}</TableCell> : null}
                  <TableCell label={t('users.services')} className="text-slate-600 sm:max-w-[260px]">
                    <p>{userServiceLabels(user)}</p>
                    <div className="mt-2"><StatusBadge status={hasActiveService(user) ? t('users.statusActive') : t('users.noActiveService')} /></div>
                  </TableCell>
                  <TableCell label={t('articles.locations')} className="text-slate-600 sm:max-w-[260px]">{relationLabels(user.locations)}</TableCell>
                  <TableCell label={t('common.status')} hideOnMobile><StatusBadge status={user.active ? t('users.statusActive') : t('users.statusInactive')} /></TableCell>
                  <TableCell align="right">
                    <div className="flex gap-2 sm:justify-end">
                      <button onClick={() => void startEdit(user)} className="inline-flex h-10 flex-1 items-center justify-center rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 sm:h-9 sm:flex-none">
                        <Edit3 className="mr-2 h-4 w-4" />{t('common.edit')}
                      </button>
                      <button onClick={() => void deleteUser(user)} className="inline-flex h-10 flex-1 items-center justify-center rounded-lg border border-red-100 px-3 text-sm font-medium text-red-600 hover:bg-red-50 sm:h-9 sm:flex-none">
                        <Trash2 className="mr-2 h-4 w-4" />{t('common.delete')}
                      </button>
                    </div>
                  </TableCell>
                </TableRow>
              )) : (
                <EmptyTableRow colSpan={showGroupsInList ? 7 : 6}>{filterRequiredNotice ? t('users.filterRequired', { label: resolvedCountLabel }) : loading ? t('users.loadingList', { label: resolvedCountLabel }) : t('users.emptyList', { label: resolvedCountLabel })}</EmptyTableRow>
              )}
            </tbody>
          </DataTable>
        </TableShell>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
          <span>{t('users.pageOf', { page: pagination.current_page, lastPage: pagination.last_page })}</span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => void loadUsers(page - 1)}
              disabled={loading || page <= 1}
              className="inline-flex items-center rounded-lg border border-slate-200 px-3 py-2 font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="mr-1 h-4 w-4" />{t('users.previousPage')}
            </button>
            <button
              onClick={() => void loadUsers(page + 1)}
              disabled={loading || page >= pagination.last_page}
              className="inline-flex items-center rounded-lg border border-slate-200 px-3 py-2 font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {t('users.nextPage')}<ChevronRight className="ml-1 h-4 w-4" />
            </button>
          </div>
        </div>
      </SectionCard>

    </div>
  );
}

export type MembersViewProps = Omit<UserManagementViewProps, 'resource'>;

export function MembersView(props: MembersViewProps = {}) {
  return <UserManagementView resource="clients" {...props} />;
}
