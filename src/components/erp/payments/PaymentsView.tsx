import { ChevronLeft, ChevronRight, Download, Plus, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, ButtonLink, DataTable, EmptyTableRow, SectionCard, Select, StatusBadge, TableCell, TableHeadCell, TableRow, TableShell } from '../../primitives';
import type { ApiPayment } from '../../../services/ErpApiService';
import type { PaymentsViewProps } from '../shared/types';
import { formatApiDate, formatCurrency, paymentMethodLabel } from '../../../utils/erp/formatters';
import { paymentService } from '../../../services/paymentService';
import { useAuth } from '../../../context/useAuth';

const defaultMeta = { current_page: 1, last_page: 1, per_page: 15, total: 0 };

function normalizeMeta<T>(payload: { data: T[]; meta?: typeof defaultMeta; current_page?: number; last_page?: number; per_page?: number; total?: number }) {
  return {
    current_page: payload.meta?.current_page ?? payload.current_page ?? defaultMeta.current_page,
    last_page: payload.meta?.last_page ?? payload.last_page ?? defaultMeta.last_page,
    per_page: payload.meta?.per_page ?? payload.per_page ?? defaultMeta.per_page,
    total: payload.meta?.total ?? payload.total ?? payload.data.length,
  };
}

const linkClass = 'font-medium text-indigo-700 hover:text-indigo-900 hover:underline';

function adminLabel(payment: ApiPayment) {
  const admin = payment.admin;
  if (!admin) return payment.admin_name || '-';
  const name = 'name' in admin ? admin.name : undefined;
  return name || `${admin.first_name ?? ''} ${admin.last_name ?? ''}`.trim() || admin.email || payment.admin_name || '-';
}

function payerName(payment: ApiPayment) {
  return `${payment.first_name ?? ''} ${payment.last_name ?? ''}`.trim() || '-';
}

function clientName(payment: ApiPayment) {
  return `${payment.client_first_name ?? ''} ${payment.client_last_name ?? ''}`.trim();
}

/** Where the paid item (service assignment / event participation) can be opened, when it still exists. */
function payableLink(payment: ApiPayment) {
  if (payment.model_type === 'service_user' && payment.service_id) return `/erp/services/${payment.service_id}/members`;
  if (payment.model_type === 'event_occurrence_user' && payment.event_id) return `/erp/events/${payment.event_id}`;
  return null;
}

