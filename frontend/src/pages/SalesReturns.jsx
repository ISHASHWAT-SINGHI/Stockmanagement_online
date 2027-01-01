import { useEffect, useMemo, useRef, useState } from 'react';
import { ReceiptText, Save, Search } from 'lucide-react';
import { createSalesReturn, getSale, getSales, getSalesReturns } from '../api';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useToast } from '../hooks/useToast';
import { formatCurrency, toInputDate } from '../utils/format';
import ModuleTabs from '../components/ModuleTabs';

function getApiErrorMessage(error, fallback) {
    const message = error?.response?.data?.detail || error?.message || fallback;
    const requestId = error?.response?.headers?.['x-request-id'] || error?.response?.data?.request_id;
    return requestId ? `${message} (Ref: ${requestId})` : message;
}

const salesTabs = [
    { label: 'New Bill', path: '/sales', end: true },
    { label: 'Bill History', path: '/sales/history' },
    { label: 'Sales Returns', path: '/sales-returns' },
];

// Screen options and what the API stores for each (settlement_type + refund_mode).
const SETTLEMENT_OPTIONS = [
    { label: 'Cash Refund', settlement_type: 'Refund', refund_mode: 'Cash' },
    { label: 'UPI Refund', settlement_type: 'Refund', refund_mode: 'UPI' },
    { label: 'Adjust Against Due', settlement_type: 'Adjust Outstanding', refund_mode: null },
    { label: 'Customer Credit / Store Credit', settlement_type: 'Credit Note', refund_mode: null },
    { label: 'No Refund', settlement_type: 'No Refund', refund_mode: null },
];
const DEFAULT_SETTLEMENT = 'Customer Credit / Store Credit';

function getSettlementLabel(entry) {
    const match = SETTLEMENT_OPTIONS.find(option => (
        option.settlement_type === entry.settlement_type && option.refund_mode === (entry.refund_mode || null)
    ));
    if (match) return match.label;
    return entry.refund_mode ? `${entry.refund_mode} Refund` : entry.settlement_type;
}

const BILL_RESULTS = 30;

// A date such as 30/12/2026 finds that day's bills; anything else is a text search.
function getBillQuery(text) {
    const match = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (!match) return text ? { search: text } : {};
    const day = `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
    return { date_from: day, date_to: day };
}

function getBillCustomerLabel(bill) {
    if (bill?.customer?.name) return bill.customer.name;
    if (bill?.customer_id) return `Customer #${bill.customer_id}`;
    return 'Walk-in Customer';
}

