import React, { useState } from 'react';
import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../../utils/ui/cn';
import { Button } from '../actions/Button';

/*
 * Compact list filter zone. Standard for every ERP list/table filter row:
 * one wrapping row on desktop (column on mobile), all controls h-9, tiny labels,
 * aligned on items-end, actions pushed to the right. Secondary filters go in `more`.
 */

const controlClass = 'h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-950 outline-none transition-colors placeholder:text-slate-400 hover:border-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500';

const widthClasses = {
  search: 'sm:min-w-[14rem] sm:flex-1 sm:basis-56 lg:max-w-md',
  xs: 'sm:w-24',
  sm: 'sm:w-36',
  md: 'sm:w-44',
  lg: 'sm:w-56',
} as const;

export type FilterFieldWidth = keyof typeof widthClasses;

type FilterFieldProps = {
  label: string;
  /** `search` is the wide, flexible main field; the rest are fixed widths on desktop. */
  width?: FilterFieldWidth;
  /** Keeps the label for screen readers only (use with a placeholder). */
  hideLabel?: boolean;
  className?: string;
  children: React.ReactNode;
};

export function FilterField({ label, width = 'md', hideLabel = false, className, children }: FilterFieldProps) {
  return (
    <label className={cn('block w-full sm:w-auto', widthClasses[width], className)}>
      <span className={hideLabel ? 'sr-only' : 'mb-1 block truncate text-[0.6875rem] font-medium leading-4 text-slate-500'}>{label}</span>
      {children}
    </label>
  );
}

export function FilterInput({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(controlClass, className)} />;
}

export function FilterSelect({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cn(controlClass, 'pr-7', className)}>{children}</select>;
}

type FilterBarProps = {
  /** Primary filters, always visible (put the text search first, `width="search"`). */
  children: React.ReactNode;
  /** Secondary filters, shown under a "More filters" toggle. */
  more?: React.ReactNode;
  /** Number of active filters inside `more`; shown as a badge on the toggle. */
  moreActiveCount?: number;
  /** Right-aligned actions on the same row (Search, Add...). Use `Button size="sm"`. */
  actions?: React.ReactNode;
  /** When provided and `hasActiveFilters` is true, a "Reset filters" button is shown. */
  onReset?: () => void;
  hasActiveFilters?: boolean;
  className?: string;
};

export function FilterBar({ children, more, moreActiveCount = 0, actions, onReset, hasActiveFilters = false, className }: FilterBarProps) {
  const { t } = useTranslation();
  const [moreOpen, setMoreOpen] = useState(false);
  const showReset = Boolean(onReset) && hasActiveFilters;

  return (
    <div className={cn('rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5', className)}>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
        {children}
        {more || showReset || actions ? (
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            {more ? (
              <Button size="sm" onClick={() => setMoreOpen((open) => !open)} aria-expanded={moreOpen} className={moreOpen ? 'border-indigo-200 bg-indigo-50 text-indigo-700' : undefined}>
                <SlidersHorizontal className="h-4 w-4" />{t('common.moreFilters')}
                {moreActiveCount > 0 ? <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-indigo-600 px-1.5 text-[0.6875rem] font-semibold text-white">{moreActiveCount}</span> : null}
              </Button>
            ) : null}
            {showReset ? (
              <Button size="sm" variant="ghost" onClick={onReset}>
                <RotateCcw className="h-4 w-4" />{t('common.resetFilters')}
              </Button>
            ) : null}
            {actions}
          </div>
        ) : null}
      </div>
      {more && moreOpen ? (
        <div className="mt-2 flex flex-col gap-2 border-t border-slate-200 pt-2 sm:flex-row sm:flex-wrap sm:items-end">
          {more}
        </div>
      ) : null}
    </div>
  );
}
