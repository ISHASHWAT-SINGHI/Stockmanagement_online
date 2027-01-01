import { Search } from 'lucide-react';

export default function HistoryFilters({ history, searchLabel, showPayment = false }) {
    const { filters, setFilter, clearFilters, isFiltered } = history;
    const bind = (key) => ({ value: filters[key], onChange: (event) => setFilter(key, event.target.value) });

    return (
        <div className="list-toolbar">
            <div className="search-field">
                <Search size={16} />
                <input type="search" aria-label={searchLabel} placeholder={searchLabel} {...bind('search')} />
            </div>
            {showPayment && (
                <select aria-label="Payment status" {...bind('payment')}>
                    <option value="">Paid and unpaid</option>
                    <option value="paid">Paid</option>
                    <option value="unpaid">With amount due</option>
                </select>
            )}
            <select aria-label="Date range" {...bind('range')}>
                <option value="">Any date</option>
                <option value="today">Today</option>
                <option value="week">Last 7 days</option>
                <option value="month">This month</option>
                <option value="custom">Choose dates</option>
            </select>
            {filters.range === 'custom' && (
                <>
                    <input type="date" aria-label="From date" max={filters.to || undefined} {...bind('from')} />
                    <input type="date" aria-label="To date" min={filters.from || undefined} {...bind('to')} />
                </>
            )}
            {isFiltered && <button type="button" className="btn btn-ghost" onClick={clearFilters}>Clear</button>}
        </div>
    );
}
