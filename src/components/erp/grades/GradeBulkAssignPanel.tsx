import { CheckCircle2, Save, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiClientError } from '../../../api/apiCore';
import type { ApiGrade } from '../../../services/ErpApiService';
import { gradeExamService, type GradeCandidate } from '../../../services/gradeExamService';
import { FilterInput, Input, SectionCard, Select, Textarea } from '../../primitives';

type Props = {
  grades: ApiGrade[];
  onDone: () => void | Promise<void>;
};

const PER_PAGE = 50;
const today = () => new Date().toISOString().slice(0, 10);
const fullName = (user: Pick<GradeCandidate, 'first_name' | 'last_name'>) => `${user.first_name ?? ''} ${user.last_name ?? ''}`.trim();

/** "Lipsește: 2 luni, 6 prezențe" from the candidate's missing amounts. */
function missingLabel(candidate: GradeCandidate, t: (key: string, options?: Record<string, unknown>) => string) {
  const parts = candidate.missing.map((key) => t(`grades.missing.${key}`, { count: candidate.missing_amounts[key] ?? 0 }));
  return t('grades.missingPrefix', { items: parts.join(', ') });
}

/**
 * Promovare în bloc după examen: lista vine din GET /grades/{id}/candidates (membrii cu gradul
 * anterior, cu eligibilitate), iar atribuirea e un singur POST /grades/{id}/assign, atomic.
 */
