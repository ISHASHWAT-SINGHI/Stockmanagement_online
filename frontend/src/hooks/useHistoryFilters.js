import { useState } from 'react';
import { toInputDate } from '../utils/format';
import { useDebouncedValue } from './useDebouncedValue';

const emptyFilters = { search: '', payment: '', range: '', from: '', to: '' };

function getRangeDates({ range, from, to }) {
    const today = new Date();
    if (range === 'today') return [toInputDate(today), toInputDate(today)];
    if (range === 'week') return [toInputDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6)), toInputDate(today)];
    if (range === 'month') return [toInputDate(new Date(today.getFullYear(), today.getMonth(), 1)), toInputDate(today)];
    if (range === 'custom') return [from, to];
    return ['', ''];
}

export function useHistoryFilters() {
    const [filters, setFilters] = useState(emptyFilters);
    const search = useDebouncedValue(filters.search.trim());
    const [dateFrom, dateTo] = getRangeDates(filters);

    return {
        filters,
        setFilter: (key, value) => setFilters((current) => ({ ...current, [key]: value })),
        clearFilters: () => setFilters(emptyFilters),
        isFiltered: Object.values(filters).some(Boolean),
        query: { search, payment: filters.payment, date_from: dateFrom, date_to: dateTo },
    };
}
