import { Download, RefreshCw, Save, ShieldCheck, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, DataTable, EmptyTableRow, Input, SectionCard, Select, TableCell, TableHeadCell, TableRow, TableShell } from '../../primitives';
import { useAuth } from '../../../context/useAuth';
import { gdprService, type ConsentRecord, type GdprDataAccess, type GdprExport, type GdprRequest } from '../../../services/gdprService';
import type { NotificationChannel } from '../../../services/notificationService';
import { formatDeviceDateTime } from '../../../utils/erp/formatters';

type PrivacyPanelProps = {
  userId?: number;
  childId?: number;
  administrative?: boolean;
  canExport?: boolean;
  canProcess?: boolean;
};

const channels: NotificationChannel[] = ['sms', 'mail'];

function downloadBlob(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

function formatDate(value?: string | null) {
  return formatDeviceDateTime(value);
}

export function PrivacyPanel({ userId, childId, administrative = false, canExport = true, canProcess = true }: PrivacyPanelProps) {
  const { t } = useTranslation();
  const readOnly = Boolean(childId);
  // Members cannot rectify their own data: only an operator with gdpr.process edits it
  // (PATCH /users/{user}/privacy/rectification). The self-service view is read-only.
  const canRectify = administrative && Boolean(userId) && canProcess && !readOnly;
  const { user: authUser } = useAuth();
  canExport = readOnly ? false : canExport;
  canProcess = readOnly ? false : canProcess;
  const [data, setData] = useState<GdprDataAccess | null>(null);
  const [exportRecord, setExportRecord] = useState<GdprExport | null>(null);
  const [erasureRequest, setErasureRequest] = useState<GdprRequest | null>(null);
  const [rectification, setRectification] = useState({ first_name: '', last_name: '', email: '', phone: '' });
  const [currentPassword, setCurrentPassword] = useState('');
  const [consent, setConsent] = useState<{ purpose: string; channel: NotificationChannel; policy_version: string; granted: boolean }>({
    purpose: 'notifications',
    channel: 'mail',
    policy_version: '2026-08',
    granted: true,
  });
  const [requestIdToProcess, setRequestIdToProcess] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const nextData = await gdprService.access(userId, childId);
      setData(nextData);
      setRectification({
        first_name: nextData.profile.first_name ?? '',
        last_name: nextData.profile.last_name ?? '',
        email: nextData.profile.email ?? '',
        phone: nextData.profile.phone ?? '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nu am putut incarca datele GDPR.');
    } finally {
      setLoading(false);
    }
  }, [userId, childId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const createExport = async () => {
    if (!canExport) return;
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      setExportRecord(await gdprService.createExport(userId));
      setSuccess('Exportul a fost pornit.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nu am putut porni exportul.');
    } finally {
      setLoading(false);
    }
  };

  const refreshExport = async () => {
    if (!exportRecord) return;
    setLoading(true);
    setError('');
    try {
      setExportRecord(await gdprService.exportStatus(exportRecord.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nu am putut verifica exportul.');
    } finally {
      setLoading(false);
    }
  };

  const downloadExport = async () => {
    if (!exportRecord) return;
    setLoading(true);
    setError('');
    try {
      const blob = exportRecord.download_url ? await gdprService.downloadFromUrl(exportRecord.download_url) : await gdprService.downloadExport(exportRecord.id);
      downloadBlob(blob, 'personal-data.json');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nu am putut descarca exportul.');
    } finally {
      setLoading(false);
    }
  };

  // The API asks for `current_password` when an operator changes their own e-mail through
  // /users/{self}/privacy/rectification.
  const subjectIsSelf = authUser?.id !== undefined && Number(authUser.id) === userId;
  const requiresCurrentPassword = canRectify && subjectIsSelf
    && rectification.email.trim().toLowerCase() !== (data?.profile?.email ?? '').trim().toLowerCase();

  const saveRectification = async () => {
    if (!canRectify || !userId) return;
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      await gdprService.rectify(
        requiresCurrentPassword ? { ...rectification, current_password: currentPassword } : rectification,
        userId,
      );
      setCurrentPassword('');
      setSuccess('Datele au fost rectificate.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nu am putut rectifica datele.');
    } finally {
      setLoading(false);
    }
  };

  const recordConsent = async () => {
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      await gdprService.consent({ ...consent, source: administrative ? 'administrative' : 'self_service' }, userId);
      setSuccess('Consimtamantul a fost inregistrat.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nu am putut inregistra consimtamantul.');
    } finally {
      setLoading(false);
    }
  };

  const requestErasure = async () => {
    if (!window.confirm('Creezi o cerere de stergere GDPR?')) return;
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      const request = await gdprService.requestErasure(userId);
      setErasureRequest(request);
      setRequestIdToProcess(request.id);
      setSuccess('Cererea de stergere a fost creata.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nu am putut crea cererea de stergere.');
    } finally {
      setLoading(false);
    }
  };

  const processErasure = async () => {
    if (!canProcess || !requestIdToProcess.trim()) return;
    if (!window.confirm('Procesezi cererea de stergere GDPR?')) return;
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      setErasureRequest(await gdprService.processErasure(requestIdToProcess.trim()));
      setSuccess('Cererea de stergere a fost procesata.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nu am putut procesa cererea de stergere.');
    } finally {
      setLoading(false);
    }
  };

  const consents: ConsentRecord[] = data?.consents ?? [];

  return (
    <div className="space-y-6">
      {error ? <Alert tone="error">{error}</Alert> : null}
      {success ? <Alert tone="success">{success}</Alert> : null}

      <SectionCard title={administrative ? 'GDPR utilizator' : 'Confidentialitate'} action={<Button type="button" onClick={() => void loadData()} disabled={loading}><RefreshCw className="h-4 w-4" />Refresh</Button>}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Input label="Prenume" value={rectification.first_name} disabled={!canRectify} onChange={(event) => setRectification((prev) => ({ ...prev, first_name: event.target.value }))} />
          <Input label="Nume" value={rectification.last_name} disabled={!canRectify} onChange={(event) => setRectification((prev) => ({ ...prev, last_name: event.target.value }))} />
          <Input label="Email" type="email" value={rectification.email} disabled={!canRectify} onChange={(event) => setRectification((prev) => ({ ...prev, email: event.target.value }))} />
          <Input label="Telefon" value={rectification.phone} disabled={!canRectify} onChange={(event) => setRectification((prev) => ({ ...prev, phone: event.target.value }))} />
          {requiresCurrentPassword ? (
            <Input label="Parola curenta (necesara pentru schimbarea emailului)" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
          ) : null}
        </div>
        {!administrative ? <p className="mt-3 text-sm text-slate-500">{t('profile.dataCorrectionHint')}</p> : null}
        {!readOnly ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {canRectify ? <Button type="button" onClick={() => void saveRectification()} disabled={loading} variant="primary"><Save className="h-4 w-4" />Rectifica date</Button> : null}
            {canExport ? <Button type="button" onClick={() => void createExport()} disabled={loading}><Download className="h-4 w-4" />Creeaza export</Button> : null}
            <Button type="button" onClick={() => void requestErasure()} disabled={loading} variant="danger"><Trash2 className="h-4 w-4" />Cerere stergere</Button>
          </div>
        ) : null}
      </SectionCard>

      {exportRecord ? (
        <SectionCard title="Export date">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
            <div><p className="font-medium text-slate-900">#{exportRecord.id}</p><p className="text-slate-600">{exportRecord.status} - expira: {formatDate(exportRecord.expires_at)}</p></div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => void refreshExport()} disabled={loading}><RefreshCw className="h-4 w-4" />Status</Button>
              {exportRecord.status === 'ready' ? <Button type="button" onClick={() => void downloadExport()} disabled={loading} variant="primary"><Download className="h-4 w-4" />Download</Button> : null}
            </div>
          </div>
        </SectionCard>
      ) : null}

      <SectionCard title="Consimtaminte">
        {!readOnly ? (
          <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-5">
            <Input label="Scop" value={consent.purpose} onChange={(event) => setConsent((prev) => ({ ...prev, purpose: event.target.value }))} />
            <Select label="Canal" value={consent.channel} onChange={(event) => setConsent((prev) => ({ ...prev, channel: event.target.value as NotificationChannel }))}>
              {channels.map((channel) => <option key={channel} value={channel}>{channel}</option>)}
            </Select>
            <Input label="Versiune politica" value={consent.policy_version} onChange={(event) => setConsent((prev) => ({ ...prev, policy_version: event.target.value }))} />
            <Select label="Status" value={String(consent.granted)} onChange={(event) => setConsent((prev) => ({ ...prev, granted: event.target.value === 'true' }))}>
              <option value="true">Granted</option>
              <option value="false">Withdrawn</option>
            </Select>
            <div className="flex items-end"><Button type="button" onClick={() => void recordConsent()} disabled={loading} className="w-full"><ShieldCheck className="h-4 w-4" />Inregistreaza</Button></div>
          </div>
        ) : null}
        <TableShell>
          <DataTable minWidth="sm:min-w-[760px]">
            <thead><tr><TableHeadCell>Scop</TableHeadCell><TableHeadCell>Canal</TableHeadCell><TableHeadCell>Versiune</TableHeadCell><TableHeadCell>Status</TableHeadCell><TableHeadCell>Data</TableHeadCell></tr></thead>
            <tbody>
              {consents.length ? consents.map((item) => <TableRow key={item.id}><TableCell>{item.purpose}</TableCell><TableCell label={'Canal'}>{item.channel}</TableCell><TableCell label={'Versiune'}>{item.policy_version}</TableCell><TableCell label={'Status'}>{item.granted ? 'granted' : 'withdrawn'}</TableCell><TableCell label={'Data'}>{formatDate(item.occurred_at)}</TableCell></TableRow>) : <EmptyTableRow colSpan={5}>{loading ? 'Se incarca...' : 'Nu exista consimtaminte.'}</EmptyTableRow>}
            </tbody>
          </DataTable>
        </TableShell>
      </SectionCard>

      {administrative && canProcess ? (
        <SectionCard title="Procesare stergere">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
            <Input label="GDPR request id" value={requestIdToProcess} onChange={(event) => setRequestIdToProcess(event.target.value)} placeholder={erasureRequest?.id ?? 'uuid'} />
            <div className="flex items-end"><Button type="button" onClick={() => void processErasure()} disabled={loading || !requestIdToProcess.trim()} variant="danger">Proceseaza</Button></div>
          </div>
          {erasureRequest ? <pre className="mt-4 overflow-auto rounded-lg bg-slate-50 p-3 text-xs text-slate-700">{JSON.stringify(erasureRequest, null, 2)}</pre> : null}
        </SectionCard>
      ) : null}
    </div>
  );
}
