"use client";

import {
  createContext,
  useContext,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { clearEvent } from "./history-store";
import { Monitor, Moon, Sun } from "lucide-react";

type Theme = "system" | "light" | "dark";
const key = "scamshield-theme";
let current: Theme | undefined;
const listeners = new Set<() => void>();

function readTheme(): Theme {
  if (current) return current;
  try {
    const stored = localStorage.getItem(key);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // Theme still works in memory when browser storage is disabled.
  }
  return "system";
}
function subscribe(listener: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === key || event.key === null) {
      current = undefined;
      listener();
    }
  }
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}
function setTheme(theme: Theme) {
  current = theme;
  try {
    if (theme === "system") localStorage.removeItem(key);
    else localStorage.setItem(key, theme);
  } catch {
    // Keep the choice for this tab even if persistence fails.
  }
  listeners.forEach((listener) => listener());
}
const ThemeContext = createContext<Theme>("system");
export function ThemeProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const reset = () => setTheme("system");
    window.addEventListener(clearEvent, reset);
    return () => window.removeEventListener(clearEvent, reset);
  }, []);
  const theme = useSyncExternalStore(
    subscribe,
    readTheme,
    () => "system" as const,
  );
  return (
    <ThemeContext.Provider value={theme}>
      <div className="theme" data-theme={theme}>
        {children}
      </div>
    </ThemeContext.Provider>
  );
}
export function ThemeToggle() {
  const theme = useContext(ThemeContext);
  const Icon = theme === "system" ? Monitor : theme === "light" ? Sun : Moon;
  return (
    <label className="theme-picker">
      <Icon size={17} aria-hidden="true" />
      <span className="sr-only">Color theme</span>
      <select
        value={theme}
        onChange={(event) => {
          const value = event.target.value;
          if (value === "system" || value === "light" || value === "dark")
            setTheme(value);
        }}
      >
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
