import { BadgeEuro, CalendarDays, Loader2, Search, UserCheck, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { cn } from '../../utils/ui/cn';
import { useGlobalSearch, type GlobalSearchCategory, type GlobalSearchResult } from './useGlobalSearch';

const CATEGORY_ICONS: Record<GlobalSearchCategory, LucideIcon> = {
  users: Users,
  administrators: UserCheck,
  events: CalendarDays,
  services: BadgeEuro,
};

type GlobalSearchProps = {
  variant: 'desktop' | 'mobile';
  inputRef?: RefObject<HTMLInputElement | null>;
  autoFocus?: boolean;
  // Called on Escape when the dropdown is already closed (mobile: closes the search panel).
  onDismiss?: () => void;
  // Called after a result was opened.
  onNavigate?: () => void;
};

export function GlobalSearch({ variant, inputRef, autoFocus, onDismiss, onNavigate }: GlobalSearchProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { query, setQuery, reset, groups, loading, searched, isSearchable } = useGlobalSearch();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const baseId = useId();
  const listboxId = `${baseId}-listbox`;

  const flatResults = useMemo(() => groups.flatMap((group) => group.items), [groups]);
  const indexByKey = useMemo(() => new Map(flatResults.map((result, index) => [result.key, index])), [flatResults]);
  const optionId = (index: number) => `${baseId}-option-${index}`;
  // Results are replaced asynchronously; clamp instead of resetting state in an effect.
  const currentIndex = activeIndex < flatResults.length ? activeIndex : -1;
  const showDropdown = open && isSearchable;

  useEffect(() => {
    if (!showDropdown) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [showDropdown]);

  const openResult = (result: GlobalSearchResult) => {
    navigate(result.to);
    setOpen(false);
    setActiveIndex(-1);
    reset();
    onNavigate?.();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (showDropdown) {
        setOpen(false);
        setActiveIndex(-1);
      } else {
        onDismiss?.();
      }
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!flatResults.length) return;
      event.preventDefault();
      setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((currentIndex + step + flatResults.length) % flatResults.length);
      return;
    }
    if (event.key === 'Enter' && showDropdown && currentIndex >= 0) {
      event.preventDefault();
      openResult(flatResults[currentIndex]);
    }
  };

  return (
    <div ref={containerRef} className={cn('relative', variant === 'desktop' ? 'xl:w-80' : 'w-full')}>
      <div className={cn(
        'flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 transition focus-within:border-indigo-300 focus-within:bg-white focus-within:ring-4 focus-within:ring-indigo-100/70',
        variant === 'desktop' ? 'h-10' : 'h-11',
      )}>
        <Search className="h-4 w-4 shrink-0 text-slate-400" />
        <input
          ref={inputRef}
          type="search"
          autoFocus={autoFocus}
          role="combobox"
          aria-label={t('header.search', 'Cauta')}
          aria-autocomplete="list"
          aria-expanded={showDropdown}
          aria-controls={listboxId}
          aria-activedescendant={showDropdown && currentIndex >= 0 ? optionId(currentIndex) : undefined}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400"
          placeholder={t('header.searchPlaceholder')}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(-1);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
        />
      </div>
      {showDropdown ? (
        <div className={cn(
          'absolute left-0 right-0 top-full z-30 mt-2 max-h-[70vh] overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg',
          variant === 'desktop' && 'min-w-[20rem]',
        )}>
          {loading ? (
            <div role="status" className="flex items-center gap-2 px-3.5 py-3 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />{t('header.searchLoading')}
            </div>
          ) : null}
          {!loading && searched && groups.length === 0 ? (
            <div role="status" className="px-3.5 py-3 text-sm text-slate-500">{t('header.searchNoResults')}</div>
          ) : null}
          <div id={listboxId} role="listbox" aria-label={t('header.search', 'Cauta')}>
            {!loading ? groups.map((group) => {
              const Icon = CATEGORY_ICONS[group.category];
              const headerId = `${baseId}-group-${group.category}`;
              return (
                <div key={group.category} role="group" aria-labelledby={headerId} className="py-1">
                  <div id={headerId} role="presentation" className="flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">
                    <Icon className="h-3.5 w-3.5" />{t(`header.searchCategories.${group.category}`)}
                  </div>
                  {group.items.map((result) => {
                    const index = indexByKey.get(result.key) ?? -1;
                    const active = index === currentIndex;
                    return (
                      <div
                        key={result.key}
                        id={optionId(index)}
                        role="option"
                        aria-selected={active}
                        className={cn('cursor-pointer px-3.5 py-2', active ? 'bg-indigo-50' : 'hover:bg-slate-50')}
                        onMouseDown={(event) => event.preventDefault()}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => openResult(result)}
                      >
                        <p className="truncate text-sm font-medium text-slate-900">{result.primary}</p>
                        {result.secondary ? <p className="truncate text-xs text-slate-500">{result.secondary}</p> : null}
                      </div>
                    );
                  })}
                </div>
              );
            }) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
