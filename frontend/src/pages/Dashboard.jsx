import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, IndianRupee, Package, Plus, ShoppingCart, Truck, Users, Wallet } from 'lucide-react';
import { getAccountingSummary, getDailyLedger, getDashboardSummary, getProducts, getSales, getSalesByDay } from '../api';
import { useKeyboardShortcut } from '../hooks/useKeyboard';
import SalesChart from '../components/SalesChart';
import { formatCurrency, formatWholeCurrency, toInputDate } from '../utils/format';

const Skeletons = ({ rows = 4 }) => (
    <div style={{ padding: '1rem' }}>
        {[...Array(rows)].map((_, index) => <div key={index} className="skeleton" style={{ height: 32, marginBottom: 8 }} />)}
    </div>
);

// Each entry is undefined while loading and null if it could not be loaded.
const sources = {
    summary: () => getDashboardSummary(),
    money: () => getAccountingSummary(),
    today: () => getDailyLedger(toInputDate()),
    week: () => getSalesByDay(toInputDate()),
    lowStock: () => getProducts(false, { stock_status: 'low_stock', sort_by: 'stock_asc', limit: 8 }),
    outOfStock: () => getProducts(false, { stock_status: 'out_of_stock', limit: 8 }),
    recentSales: () => getSales({ limit: 8 }),
};

