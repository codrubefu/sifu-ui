import { CreditCard, Download, FileText, Plus, RefreshCw, Save, ShieldAlert, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { eventService, type ApiValidationError, type EventItem, type EventParticipant, type ParticipantStatus } from '../../../services/eventService';
import type { ApiPayment } from '../../../services/ErpApiService';
import { paymentService } from '../../../services/paymentService';
import { formatApiDate, formatCurrency, formatDeviceDate, formatDeviceDateTime, paymentMethodLabel } from '../../../utils/erp/formatters';
import { Alert, Button, DataTable, EmptyTableRow, TableCell, TableHeadCell, TableRow } from '../../primitives';
import { useEventParticipants, usePermissions } from './hooks';
import { downloadBlob, participantStatuses } from './helpers';
import { participantName, participantPaymentModelId, participantUserId } from './participantHelpers';
import { StatusBadge } from './ui';
import { participantErrorMessage } from './serviceGroups';
import { AddParticipantsPanel } from './AddParticipantsPanel';
import { ParticipantPaymentModal } from './ParticipantPaymentModal';

export function OccurrenceParticipantsPanel({ occurrenceId, showAdd, onShowAddChange, onClose, onParticipantsChanged, onNotify }: { occurrenceId: number; showAdd: boolean; onShowAddChange: (value: boolean) => void; onClose: () => void; onParticipantsChanged?: () => void; onNotify?: (toast: { type: 'success' | 'error'; message: string }) => void }) {
  const { t } = useTranslation();
  const id = occurrenceId;
  const { participants, loading, error, reload } = useEventParticipants(id);
  const [occurrence, setOccurrence] = useState<{ event?: EventItem; available_places?: number | null; occurrence_date?: string } | null>(null);
  const [paymentParticipant, setPaymentParticipant] = useState<EventParticipant | null>(null);
  const [occurrencePayments, setOccurrencePayments] = useState<ApiPayment[]>([]);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [paymentsError, setPaymentsError] = useState('');
  const [attendancePdfLoading, setAttendancePdfLoading] = useState(false);
  const [attendancePdfError, setAttendancePdfError] = useState('');
  const [savingParticipantId, setSavingParticipantId] = useState<number | null>(null);
  const [invoiceLoadingUserId, setInvoiceLoadingUserId] = useState<number | null>(null);
  const [documentDownloadKey, setDocumentDownloadKey] = useState<string | null>(null);
  const [documentError, setDocumentError] = useState('');
  const [participantDrafts, setParticipantDrafts] = useState<Record<number, { status: ParticipantStatus; notes: string }>>({});
  const permissions = usePermissions();

  useEffect(() => {
    eventService.getOccurrence(id).then(setOccurrence).catch(() => setOccurrence(null));
  }, [id]);

  useEffect(() => {
    setParticipantDrafts((prev) => {
      const next: Record<number, { status: ParticipantStatus; notes: string }> = {};
      participants.forEach((participant) => {
        const userId = participantUserId(participant);
        next[userId] = prev[userId] ?? { status: participant.status, notes: participant.notes ?? '' };
      });
      return next;
    });
  }, [participants]);

  const remove = async (userId: number) => {
    await eventService.removeOccurrenceParticipant(id, userId);
    await reload();
    onParticipantsChanged?.();
  };

  const updateDraft = (userId: number, patch: Partial<{ status: ParticipantStatus; notes: string }>) => {
    setParticipantDrafts((prev) => ({ ...prev, [userId]: { status: prev[userId]?.status ?? 'registered', notes: prev[userId]?.notes ?? '', ...patch } }));
  };

  const saveParticipant = async (userId: number) => {
    const draft = participantDrafts[userId];
    if (!draft) return;
    setSavingParticipantId(userId);
    try {
      await eventService.updateOccurrenceParticipantStatus(id, userId, { status: draft.status, notes: draft.notes || null });
      await reload();
      onParticipantsChanged?.();
    } catch (err) {
      onNotify?.({ type: 'error', message: participantErrorMessage(err as ApiValidationError, occurrence?.event?.service_groups, t) });
    } finally {
      setSavingParticipantId(null);
    }
  };

  const loadOccurrencePayments = useCallback(async (items = participants) => {
    const modelIds = items.map(participantPaymentModelId).filter((value): value is number => Boolean(value));
    if (!modelIds.length) {
      setOccurrencePayments([]);
      setPaymentsError('');
      return;
    }
    setPaymentsLoading(true);
    setPaymentsError('');
    try {
      setOccurrencePayments(await paymentService.listForModels('event_occurrence_user', modelIds));
    } catch (err) {
      setOccurrencePayments([]);
      setPaymentsError(err instanceof Error ? err.message : t('events.paymentsLoadError'));
    } finally {
      setPaymentsLoading(false);
    }
  }, [participants, t]);

  useEffect(() => {
    void loadOccurrencePayments(participants);
  }, [loadOccurrencePayments, participants]);

  const paymentsByParticipant = new Map<number, ApiPayment[]>();
  occurrencePayments.forEach((payment) => {
    if (!payment.model_id) return;
    const current = paymentsByParticipant.get(payment.model_id) ?? [];
    paymentsByParticipant.set(payment.model_id, [...current, payment]);
  });

  const generateInvoice = async (userId: number) => {
    setInvoiceLoadingUserId(userId);
    setDocumentError('');
    try {
      await eventService.generateParticipantInvoice(id, userId);
      await reload();
      onNotify?.({ type: 'success', message: t('services.invoiceGenerated') });
    } catch (err) {
      const apiError = err as ApiValidationError;
      setDocumentError(apiError.reason === 'event_not_payable'
        ? t('events.invoiceEventNotPayable')
        : apiError.reason === 'participant_cancelled'
          ? t('events.invoiceParticipantCancelled')
          : apiError.message || t('services.invoiceGenerateError'));
    } finally {
      setInvoiceLoadingUserId(null);
    }
  };

  const downloadInvoice = async (userId: number, invoiceNumber: string, format: 'pdf' | 'xml') => {
    setDocumentDownloadKey(`invoice-${userId}-${format}`);
    setDocumentError('');
    try {
      downloadBlob(await eventService.downloadParticipantInvoice(id, userId, format), `${format === 'xml' ? 'efactura' : 'factura'}-${invoiceNumber}.${format}`);
    } catch (err) {
      setDocumentError(err instanceof Error ? err.message : t('services.invoiceDownloadError'));
    } finally {
      setDocumentDownloadKey(null);
    }
  };

  const downloadReceipt = async (payment: ApiPayment) => {
    setDocumentDownloadKey(`receipt-${payment.id}`);
    setDocumentError('');
    try {
      downloadBlob(await paymentService.downloadReceipt(payment.id), `receipt-${payment.receipt_number ?? payment.id}.pdf`);
    } catch (err) {
      setDocumentError(err instanceof Error ? err.message : t('payments.receiptDownloadError'));
    } finally {
      setDocumentDownloadKey(null);
    }
  };

  const eventRequiresPayment = Boolean(occurrence?.event?.requires_payment);

  const downloadAttendancePdf = async () => {
    setAttendancePdfLoading(true);
    setAttendancePdfError('');
    try {
      downloadBlob(await eventService.downloadOccurrenceParticipantsPdf(id), `prezenta-eveniment-${id}.pdf`);
    } catch (err) {
      setAttendancePdfError(err instanceof Error ? err.message : t('events.attendancePdfDownloadError'));
    } finally {
      setAttendancePdfLoading(false);
    }
  };

  const linkButton = 'inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-900 hover:underline disabled:opacity-60';

  return (
    <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <h4 className="text-sm font-medium text-slate-900">{t('events.occurrenceParticipantsTitle', { date: occurrence?.occurrence_date ? formatDeviceDate(occurrence.occurrence_date) : '' })}</h4>
        <div className="flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => void loadOccurrencePayments()} disabled={paymentsLoading} title={t('events.refreshPayments')}><RefreshCw className={`h-4 w-4 ${paymentsLoading ? 'animate-spin' : ''}`} /><span className="hidden md:inline">{t('events.refreshPayments')}</span></Button>
          {permissions.canViewParticipants ? <Button size="sm" onClick={() => void downloadAttendancePdf()} disabled={attendancePdfLoading}><Download className="h-4 w-4" />{attendancePdfLoading ? t('common.loading') : t('events.downloadAttendancePdf')}</Button> : null}
          {permissions.canManageParticipants ? <Button size="sm" variant="primary" onClick={() => onShowAddChange(true)}><Plus className="h-4 w-4" />{t('events.addParticipant')}</Button> : null}
          <Button size="sm" variant="ghost" className="w-9 px-0" onClick={onClose} title={t('common.close')} aria-label={t('common.close')}><X className="h-4 w-4" /></Button>
        </div>
      </div>
      {showAdd ? <AddParticipantsPanel occurrenceId={id} event={occurrence?.event} availableSlots={occurrence?.available_places} onClose={() => onShowAddChange(false)} onSaved={(summaryMessage) => { onShowAddChange(false); void reload(); onParticipantsChanged?.(); if (summaryMessage) onNotify?.({ type: 'success', message: summaryMessage }); }} /> : null}
      {[error, attendancePdfError, documentError, paymentsError].some(Boolean) ? (
        <div className="space-y-2 px-4 pt-3">
          {[error, attendancePdfError, documentError, paymentsError].filter(Boolean).map((message) => <Alert key={message} tone="error">{message}</Alert>)}
        </div>
      ) : null}

      <div className="sm:overflow-x-auto">
        <DataTable minWidth="sm:min-w-full">
          <thead>
            <tr>
              <TableHeadCell>{t('users.user')}</TableHeadCell>
              <TableHeadCell>{t('common.status')}</TableHeadCell>
              <TableHeadCell>{t('events.paymentsAndDocuments')}</TableHeadCell>
              <TableHeadCell>{t('events.notes')}</TableHeadCell>
              <TableHeadCell align="right">{t('common.actions')}</TableHeadCell>
            </tr>
          </thead>
          <tbody>
            {participants.length ? participants.map((participant) => {
              const userId = participantUserId(participant);
              const modelId = participantPaymentModelId(participant);
              const participantPayments = modelId ? paymentsByParticipant.get(modelId) ?? [] : [];
              const draft = participantDrafts[userId] ?? { status: participant.status, notes: participant.notes ?? '' };
              const dirty = draft.status !== participant.status || draft.notes !== (participant.notes ?? '');
              const email = participant.user?.email ?? participant.email;

              return (
                <TableRow key={userId}>
                  <TableCell className="max-sm:rounded-t-lg max-sm:bg-slate-50">
                    <p className="font-medium text-slate-900">{participantName(participant)}</p>
                    {email ? <p className="text-xs text-slate-500">{email}</p> : null}
                    {participant.registered_at ? <p className="mt-0.5 text-xs text-slate-400">{t('users.registeredAt')}: {formatDeviceDateTime(participant.registered_at)}</p> : null}
                    {participant.access_override ? <span title={t('events.forcedParticipantHint')} className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800"><ShieldAlert className="h-3.5 w-3.5" />{t('events.forcedParticipant')}</span> : null}
                  </TableCell>
                  <TableCell label={t('common.status')}>{permissions.canManageParticipants ? <select value={draft.status} onChange={(e) => updateDraft(userId, { status: e.target.value as ParticipantStatus })} aria-label={t('common.status')} className="h-10 w-full rounded-lg sm:h-9 sm:w-auto border border-slate-200 bg-white px-3 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100">{participantStatuses.map((status) => <option key={status} value={status}>{t(`events.statuses.${status}`)}</option>)}</select> : <StatusBadge status={participant.status} />}</TableCell>
                  <TableCell label={t('events.paymentsAndDocuments')}>
                    <div className="space-y-1.5">
                      {participantPayments.length ? participantPayments.map((payment) => (
                        <div key={payment.id}>
                          <p className="text-xs text-slate-700"><span className="font-medium text-slate-900">{formatCurrency(payment.amount)}</span> · {paymentMethodLabel(payment)} · {formatApiDate(payment.paid_at)}</p>
                          {payment.status === 'confirmed' && payment.receipt_number ? (
                            <button onClick={() => void downloadReceipt(payment)} disabled={documentDownloadKey === `receipt-${payment.id}`} className={linkButton}><Download className="h-3.5 w-3.5" />{t('events.downloadReceipt', { number: payment.receipt_number })}</button>
                          ) : null}
                        </div>
                      )) : <p className="text-xs text-slate-400">{paymentsLoading ? t('events.loadingPayments') : t('events.noPayments')}</p>}
                      {eventRequiresPayment && participant.invoice_number ? (
                        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          <span className="font-medium text-slate-700">{t('events.invoiceLabel', { number: participant.invoice_number })}</span>
                          <button onClick={() => void downloadInvoice(userId, participant.invoice_number ?? '', 'pdf')} disabled={documentDownloadKey === `invoice-${userId}-pdf`} className={linkButton}><Download className="h-3.5 w-3.5" />{t('services.invoicePdf')}</button>
                          <button onClick={() => void downloadInvoice(userId, participant.invoice_number ?? '', 'xml')} disabled={documentDownloadKey === `invoice-${userId}-xml`} className={linkButton}><Download className="h-3.5 w-3.5" />{t('services.invoiceXml')}</button>
                        </p>
                      ) : null}
                      {eventRequiresPayment && !participant.invoice_number && permissions.canManageParticipants && participant.status !== 'cancelled' ? (
                        <button onClick={() => void generateInvoice(userId)} disabled={invoiceLoadingUserId === userId} className={linkButton}><FileText className="h-3.5 w-3.5" />{invoiceLoadingUserId === userId ? t('services.generatingInvoice') : t('services.generateInvoice')}</button>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell label={t('events.notes')}>{permissions.canManageParticipants ? <textarea value={draft.notes} onChange={(e) => updateDraft(userId, { notes: e.target.value })} rows={1} aria-label={t('events.notes')} className="block min-h-9 w-full rounded-lg sm:min-w-48 border border-slate-200 px-3 py-1.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100" /> : <span className="text-slate-600">{participant.notes || '-'}</span>}</TableCell>
                  <TableCell align="right" hideOnMobile={!permissions.canManageParticipants}>{permissions.canManageParticipants ? (
                    <div className="flex gap-2 sm:justify-end">
                      <Button size="sm" variant={dirty ? 'primary' : 'secondary'} className="h-10 flex-1 px-0 sm:h-auto sm:w-9 sm:flex-none" onClick={() => void saveParticipant(userId)} disabled={!dirty || savingParticipantId === userId} title={t('common.save')} aria-label={t('common.save')}><Save className="h-4 w-4" /></Button>
                      <Button size="sm" className="h-10 flex-1 px-0 sm:h-auto sm:w-9 sm:flex-none" onClick={() => setPaymentParticipant(participant)} title={t('events.addPayment')} aria-label={t('events.addPayment')}><CreditCard className="h-4 w-4" /></Button>
                      <Button size="sm" variant="danger" className="h-10 flex-1 px-0 sm:h-auto sm:w-9 sm:flex-none" onClick={() => void remove(userId)} title={t('common.delete')} aria-label={t('common.delete')}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  ) : null}</TableCell>
                </TableRow>
              );
            }) : <EmptyTableRow colSpan={5}>{loading ? t('common.loading') : t('events.noParticipants')}</EmptyTableRow>}
          </tbody>
        </DataTable>
      </div>

      {paymentParticipant ? <ParticipantPaymentModal participant={paymentParticipant} occurrence={occurrence} onClose={() => setPaymentParticipant(null)} onSaved={() => { setPaymentParticipant(null); void loadOccurrencePayments(); }} /> : null}
    </div>
  );
}
