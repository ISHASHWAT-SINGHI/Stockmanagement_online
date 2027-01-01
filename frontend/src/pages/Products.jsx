import { useEffect, useState, useCallback, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Plus, Pencil, Archive, ArchiveRestore, Package, SlidersHorizontal, X } from 'lucide-react';
import { getProducts, getProductFilters, createProduct, updateProduct, archiveProduct, unarchiveProduct, bulkUnarchiveProducts } from '../api';
import { useKeyboardShortcut } from '../hooks/useKeyboard';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useToast } from '../hooks/useToast';
import Modal from '../components/Modal';
import { getStockBatchesForProduct, adjustStock } from '../api';

const empty = { brand_name: '', product_name: '', packing_type: 'Unit', units_per_pack: 1, category: '', tax_rate: '', min_stock_level: '' };
const PAGE_SIZE = 100;

const toNumberOrNull = (value) => (value === '' || value === null || value === undefined ? null : Number(value));
const defaultFilters = { search: '', brand: '', category: '', stock_status: '', gst_rate: '', sort_by: 'name_asc' };

export default function Products() {
    const { addToast } = useToast();
    const location = useLocation();
    const navigate = useNavigate();
    const [products, setProducts] = useState([]);
    const [showArchived, setShowArchived] = useState(false);
    const [loading, setLoading] = useState(true);
    const [hasMore, setHasMore] = useState(false);
    const [filterOptions, setFilterOptions] = useState({ brands: [], categories: [], gst_rates: [] });
    const [modal, setModal] = useState(null);
    const [form, setForm] = useState(empty);
    const [editing, setEditing] = useState(null);
    const [saving, setSaving] = useState(false);
    const [selectedArchivedIds, setSelectedArchivedIds] = useState([]);
    const [filters, setFilters] = useState(defaultFilters);
    const [showFilters, setShowFilters] = useState(() => !window.matchMedia('(max-width: 760px)').matches);

    const [adjustProduct, setAdjustProduct] = useState(null);
    const [batches, setBatches] = useState([]);
    const [adjustForm, setAdjustForm] = useState({ stock_batch_id: '', adjustment_type: 'CORRECTION', quantity: '', reason: '' });

    const firstRef = useRef(null);

    const requestRef = useRef(0);
    const { brand, category, stock_status, gst_rate, sort_by } = filters;
    const search = useDebouncedValue(filters.search.trim());

    const load = useCallback(async ({ skip = 0, limit = PAGE_SIZE } = {}) => {
        const requestId = ++requestRef.current;
        setLoading(true);
        try {
            const response = await getProducts(showArchived, {
                search: search || undefined,
                brand: brand || undefined,
                category: category || undefined,
                stock_status: stock_status || undefined,
                gst_rate: gst_rate || undefined,
                sort_by: sort_by || undefined,
                skip,
                limit,
            });
            if (requestId !== requestRef.current) return; // a newer search or filter replaced this one
            setProducts((current) => {
                if (skip === 0) return response.data;
                const known = new Set(current.map((product) => product.id));
                return [...current, ...response.data.filter((product) => !known.has(product.id))];
            });
            setHasMore(response.data.length === limit);
        } catch {
            if (requestId === requestRef.current) addToast('Failed to load products', 'error');
        } finally {
            if (requestId === requestRef.current) setLoading(false);
        }
    }, [addToast, search, brand, category, stock_status, gst_rate, sort_by, showArchived]);

    const loadFilterOptions = useCallback(async () => {
        try {
            const response = await getProductFilters(showArchived);
            setFilterOptions(response.data);
        } catch {
            addToast('Failed to load product filters', 'error');
        }
    }, [addToast, showArchived]);

    // After a change, refresh as many rows as are already on screen.
    const reload = () => load({ limit: Math.max(PAGE_SIZE, products.length) });

    useEffect(() => { load(); }, [load]);
    useEffect(() => { loadFilterOptions(); }, [loadFilterOptions]);
    useEffect(() => {
        if (!showArchived) setSelectedArchivedIds([]);
    }, [showArchived]);
    useEffect(() => {
        setSelectedArchivedIds((prev) => prev.filter((id) => products.some((product) => product.id === id && product.is_archived)));
    }, [products]);

    useKeyboardShortcut('n', () => openAdd());

    const openAdd = () => { setForm(empty); setEditing(null); setModal('add'); };

    // The dashboard's "Add Product" button lands here with the form already open.
    useEffect(() => {
        if (!location.state?.openAdd) return;
        setForm(empty);
        setEditing(null);
        setModal('add');
        navigate('/products', { replace: true, state: null });
    }, [location.state, navigate]);

    const openEdit = (product) => { setForm(Object.fromEntries(Object.keys(empty).map((key) => [key, product[key] ?? '']))); setEditing(product.id); setModal('edit'); };

    const openAdjust = async (product) => {
        setAdjustProduct(product);
        setAdjustForm({ stock_batch_id: '', adjustment_type: 'CORRECTION', quantity: '', reason: '' });
        setModal('adjust');
        try {
            const response = await getStockBatchesForProduct(product.id);
            setBatches(response.data);
            if (response.data.length > 0) setAdjustForm((current) => ({ ...current, stock_batch_id: response.data[0].id }));
        } catch {
            addToast('Failed to load batches', 'error');
        }
    };

    const closeModal = () => { setModal(null); setForm(empty); setEditing(null); setAdjustProduct(null); };

    const save = async () => {
        if (!form.product_name.trim()) { addToast('Product name is required', 'error'); return; }
        const payload = {
            ...form,
            category: form.category.trim() || null,
            tax_rate: toNumberOrNull(form.tax_rate),
            min_stock_level: toNumberOrNull(form.min_stock_level),
        };
        setSaving(true);
        try {
            if (editing) {
                await updateProduct(editing, payload);
                addToast('Product updated', 'success');
            } else {
                await createProduct(payload);
                addToast('Product added', 'success');
            }
            closeModal();
            reload();
            loadFilterOptions();
        } catch {
            addToast('Save failed', 'error');
        } finally {
            setSaving(false);
        }
    };

    const submitAdjust = async () => {
        if (!adjustForm.stock_batch_id) return addToast('Please select a batch', 'error');
        if (!adjustForm.quantity || Number(adjustForm.quantity) === 0) return addToast('Enter a valid quantity', 'error');

        setSaving(true);
        try {
            await adjustStock({
                product_id: adjustProduct.id,
                stock_batch_id: adjustForm.stock_batch_id,
                adjustment_type: adjustForm.adjustment_type,
                quantity: Number(adjustForm.quantity),
                reason: adjustForm.reason,
            });
            addToast('Stock adjusted successfully', 'success');
            closeModal();
            reload();
        } catch (err) {
            addToast(err.response?.data?.detail || 'Adjustment failed', 'error');
        } finally {
            setSaving(false);
        }
    };

    const archive = async (id, name) => {
        if (!window.confirm(`Archive "${name}"?`)) return;
        try { await archiveProduct(id); addToast('Product archived', 'success'); reload(); loadFilterOptions(); }
        catch (err) { addToast(err.response?.data?.detail || 'Archive failed', 'error'); }
    };

    const unarchive = async (id, name) => {
        if (!window.confirm(`Unarchive "${name}"?`)) return;
        try { await unarchiveProduct(id); addToast('Product unarchived', 'success'); reload(); loadFilterOptions(); }
        catch (err) { addToast(err.response?.data?.detail || 'Unarchive failed', 'error'); }
    };

    const toggleArchivedSelection = (id) => {
        setSelectedArchivedIds((prev) => prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id]);
    };

    const archivedVisibleIds = products.filter((product) => product.is_archived).map((product) => product.id);
    const allArchivedVisibleSelected = archivedVisibleIds.length > 0 && archivedVisibleIds.every((id) => selectedArchivedIds.includes(id));

    const toggleAllArchivedVisible = () => {
        setSelectedArchivedIds((prev) => {
            if (allArchivedVisibleSelected) return prev.filter((id) => !archivedVisibleIds.includes(id));
            return [...new Set([...prev, ...archivedVisibleIds])];
        });
    };

    const bulkUnarchive = async () => {
        if (selectedArchivedIds.length === 0) return;
        if (!window.confirm(`Unarchive ${selectedArchivedIds.length} selected product${selectedArchivedIds.length === 1 ? '' : 's'}?`)) return;
        try {
            const response = await bulkUnarchiveProducts(selectedArchivedIds);
            addToast(response.data?.detail || 'Products unarchived', 'success');
            setSelectedArchivedIds([]);
            reload();
            loadFilterOptions();
        } catch (err) {
            addToast(err.response?.data?.detail || 'Bulk unarchive failed', 'error');
        }
    };

    const stockBadge = (n, minStock = 0) => {
        if (n === 0) return <span className="badge badge-danger">Out</span>;
        if (n <= (minStock > 0 ? minStock : 5)) return <span className="badge badge-warning">{n}</span>;
        return <span className="badge badge-success">{n}</span>;
    };


    const activeFilterChips = [
        filters.search ? { key: 'search', label: `Search: ${filters.search}` } : null,
        filters.brand ? { key: 'brand', label: `Brand: ${filters.brand}` } : null,
        filters.category ? { key: 'category', label: `Category: ${filters.category}` } : null,
        filters.stock_status ? { key: 'stock_status', label: `Stock: ${filters.stock_status.replace('_', ' ')}` } : null,
        filters.gst_rate ? { key: 'gst_rate', label: `GST: ${filters.gst_rate}%` } : null,
    ].filter(Boolean);

    return (
        <>
            <div className="page-header">
                <div className="page-actions">
                    {showArchived && archivedVisibleIds.length > 0 && (
                        <button className="btn btn-ghost btn-sm" onClick={bulkUnarchive} disabled={selectedArchivedIds.length === 0}>
                            <ArchiveRestore size={15} /> Unarchive Selected ({selectedArchivedIds.length})
                        </button>
                    )}
                    <button className={`btn btn-sm ${showArchived ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setShowArchived(!showArchived)}>
                        {showArchived ? 'Hide Archived' : 'Show Archived'}
                    </button>
                    <button className="btn btn-ghost btn-sm" onClick={() => setShowFilters((current) => !current)}>
                        <SlidersHorizontal size={15} /> {showFilters ? 'Hide Filters' : 'Show Filters'}
                    </button>
                    <button className="btn btn-primary" onClick={openAdd}>
                        <Plus size={15} /> New Product <kbd className="kbd" style={{ marginLeft: '0.25rem' }}>Alt+N</kbd>
                    </button>
                </div>
            </div>

            <div className="surface filter-panel">
                <div className={`filter-grid ${showFilters ? '' : 'filter-grid--search-only'}`}>
                    <div className="form-group">
                        <label className="form-label">Search Products</label>
                        <input value={filters.search} onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} placeholder="Name, brand, or category" />
                    </div>
                    {showFilters && (
                        <>
                            <div className="form-group">
                                <label className="form-label">Brand</label>
                                <select value={filters.brand} onChange={(event) => setFilters((current) => ({ ...current, brand: event.target.value }))}>
                                    <option value="">All brands</option>
                                    {filterOptions.brands.map((option) => <option key={option} value={option}>{option}</option>)}
                                </select>
                            </div>
                            <div className="form-group">
                                <label className="form-label">Category</label>
                                <select value={filters.category} onChange={(event) => setFilters((current) => ({ ...current, category: event.target.value }))}>
                                    <option value="">All categories</option>
                                    {filterOptions.categories.map((option) => <option key={option} value={option}>{option}</option>)}
                                </select>
                            </div>
                            <div className="form-group">
                                <label className="form-label">Stock Status</label>
                                <select value={filters.stock_status} onChange={(event) => setFilters((current) => ({ ...current, stock_status: event.target.value }))}>
                                    <option value="">All stock</option>
                                    <option value="in_stock">In stock</option>
                                    <option value="low_stock">Low stock</option>
                                    <option value="out_of_stock">Out of stock</option>
                                </select>
                            </div>
                            <div className="form-group">
                                <label className="form-label">GST Rate</label>
                                <select value={filters.gst_rate} onChange={(event) => setFilters((current) => ({ ...current, gst_rate: event.target.value }))}>
                                    <option value="">All GST</option>
                                    {filterOptions.gst_rates.map((rate) => <option key={rate} value={rate}>{rate}%</option>)}
                                </select>
                            </div>
                            <div className="form-group">
                                <label className="form-label">Sort</label>
                                <select value={filters.sort_by} onChange={(event) => setFilters((current) => ({ ...current, sort_by: event.target.value }))}>
                                    <option value="name_asc">Name A-Z</option>
                                    <option value="name_desc">Name Z-A</option>
                                    <option value="stock_asc">Stock low to high</option>
                                    <option value="stock_desc">Stock high to low</option>
                                    <option value="price_asc">GST low to high</option>
                                    <option value="price_desc">GST high to low</option>
                                    <option value="recently_added">Recently added</option>
                                    <option value="recently_updated">Recently updated</option>
                                </select>
                            </div>
                        </>
                    )}
                </div>
                {activeFilterChips.length > 0 && (
                    <div className="filter-chips">
                        {activeFilterChips.map((chip) => (
                            <span key={chip.key} className="badge badge-muted filter-chip">
                                {chip.label}
                                <button className="btn-icon" onClick={() => setFilters((current) => ({ ...current, [chip.key]: '' }))} aria-label={`Remove ${chip.label}`}>
                                    <X size={12} />
                                </button>
                            </span>
                        ))}
                        <button className="btn btn-ghost btn-sm" onClick={() => setFilters(defaultFilters)}>Clear Filters</button>
                    </div>
                )}
            </div>

            <div className="surface surface--clip">
                {loading && products.length === 0 ? (
                    <div style={{ padding: '1.5rem' }}>
                        {[...Array(5)].map((_, i) => <div key={i} className="skeleton" style={{ height: 40, marginBottom: 6 }} />)}
                    </div>
                ) : products.length === 0 ? (
                    <div className="empty-state"><Package size={36} /><span>{activeFilterChips.length > 0 ? 'No matching products' : 'No products yet'}</span></div>
                ) : (
                    <div className="table-wrap"><table className="data-table">
                        <thead>
                            <tr>
                                {showArchived && (
                                    <th style={{ width: 40, textAlign: 'center' }}>
                                        <input type="checkbox" checked={allArchivedVisibleSelected} onChange={toggleAllArchivedVisible} aria-label="Select all archived products" />
                                    </th>
                                )}
                                <th>#</th>
                                <th>Product Name</th>
                                <th>Brand</th>
                                <th>Category</th>
                                <th>Packing</th>
                                <th>GST</th>
                                <th style={{ textAlign: 'right' }}>Stock</th>
                                <th style={{ textAlign: 'right' }}>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {products.map((product, index) => (
                                <tr key={product.id}>
                                    {showArchived && (
                                        <td className="cell-select" style={{ textAlign: 'center' }}>
                                            {product.is_archived ? (
                                                <input type="checkbox" checked={selectedArchivedIds.includes(product.id)} onChange={() => toggleArchivedSelection(product.id)} aria-label={`Select ${product.product_name}`} />
                                            ) : null}
                                        </td>
                                    )}
                                    <td className="cell-index" style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>{index + 1}</td>
                                    <td className="cell-title" data-label="Product Name" style={{ fontWeight: 500 }}>{product.product_name}</td>
                                    <td data-label="Brand" style={{ color: 'var(--text-muted)' }}>{product.brand_name || '—'}</td>
                                    <td data-label="Category" style={{ color: 'var(--text-muted)' }}>{product.category || '—'}</td>
                                    <td data-label="Packing"><span className="badge badge-muted">{product.packing_type}</span></td>
                                    <td data-label="GST">{product.tax_rate != null ? `${product.tax_rate}%` : '—'}</td>
                                    <td className="cell-key" data-label="Stock" style={{ textAlign: 'right' }}>{stockBadge(product.current_stock, product.min_stock_level)}</td>
                                    <td className="cell-actions" data-label="Actions" style={{ textAlign: 'right' }}>
                                        <div style={{ display: 'flex', gap: '0.25rem', justifyContent: 'flex-end' }}>
                                            <button className="btn-icon action-info" onClick={() => openAdjust(product)} data-tip="Adjust Stock" aria-label="Adjust Stock">
                                                <Package size={14} />
                                            </button>
                                            <button className="btn-icon action-brand" onClick={() => openEdit(product)} data-tip="Edit" aria-label="Edit">
                                                <Pencil size={14} />
                                            </button>
                                            {product.is_archived ? (
                                                <button className="btn-icon action-success" onClick={() => unarchive(product.id, product.product_name)} data-tip="Unarchive" aria-label="Unarchive">
                                                    <ArchiveRestore size={14} />
                                                </button>
                                            ) : (
                                                <button className="btn-icon action-danger" onClick={() => archive(product.id, product.product_name)} data-tip="Archive" aria-label="Archive">
                                                    <Archive size={14} />
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table></div>
                )}
                {hasMore && (
                    <div style={{ padding: '0.85rem', textAlign: 'center' }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => load({ skip: products.length })} disabled={loading}>
                            {loading ? 'Loading...' : 'Load more'}
                        </button>
                    </div>
                )}
            </div>

            {modal && modal !== 'adjust' && (
                <Modal
                    title={editing ? 'Edit Product' : 'Add Product'}
                    onClose={closeModal}
                    footer={(
                        <>
                            <button className="btn btn-ghost btn-sm" onClick={closeModal}>Cancel</button>
                            <button className="btn btn-primary btn-sm" onClick={save} disabled={saving}>
                                {saving ? 'Saving...' : editing ? 'Update' : 'Add Product'}
                            </button>
                        </>
                    )}
                >
                    <div className="page-stack">
                        <div className="form-group">
                            <label className="form-label">Product Name *</label>
                            <input ref={firstRef} value={form.product_name} onChange={(event) => setForm((current) => ({ ...current, product_name: event.target.value }))} placeholder="e.g. Paracetamol 500mg" onKeyDown={(event) => event.key === 'Enter' && save()} />
                        </div>
                        <div className="form-group">
                            <label className="form-label">Brand / Manufacturer</label>
                            <input value={form.brand_name} onChange={(event) => setForm((current) => ({ ...current, brand_name: event.target.value }))} placeholder="e.g. Sun Pharma" onKeyDown={(event) => event.key === 'Enter' && save()} />
                        </div>
                        <div className="form-grid form-grid--2">
                            <div className="form-group">
                                <label className="form-label">Packing Type</label>
                                <input list="packing_types" value={form.packing_type} onChange={(event) => setForm((current) => ({ ...current, packing_type: event.target.value }))} placeholder="e.g. Box, Unit" onKeyDown={(event) => event.key === 'Enter' && save()} />
                                <datalist id="packing_types">
                                    <option value="Unit" />
                                    <option value="Strip" />
                                    <option value="Box" />
                                    <option value="Carton" />
                                    <option value="Bottle" />
                                </datalist>
                            </div>
                            <div className="form-group">
                                <label className="form-label">Units / Pack</label>
                                <input type="number" min={1} value={form.units_per_pack} onChange={(event) => setForm((current) => ({ ...current, units_per_pack: +event.target.value }))} onKeyDown={(event) => event.key === 'Enter' && save()} />
                            </div>
                        </div>
                        <div className="form-grid form-grid--3">
                            <div className="form-group">
                                <label className="form-label">Category</label>
                                <input list="product_categories" value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))} placeholder="Optional" onKeyDown={(event) => event.key === 'Enter' && save()} />
                                <datalist id="product_categories">
                                    {filterOptions.categories.map((option) => <option key={option} value={option} />)}
                                </datalist>
                            </div>
                            <div className="form-group">
                                <label className="form-label">GST %</label>
                                <input type="number" min={0} step="any" value={form.tax_rate} onChange={(event) => setForm((current) => ({ ...current, tax_rate: event.target.value }))} placeholder="Optional" onKeyDown={(event) => event.key === 'Enter' && save()} />
                            </div>
                            <div className="form-group">
                                <label className="form-label">Low Stock At</label>
                                <input type="number" min={0} value={form.min_stock_level} onChange={(event) => setForm((current) => ({ ...current, min_stock_level: event.target.value }))} placeholder="5" onKeyDown={(event) => event.key === 'Enter' && save()} />
                            </div>
                        </div>
                    </div>
                </Modal>
            )}

            {modal === 'adjust' && adjustProduct && (
                <Modal
                    title={`Adjust Stock: ${adjustProduct.product_name}`}
                    onClose={closeModal}
                    footer={(
                        <>
                            <button className="btn btn-ghost btn-sm" onClick={closeModal}>Cancel</button>
                            <button className="btn btn-primary btn-sm" onClick={submitAdjust} disabled={saving}>
                                {saving ? 'Applying...' : 'Apply Adjustment'}
                            </button>
                        </>
                    )}
                >
                    <div className="page-stack">
                        <div className="form-group">
                            <label className="form-label">Select Batch</label>
                            <select value={adjustForm.stock_batch_id} onChange={(event) => setAdjustForm((current) => ({ ...current, stock_batch_id: Number(event.target.value) }))}>
                                <option value="">-- Select Batch --</option>
                                {batches.map((batch) => (
                                    <option key={batch.id} value={batch.id}>
                                        Batch #{batch.id} (Available: {batch.available_quantity}) - {batch.purchase_date}
                                    </option>
                                ))}
                            </select>
                            {batches.length === 0 && <span className="help-text" style={{ color: 'var(--danger-text)' }}>No batches available to adjust.</span>}
                        </div>

                        <div className="form-grid form-grid--2">
                            <div className="form-group">
                                <label className="form-label">Type</label>
                                <select value={adjustForm.adjustment_type} onChange={(event) => setAdjustForm((current) => ({ ...current, adjustment_type: event.target.value }))}>
                                    <option value="CORRECTION">Correction</option>
                                    <option value="DAMAGE">Damage</option>
                                    <option value="EXPIRY">Expiry</option>
                                    <option value="RETURN">Return / Found</option>
                                </select>
                            </div>
                            <div className="form-group">
                                <label className="form-label">Quantity (+/-)</label>
                                <input type="number" value={adjustForm.quantity} placeholder="-5 or +2" onChange={(event) => setAdjustForm((current) => ({ ...current, quantity: event.target.value }))} onKeyDown={(event) => event.key === 'Enter' && submitAdjust()} />
                            </div>
                        </div>

                        <div className="form-group">
                            <label className="form-label">Reason / Notes</label>
                            <input value={adjustForm.reason} placeholder="e.g. 2 boxes damaged during transit" onChange={(event) => setAdjustForm((current) => ({ ...current, reason: event.target.value }))} onKeyDown={(event) => event.key === 'Enter' && submitAdjust()} />
                        </div>
                    </div>
                </Modal>
            )}
        </>
    );
}
