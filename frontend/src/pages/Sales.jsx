import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle, Eye, Pencil, Plus, Printer, Save, ShoppingCart, Trash2 } from 'lucide-react';
import { createSale, createSalePayment, getBusinessSettings, getCustomers, getAllProducts, getSale, getSales, updateSale } from '../api';
import { useKeyboardShortcut } from '../hooks/useKeyboard';
import { useToast } from '../hooks/useToast';
import Modal from '../components/Modal';
import ModuleTabs from '../components/ModuleTabs';
import HistoryFilters from '../components/HistoryFilters';
import { useHistoryFilters } from '../hooks/useHistoryFilters';
import { usePagedList } from '../hooks/usePagedList';
import { formatCurrency } from '../utils/format';

const GST_RATES = [0, 5, 12, 18, 28];

// Typing replaces the old number instead of adding digits to it.
const selectOnFocus = (event) => event.target.select();

function emptyItem() {
    return {
        product_id: '',
        product_name: '',
        quantity: 1,
        selling_price: 0,
        gst_percent: 12,
        discount_percent: 0,
        final_amount: 0,
        available: 0,
    };
}

function normalizeText(value = '') {
    return value.toLowerCase().trim().replace(/\s+/g, ' ');
}

function getProductDisplayName(product) {
    return [product?.brand_name, product?.product_name].filter(Boolean).join(' ');
}

function getSaleItemDisplayName(item) {
    if (item?.product_name_snapshot) return item.product_name_snapshot;
    if (item?.product) return getProductDisplayName(item.product);
    return item?.product_id ? `Product #${item.product_id}` : 'Unknown Product';
}

function matchesProductSearch(product, rawQuery) {
    const query = normalizeText(rawQuery);
    if (!query) return false;
    return [
        normalizeText(product.product_name),
        normalizeText(product.brand_name || ''),
        normalizeText(getProductDisplayName(product)),
    ].some(value => value.includes(query));
}

function findExactProductMatch(products, rawQuery) {
    const query = normalizeText(rawQuery);
    if (!query) return null;
    const matches = products.filter(product => [
        normalizeText(product.product_name),
        normalizeText(product.brand_name || ''),
        normalizeText(getProductDisplayName(product)),
    ].includes(query));
    return matches.length === 1 ? matches[0] : null;
}

function calcItem(item) {
    const base = item.selling_price * item.quantity;
    const afterDiscount = base - (base * item.discount_percent / 100);
    const gstAmount = afterDiscount * item.gst_percent / 100;
    return { ...item, final_amount: +(afterDiscount + gstAmount).toFixed(2) };
}

function calcBill(items, discountAmt, isDiscountPercent) {
    const subtotal = items.reduce((sum, item) => sum + (item.selling_price * item.quantity), 0);
    const taxable = items.reduce((sum, item) => (
        sum + item.selling_price * item.quantity * (1 - item.discount_percent / 100)
    ), 0);
    const gstTotal = items.reduce((sum, item) => (
        sum + item.selling_price * item.quantity * (1 - item.discount_percent / 100) * item.gst_percent / 100
    ), 0);
    const extraDiscountValue = isDiscountPercent ? (taxable + gstTotal) * (discountAmt / 100) : discountAmt;
    const grandExact = taxable + gstTotal - (extraDiscountValue || 0);
    const grandRounded = Math.round(grandExact);

    return {
        subtotal: +subtotal.toFixed(2),
        taxable: +taxable.toFixed(2),
        cgst: +(gstTotal / 2).toFixed(2),
        sgst: +(gstTotal / 2).toFixed(2),
        grandExact: +grandExact.toFixed(2),
        grand: grandRounded,
        extraDiscountValue: +extraDiscountValue.toFixed(2),
    };
}

