"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Calls `onEscape` when Esc is pressed while `active`, unless something else is using Esc: typing
 * (Excalidraw's text, an input), or a menu or dialog closing (they mark the key as handled).
 */
export function useEscapeKey(active: boolean, onEscape: () => void) {
  const latest = useRef(onEscape);
  useEffect(() => {
    latest.current = onEscape;
  });
  useEffect(() => {
    if (!active) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || target.closest("input, textarea, select, [role='menu'], [role='dialog']"))
      ) {
        return;
      }
      latest.current();
    }
    // Bubbling, after Excalidraw, menus and dialogs have had the key.
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);
}

/**
 * Fullscreen for part of the room (the whiteboard, or the video): it covers the browser window
 * (`full`), not the whole screen, so your other tabs and windows stay where they are. Esc leaves it
 * (see `useEscapeKey`).
 */
export function useFullscreen() {
  const [full, setFull] = useState(false);
  const exit = useCallback(() => setFull(false), []);
  useEscapeKey(full, exit);
  const enter = useCallback(() => setFull(true), []);
  const toggle = useCallback(() => setFull((was) => !was), []);
  return { full, enter, exit, toggle };
}