export function PaymentsView(props: PaymentsViewProps) {
  void props;
  const { t } = useTranslation();
  const { hasAnyRight } = useAuth();
  const canViewPayments = hasAnyRight(['payments.view', 'payments.manage']);
  const canManagePayments = hasAnyRight(['payments.create', 'payments.update', 'payments.manage']);
  const [payments, setPayments] = useState<ApiPayment[]>([]);
  const [meta, setMeta] = useState(defaultMeta);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(15);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success] = useState('');
  const [receiptLoadingId, setReceiptLoadingId] = useState<number | null>(null);

  const loadPayments = useCallback(async (nextPage = page, nextPerPage = perPage) => {
    setLoading(true);
    setError('');
    try {
      const payload = await paymentService.listPaginated(nextPage, nextPerPage);
      setPayments(payload.data);
      const nextMeta = normalizeMeta(payload);
      setMeta(nextMeta);
      setPage(nextMeta.current_page);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('payments.loadError'));
      setPayments([]);
      setMeta(defaultMeta);
    } finally {
      setLoading(false);
    }
  }, [page, perPage, t]);

  const downloadReceipt = async (payment: ApiPayment) => {
    setReceiptLoadingId(payment.id);
    setError('');
    try {
      const blob = await paymentService.downloadReceipt(payment.id);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `receipt-${payment.receipt_number ?? payment.id}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('payments.receiptDownloadError'));
    } finally {
      setReceiptLoadingId(null);
    }
  };

  useEffect(() => {
    if (!canViewPayments) return;
    void loadPayments(1, perPage);
  }, [canViewPayments, loadPayments, perPage]);

  if (!canViewPayments) {
    return <SectionCard title={t('payments.title')}><Alert>{t('payments.missingRight')}</Alert></SectionCard>;
  }

  return (
    <div className="space-y-6">
      {error ? <Alert tone="error">{error}</Alert> : null}
      {success ? <Alert tone="success">{success}</Alert> : null}
      <SectionCard title={t('payments.title')} action={<>{canManagePayments ? <ButtonLink to="/erp/payments/new" variant="primary"><Plus className="h-4 w-4" />{t('payments.add')}</ButtonLink> : null}<Button onClick={() => void loadPayments(page, perPage)} disabled={loading}><RefreshCw className="h-4 w-4" />{t('common.refresh')}</Button></>}>
        <div className="mb-4 grid grid-cols-1 items-end gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-[160px_1fr]">
          <Select label={t('users.perPage')} value={perPage} onChange={(event) => { const value = Number(event.target.value); setPerPage(value); setPage(1); void loadPayments(1, value); }}>
            {[10, 15, 25, 50].map((value) => <option key={value} value={value}>{value}</option>)}
          </Select>
          <span className="pb-2 text-sm font-medium text-slate-600">{loading ? t('common.loading') : t('payments.showingCount', { count: payments.length, total: meta.total })}</span>
        </div>
        <TableShell>
          <DataTable minWidth="sm:min-w-[900px]">
            <thead><tr><TableHeadCell>{t('payments.client')}</TableHeadCell><TableHeadCell>{t('payments.paidFor')}</TableHeadCell><TableHeadCell align="right">{t('payments.amount')}</TableHeadCell><TableHeadCell>{t('payments.method')}</TableHeadCell><TableHeadCell>{t('common.status')}</TableHeadCell><TableHeadCell>{t('payments.paidAt')}</TableHeadCell><TableHeadCell>{t('payments.receipt')}</TableHeadCell><TableHeadCell>{t('payments.recordedBy')}</TableHeadCell></tr></thead>
            <tbody>{payments.length ? payments.map((payment) => {
              const payer = payerName(payment);
              const client = clientName(payment);
              const payableTo = payableLink(payment);
              const payableText = payment.payable_description || t(payment.model_type === 'event_occurrence_user' ? 'payments.eventParticipation' : 'payments.serviceAssignment');
              const canDownloadReceipt = payment.status === 'confirmed' && Boolean(payment.receipt_number);

              return <TableRow key={payment.id}>
                <TableCell label={t('payments.client')}>
                  {payment.client_user_id ? <Link to={`/erp/members/${payment.client_user_id}`} className={linkClass} title={t('payments.openMember')}>{payer}</Link> : <span className="font-medium text-slate-900">{payer}</span>}
                  {client && client !== payer ? <p className="text-xs text-slate-500">{t('payments.forClient', { name: client })}</p> : null}
                </TableCell>
                <TableCell label={t('payments.paidFor')}>
                  {payableTo ? <Link to={payableTo} className={linkClass}>{payableText}</Link> : <span className="text-slate-700">{payableText}</span>}
                </TableCell>
                <TableCell label={t('payments.amount')} align="right" className="whitespace-nowrap font-semibold text-slate-900">{formatCurrency(payment.amount)}</TableCell>
                <TableCell label={t('payments.method')}>{paymentMethodLabel(payment)}</TableCell>
                <TableCell label={t('common.status')}>
                  {payment.status ? <StatusBadge status={payment.status} /> : '-'}
                  {payment.failure_reason ? <p className="mt-1 text-xs text-red-600">{payment.failure_reason}</p> : null}
                </TableCell>
                <TableCell label={t('payments.paidAt')} className="whitespace-nowrap">{formatApiDate(payment.paid_at)}</TableCell>
                <TableCell label={t('payments.receipt')}>
                  {canDownloadReceipt ? <button type="button" onClick={() => void downloadReceipt(payment)} disabled={receiptLoadingId === payment.id} className={`inline-flex items-center gap-1 disabled:opacity-60 ${linkClass}`} title={t('payments.downloadReceipt')}><Download className="h-4 w-4" />{payment.receipt_number}</button> : <span className="text-slate-400">-</span>}
                </TableCell>
                <TableCell label={t('payments.recordedBy')} className="text-slate-600">{adminLabel(payment)}</TableCell>
              </TableRow>;
            }) : <EmptyTableRow colSpan={8}>{loading ? t('payments.loadingList') : t('payments.empty')}</EmptyTableRow>}</tbody>
          </DataTable>
        </TableShell>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <Button onClick={() => { const next = Math.max(1, page - 1); setPage(next); void loadPayments(next, perPage); }} disabled={loading || page <= 1}><ChevronLeft className="h-4 w-4" />{t('common.previous')}</Button>
          <Button onClick={() => { const next = Math.min(meta.last_page, page + 1); setPage(next); void loadPayments(next, perPage); }} disabled={loading || page >= meta.last_page}>{t('common.next')}<ChevronRight className="h-4 w-4" /></Button>
        </div>
      </SectionCard>
    </div>
  );
}
