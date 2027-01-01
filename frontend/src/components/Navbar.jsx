import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { BarChart3, LogOut, Moon, Sun } from 'lucide-react';
import { useLogout } from '../hooks/useLogout';
import { useTheme } from '../hooks/useTheme';

const titles = {
    '/': ['Dashboard', 'How the business is doing today'],
    '/products': ['Products', 'Stock, prices and packing'],
    '/sales': ['New Bill', 'Sales'],
    '/sales/history': ['Bill History', 'Sales'],
    '/sales-returns': ['Sales Returns', 'Sales'],
    '/purchases': ['New Purchase', 'Purchases'],
    '/purchases/history': ['Purchase History', 'Purchases'],
    '/contacts': ['Contacts', 'Customers and suppliers'],
    '/daily-ledger': ['Daily Ledger', 'Accounting'],
    '/customer-ledger': ['Customer Ledger', 'Accounting'],
    '/supplier-ledger': ['Supplier Ledger', 'Accounting'],
    '/payments': ['Payments', 'Accounting'],
    '/stock-returns': ['Supplier Stock Returns', 'Returns'],
    '/credit-notes': ['Supplier Credit Notes', 'Returns'],
    '/stock-adjustments': ['Damage / Expiry', 'Returns'],
    '/returns-history': ['Return History', 'Returns'],
    '/settings': ['Settings', 'Business and invoice details'],
};

export default function Navbar() {
    const location = useLocation();
    const logout = useLogout();
    const { theme, toggleTheme } = useTheme();
    const [time, setTime] = useState(new Date());

    useEffect(() => {
        const timer = setInterval(() => setTime(new Date()), 1000);
        return () => clearInterval(timer);
    }, []);

    const [title, subtitle] = titles[location.pathname] || ['StockPro', ''];

    return (
        <header className="navbar">
            <div className="brand-mark navbar__brand"><BarChart3 size={18} /></div>
            <div className="navbar__heading">
                <h1 className="navbar__title">{title}</h1>
                <p className="navbar__subtitle">{subtitle}</p>
            </div>

            <span className="navbar__clock">
                {time.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                &nbsp;&nbsp;
                <strong>{time.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</strong>
            </span>
            <button type="button" className="btn btn-ghost btn-sm navbar__theme" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'} title={theme === 'dark' ? 'Use light theme' : 'Use dark theme'}>
                {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <button type="button" className="btn btn-ghost btn-sm navbar__logout" onClick={logout}>
                <LogOut size={15} /> Log out
            </button>
        </header>
    );
}
