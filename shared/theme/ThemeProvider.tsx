"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { themeMediaQuery, themeStorageKey } from "./settings";

type Theme = "light" | "dark";
type Preference = Theme | "system";
type ThemeContext = {
  resolvedTheme: Theme | undefined;
  setTheme: (theme: Theme) => void;
};

const Theme = createContext<ThemeContext | null>(null);

function readPreference(value: string | null): Preference {
  return value === "dark" || value === "light" ? value : "system";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<Preference>("system");
  const [systemTheme, setSystemTheme] = useState<Theme>();

  useEffect(() => {
    const media = window.matchMedia(themeMediaQuery);
    const updateSystem = () => setSystemTheme(media.matches ? "dark" : "light");
    const updateStorage = (event: StorageEvent) => {
      if (event.key === themeStorageKey || event.key === null)
        setPreference(readPreference(event.newValue));
    };

    try {
      setPreference(
        readPreference(window.localStorage.getItem(themeStorageKey)),
      );
    } catch {
      // System theme works even when storage is disabled.
    }
    updateSystem();
    media.addEventListener("change", updateSystem);
    window.addEventListener("storage", updateStorage);
    return () => {
      media.removeEventListener("change", updateSystem);
      window.removeEventListener("storage", updateStorage);
    };
  }, []);

  const resolvedTheme = preference === "system" ? systemTheme : preference;
  useEffect(() => {
    if (!resolvedTheme) return;
    const root = document.documentElement;
    root.classList.toggle("dark", resolvedTheme === "dark");
    root.classList.toggle("light", resolvedTheme === "light");
    root.style.colorScheme = resolvedTheme;
  }, [resolvedTheme]);

  const setTheme = useCallback((theme: Theme) => {
    setPreference(theme);
    try {
      window.localStorage.setItem(themeStorageKey, theme);
    } catch {
      // The current tab still uses the selected theme.
    }
  }, []);

  return (
    <Theme.Provider value={{ resolvedTheme, setTheme }}>
      {children}
    </Theme.Provider>
  );
}

export function useTheme() {
  const theme = useContext(Theme);
  if (!theme) throw new Error("ThemeProvider is required");
  return theme;
}
