'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { appointmentQueueFiltersSchema, type AppointmentQueueFilters } from '@/lib/validations/service-appointments';

type QueueFilterChanges = Partial<Pick<AppointmentQueueFilters, 'status' | 'branchId' | 'date' | 'search'>>;

function setParam(url: URL, key: string, value: string) {
  if (value) url.searchParams.set(key, value);
  else url.searchParams.delete(key);
}

function writeFilters(filters: AppointmentQueueFilters) {
  const url = new URL(window.location.href);
  url.searchParams.set('view', 'history');
  setParam(url, 'status', filters.status);
  setParam(url, 'q', filters.search);
  setParam(url, 'branch', filters.branchId);
  setParam(url, 'date', filters.date);
  url.searchParams.delete('page');
  window.history.replaceState(null, '', url);
}

export function navigateAppointmentPage(page: number, replace = false) {
  const url = new URL(window.location.href);
  setParam(url, 'page', page > 1 ? String(page) : '');
  if (replace) window.history.replaceState(null, '', url);
  else window.history.pushState(null, '', url);
}

export function useAppointmentQueueUrl() {
  const params = useSearchParams();
  const filters = useMemo(() => {
    const search = params.get('q')?.trim().slice(0, 100) ?? '';
    const view = params.get('view') ?? 'attention';
    return appointmentQueueFiltersSchema.parse({
      view: 'history',
      status: params.get('status') ?? (view === 'attention' && !search ? 'requested' : ''),
      search,
      branchId: params.get('branch') ?? '',
      date: params.get('date') ?? '',
      page: params.get('page') ?? undefined,
    });
  }, [params]);
  const [draft, setDraft] = useState<{ source: string; value: string } | null>(null);
  const searchValue = draft?.source === filters.search ? draft.value : filters.search;

  useEffect(() => {
    const search = searchValue.trim();
    if (search === filters.search) return;
    const timer = window.setTimeout(() => {
      setDraft(null);
      writeFilters({ ...filters, search });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [filters, searchValue]);

  return {
    tabParam: params.get('tab'),
    filters,
    searchValue,
    setSearchValue: (value: string) => setDraft({ source: filters.search, value }),
    changeFilters: (changes: QueueFilterChanges) => {
      setDraft(null);
      writeFilters({ ...filters, search: searchValue.trim(), ...changes });
    },
  };
}
