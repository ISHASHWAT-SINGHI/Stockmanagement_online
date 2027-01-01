import { Outlet } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Sidebar from '../components/Sidebar';
import MobileNav from '../components/MobileNav';
import KbdHint from '../components/KbdHint';

const globalHints = [
    { key: 'Alt+1-7', label: 'Navigate' },
    { key: 'Alt+N', label: 'New' },
    { key: 'Esc', label: 'Close' },
    { key: 'Enter', label: 'Confirm' },
];

export default function MainLayout() {
    return (
        <div className="app-shell">
            <div className="app-shell__row">
                <Sidebar />
                <div className="app-shell__content">
                    <Navbar />
                    <main className="app-main scrollbar">
                        <Outlet />
                    </main>
                </div>
            </div>

            <KbdHint hints={globalHints} />
            <MobileNav />
        </div>
    );
}
