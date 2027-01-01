import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { useLogout } from '../hooks/useLogout';
import { useTheme } from '../hooks/useTheme';
import { isNavItemActive, navItems } from './navItems';

const mainItems = navItems.slice(0, 4);
const moreItems = navItems.slice(4);

export default function MobileNav() {
    const { pathname } = useLocation();
    const { theme, toggleTheme } = useTheme();
    const logout = useLogout();
    const [open, setOpen] = useState(false);
    const close = () => setOpen(false);

    useEffect(() => {
        if (!open) return undefined;
        const onKeyDown = (event) => { if (event.key === 'Escape') setOpen(false); };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [open]);

    return (
        <>
            {open && (
                <div className="more-sheet-backdrop" onClick={(event) => event.target === event.currentTarget && close()}>
                    <div className="more-sheet" id="more-menu" role="dialog" aria-modal="true" aria-label="More pages">
                        <div className="more-sheet__header">
                            <strong>More</strong>
                            <button type="button" className="btn-icon" onClick={close} aria-label="Close menu"><X size={20} /></button>
                        </div>
                        {moreItems.map((item) => (
                            <Link key={item.path} to={item.path} onClick={close} className={`more-sheet__item ${isNavItemActive(item, pathname) ? 'is-active' : ''}`}>
                                <item.icon size={20} /> {item.name}
                            </Link>
                        ))}
                        <div className="more-sheet__divider" />
                        <button type="button" className="more-sheet__item" onClick={toggleTheme}>
                            {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
                            {theme === 'dark' ? 'Use light theme' : 'Use dark theme'}
                        </button>
                        <button type="button" className="more-sheet__item more-sheet__item--danger" onClick={logout}>
                            <LogOut size={20} /> Log out
                        </button>
                    </div>
                </div>
            )}

            <nav className="mobile-nav" aria-label="Main">
                {mainItems.map((item) => {
                    const isActive = isNavItemActive(item, pathname);
                    return (
                        <Link key={item.path} to={item.path} onClick={close} className={`mobile-nav__item ${isActive ? 'is-active' : ''}`} aria-current={isActive ? 'page' : undefined}>
                            <item.icon size={21} />
                            <span>{item.shortName || item.name}</span>
                        </Link>
                    );
                })}
                <button
                    type="button"
                    className={`mobile-nav__item ${open || moreItems.some((item) => isNavItemActive(item, pathname)) ? 'is-active' : ''}`}
                    onClick={() => setOpen((current) => !current)}
                    aria-expanded={open}
                    aria-controls="more-menu"
                >
                    <Menu size={21} />
                    <span>More</span>
                </button>
            </nav>
        </>
    );
}
