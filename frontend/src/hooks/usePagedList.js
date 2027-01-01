import { useCallback, useEffect, useRef, useState } from 'react';

const PAGE_SIZE = 100;

/**
 * Loads a list page by page and starts again whenever the filters change.
 * @param {function} fetchPage - called with { ...filters, skip, limit }
 * @param {object} filters     - query parameters; empty values are left out
 * @param {{ enabled: boolean, onError: function }} options
 */
export function usePagedList(fetchPage, filters, { enabled, onError }) {
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [hasMore, setHasMore] = useState(false);
    const requestRef = useRef(0);
    const filterKey = JSON.stringify(filters);

    const load = useCallback(async (skip = 0) => {
        const requestId = ++requestRef.current;
        setLoading(true);
        try {
            const active = Object.fromEntries(Object.entries(JSON.parse(filterKey)).filter(([, value]) => value));
            const { data } = await fetchPage({ ...active, skip, limit: PAGE_SIZE });
            if (requestId !== requestRef.current) return; // newer filters replaced this request
            setRows((current) => {
                if (skip === 0) return data;
                const known = new Set(current.map((entry) => entry.id));
                return [...current, ...data.filter((entry) => !known.has(entry.id))];
            });
            setHasMore(data.length === PAGE_SIZE);
        } catch (error) {
            if (requestId === requestRef.current) onError(error);
        } finally {
            if (requestId === requestRef.current) setLoading(false);
        }
    }, [fetchPage, filterKey, onError]);

    useEffect(() => {
        if (enabled) load();
    }, [enabled, load]);

    return { rows, loading, hasMore, reload: load, loadMore: () => load(rows.length) };
}
