import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Package, Users, Truck, ShoppingCart, AlertTriangle, TrendingUp, Plus } from 'lucide-react';
import { getDashboardSummary, getProducts, getSales } from '../api';
import { useKeyboardShortcut } from '../hooks/useKeyboard';

function StatCard({ title, value, icon: Icon, color, onClick, shortcut }) {
    return (
        <button type="button" className="stat-card" onClick={onClick}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                <div>
                    <p style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '0.4rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{title}</p>
                    <p style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1 }}>
                        {value === null ? <span className="skeleton" style={{ display: 'inline-block', width: 60, height: 32 }} /> : value}
                    </p>
                </div>
                <div style={{
                    width: 40, height: 40, borderRadius: 10, flexShrink: 0,
                    background: color + '22',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                    <Icon size={20} color={color} />
                </div>
            </div>
            {shortcut && <div style={{ marginTop: '0.75rem' }}><kbd className="kbd">Alt+{shortcut}</kbd></div>}
        </button>
    );
}

export default function Dashboard() {
    const navigate = useNavigate();
    const [stats, setStats] = useState({ products: null, purchases: null, customers: null, sales: null });
    const [lowStock, setLowStock] = useState([]);
    const [recentSales, setRecentSales] = useState([]);

    useKeyboardShortcut('n', () => navigate('/sales'));

    const load = useCallback(async () => {
        try {
            const [summaryRes, lowestStockRes, salesRes] = await Promise.all([
                getDashboardSummary(),
                getProducts(false, { sort_by: 'stock_asc', limit: 8 }),
                getSales({ limit: 5 }),
            ]);
            setStats(summaryRes.data);
            setLowStock(lowestStockRes.data.filter(p => p.current_stock <= 5));
            setRecentSales(salesRes.data);
        } catch (e) {
            console.error(e);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    return (
        <div>
            <div className="quick-actions">
                <button type="button" className="btn btn-primary" onClick={() => navigate('/sales')}><ShoppingCart size={17} /> New Bill</button>
                <button type="button" className="btn btn-ghost" onClick={() => navigate('/purchases')}><Truck size={17} /> New Purchase</button>
                <button type="button" className="btn btn-ghost" onClick={() => navigate('/products', { state: { openAdd: true } })}><Plus size={17} /> Add Product</button>
            </div>

            {/* Stat Cards */}
            <div className="stat-grid dashboard-stats">
                <StatCard title="Products" value={stats.products} icon={Package} color="#6366f1" onClick={() => navigate('/products')} shortcut="2" />
                <StatCard title="Sales" value={stats.sales} icon={ShoppingCart} color="#10b981" onClick={() => navigate('/sales/history')} shortcut="3" />
                <StatCard title="Purchases" value={stats.purchases} icon={Truck} color="#f59e0b" onClick={() => navigate('/purchases')} shortcut="4" />
                <StatCard title="Customers" value={stats.customers} icon={Users} color="#3b82f6" onClick={() => navigate('/contacts')} shortcut="5" />
            </div>

            <div className="split-layout">
                {/* Low Stock Alert */}
                <div className="surface" style={{ overflow: 'hidden' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '1rem 1.25rem', borderBottom: '1px solid var(--border)' }}>
                        <AlertTriangle size={16} color="var(--warning)" />
                        <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>Low Stock Alerts</span>
                        {lowStock.length > 0 && <span className="badge badge-warning" style={{ marginLeft: 'auto' }}>{lowStock.length}</span>}
                    </div>
                    {lowStock.length === 0 ? (
                        <div className="empty-state" style={{ padding: '2rem' }}>
                            <Package size={32} />
                            <span>All products are well stocked</span>
                        </div>
                    ) : (
                        <div className="table-wrap"><table className="data-table">
                            <thead>
                                <tr>
                                    <th>Product</th>
                                    <th>Brand</th>
                                    <th style={{ textAlign: 'right' }}>Stock</th>
                                </tr>
                            </thead>
                            <tbody>
                                {lowStock.map(p => (
                                    <tr key={p.id} onClick={() => navigate('/products')} style={{ cursor: 'pointer' }}>
                                        <td className="cell-title" data-label="Product">{p.product_name}</td>
                                        <td data-label="Brand" style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{p.brand_name || '—'}</td>
                                        <td className="cell-key" data-label="Stock" style={{ textAlign: 'right' }}>
                                            <span className={`badge ${p.current_stock === 0 ? 'badge-danger' : 'badge-warning'}`}>
                                                {p.current_stock}
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table></div>
                    )}
                </div>

                {/* Recent Sales */}
                <div className="surface" style={{ overflow: 'hidden' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '1rem 1.25rem', borderBottom: '1px solid var(--border)' }}>
                        <TrendingUp size={16} color="var(--success)" />
                        <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>Recent Sales</span>
                    </div>
                    {recentSales.length === 0 ? (
                        <div className="empty-state" style={{ padding: '2rem' }}>
                            <ShoppingCart size={32} />
                            <span>No sales recorded yet</span>
                        </div>
                    ) : (
                        <div className="table-wrap"><table className="data-table">
                            <thead>
                                <tr>
                                    <th>Bill No.</th>
                                    <th>Status</th>
                                    <th style={{ textAlign: 'right' }}>Total</th>
                                </tr>
                            </thead>
                            <tbody>
                                {recentSales.map(s => (
                                    <tr key={s.id} onClick={() => navigate('/sales/history')} style={{ cursor: 'pointer' }}>
                                        <td className="cell-title" data-label="Bill No." style={{ fontWeight: 500 }}>{s.bill_number}</td>
                                        <td data-label="Status">
                                            <span className={`badge ${s.payment_status === 'Paid' ? 'badge-success' : s.payment_status === 'Partial' ? 'badge-warning' : 'badge-muted'}`}>
                                                {s.payment_status}
                                            </span>
                                        </td>
                                        <td className="cell-key" data-label="Total" style={{ textAlign: 'right', fontWeight: 600, color: 'var(--success)' }}>
                                            ₹{s.grand_total?.toFixed(2)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table></div>
                    )}
                </div>
            </div>
        </div>
    );
}
