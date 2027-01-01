import { useCallback, useSyncExternalStore } from 'react';

const STORAGE_KEY = 'theme';
const listeners = new Set();

function getTheme() {
    return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

// index.html applies the saved theme before the first paint; this hook switches it.
export function useTheme() {
    const theme = useSyncExternalStore(subscribe, getTheme);
    const toggleTheme = useCallback(() => {
        const next = getTheme() === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = next;
        try {
            localStorage.setItem(STORAGE_KEY, next);
        } catch {
            // Storage can be blocked; the theme still applies until the page is closed.
        }
        listeners.forEach((listener) => listener());
    }, []);
    return { theme, toggleTheme };
}
