import { createContext, useCallback, useContext, useEffect, useState } from 'react';

const STORAGE_KEY = 'schoolhub_sa_theme';
const MODES = ['system', 'light', 'dark'];
const ThemeContext = createContext(null);

function readInitialTheme() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return MODES.includes(saved) ? saved : 'system';
  } catch {
    return 'system';
  }
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(readInitialTheme);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', theme);
    }
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Ignore storage quota errors in restricted browsing contexts
    }
  }, [theme]);

  const setTheme = useCallback((nextTheme) => {
    if (MODES.includes(nextTheme)) setThemeState(nextTheme);
  }, []);

  const cycleTheme = useCallback(() => {
    setThemeState((prev) => MODES[(MODES.indexOf(prev) + 1) % MODES.length]);
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, cycleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