export default function Dashboard() {
    const navigate = useNavigate();
    const [data, setData] = useState({});

    useKeyboardShortcut('n', () => navigate('/sales'));

    const load = useCallback(() => {
        Object.entries(sources).forEach(([key, fetchData]) => {
            fetchData()
                .then((response) => setData((current) => ({ ...current, [key]: response.data })))
                .catch((error) => {
                    console.error(error);
                    setData((current) => ({ ...current, [key]: null }));
                });
        });
    }, []);

    useEffect(() => { load(); }, [load]);

    const { summary, money, today, week, recentSales } = data;
    const todaySales = week && week.at(-1);
    const stockLoaded = data.lowStock !== undefined && data.outOfStock !== undefined;
    const stockFailed = data.lowStock === null || data.outOfStock === null;
    const lowStock = [...(data.outOfStock || []), ...(data.lowStock || [])].slice(0, 8);

    const tiles = [
        { label: "Today's sales", icon: ShoppingCart, tone: 'brand', path: '/sales/history', value: todaySales && todaySales.total, note: todaySales && `${todaySales.bills} ${todaySales.bills === 1 ? 'bill' : 'bills'}` },
        { label: "Today's collection", icon: Wallet, tone: 'success', path: '/daily-ledger', value: today && today.total_collection, note: 'Money received' },
        { label: 'Customers owe you', icon: Users, tone: 'danger', path: '/customer-ledger', value: money && money.total_customer_receivable, note: 'Open customer ledger' },
        { label: 'You owe suppliers', icon: Truck, tone: 'warning', path: '/supplier-ledger', value: money && money.total_supplier_payable, note: 'Open supplier ledger' },
    ];

    const counts = [
        ['Products', summary?.products, '/products'],
        ['Customers', summary?.customers, '/contacts'],
        ['Bills', summary?.sales, '/sales/history'],
        ['Purchases', summary?.purchases, '/purchases/history'],
    ];

    return (
        <div className="page-stack">
            <div className="quick-actions">
                <button type="button" className="btn btn-primary" onClick={() => navigate('/sales')}><ShoppingCart size={17} /> New Bill</button>
                <button type="button" className="btn btn-ghost" onClick={() => navigate('/purchases')}><Truck size={17} /> New Purchase</button>
                <button type="button" className="btn btn-ghost" onClick={() => navigate('/products', { state: { openAdd: true } })}><Plus size={17} /> Add Product</button>
            </div>

            <div className="stat-grid">
                {tiles.map((tile) => (
                    <button key={tile.label} type="button" className={`stat-card stat-tile stat-tile--${tile.tone}`} onClick={() => navigate(tile.path)}>
                        <span className="stat-tile__label"><tile.icon size={17} /> {tile.label}</span>
                        <strong>
                            {tile.value === undefined ? <span className="skeleton stat-tile__loading" /> : tile.value === null ? '—' : formatWholeCurrency(tile.value)}
                        </strong>
                        <span className="stat-tile__note">{tile.value === null ? 'Could not load' : tile.note || '\u00A0'}</span>
                    </button>
                ))}
            </div>

            <div className="dashboard-grid">
                <div>
                    <div className="surface">
                        <div className="card-heading">
                            <IndianRupee size={16} />
                            <h2>Sales, last 7 days</h2>
                            {week && <span>{formatWholeCurrency(week.reduce((sum, day) => sum + day.total, 0))} in total</span>}
                        </div>
                        {week === undefined ? <Skeletons rows={5} /> : week === null ? (
                            <div className="empty-state"><span>Sales could not be loaded</span></div>
                        ) : <SalesChart days={week} />}
                    </div>

                    <div className="surface surface--clip">
                        <div className="card-heading">
                            <ShoppingCart size={16} />
                            <h2>Recent bills</h2>
                            <button type="button" className="link-button" onClick={() => navigate('/sales/history')}>All bills</button>
                        </div>
                        {recentSales === undefined ? <Skeletons rows={5} /> : !recentSales?.length ? (
                            <div className="empty-state"><ShoppingCart size={32} /><span>{recentSales === null ? 'Bills could not be loaded' : 'No sales recorded yet'}</span></div>
                        ) : (
                            <div className="table-wrap"><table className="data-table">
                                <thead><tr><th>Bill No.</th><th>Customer</th><th>Date</th><th>Status</th><th style={{ textAlign: 'right' }}>Total</th></tr></thead>
                                <tbody>
                                    {recentSales.map((bill) => (
                                        <tr key={bill.id} onClick={() => navigate('/sales/history', { state: { openBill: bill.id } })} style={{ cursor: 'pointer' }}>
                                            <td className="cell-title" data-label="Bill No." style={{ fontWeight: 600 }}>{bill.bill_number}</td>
                                            <td data-label="Customer">{bill.customer?.name || 'Walk-in'}</td>
                                            <td data-label="Date" style={{ color: 'var(--text-muted)' }}>{new Date(bill.bill_date).toLocaleDateString('en-IN')}</td>
                                            <td data-label="Status">
                                                <span className={`badge ${bill.payment_status === 'Paid' ? 'badge-success' : bill.payment_status === 'Partial' ? 'badge-warning' : 'badge-muted'}`}>{bill.payment_status}</span>
                                            </td>
                                            <td className="cell-key" data-label="Total" style={{ textAlign: 'right', fontWeight: 600 }}>{formatCurrency(bill.grand_total)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table></div>
                        )}
                    </div>
                </div>

                <div>
                    <div className="surface surface--clip">
                        <div className="card-heading">
                            <AlertTriangle size={16} />
                            <h2>Low stock</h2>
                            <button type="button" className="link-button" onClick={() => navigate('/products')}>All products</button>
                        </div>
                        {!stockLoaded ? <Skeletons /> : lowStock.length === 0 ? (
                            <div className="empty-state">
                                <Package size={32} />
                                <span>{stockFailed ? 'Stock could not be loaded' : 'All products are well stocked'}</span>
                            </div>
                        ) : (
                            <ul className="simple-list">
                                {lowStock.map((product) => (
                                    <li key={product.id}>
                                        <span>{product.product_name}<small>{product.brand_name}</small></span>
                                        <span className={`badge ${product.current_stock <= 0 ? 'badge-danger' : 'badge-warning'}`}>
                                            {product.current_stock <= 0 ? 'Out of stock' : `${product.current_stock} left`}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    <div className="surface surface--clip">
                        <div className="card-heading"><Package size={16} /><h2>Your records</h2></div>
                        <ul className="simple-list">
                            {counts.map(([label, value, path]) => (
                                <li key={label}>
                                    <button type="button" className="link-button" onClick={() => navigate(path)}>{label}</button>
                                    <strong>{value === undefined ? '—' : value.toLocaleString('en-IN')}</strong>
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>
            </div>
        </div>
    );
}
