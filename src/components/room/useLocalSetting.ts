"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Same-tab changes (the browser's `storage` event only reaches other tabs). */
const CHANGED = "thanodi:local-setting";

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

/**
 * A setting kept in this browser (localStorage), as text, with a setter. The server renders with
 * `null`, and the saved value takes over once the page is running, so there's no hydration mismatch.
 * Private browsing that refuses storage just keeps the value for this visit.
 */
export function useLocalSetting(key: string): [string | null, (value: string) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => read(key) ?? memory.get(key) ?? null,
    () => null,
  );
  const set = useCallback(
    (next: string) => {
      memory.set(key, next);
      try {
        window.localStorage.setItem(key, next);
      } catch {
        // Kept in memory instead.
      }
      window.dispatchEvent(new Event(CHANGED));
    },
    [key],
  );
  return [value, set];
}

const memory = new Map<string, string>();
