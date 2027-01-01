import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { BarChart3, LogOut, Moon, Sun } from 'lucide-react';
import { useLogout } from '../hooks/useLogout';
import { useTheme } from '../hooks/useTheme';

const titles = {
    '/': 'Dashboard',
    '/products': 'Products',
    '/sales': 'Sales & Billing',
    '/sales/history': 'Sales & Billing',
    '/purchases': 'Purchases',
    '/purchases/history': 'Purchases',
    '/contacts': 'Contacts',
    '/daily-ledger': 'Accounting',
    '/customer-ledger': 'Accounting',
    '/supplier-ledger': 'Accounting',
    '/payments': 'Accounting',
    '/stock-returns': 'Returns & Adjustments',
    '/stock-adjustments': 'Returns & Adjustments',
    '/returns-history': 'Returns & Adjustments',
    '/credit-notes': 'Returns & Adjustments',
    '/sales-returns': 'Sales Returns',
    '/settings': 'Settings',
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

    const title = titles[location.pathname] || 'StockPro';

    return (
        <header className="navbar">
            <div className="brand-mark navbar__brand"><BarChart3 size={18} /></div>
            <h1 className="navbar__title">{title}</h1>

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
