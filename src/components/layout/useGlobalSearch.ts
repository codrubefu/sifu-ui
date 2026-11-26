import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/useAuth';
import { erpApiService, type ApiService, type ApiUser } from '../../services/ErpApiService';
import { eventService, type EventItem } from '../../services/eventService';
import { formatCurrency, formatDeviceDate } from '../../utils/erp/formatters';

export type GlobalSearchCategory = 'users' | 'administrators' | 'events' | 'services';

export type GlobalSearchResult = {
  key: string;
  category: GlobalSearchCategory;
  primary: string;
  secondary: string;
  to: string;
};

export type GlobalSearchGroup = {
  category: GlobalSearchCategory;
  items: GlobalSearchResult[];
};

const MIN_QUERY_LENGTH = 2;
const DEBOUNCE_MS = 300;
const RESULTS_PER_CATEGORY = 3;

// Rights mirror the backend route middleware (`right:` in sifu-api/routes/user.php,
// event.php, service.php) for the list endpoints queried below.
const CATEGORY_RIGHTS: Record<GlobalSearchCategory, string[]> = {
  users: ['users.view', 'users.manage'],
  administrators: ['users.view', 'users.manage'],
  events: ['events.view', 'events.manage'],
  services: ['services.view', 'services.manage'],
};

const CATEGORY_ORDER: GlobalSearchCategory[] = ['users', 'administrators', 'events', 'services'];

function userName(user: ApiUser) {
  return `${user.first_name ?? ''} ${user.last_name ?? ''}`.trim() || user.email || user.phone || `#${user.id}`;
}

function userContact(user: ApiUser) {
  return [user.email, user.phone].filter(Boolean).join(' · ');
}

function listUrl(path: string, query: string) {
  return `${path}?${new URLSearchParams({ search: query }).toString()}`;
}

async function searchCategory(category: GlobalSearchCategory, query: string): Promise<GlobalSearchResult[]> {
  const params = { search: query, per_page: RESULTS_PER_CATEGORY };

  if (category === 'users' || category === 'administrators') {
    const payload = await erpApiService.listPaginated<ApiUser>(category === 'users' ? 'clients' : 'administrators', params);
    return payload.data.slice(0, RESULTS_PER_CATEGORY).map((user) => ({
      key: `${category}-${user.id}`,
      category,
      primary: userName(user),
      secondary: userContact(user),
      // Members have a detail route; administrators only have the list screen.
      to: category === 'users' ? `/erp/members/${user.id}` : listUrl('/erp/admins', query),
    }));
  }

  if (category === 'events') {
    const payload = await eventService.getEvents(params);
    const events: EventItem[] = Array.isArray(payload) ? payload : payload.data ?? [];
    return events.slice(0, RESULTS_PER_CATEGORY).map((event) => ({
      key: `events-${event.id}`,
      category,
      primary: event.title,
      secondary: [event.category?.name, event.start_date ? formatDeviceDate(event.start_date) : ''].filter(Boolean).join(' · '),
      to: `/erp/events/${event.id}`,
    }));
  }

  const services = await erpApiService.list<ApiService>('services', params);
  return services.slice(0, RESULTS_PER_CATEGORY).map((service) => ({
    key: `services-${service.id}`,
    category,
    primary: service.name,
    secondary: formatCurrency(service.price, service.currency),
    // Services have no detail page; open the list filtered by the query.
    to: listUrl('/erp/services', query),
  }));
}

export function useGlobalSearch() {
  const { hasAnyRight } = useAuth();
  const [query, setQueryState] = useState('');
  const [groups, setGroups] = useState<GlobalSearchGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const runSearch = useCallback(async (term: string, requestId: number) => {
    const categories = CATEGORY_ORDER.filter((category) => hasAnyRight(CATEGORY_RIGHTS[category]));
    // Each category fails independently: a rejected request just hides that group.
    const settled = await Promise.allSettled(categories.map((category) => searchCategory(category, term)));
    if (requestId !== requestIdRef.current) return;

    setGroups(categories
      .map((category, index) => {
        const result = settled[index];
        return { category, items: result.status === 'fulfilled' ? result.value : [] };
      })
      .filter((group) => group.items.length > 0));
    setLoading(false);
    setSearched(true);
  }, [hasAnyRight]);

  const setQuery = useCallback((value: string) => {
    setQueryState(value);
    if (timerRef.current) clearTimeout(timerRef.current);
    requestIdRef.current += 1;
    const requestId = requestIdRef.current;
    const term = value.trim();

    setGroups([]);
    setSearched(false);
    if (term.length < MIN_QUERY_LENGTH) {
      setLoading(false);
      return;
    }

    setLoading(true);
    timerRef.current = setTimeout(() => {
      void runSearch(term, requestId);
    }, DEBOUNCE_MS);
  }, [runSearch]);

  const reset = useCallback(() => setQuery(''), [setQuery]);

  return {
    query,
    setQuery,
    reset,
    groups,
    loading,
    searched,
    isSearchable: query.trim().length >= MIN_QUERY_LENGTH,
  };
}
