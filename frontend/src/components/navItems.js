import {
    LayoutDashboard, Package, ShoppingCart, Truck, Users, BarChart3, Settings, RefreshCcw
} from 'lucide-react';

// `also` lists the other pages that belong to the same menu entry.
export const navItems = [
    { name: 'Dashboard', shortName: 'Home', path: '/', icon: LayoutDashboard, shortcut: '1' },
    { name: 'Products', path: '/products', icon: Package, shortcut: '2' },
    { name: 'Sales', path: '/sales', icon: ShoppingCart, shortcut: '3', also: ['/sales-returns'] },
    { name: 'Purchases', path: '/purchases', icon: Truck, shortcut: '4' },
    { name: 'Contacts', path: '/contacts', icon: Users, shortcut: '5' },
    { name: 'Accounting', path: '/daily-ledger', icon: BarChart3, shortcut: '6', also: ['/customer-ledger', '/supplier-ledger', '/payments'] },
    { name: 'Returns', path: '/stock-returns', icon: RefreshCcw, shortcut: '7', also: ['/credit-notes', '/stock-adjustments', '/returns-history'] },
    { name: 'Settings', path: '/settings', icon: Settings },
];

export function isNavItemActive(item, pathname) {
    if (pathname === item.path || item.also?.includes(pathname)) return true;
    return item.path !== '/' && pathname.startsWith(`${item.path}/`);
}
