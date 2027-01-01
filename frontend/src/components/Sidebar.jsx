import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { BarChart3, ChevronLeft, ChevronRight } from 'lucide-react';
import { useKeyboardShortcut } from '../hooks/useKeyboard';
import { isNavItemActive, navItems } from './navItems';

export default function Sidebar() {
    const location = useLocation();
    const navigate = useNavigate();
    const [collapsed, setCollapsed] = useState(false);

    // Alt+1..7 shortcuts
    navItems.forEach(item => {
        if (!item.shortcut) return;
        // eslint-disable-next-line react-hooks/rules-of-hooks
        useKeyboardShortcut(item.shortcut, () => navigate(item.path));
    });

    return (
        <aside className={`sidebar scrollbar ${collapsed ? 'sidebar-collapsed' : ''}`}>
            <div className="sidebar__brand">
                <div className="brand-mark"><BarChart3 size={18} /></div>
                <span className="sidebar-logo-text">StockPro</span>
            </div>

            <nav className="sidebar__nav" aria-label="Main">
                {navItems.map((item) => {
                    const isActive = isNavItemActive(item, location.pathname);
                    return (
                        <Link
                            key={item.path}
                            to={item.path}
                            title={item.shortcut ? `${item.name} (Alt+${item.shortcut})` : item.name}
                            className={`sidebar__link ${isActive ? 'is-active' : ''}`}
                            aria-current={isActive ? 'page' : undefined}
                        >
                            <item.icon size={18} />
                            <span className="sidebar-label">{item.name}</span>
                            {item.shortcut && <kbd className="kbd sidebar-label">Alt+{item.shortcut}</kbd>}
                        </Link>
                    );
                })}
            </nav>

            <button type="button" className="sidebar__toggle" onClick={() => setCollapsed(c => !c)} aria-label={collapsed ? 'Expand menu' : 'Collapse menu'}>
                {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                <span className="sidebar-label">Collapse</span>
            </button>
        </aside>
    );
}