function getTodayInputValue() {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function formatInputDate(value) {
    const date = new Date(value);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function getTotalQuantity(items = []) {
    return items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
}

function getApiErrorMessage(error, fallback) {
    const message = error?.response?.data?.detail || error?.message || fallback;
    const requestId = error?.response?.headers?.['x-request-id'] || error?.response?.data?.request_id;
    return requestId ? `${message} (Ref: ${requestId})` : message;
}

export default function Sales() {
    const { addToast } = useToast();
    const location = useLocation();
    const navigate = useNavigate();
    const [products, setProducts] = useState([]);
    const [customers, setCustomers] = useState([]);
    const [view, setView] = useState('new');
    const [editingBillId, setEditingBillId] = useState(null);

    const [customerId, setCustomerId] = useState('');
    const [customerSearch, setCustomerSearch] = useState('');
    const [billDate, setBillDate] = useState(getTodayInputValue());
    const [items, setItems] = useState([emptyItem()]);
    const [discountAmt, setDiscountAmt] = useState(0);
    const [isDiscountPercent, setIsDiscountPercent] = useState(false);
    const [paymentMode, setPaymentMode] = useState('Credit');
    const [paidAmt, setPaidAmt] = useState('');
    const [paidInFull, setPaidInFull] = useState(false); // follows the total while items change
    const [paymentNote, setPaymentNote] = useState('');
    const [paymentReference, setPaymentReference] = useState('');
    const [saving, setSaving] = useState(false);

    const [productSuggestions, setProductSuggestions] = useState({ index: null, list: [], activeIdx: -1 });
    const [customerSuggestions, setCustomerSuggestions] = useState([]);
    const [customerSuggestIndex, setCustomerSuggestIndex] = useState(-1);

    const [selectedBill, setSelectedBill] = useState(null);
    const [settings, setSettings] = useState(null);
    const [followupPayment, setFollowupPayment] = useState({ amount: '', payment_mode: 'Cash', notes: '', reference_number: '' });

    const salesTabs = [
        { label: 'New Bill', path: '/sales', end: true },
        { label: 'Bill History', path: '/sales/history' },
        { label: 'Sales Returns', path: '/sales-returns' },
    ];

    const itemRefs = useRef([]);
    const productInputRefs = useRef([]);

    const history = useHistoryFilters();
    const showHistoryError = useCallback((error) => addToast(getApiErrorMessage(error, 'Failed to load bill history'), 'error'), [addToast]);
    const { rows: bills, loading: billsLoading, hasMore: hasMoreBills, loadMore: loadMoreBills, reload: reloadBills } = usePagedList(getSales, history.query, {
        enabled: location.pathname === '/sales/history',
        onError: showHistoryError,
    });

    const load = useCallback(async () => {
        const [productsResult, customersResult, settingsResult] = await Promise.allSettled([
            getAllProducts(),
            getCustomers(),
            getBusinessSettings(),
        ]);

        if (productsResult.status === 'fulfilled') {
            setProducts(productsResult.value.data);
        } else {
            addToast(getApiErrorMessage(productsResult.reason, 'Failed to load products'), 'error');
        }

        if (customersResult.status === 'fulfilled') {
            setCustomers(customersResult.value.data);
        } else {
            addToast(getApiErrorMessage(customersResult.reason, 'Failed to load customers'), 'error');
        }

        if (settingsResult.status === 'fulfilled') {
            setSettings(settingsResult.value.data);
        } else {
            addToast(getApiErrorMessage(settingsResult.reason, 'Failed to load business settings'), 'error');
        }
    }, [addToast]);

    useEffect(() => {
        load();
    }, [load]);

    useEffect(() => {
        setView(location.pathname === '/sales/history' ? 'history' : 'new');
    }, [location.pathname]);

    const resetBillForm = useCallback(() => {
        setEditingBillId(null);
        setCustomerId('');
        setCustomerSearch('');
        setBillDate(getTodayInputValue());
        setItems([emptyItem()]);
        setDiscountAmt(0);
        setIsDiscountPercent(false);
        setPaymentMode('Credit');
        setPaidAmt('');
        setPaidInFull(false);
        setPaymentNote('');
        setPaymentReference('');
        setProductSuggestions({ index: null, list: [], activeIdx: -1 });
        setCustomerSuggestions([]);
        setCustomerSuggestIndex(-1);
    }, []);

    useKeyboardShortcut('n', () => addRow(true), { alt: true, allowInInput: true });

    const focusProductInputAt = (index) => {
        window.setTimeout(() => productInputRefs.current[index]?.focus(), 0);
    };

    const addRow = (focusProduct = false) => {
        const nextIndex = items.length;
        setItems(prev => [...prev, emptyItem()]);
        if (focusProduct) focusProductInputAt(nextIndex);
    };

    const removeRow = (index) => {
        setItems(prev => prev.filter((_, itemIndex) => itemIndex !== index));
    };

    const updateItem = (index, field, value) => {
        setItems(prev => {
            const next = [...prev];
            next[index] = calcItem({ ...next[index], [field]: value });
            return next;
        });
    };

    const handleProductSearch = (index, value) => {
        setItems(prev => {
            const next = [...prev];
            next[index] = calcItem({
                ...next[index],
                product_name: value,
                product_id: '',
                available: 0,
            });
            return next;
        });
        if (value.length < 2) {
            setProductSuggestions({ index: null, list: [], activeIdx: -1 });
            return;
        }
        const list = products.filter(product => matchesProductSearch(product, value)).slice(0, 8);
        setProductSuggestions({ index, list, activeIdx: -1 });
    };

    const applyProductSelection = (index, product, focusQuantity = true) => {
        setProductSuggestions({ index: null, list: [], activeIdx: -1 });
        setItems(prev => {
            const next = [...prev];
            next[index] = calcItem({
                ...next[index],
                product_id: product.id,
                product_name: getProductDisplayName(product),
                available: product.current_stock || 0,
            });
            return next;
        });
        if (focusQuantity) {
            window.setTimeout(() => itemRefs.current[index]?.focus(), 50);
        }
    };

    const commitProductMatch = (index, rawValue) => {
        const exactMatch = findExactProductMatch(products, rawValue);
        if (exactMatch) {
            applyProductSelection(index, exactMatch, false);
        } else if (productSuggestions.index === index) {
            setProductSuggestions({ index: null, list: [], activeIdx: -1 });
        }
    };

    const onProductKeyDown = (event, index) => {
        const { list, activeIdx } = productSuggestions;
        if (productSuggestions.index !== index || list.length === 0) return;

        if (event.key === 'ArrowDown') {
            event.preventDefault();
            setProductSuggestions(suggestions => ({
                ...suggestions,
                activeIdx: Math.min(suggestions.activeIdx + 1, list.length - 1),
            }));
            return;
        }

        if (event.key === 'ArrowUp') {
            event.preventDefault();
            setProductSuggestions(suggestions => ({
                ...suggestions,
                activeIdx: Math.max(suggestions.activeIdx - 1, -1),
            }));
            return;
        }

        if (event.key === 'Enter' || event.key === 'Tab') {
            event.preventDefault();
            applyProductSelection(index, activeIdx >= 0 ? list[activeIdx] : list[0], true);
            return;
        }

        if (event.key === 'Escape') {
            setProductSuggestions({ index: null, list: [], activeIdx: -1 });
        }
    };

    const handleCustomerSearch = (value) => {
        setCustomerSearch(value);
        setCustomerId('');
        setCustomerSuggestIndex(-1);
        if (!value) {
            setCustomerSuggestions([]);
            return;
        }
        setCustomerSuggestions(customers.filter(customer => (
            customer.name.toLowerCase().includes(value.toLowerCase()) || (customer.phone || '').includes(value)
        )).slice(0, 6));
    };

    const selectCustomer = (customer) => {
        setCustomerId(customer.id);
        setCustomerSearch(customer.name + (customer.phone ? ` (${customer.phone})` : ''));
        setCustomerSuggestions([]);
    };

    const onCustomerKeyDown = (event) => {
        if (customerSuggestions.length === 0) return;

        if (event.key === 'ArrowDown') {
            event.preventDefault();
            setCustomerSuggestIndex(index => Math.min(index + 1, customerSuggestions.length - 1));
            return;
        }

        if (event.key === 'ArrowUp') {
            event.preventDefault();
            setCustomerSuggestIndex(index => Math.max(index - 1, -1));
            return;
        }

        if (event.key === 'Enter' || event.key === 'Tab') {
            if (customerSuggestIndex >= 0 && customerSuggestIndex < customerSuggestions.length) {
                event.preventDefault();
                selectCustomer(customerSuggestions[customerSuggestIndex]);
            } else if (event.key === 'Tab' && customerSuggestions.length > 0) {
                event.preventDefault();
                selectCustomer(customerSuggestions[0]);
            }
            return;
        }

        if (event.key === 'Escape') {
            setCustomerSuggestions([]);
        }
    };

    const openDetails = async (id) => {
        try {
            const response = await getSale(id);
            setSelectedBill(response.data);
            setFollowupPayment({ amount: '', payment_mode: 'Cash', notes: '', reference_number: '' });
        } catch (error) {
            addToast(getApiErrorMessage(error, 'Failed to load bill details'), 'error');
        }
    };

    // Bills opened from the dashboard arrive with the bill to show.
    useEffect(() => {
        const billId = location.state?.openBill;
        if (!billId) return;
        navigate(location.pathname, { replace: true, state: null });
        getSale(billId)
            .then(response => setSelectedBill(response.data))
            .catch(showHistoryError);
    }, [location.pathname, location.state, navigate, showHistoryError]);

    const resolveItemsForSave = () => {
        const resolved = items.map(item => {
            if (item.product_id || !item.product_name?.trim()) return item;
            const exactMatch = findExactProductMatch(products, item.product_name);
            if (!exactMatch) return item;
            return calcItem({
                ...item,
                product_id: exactMatch.id,
                product_name: getProductDisplayName(exactMatch),
                available: exactMatch.current_stock || 0,
            });
        });
        setItems(resolved);
        return resolved;
    };

    const startEditingBill = (billData) => {
        const linkedCustomer = billData?.customer || customers.find(customer => customer.id === billData?.customer_id) || null;
        const restoredItems = (billData?.sales_items || []).map(item => calcItem({
            ...emptyItem(),
            product_id: item.product_id,
            product_name: getSaleItemDisplayName(item),
            quantity: item.quantity,
            selling_price: item.selling_price,
            gst_percent: item.gst_percent,
            discount_percent: item.discount_percent,
            available: products.find(product => product.id === item.product_id)?.current_stock || 0,
        }));

        setEditingBillId(billData.id);
        setCustomerId(billData.customer_id || '');
        setCustomerSearch(linkedCustomer ? linkedCustomer.name + (linkedCustomer.phone ? ` (${linkedCustomer.phone})` : '') : '');
        setBillDate(formatInputDate(billData.bill_date));
        setItems(restoredItems.length > 0 ? restoredItems : [emptyItem()]);
        setDiscountAmt(billData.discount_amount || 0);
        setIsDiscountPercent(false);
        setPaymentMode(billData.payment_mode || (Number(billData.paid_amount) > 0 ? 'Cash' : 'Credit'));
        setPaidAmt(billData.paid_amount != null ? String(billData.paid_amount) : '');
        setPaidInFull(false);
        setPaymentNote('');
        setPaymentReference('');
        setSelectedBill(null);
        setView('new');
        setProductSuggestions({ index: null, list: [], activeIdx: -1 });
        setCustomerSuggestions([]);
        setCustomerSuggestIndex(-1);
        window.setTimeout(() => productInputRefs.current[0]?.focus(), 0);
    };

    const onLastEditableFieldKeyDown = (event, index) => {
        if (event.key === 'Tab' && !event.shiftKey && index === items.length - 1) {
            event.preventDefault();
            addRow(true);
        }
    };

    const totals = calcBill(items.filter(item => item.product_id), discountAmt, isDiscountPercent);
    const totalQuantity = getTotalQuantity(items.filter(item => item.product_id));
    const totalTax = +(totals.cgst + totals.sgst).toFixed(2);
    const paidAmountValue = paidInFull ? totals.grand : paidAmt === '' ? 0 : Number(paidAmt) || 0;
    const appliedPaidAmount = Math.min(paidAmountValue, totals.grand);
    const outstandingAmount = Math.max(0, totals.grand - appliedPaidAmount);
    const changeAmount = Math.max(0, paidAmountValue - totals.grand);

    const markPaidInFull = () => {
        if (!paidInFull && paymentMode === 'Credit') setPaymentMode('Cash');
        setPaidAmt('');
        setPaidInFull(!paidInFull);
    };

    const saveBill = async () => {
        const preparedItems = resolveItemsForSave();
        const unresolvedItems = preparedItems.filter(item => item.product_name?.trim() && !item.product_id);
        if (unresolvedItems.length > 0) {
            addToast('Choose products from the suggestion list or type an exact product name.', 'error');
            return;
        }

        const validItems = preparedItems.filter(item => item.product_id && item.quantity > 0);
        if (validItems.length === 0) {
            addToast('Add at least one product with stock', 'error');
            return;
        }

        const billTotals = calcBill(validItems, discountAmt, isDiscountPercent);
        const paid = paidInFull ? billTotals.grand : paidAmt === '' ? 0 : parseFloat(paidAmt);
        const outstanding = Math.max(0, billTotals.grand - paid);
        const payload = {
            customer_id: customerId || null,
            ...(billDate ? { bill_date: billDate } : {}),
            subtotal: billTotals.subtotal,
            discount_amount: billTotals.extraDiscountValue,
            taxable_amount: billTotals.taxable,
            cgst_amount: billTotals.cgst,
            sgst_amount: billTotals.sgst,
            grand_total: billTotals.grand,
            paid_amount: paid,
            outstanding_amount: outstanding,
            payment_status: outstanding === 0 ? 'Paid' : paid > 0 ? 'Partial' : 'Pending',
            payment_mode: paymentMode,
            payment_note: paymentNote || null,
            payment_reference: paymentReference || null,
            items: validItems.map(item => ({
                product_id: item.product_id,
                quantity: item.quantity,
                selling_price: item.selling_price,
                gst_percent: item.gst_percent,
                discount_percent: item.discount_percent,
                final_amount: item.final_amount,
            })),
        };

        setSaving(true);
        try {
            const response = editingBillId
                ? await updateSale(editingBillId, payload)
                : await createSale(payload);
            addToast(
                editingBillId
                    ? `Bill ${response.data.bill_number} updated!`
                    : `Bill ${response.data.bill_number} saved!`,
                'success'
            );
            resetBillForm();
            if (location.pathname === '/sales/history') reloadBills();
            await load();
        } catch (error) {
            addToast(getApiErrorMessage(error, 'Failed to save bill'), 'error');
        } finally {
            setSaving(false);
        }
    };

    const saveAdditionalPayment = async () => {
        if (!selectedBill || saving) return;
        if (!followupPayment.amount || Number(followupPayment.amount) <= 0) {
            addToast('Enter a valid payment amount.', 'error');
            return;
        }

        setSaving(true);
        try {
            await createSalePayment(selectedBill.id, {
                bill_id: selectedBill.id,
                customer_id: selectedBill.customer_id || null,
                amount: Number(followupPayment.amount),
                payment_mode: followupPayment.payment_mode,
                notes: followupPayment.notes || null,
                reference_number: followupPayment.reference_number || null,
            });
            const refreshedBill = await getSale(selectedBill.id);
            setSelectedBill(refreshedBill.data);
            setFollowupPayment({ amount: '', payment_mode: 'Cash', notes: '', reference_number: '' });
            reloadBills();
            addToast('Payment recorded.', 'success');
        } catch (error) {
            addToast(getApiErrorMessage(error, 'Failed to record payment'), 'error');
        } finally {
            setSaving(false);
        }
    };

    useEffect(() => {
        const handleShortcut = (event) => {
            if (event.altKey && event.key === 'Enter') {
                saveBill();
            }
        };
        window.addEventListener('keydown', handleShortcut);
        return () => window.removeEventListener('keydown', handleShortcut);
    });

    const formatDisplayDate = (value) => new Date(value).toLocaleDateString('en-IN');
    const formatFileDate = (value) => {
        const date = new Date(value);
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    };
    const printCustomer = selectedBill?.customer || customers.find(customer => customer.id === selectedBill?.customer_id) || null;
    const selectedBillTotalQuantity = selectedBill?.total_quantity ?? getTotalQuantity(selectedBill?.sales_items || []);

    const handlePrint = () => {
        if (!selectedBill) return;
        const originalTitle = document.title;
        const safeBillNumber = (selectedBill.bill_number || 'bill').replace(/[\\/:*?"<>|]/g, '-');
        document.title = `bills-${safeBillNumber}-${formatFileDate(selectedBill.bill_date)}`;
        const restoreTitle = () => {
            document.title = originalTitle;
            window.removeEventListener('afterprint', restoreTitle);
        };
        window.addEventListener('afterprint', restoreTitle);
        window.setTimeout(() => {
            try {
                window.print();
            } finally {
                window.setTimeout(() => {
                    restoreTitle();
                }, 1000);
            }
        }, 100);
    };

    return (
        <div>
            <ModuleTabs tabs={salesTabs} />

            {view === 'history' ? (
                <>
                <HistoryFilters history={history} searchLabel="Search by bill number, customer or phone" showPayment />
                <div className="surface surface--clip">
                    {billsLoading && bills.length === 0 ? (
                        <div style={{ padding: '1.2rem' }}>
                            {[...Array(6)].map((_, index) => <div key={index} className="skeleton" style={{ height: 40, marginBottom: 8 }} />)}
                        </div>
                    ) : bills.length === 0 ? (
                        <div className="empty-state"><ShoppingCart size={36} /><span>{history.isFiltered ? 'No bills match these filters' : 'No bills yet'}</span></div>
                    ) : (
                        <>
                        <div className="table-wrap"><table className="data-table">
                            <thead>
                                <tr>
                                    <th>Bill No.</th>
                                    <th>Customer</th>
                                    <th>Date</th>
                                    <th>Qty</th>
                                    <th>Payment</th>
                                    <th>Status</th>
                                    <th style={{ textAlign: 'right' }}>Total</th>
                                    <th style={{ textAlign: 'right' }}>Paid</th>
                                    <th style={{ textAlign: 'right' }}>Due</th>
                                    <th style={{ textAlign: 'right' }}>Details</th>
                                </tr>
                            </thead>
                            <tbody>
                                {bills.map(bill => (
                                    <tr key={bill.id} style={{ cursor: 'pointer' }} onClick={() => openDetails(bill.id)}>
                                        <td className="cell-title" data-label="Bill No." style={{ fontWeight: 600 }}>{bill.bill_number}</td>
                                        <td data-label="Customer">{bill.customer?.name || 'Walk-in'}</td>
                                        <td data-label="Date" style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{formatDisplayDate(bill.bill_date)}</td>
                                        <td data-label="Qty">{bill.total_quantity ?? 0}</td>
                                        <td data-label="Payment"><span className="badge badge-muted">{bill.payment_mode || '—'}</span></td>
                                        <td data-label="Status"><span className={`badge ${bill.payment_status === 'Paid' ? 'badge-success' : bill.payment_status === 'Partial' ? 'badge-warning' : 'badge-muted'}`}>{bill.payment_status}</span></td>
                                        <td data-label="Total" style={{ textAlign: 'right', fontWeight: 600 }}>{formatCurrency(bill.grand_total)}</td>
                                        <td data-label="Paid" style={{ textAlign: 'right', color: 'var(--success)' }}>{formatCurrency(bill.paid_amount)}</td>
                                        <td className="cell-key" data-label="Due" style={{ textAlign: 'right', color: bill.outstanding_amount > 0 ? 'var(--danger)' : 'var(--text-muted)' }}>{formatCurrency(bill.outstanding_amount)}</td>
                                        <td className="cell-hide" data-label="Details" style={{ textAlign: 'right' }}>
                                            <button className="btn-icon action-info" data-tip="View Details" aria-label="View Details"><Eye size={14} /></button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table></div>
                        {hasMoreBills && (
                            <div style={{ padding: '0.85rem', textAlign: 'center' }}>
                                <button className="btn btn-ghost btn-sm" onClick={() => loadMoreBills()} disabled={billsLoading}>
                                    {billsLoading ? 'Loading...' : 'Load more'}
                                </button>
                            </div>
                        )}
                        </>
                    )}
                </div>
                </>
            ) : (
                <div className="entry-layout sales-entry-layout">
                    <div className="entry-main">
                        <div className="surface" style={{ padding: '1rem', position: 'relative', zIndex: 10 }}>
                            <div className="entry-info-grid">
                                <div className="form-group entry-span-2" style={{ position: 'relative' }}>
                                    <label className="form-label">Customer (optional)</label>
                                    <input
                                        value={customerSearch}
                                        onChange={event => handleCustomerSearch(event.target.value)}
                                        onKeyDown={onCustomerKeyDown}
                                        placeholder="Search by name or phone..."
                                        autoComplete="off"
                                    />
                                    {customerSuggestions.length > 0 && (
                                        <ul className="line-item-suggestions scrollbar">
                                            {customerSuggestions.map((customer, index) => (
                                                <li
                                                    key={customer.id}
                                                    onMouseDown={() => selectCustomer(customer)}
                                                    onMouseEnter={() => setCustomerSuggestIndex(index)}
                                                    className="line-item-suggestion"
                                                    style={{ background: index === customerSuggestIndex ? 'var(--bg-hover)' : 'transparent' }}
                                                >
                                                    <span>
                                                        <strong>{customer.name}</strong>
                                                        {customer.phone && <span style={{ color: 'var(--text-muted)', marginLeft: '0.5rem' }}>{customer.phone}</span>}
                                                    </span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                                <div className="form-group">
                                    <label className="form-label">Bill Date</label>
                                    <input type="date" value={billDate} onChange={event => setBillDate(event.target.value)} />
                                </div>
                                {editingBillId && (
                                    <div className="entry-info-note entry-span-full">
                                        Editing an existing bill. The bill number stays the same and a new revision is saved.
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="surface line-items-surface" style={{ zIndex: 5 }}>
                            <div className="line-items-header">
                                <div>
                                    <p className="line-items-title">Bill Items</p>
                                </div>
                                <div className="line-items-actions">
                                    <button className="btn btn-ghost btn-sm" onClick={() => addRow(true)}>
                                        <Plus size={14} /> Add Row <kbd className="kbd">Alt+N</kbd>
                                    </button>
                                </div>
                            </div>
                            <div className="line-items-list">
                                <div className="line-items-head line-item-grid sales-line-item-grid">
                                    <div className="line-item-head">Product</div>
                                    <div className="line-item-head">Qty</div>
                                    <div className="line-item-head">Price</div>
                                    <div className="line-item-head">GST</div>
                                    <div className="line-item-head">Disc</div>
                                    <div className="line-item-head line-item-head--amount">Amount</div>
                                    <div className="line-item-head line-item-head--action" aria-hidden="true"> </div>
                                </div>
                                {items.map((item, index) => (
                                    <div key={index} className="line-item-row line-item-grid sales-line-item-grid" style={productSuggestions.index === index && productSuggestions.list.length > 0 ? { zIndex: 100 } : undefined}>
                                        <div className="line-item-cell line-item-cell--product">
                                            <span className="line-item-cell-label">Product</span>
                                            <div className="line-item-product">
                                                <input
                                                    ref={element => { productInputRefs.current[index] = element; }}
                                                    value={item.product_name}
                                                    onChange={event => handleProductSearch(index, event.target.value)}
                                                    onKeyDown={event => onProductKeyDown(event, index)}
                                                    onBlur={() => window.setTimeout(() => commitProductMatch(index, item.product_name), 120)}
                                                    placeholder="Type product name..."
                                                    style={{ fontSize: '0.82rem' }}
                                                    autoComplete="off"
                                                />
                                                {productSuggestions.index === index && productSuggestions.list.length > 0 && (
                                                    <ul className="line-item-suggestions scrollbar">
                                                        {productSuggestions.list.map((product, suggestionIndex) => (
                                                            <li
                                                                key={product.id}
                                                                onMouseDown={() => applyProductSelection(index, product)}
                                                                onMouseEnter={() => setProductSuggestions(suggestions => ({ ...suggestions, activeIdx: suggestionIndex }))}
                                                                className="line-item-suggestion"
                                                                style={{ background: suggestionIndex === productSuggestions.activeIdx ? 'var(--bg-hover)' : 'transparent' }}
                                                            >
                                                                <span>{product.brand_name ? <strong>{product.brand_name} </strong> : ''}{product.product_name}</span>
                                                                <span className={`badge ${product.current_stock < 5 ? 'badge-warning' : 'badge-muted'}`}>{product.current_stock}</span>
                                                            </li>
                                                        ))}
                                                    </ul>
                                                )}
                                            </div>
                                            <span className="line-item-secondary">
                                                {item.product_id ? `Available stock: ${item.available}` : 'Search by brand or product name.'}
                                            </span>
                                        </div>
                                        <div className="line-item-cell">
                                            <span className="line-item-cell-label">Qty</span>
                                            <input
                                                ref={element => { itemRefs.current[index] = element; }}
                                                type="number" inputMode="decimal" onFocus={selectOnFocus}
                                                min={1}
                                                value={item.quantity}
                                                onChange={event => updateItem(index, 'quantity', +event.target.value)}
                                                style={{ fontSize: '0.82rem' }}
                                                onKeyDown={event => {
                                                    if (event.key === 'Enter') {
                                                        event.preventDefault();
                                                        if (index === items.length - 1) addRow(true);
                                                    }
                                                }}
                                            />
                                        </div>
                                        <div className="line-item-cell">
                                            <span className="line-item-cell-label">Price</span>
                                            <input type="number" inputMode="decimal" onFocus={selectOnFocus} min={0} step={0.01} value={item.selling_price} onChange={event => updateItem(index, 'selling_price', +event.target.value)} style={{ fontSize: '0.82rem' }} />
                                        </div>
                                        <div className="line-item-cell">
                                            <span className="line-item-cell-label">GST</span>
                                            <select value={item.gst_percent} onChange={event => updateItem(index, 'gst_percent', +event.target.value)} style={{ fontSize: '0.82rem', padding: '0.4rem 0.5rem' }}>
                                                {GST_RATES.map(rate => <option key={rate} value={rate}>{rate}%</option>)}
                                            </select>
                                        </div>
                                        <div className="line-item-cell">
                                            <span className="line-item-cell-label">Disc</span>
                                            <input type="number" inputMode="decimal" onFocus={selectOnFocus} min={0} max={100} value={item.discount_percent} onChange={event => updateItem(index, 'discount_percent', +event.target.value)} onKeyDown={event => onLastEditableFieldKeyDown(event, index)} style={{ fontSize: '0.82rem' }} />
                                        </div>
                                        <div className="line-item-cell line-item-cell--amount">
                                            <span className="line-item-cell-label">Amount</span>
                                            <div className="line-item-amount-box">
                                                <span className="line-item-total">{`₹${item.final_amount.toFixed(2)}`}</span>
                                            </div>
                                        </div>
                                        <div className="line-item-cell line-item-cell--action">
                                            <span className="line-item-cell-label">Remove</span>
                                            <div className="line-item-action-box">
                                                <button className="btn-icon line-item-remove" onClick={() => removeRow(index)} title="Remove row" style={{ opacity: items.length === 1 ? 0.3 : 1 }} disabled={items.length === 1}>
                                                    <Trash2 size={13} color="var(--danger)" />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                            <button type="button" className="btn btn-ghost add-item-mobile" onClick={() => addRow(true)}>
                                <Plus size={16} /> Add another item
                            </button>
                        </div>
                    </div>

                    <div className="entry-sidebar entry-sticky">
                        <div className="surface summary-card">
                            <p className="summary-title">Bill Summary</p>
                            <div className="summary-grid">
                                <div className="summary-row"><span>Total Qty</span><span>{totalQuantity}</span></div>
                                <div className="summary-row"><span>Subtotal</span><span>{`₹${totals.subtotal.toFixed(2)}`}</span></div>
                                <div className="summary-row"><span>Discount</span><span>{`-₹${totals.extraDiscountValue.toFixed(2)}`}</span></div>
                                <div className="summary-row"><span>Tax</span><span>{`₹${totalTax.toFixed(2)}`}</span></div>
                                <div className="summary-row summary-row--total summary-total">
                                    <span>Grand Total</span>
                                    <strong>{formatCurrency(totals.grand)}</strong>
                                </div>
                            </div>
                            {Math.abs(totals.grand - totals.grandExact) > 0.001 && (
                                <div className="summary-note">Exact total before rounding: {`₹${totals.grandExact.toFixed(2)}`}</div>
                            )}

                            <div className="form-group">
                                <label className="form-label">Extra Discount</label>
                                <div style={{ display: 'flex', gap: '0.4rem' }}>
                                    <input type="number" inputMode="decimal" onFocus={selectOnFocus} min={0} value={discountAmt} onChange={event => setDiscountAmt(+event.target.value)} style={{ flex: 1 }} />
                                    <div className="segment-control" style={{ width: '8rem' }}>
                                        <button className={`segment-control__button ${!isDiscountPercent ? 'is-active' : ''}`} onClick={event => { event.preventDefault(); setIsDiscountPercent(false); }}>
                                            ₹
                                        </button>
                                        <button className={`segment-control__button ${isDiscountPercent ? 'is-active' : ''}`} onClick={event => { event.preventDefault(); setIsDiscountPercent(true); }}>
                                            %
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <div className="payment-box">
                                <div className="form-group">
                                    <label className="form-label">Payment Mode</label>
                                    <div className="segment-control segment-control--quad">
                                        {['Cash', 'UPI', 'Card', 'Credit'].map(mode => (
                                            <button
                                                key={mode}
                                                type="button"
                                                onClick={() => { setPaymentMode(mode); if (mode === 'Credit') setPaidInFull(false); }}
                                                className={`segment-control__button ${paymentMode === mode ? 'is-active' : ''}`}
                                                aria-pressed={paymentMode === mode}
                                            >
                                                {mode}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                <div className="form-group">
                                    <label className="form-label" htmlFor="paid-amount">Paid Amount</label>
                                    <div className="paid-row">
                                        <input
                                            id="paid-amount"
                                            type="number"
                                            inputMode="decimal"
                                            min={0}
                                            value={paidInFull ? totals.grand : paidAmt}
                                            onFocus={selectOnFocus}
                                            onChange={event => { setPaidInFull(false); setPaidAmt(event.target.value); }}
                                            placeholder="0.00"
                                        />
                                        <button type="button" className={`btn ${paidInFull ? 'btn-primary' : 'btn-ghost'}`} onClick={markPaidInFull} aria-pressed={paidInFull}>
                                            <CheckCircle size={15} /> Paid in full
                                        </button>
                                    </div>
                                </div>
                                <div className="summary-row">
                                    <span>Outstanding</span>
                                    <strong className={outstandingAmount > 0 ? 'text-danger' : 'text-success'}>{`₹${outstandingAmount.toFixed(2)}`}</strong>
                                </div>
                                {changeAmount > 0 && (
                                    <div className="summary-row">
                                        <span>Change</span>
                                        <strong style={{ color: 'var(--warning)' }}>{`₹${changeAmount.toFixed(2)}`}</strong>
                                    </div>
                                )}
                            </div>

                            <details className="compact-details">
                                <summary>Payment note and reference</summary>
                                <div className="compact-details__content">
                                    <div className="form-group">
                                        <label className="form-label">Payment Note</label>
                                        <input value={paymentNote} onChange={event => setPaymentNote(event.target.value)} placeholder="Optional note" />
                                    </div>
                                    <div className="form-group">
                                        <label className="form-label">Reference</label>
                                        <input value={paymentReference} onChange={event => setPaymentReference(event.target.value)} placeholder="Optional UPI/card/reference number" />
                                    </div>
                                </div>
                            </details>

                            <details className="compact-details">
                                <summary>Tax Details</summary>
                                <div className="compact-details__content">
                                    <div className="summary-row"><span>Taxable Value</span><span>{`₹${totals.taxable.toFixed(2)}`}</span></div>
                                    <div className="summary-row"><span>CGST</span><span>{`₹${totals.cgst.toFixed(2)}`}</span></div>
                                    <div className="summary-row"><span>SGST</span><span>{`₹${totals.sgst.toFixed(2)}`}</span></div>
                                </div>
                            </details>

                            <div className="summary-actions">
                                <button className="btn btn-primary" style={{ justifyContent: 'center' }} onClick={saveBill} disabled={saving}>
                                    <Save size={15} /> {saving ? 'Saving...' : editingBillId ? 'Update Bill' : 'Save Bill'} <kbd className="kbd" style={{ marginLeft: '0.25rem' }}>Alt+Enter</kbd>
                                </button>
                            </div>
                        </div>

                    </div>

                    <div className="mobile-save-bar">
                        <div>
                            <span>Grand Total</span>
                            <strong>{`₹${totals.grand.toFixed(2)}`}</strong>
                            {totals.grand > 0 && (
                                <span className={outstandingAmount > 0 ? 'text-danger' : 'text-success'}>
                                    {outstandingAmount > 0 ? `Due ₹${outstandingAmount.toFixed(2)}` : 'Fully paid'}
                                </span>
                            )}
                        </div>
                        <button type="button" className="btn btn-primary" onClick={saveBill} disabled={saving}>
                            <Save size={17} /> {saving ? 'Saving...' : editingBillId ? 'Update Bill' : 'Save Bill'}
                        </button>
                    </div>
                </div>
            )}
            {selectedBill && (
                <Modal
                    title={`Bill Details: ${selectedBill.bill_number}`}
                    size="lg"
                    onClose={() => setSelectedBill(null)}
                    footer={(
                        <div className="modal-actions">
                            <button className="btn btn-ghost" onClick={() => startEditingBill(selectedBill)}><Pencil size={15} /> Edit</button>
                            <button className="btn btn-primary" onClick={handlePrint}><Printer size={15} /> Print</button>
                            <button className="btn btn-ghost" onClick={() => setSelectedBill(null)}>Close</button>
                        </div>
                    )}
                >
                    <div className="no-print">
                        <div style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                            <div>
                                <strong>Customer:</strong> {printCustomer?.name || 'Walk-in Customer'}
                                {printCustomer?.address ? `, ${printCustomer.address}` : ''}
                            </div>
                            <div>
                                <strong>Date:</strong> {formatDisplayDate(selectedBill.bill_date)}
                                {selectedBill.revision_number > 1 ? ` | Revision ${selectedBill.revision_number}` : ''}
                            </div>
                        </div>
                        <div className="table-wrap"><table className="data-table">
                            <thead>
                                <tr>
                                    <th>Product Name</th>
                                    <th>Qty</th>
                                    <th>Rate</th>
                                    <th>Disc%</th>
                                    <th>GST%</th>
                                    <th style={{ textAlign: 'right' }}>Total</th>
                                </tr>
                            </thead>
                            <tbody>
                                {selectedBill.sales_items?.map(item => (
                                    <tr key={item.id}>
                                        <td className="cell-title" data-label="Product Name">{getSaleItemDisplayName(item)}</td>
                                        <td data-label="Qty">{item.quantity}</td>
                                        <td data-label="Rate">₹{item.selling_price.toFixed(2)}</td>
                                        <td data-label="Disc%">{item.discount_percent}%</td>
                                        <td data-label="GST%">{item.gst_percent}%</td>
                                        <td className="cell-key" data-label="Total" style={{ textAlign: 'right', fontWeight: 600 }}>₹{item.final_amount.toFixed(2)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table></div>
                        <div style={{ marginTop: '1rem', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', fontSize: '0.9rem', gap: '0.3rem' }}>
                            <div>Total Qty: {selectedBillTotalQuantity}</div>
                            <div>Subtotal: ₹{selectedBill.subtotal.toFixed(2)}</div>
                            {selectedBill.discount_amount > 0 && <div>Extra Discount: -₹{selectedBill.discount_amount.toFixed(2)}</div>}
                            <div>Taxable: ₹{selectedBill.taxable_amount.toFixed(2)}</div>
                            <div style={{ fontSize: '1.2rem', fontWeight: 'bold', marginTop: '0.4rem' }}>
                                Grand Total: <span style={{ color: 'var(--accent)' }}>₹{selectedBill.grand_total.toFixed(2)}</span>
                            </div>
                            <div style={{ color: 'var(--success)', marginTop: '0.4rem' }}>Paid: ₹{selectedBill.paid_amount.toFixed(2)}</div>
                            {selectedBill.outstanding_amount > 0 && <div style={{ color: 'var(--danger)' }}>Outstanding: ₹{selectedBill.outstanding_amount.toFixed(2)}</div>}
                        </div>
                        <div className="page-stack" style={{ marginTop: '1.25rem' }}>
                            <div>
                                <p style={{ fontWeight: 600, marginBottom: '0.55rem' }}>Payment History</p>
                                {!selectedBill?.payment_transactions?.length ? (
                                    <div className="empty-state" style={{ minHeight: 120 }}><CheckCircle size={28} /><span>No payment history recorded</span></div>
                                ) : (
                                    <div className="table-wrap"><table className="data-table">
                                        <thead>
                                            <tr>
                                                <th>Date</th>
                                                <th>Mode</th>
                                                <th>Reference</th>
                                                <th>Note</th>
                                                <th style={{ textAlign: 'right' }}>Amount</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {selectedBill.payment_transactions.map(payment => (
                                                <tr key={payment.id}>
                                                    <td data-label="Date">{new Date(payment.payment_date).toLocaleDateString('en-IN')}</td>
                                                    <td className="cell-title" data-label="Mode">{payment.payment_mode}{payment.is_initial_payment ? ' (Initial)' : ''}</td>
                                                    <td data-label="Reference">{payment.reference_number || '—'}</td>
                                                    <td data-label="Note">{payment.notes || '—'}</td>
                                                    <td className="cell-key" data-label="Amount" style={{ textAlign: 'right', color: 'var(--success)', fontWeight: 600 }}>₹{Number(payment.amount || 0).toFixed(2)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table></div>
                                )}
                            </div>

                            {selectedBill?.outstanding_amount > 0 && (
                                <div className="surface" style={{ padding: '1rem', borderRadius: 14 }}>
                                    <p style={{ fontWeight: 600, marginBottom: '0.75rem' }}>Add Payment</p>
                                    <div className="form-grid form-grid--4">
                                        <div className="form-group">
                                            <label className="form-label">Amount</label>
                                            <input type="number" min={0} value={followupPayment.amount} onChange={event => setFollowupPayment(current => ({ ...current, amount: event.target.value }))} />
                                        </div>
                                        <div className="form-group">
                                            <label className="form-label">Mode</label>
                                            <select value={followupPayment.payment_mode} onChange={event => setFollowupPayment(current => ({ ...current, payment_mode: event.target.value }))}>
                                                {['Cash', 'UPI', 'Card', 'Credit'].map(mode => <option key={mode} value={mode}>{mode}</option>)}
                                            </select>
                                        </div>
                                        <div className="form-group">
                                            <label className="form-label">Reference</label>
                                            <input value={followupPayment.reference_number} onChange={event => setFollowupPayment(current => ({ ...current, reference_number: event.target.value }))} placeholder="Optional reference" />
                                        </div>
                                        <div className="form-group">
                                            <label className="form-label">Note</label>
                                            <input value={followupPayment.notes} onChange={event => setFollowupPayment(current => ({ ...current, notes: event.target.value }))} placeholder="Optional note" />
                                        </div>
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.9rem' }}>
                                        <button className="btn btn-primary btn-sm" onClick={saveAdditionalPayment} disabled={saving}>{saving ? 'Saving...' : 'Record Payment'}</button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </Modal>
            )}

            {selectedBill && settings && (
                <div className="printable-area">
                    <div style={{ padding: '22px 26px', color: '#000', background: '#fff', fontSize: '12px', lineHeight: 1.25 }}>
                        <div style={{ textAlign: 'center', marginBottom: '14px', borderBottom: '1px solid #333', paddingBottom: '10px' }}>
                            <h1 style={{ margin: 0, fontSize: '22px', color: '#000', lineHeight: 1.1 }}>{settings.company_name}</h1>
                            {settings.tagline && <p style={{ margin: '3px 0', fontSize: '12px', fontStyle: 'italic' }}>{settings.tagline}</p>}
                            <p style={{ margin: '3px 0 0 0', fontSize: '11px' }}>
                                {settings.address}, {settings.city}, {settings.state} - {settings.pincode}
                            </p>
                            <p style={{ margin: '3px 0 0 0', fontSize: '11px' }}>
                                Ph: {settings.phone} | Email: {settings.email}
                            </p>
                            {settings.gst_number && (
                                <p style={{ margin: '3px 0 0 0', fontSize: '11px', fontWeight: 'bold' }}>
                                    GSTIN: {settings.gst_number}
                                </p>
                            )}
                        </div>

                        <div style={{ textAlign: 'center', marginBottom: '12px' }}>
                            <div style={{ fontSize: '15px', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Tax Invoice</div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '18px', marginBottom: '14px' }}>
                            <div>
                                <div style={{ fontSize: '11px', color: '#555', textTransform: 'uppercase', fontWeight: 'bold', marginBottom: '5px' }}>Customer Details</div>
                                <div style={{ fontSize: '13px', fontWeight: 'bold', marginBottom: '3px' }}>{printCustomer?.name || 'Walk-in Customer'}</div>
                                {printCustomer?.address && <div style={{ marginBottom: '3px' }}>{printCustomer.address}</div>}
                                {printCustomer?.phone && <div>Phone: {printCustomer.phone}</div>}
                                <div>GSTIN: {printCustomer?.gst_number || '\u00A0'}</div>
                            </div>
                            <div style={{ textAlign: 'right', minWidth: '180px' }}>
                                <div style={{ fontSize: '11px', color: '#555', textTransform: 'uppercase', fontWeight: 'bold', marginBottom: '5px' }}>Bill Details</div>
                                <div style={{ fontWeight: 'bold', marginBottom: '3px' }}>Bill No: {selectedBill.bill_number}</div>
                                <div>Date: {formatDisplayDate(selectedBill.bill_date)}</div>
                                <div>Total Qty: {selectedBillTotalQuantity}</div>
                                {selectedBill.revision_number > 1 && <div>Revision: {selectedBill.revision_number}</div>}
                            </div>
                        </div>

                        <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '14px' }}>
                            <thead>
                                <tr style={{ background: '#f5f5f5' }}>
                                    <th style={{ padding: '6px 7px', border: '1px solid #ccc', textAlign: 'left' }}>S.N.</th>
                                    <th style={{ padding: '6px 7px', border: '1px solid #ccc', textAlign: 'left' }}>Description</th>
                                    <th style={{ padding: '6px 7px', border: '1px solid #ccc', textAlign: 'center' }}>Qty</th>
                                    <th style={{ padding: '6px 7px', border: '1px solid #ccc', textAlign: 'right' }}>Rate</th>
                                    <th style={{ padding: '6px 7px', border: '1px solid #ccc', textAlign: 'right' }}>Amount</th>
                                </tr>
                            </thead>
                            <tbody>
                                {selectedBill.sales_items?.map((item, index) => (
                                    <tr key={item.id}>
                                        <td style={{ padding: '5px 7px', border: '1px solid #ccc', verticalAlign: 'top' }}>{index + 1}</td>
                                        <td style={{ padding: '5px 7px', border: '1px solid #ccc' }}>
                                            {getSaleItemDisplayName(item)}
                                            <div style={{ fontSize: '10px', color: '#555', marginTop: '2px' }}>
                                                HSN: - | GST: {item.gst_percent}% | Disc: {item.discount_percent}%
                                            </div>
                                        </td>
                                        <td style={{ padding: '5px 7px', border: '1px solid #ccc', textAlign: 'center', verticalAlign: 'top' }}>{item.quantity}</td>
                                        <td style={{ padding: '5px 7px', border: '1px solid #ccc', textAlign: 'right', verticalAlign: 'top' }}>{item.selling_price.toFixed(2)}</td>
                                        <td style={{ padding: '5px 7px', border: '1px solid #ccc', textAlign: 'right', verticalAlign: 'top' }}>{item.final_amount.toFixed(2)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>

                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                            <table style={{ width: '300px', borderCollapse: 'collapse' }}>
                                <tbody>
                                    <tr>
                                        <td style={{ padding: '5px 6px', textAlign: 'right' }}>Total Qty:</td>
                                        <td style={{ padding: '5px 6px', textAlign: 'right', fontWeight: 'bold' }}>{selectedBillTotalQuantity}</td>
                                    </tr>
                                    <tr>
                                        <td style={{ padding: '5px 6px', textAlign: 'right' }}>Subtotal:</td>
                                        <td style={{ padding: '5px 6px', textAlign: 'right', fontWeight: 'bold' }}>₹{selectedBill.subtotal.toFixed(2)}</td>
                                    </tr>
                                    {selectedBill.discount_amount > 0 && (
                                        <tr>
                                            <td style={{ padding: '5px 6px', textAlign: 'right' }}>Discount:</td>
                                            <td style={{ padding: '5px 6px', textAlign: 'right', fontWeight: 'bold' }}>-₹{selectedBill.discount_amount.toFixed(2)}</td>
                                        </tr>
                                    )}
                                    <tr>
                                        <td style={{ padding: '5px 6px', textAlign: 'right' }}>Taxable Value:</td>
                                        <td style={{ padding: '5px 6px', textAlign: 'right', fontWeight: 'bold' }}>₹{selectedBill.taxable_amount.toFixed(2)}</td>
                                    </tr>
                                    <tr>
                                        <td style={{ padding: '5px 6px', textAlign: 'right' }}>CGST:</td>
                                        <td style={{ padding: '5px 6px', textAlign: 'right', fontWeight: 'bold' }}>₹{selectedBill.cgst_amount.toFixed(2)}</td>
                                    </tr>
                                    <tr>
                                        <td style={{ padding: '5px 6px', textAlign: 'right' }}>SGST:</td>
                                        <td style={{ padding: '5px 6px', textAlign: 'right', fontWeight: 'bold' }}>₹{selectedBill.sgst_amount.toFixed(2)}</td>
                                    </tr>
                                    <tr style={{ borderTop: '2px solid #000', borderBottom: '2px solid #000' }}>
                                        <td style={{ padding: '8px 6px', textAlign: 'right', fontSize: '15px', fontWeight: 'bold' }}>Grand Total:</td>
                                        <td style={{ padding: '8px 6px', textAlign: 'right', fontSize: '15px', fontWeight: 'bold' }}>₹{selectedBill.grand_total.toFixed(2)}</td>
                                    </tr>
                                    {selectedBill.paid_amount > 0 && selectedBill.payment_mode && (
                                        <tr>
                                            <td colSpan="2" style={{ padding: '5px 6px', textAlign: 'right', fontStyle: 'italic' }}>
                                                Paid via {selectedBill.payment_mode}
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>

                        {settings.invoice_footer && (
                            <div style={{ marginTop: '18px', paddingTop: '10px', borderTop: '1px solid #eee', fontSize: '11px', textAlign: 'center', color: '#555' }}>
                                {settings.invoice_footer}
                            </div>
                        )}
                        <div style={{ marginTop: '18px', textAlign: 'right', fontSize: '12px', fontWeight: 'bold', paddingRight: '8px' }}>
                            Authorized Signatory
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