export function GradeBulkAssignPanel({ grades, onDone }: Props) {
  const { t } = useTranslation();
  const [gradeId, setGradeId] = useState('');
  const [obtainedAt, setObtainedAt] = useState(today);
  const [description, setDescription] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; rows: GradeCandidate[]; lastPage: number; total: number }>({ key: '', rows: [], lastPage: 1, total: 0 });
  // Selection survives paging and searching: keep the names for the confirmation and error messages.
  const [selected, setSelected] = useState<Map<number, string>>(() => new Map());
  const [running, setRunning] = useState(false);
  const [successCount, setSuccessCount] = useState<number | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  const grade = grades.find((item) => item.id === Number(gradeId)) ?? null;
  const requestKey = gradeId ? `${gradeId}|${page}|${debouncedSearch}|${reloadToken}` : '';
  const current = loaded.key === requestKey ? loaded : null;
  const candidates = current?.rows ?? [];
  const loading = Boolean(requestKey) && !current;
  const lastPage = current?.lastPage ?? 1;
  const total = current?.total ?? 0;

  useEffect(() => {
    const timer = window.setTimeout(() => { setDebouncedSearch(search.trim()); setPage(1); }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!requestKey) return;
    let cancelled = false;
    gradeExamService.candidates(Number(gradeId), { page, per_page: PER_PAGE, search: debouncedSearch || undefined })
      .then((payload) => {
        if (!cancelled) setLoaded({ key: requestKey, rows: payload.data ?? [], lastPage: payload.meta?.last_page ?? 1, total: payload.meta?.total ?? payload.data?.length ?? 0 });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoaded({ key: requestKey, rows: [], lastPage: 1, total: 0 });
        setErrors([err instanceof Error ? err.message : t('grades.candidatesLoadError')]);
      });
    return () => { cancelled = true; };
  }, [debouncedSearch, gradeId, page, requestKey, t]);

  const changeGrade = (value: string) => {
    setGradeId(value);
    setSelected(new Map());
    setPage(1);
    setSuccessCount(null);
    setErrors([]);
  };

  const toggle = (candidate: GradeCandidate) => setSelected((current) => {
    const next = new Map(current);
    if (next.has(candidate.id)) next.delete(candidate.id); else next.set(candidate.id, fullName(candidate));
    return next;
  });

  const selectEligible = () => setSelected((current) => {
    const next = new Map(current);
    candidates.filter((candidate) => candidate.eligible).forEach((candidate) => next.set(candidate.id, fullName(candidate)));
    return next;
  });

  const allVisibleSelected = candidates.length > 0 && candidates.every((candidate) => selected.has(candidate.id));
  const toggleAllVisible = () => setSelected((current) => {
    const next = new Map(current);
    candidates.forEach((candidate) => { if (allVisibleSelected) next.delete(candidate.id); else next.set(candidate.id, fullName(candidate)); });
    return next;
  });

  const submit = async () => {
    const ids = [...selected.keys()];
    if (!grade || ids.length === 0) return;
    if (!window.confirm(t('grades.bulkConfirm', { count: ids.length, grade: grade.name }))) return;

    setRunning(true); setSuccessCount(null); setErrors([]);
    try {
      const created = await gradeExamService.assign(grade.id, { user_ids: ids, obtained_at: obtainedAt, description: description.trim() || null });
      setSuccessCount(created.length);
      setSelected(new Map());
      setPage(1);
      setReloadToken((value) => value + 1);
      await onDone();
    } catch (err) {
      // Nothing was saved (atomic). Map `user_ids.N` back to member names.
      const fieldErrors = err instanceof ApiClientError ? err.errors ?? {} : {};
      const lines = Object.entries(fieldErrors).map(([key, messages]) => {
        const match = /^user_ids\.(\d+)$/.exec(key);
        const name = match ? selected.get(ids[Number(match[1])]) : null;
        return name ? `${name}: ${messages.join(' ')}` : messages.join(' ');
      });
      setErrors(lines.length ? lines : [err instanceof Error ? err.message : t('grades.historySaveError')]);
    } finally {
      setRunning(false);
    }
  };

  return (
    <SectionCard title={t('grades.bulkTitle')}>
      <p className="mb-4 text-sm text-slate-500">{t('grades.bulkHint')}</p>
      <div className="grid gap-3 md:grid-cols-3">
        <Select label={t('grades.targetGrade')} value={gradeId} onChange={(event) => changeGrade(event.target.value)}>
          <option value="">{t('grades.selectGrade')}</option>
          {grades.filter((item) => item.is_active).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </Select>
        <Input type="date" label={t('grades.obtainedAt')} max={today()} value={obtainedAt} onChange={(event) => setObtainedAt(event.target.value)} />
        <Textarea label={t('grades.description')} value={description} onChange={(event) => setDescription(event.target.value)} />
      </div>

      {grade ? (
        <>
          <p className="mt-3 text-xs text-slate-500">
            {[
              grade.min_months_in_previous_grade ? t('grades.ruleMonths', { count: grade.min_months_in_previous_grade }) : null,
              grade.min_attendances_since_previous_grade ? t('grades.ruleAttendances', { count: grade.min_attendances_since_previous_grade }) : null,
            ].filter(Boolean).join(' · ') || t('grades.noRules')}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <div className="w-full max-w-sm"><FilterInput value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('grades.bulkFilter')} /></div>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={selectEligible} disabled={!candidates.some((candidate) => candidate.eligible)} className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 px-3 py-2 text-sm font-medium text-emerald-700 disabled:opacity-50">
                <CheckCircle2 className="h-4 w-4" />{t('grades.selectEligible')}
              </button>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" className="h-5 w-5" checked={allVisibleSelected} onChange={toggleAllVisible} />
                {t('grades.bulkSelectAll')}
              </label>
            </div>
          </div>

          <div className="mt-3 max-h-96 divide-y overflow-y-auto rounded-lg border border-slate-200">
            {candidates.map((candidate) => (
              <label key={candidate.id} className="flex min-h-14 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-slate-50">
                <input type="checkbox" className="h-5 w-5" checked={selected.has(candidate.id)} onChange={() => toggle(candidate)} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-slate-900">{fullName(candidate)}</span>
                  <span className="block truncate text-xs text-slate-500">
                    {[candidate.current_grade ? t('grades.since', { grade: candidate.current_grade.name, date: candidate.current_grade_obtained_at ?? '' }) : t('grades.noGradeYet'), t('grades.attendancesSince', { count: candidate.attendances_since })].join(' · ')}
                  </span>
                </span>
                {candidate.eligible
                  ? <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">{t('grades.eligible')}</span>
                  : <span className="shrink-0 rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800">{missingLabel(candidate, t)}</span>}
              </label>
            ))}
            {!loading && candidates.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">{t('grades.noCandidates')}</p> : null}
            {loading ? <p className="py-6 text-center text-sm text-slate-500">{t('common.loading')}</p> : null}
          </div>
          <div className="mt-2 flex items-center justify-between text-sm text-slate-600">
            <span>{t('grades.candidatesTotal', { count: total })}</span>
            <span className="flex gap-2">
              <button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} className="rounded border px-3 py-1 disabled:opacity-40">&lt;</button>
              <span className="px-2 py-1">{page} / {lastPage}</span>
              <button type="button" disabled={page >= lastPage} onClick={() => setPage((value) => value + 1)} className="rounded border px-3 py-1 disabled:opacity-40">&gt;</button>
            </span>
          </div>
        </>
      ) : null}

      {successCount !== null ? <p className="mt-3 rounded-lg border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{t('grades.bulkResult', { count: successCount })}</p> : null}
      {errors.length > 0 ? (
        <div className="mt-3 rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">
          <p className="font-medium">{t('grades.bulkNothingSaved')}</p>
          <ul className="mt-1 list-disc pl-5">{errors.map((line) => <li key={line}>{line}</li>)}</ul>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
        <span className="text-sm text-slate-600"><Users className="mr-1 inline h-4 w-4" />{t('grades.bulkSelected', { count: selected.size })}</span>
        <button onClick={() => void submit()} disabled={running || !grade || selected.size === 0} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
          <Save className="mr-2 inline h-4 w-4" />{running ? t('common.saving', { defaultValue: '...' }) : t('grades.bulkSubmit')}
        </button>
      </div>
    </SectionCard>
  );
}
