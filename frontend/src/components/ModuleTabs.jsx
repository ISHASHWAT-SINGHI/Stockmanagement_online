import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';

export default function ModuleTabs({ tabs }) {
    const { pathname } = useLocation();
    const rowRef = useRef(null);

    // On phones the tabs scroll sideways, so bring the current one into view.
    useEffect(() => {
        const row = rowRef.current;
        const active = row?.querySelector('.is-active');
        if (active) row.scrollLeft = active.offsetLeft - (row.clientWidth - active.offsetWidth) / 2;
    }, [pathname]);

    return (
        <div className="module-tabs">
            <div className="module-tabs__row" ref={rowRef}>
                {tabs.map(tab => (
                    <NavLink
                        key={tab.path}
                        to={tab.path}
                        end={tab.end}
                        className={({ isActive }) => `module-tabs__link ${isActive ? 'is-active' : ''}`}
                    >
                        {tab.label}
                    </NavLink>
                ))}
            </div>
        </div>
    );
}