export default function SalesReturns() {
    const { addToast } = useToast();
    const formRef = useRef(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [salesReturns, setSalesReturns] = useState([]);
    const [bills, setBills] = useState([]);
    const [billsLoading, setBillsLoading] = useState(true);
    const [selectedBillId, setSelectedBillId] = useState('');
    const [selectedBill, setSelectedBill] = useState(null);
    const [billSearch, setBillSearch] = useState('');
    const [returnDate, setReturnDate] = useState(toInputDate());
    const [settlementType, setSettlementType] = useState(DEFAULT_SETTLEMENT);
    const [reason, setReason] = useState('');
    const [notes, setNotes] = useState('');
    const [itemForms, setItemForms] = useState({});

    const load = async () => {
        setLoading(true);
        try {
            const response = await getSalesReturns();
            setSalesReturns(response.data);
        } catch (error) {
            addToast(getApiErrorMessage(error, 'Failed to load sales returns'), 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        load();
    }, []);

    // Look bills up on the server so that old bills can be found too.
    const billQuery = useDebouncedValue(billSearch.trim());
    useEffect(() => {
        let active = true;
        setBillsLoading(true);
        getSales({ limit: BILL_RESULTS, ...getBillQuery(billQuery) })
            .then((response) => { if (active) setBills(response.data); })
            .catch((error) => { if (active) addToast(getApiErrorMessage(error, 'Failed to load bills'), 'error'); })
            .finally(() => { if (active) setBillsLoading(false); });
        return () => {
            active = false;
        };
    }, [addToast, billQuery]);

    const returnedQuantities = useMemo(() => {
        const summary = {};
        salesReturns.forEach((returnEntry) => {
            (returnEntry.items || []).forEach((item) => {
                summary[item.sale_item_id] = (summary[item.sale_item_id] || 0) + Number(item.quantity || 0);
            });
        });
        return summary;
    }, [salesReturns]);

    const handleBillSelect = async (value) => {
        const billId = value ? Number(value) : '';
        setSelectedBillId(billId);
        setSelectedBill(null);
        setItemForms({});
        if (!billId) return;

        try {
            const response = await getSale(billId);
            setSelectedBill(response.data);
            const nextItemForms = {};
            (response.data.sales_items || []).forEach((item) => {
                nextItemForms[item.id] = {
                    quantity: '',
                    amount: '',
                    stock_action: 'SELLABLE',
                    reason: '',
                };
            });
            setItemForms(nextItemForms);
        } catch (error) {
            addToast(getApiErrorMessage(error, 'Failed to load bill details'), 'error');
        }
    };

    const pickBill = async (billId) => {
        await handleBillSelect(billId);
        // On small screens the form sits below the list, so move to it.
        if (window.matchMedia('(max-width: 1279px)').matches) formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    const updateItemForm = (saleItemId, patch) => {
        setItemForms((current) => ({
            ...current,
            [saleItemId]: {
                ...current[saleItemId],
                ...patch,
            },
        }));
    };

    const saveReturn = async () => {
        if (!selectedBill) {
            addToast('Select a bill to create a return.', 'error');
            return;
        }
        if (!reason.trim()) {
            addToast('Return reason is required.', 'error');
            return;
        }

        let items;
        try {
            items = (selectedBill.sales_items || [])
                .map((item) => {
                    const row = itemForms[item.id] || {};
                    const quantity = Number(row.quantity) || 0;
                    if (quantity <= 0) return null;

                    const alreadyReturned = returnedQuantities[item.id] || 0;
                    const remaining = Math.max(0, Number(item.quantity || 0) - alreadyReturned);
                    if (quantity > remaining) {
                        throw new Error(`Return quantity for ${item.product_name_snapshot || item.product?.product_name || `item #${item.id}`} exceeds remaining quantity ${remaining}.`);
                    }

                    const lineAmount = Number(
                        row.amount || (quantity * ((Number(item.final_amount) || 0) / Math.max(Number(item.quantity) || 1, 1))),
                    );

                    return {
                        sale_item_id: item.id,
                        product_id: item.product_id,
                        quantity,
                        amount: lineAmount,
                        stock_action: row.stock_action || 'SELLABLE',
                        reason: row.reason?.trim() || reason.trim(),
                    };
                })
                .filter(Boolean);
        } catch (error) {
            addToast(getApiErrorMessage(error, error.message || 'Failed to prepare sales return'), 'error');
            return;
        }

        if (!items.length) {
            addToast('Enter at least one return item quantity.', 'error');
            return;
        }

        const settlement = SETTLEMENT_OPTIONS.find((option) => option.label === settlementType);

        setSaving(true);
        try {
            await createSalesReturn({
                bill_id: selectedBill.id,
                customer_id: selectedBill.customer_id || null,
                return_date: returnDate,
                reason: reason.trim(),
                settlement_type: settlement.settlement_type,
                refund_mode: settlement.refund_mode,
                notes: notes.trim() || null,
                items,
            });
            addToast('Sales return saved.', 'success');
            setSelectedBillId('');
            setSelectedBill(null);
            setBillSearch('');
            setReturnDate(toInputDate());
            setSettlementType(DEFAULT_SETTLEMENT);
            setReason('');
            setNotes('');
            setItemForms({});
            await load();
        } catch (error) {
            addToast(getApiErrorMessage(error, error.message || 'Failed to save sales return'), 'error');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="page-stack">
            <ModuleTabs tabs={salesTabs} />

            <div className="return-layout">
                <div className="surface return-bills">
                    <div className="return-bills__search">
                        <div className="search-field">
                            <Search size={16} />
                            <input
                                type="search"
                                aria-label="Search bills"
                                value={billSearch}
                                onChange={(event) => setBillSearch(event.target.value)}
                                placeholder="Bill number, customer, phone or date"
                            />
                        </div>
                    </div>
                    {billsLoading && bills.length === 0 ? (
                        <div style={{ padding: '1rem' }}>
                            {[...Array(6)].map((_, index) => <div key={index} className="skeleton" style={{ height: 44, marginBottom: 8 }} />)}
                        </div>
                    ) : bills.length === 0 ? (
                        <div className="empty-state"><ReceiptText size={32} /><span>No bills found</span></div>
                    ) : (
                        <div className="return-bills__list scrollbar">
                            {bills.map((bill) => (
                                <button
                                    key={bill.id}
                                    type="button"
                                    className={`return-bill ${Number(selectedBillId) === bill.id ? 'is-active' : ''}`}
                                    aria-pressed={Number(selectedBillId) === bill.id}
                                    onClick={() => pickBill(bill.id)}
                                >
                                    <strong>{bill.bill_number}</strong>
                                    <strong>{formatCurrency(bill.grand_total)}</strong>
                                    <span>{getBillCustomerLabel(bill)}{bill.customer?.phone ? ` · ${bill.customer.phone}` : ''}</span>
                                    <span>{new Date(bill.bill_date).toLocaleDateString('en-IN')}</span>
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <div className="surface return-form" ref={formRef}>
                    {!selectedBill ? (
                        <div className="empty-state">
                            <ReceiptText size={40} />
                            <strong>Choose a bill to start a return</strong>
                            <span>Pick one from the list, or search for an older bill.</span>
                        </div>
                    ) : (
                        <>
                        <div className="return-summary">
                            <div className="stat-grid">
                                <div>
                                    <p style={{ color: 'var(--text-muted)', fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Bill</p>
                                    <strong>{selectedBill.bill_number}</strong>
                                </div>
                                <div>
                                    <p style={{ color: 'var(--text-muted)', fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Customer</p>
                                    <strong>{getBillCustomerLabel(selectedBill)}</strong>
                                </div>
                                <div>
                                    <p style={{ color: 'var(--text-muted)', fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Phone</p>
                                    <strong>{selectedBill.customer?.phone || '—'}</strong>
                                </div>
                                <div>
                                    <p style={{ color: 'var(--text-muted)', fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Bill Total</p>
                                    <strong>{formatCurrency(selectedBill.grand_total)}</strong>
                                </div>
                            </div>
                        </div>

                            <div className="table-wrap return-items"><table className="data-table">
                                <thead>
                                    <tr>
                                        <th>Item</th>
                                        <th>Return Qty</th>
                                        <th>Amount (₹)</th>
                                        <th>Stock Action</th>
                                        <th>Item Reason</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {(selectedBill.sales_items || []).map((item) => {
                                        const row = itemForms[item.id] || {};
                                        const returned = returnedQuantities[item.id] || 0;
                                        const remaining = Math.max(0, Number(item.quantity || 0) - returned);
                                        const suggestedAmount = (Number(row.quantity) || 0) * ((Number(item.final_amount) || 0) / Math.max(Number(item.quantity) || 1, 1));
                                        return (
                                            <tr key={item.id}>
                                                <td className="cell-title" data-label="Item">
                                                    {item.product_name_snapshot || item.product?.product_name || `Item #${item.id}`}
                                                    <small>Sold {item.quantity} · Returned {returned} · <b>{remaining} left</b></small>
                                                </td>
                                                <td data-label="Return Qty">
                                                    <input type="number" inputMode="numeric" min={0} max={remaining} disabled={remaining === 0} value={row.quantity || ''} placeholder="0" onChange={(event) => updateItemForm(item.id, { quantity: event.target.value })} />
                                                </td>
                                                <td data-label="Amount (₹)">
                                                    <input type="number" inputMode="decimal" min={0} step={0.01} disabled={remaining === 0} value={row.amount || ''} placeholder={suggestedAmount.toFixed(2)} onChange={(event) => updateItemForm(item.id, { amount: event.target.value })} />
                                                </td>
                                                <td data-label="Stock Action">
                                                    <select value={row.stock_action || 'SELLABLE'} disabled={remaining === 0} onChange={(event) => updateItemForm(item.id, { stock_action: event.target.value })}>
                                                        <option value="SELLABLE">Sellable</option>
                                                        <option value="DAMAGED">Damaged</option>
                                                        <option value="NON_SELLABLE">Non-sellable</option>
                                                    </select>
                                                </td>
                                                <td data-label="Item Reason">
                                                    <input value={row.reason || ''} disabled={remaining === 0} onChange={(event) => updateItemForm(item.id, { reason: event.target.value })} placeholder="Optional" />
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table></div>

                            <div className="form-grid form-grid--2">
                                <div className="form-group">
                                    <label className="form-label">Return Date</label>
                                    <input type="date" value={returnDate} onChange={(event) => setReturnDate(event.target.value)} />
                                </div>
                                <div className="form-group">
                                    <label className="form-label">Settlement</label>
                                    <select value={settlementType} onChange={(event) => setSettlementType(event.target.value)}>
                                        {SETTLEMENT_OPTIONS.map((option) => (
                                            <option key={option.label} value={option.label}>{option.label}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label className="form-label">Return Reason</label>
                                    <textarea rows={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Customer return reason, correction note, quality issue..." />
                                </div>
                                <div className="form-group">
                                    <label className="form-label">Notes</label>
                                    <textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional internal note" />
                                </div>
                            </div>

                            <div className="return-form__footer hide-mobile">
                                <button type="button" className="btn btn-primary" onClick={saveReturn} disabled={saving}>
                                    <Save size={15} /> {saving ? 'Saving...' : 'Save Return'}
                                </button>
                            </div>
                        </>
                    )}
                </div>
            </div>

            <div className="surface surface--clip">
                <div className="card-heading"><h2>Saved returns</h2></div>
                {loading ? (
                    <div style={{ padding: '1.2rem' }}>
                        {[...Array(5)].map((_, index) => <div key={index} className="skeleton" style={{ height: 40, marginBottom: 8 }} />)}
                    </div>
                ) : salesReturns.length === 0 ? (
                    <div className="empty-state" style={{ minHeight: 170 }}>
                        <ReceiptText size={34} />
                        <span>No sales returns yet</span>
                        <span style={{ color: 'var(--text-muted)' }}>Returns created against bills will appear here.</span>
                    </div>
                ) : (
                    <div className="table-wrap"><table className="data-table">
                        <thead>
                            <tr>
                                <th>Return No.</th>
                                <th>Date</th>
                                <th>Bill</th>
                                <th>Settlement</th>
                                <th>Status</th>
                                <th style={{ textAlign: 'right' }}>Amount</th>
                            </tr>
                        </thead>
                        <tbody>
                            {salesReturns.map((entry) => (
                                <tr key={entry.id}>
                                    <td className="cell-title" data-label="Return No." style={{ fontWeight: 600 }}>{entry.return_number || `SR-${entry.id}`}</td>
                                    <td data-label="Date">{new Date(entry.return_date).toLocaleDateString('en-IN')}</td>
                                    <td data-label="Bill">{entry.bill_id ? `Bill #${entry.bill_id}` : '—'}</td>
                                    <td data-label="Settlement">{getSettlementLabel(entry)}</td>
                                    <td data-label="Status">{entry.status}</td>
                                    <td className="cell-key" data-label="Amount" style={{ textAlign: 'right', fontWeight: 600 }}>{formatCurrency(entry.total_amount)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table></div>
                )}
            </div>

            {selectedBill && (
                <div className="mobile-save-bar">
                    <div>
                        <span>Return against</span>
                        <strong>{selectedBill.bill_number}</strong>
                    </div>
                    <button type="button" className="btn btn-primary" onClick={saveReturn} disabled={saving}>
                        <Save size={17} /> {saving ? 'Saving...' : 'Save Return'}
                    </button>
                </div>
            )}
        </div>
    );
}
