"use client";

import { useSyncExternalStore } from "react";

/**
 * Whether side by side really puts the video beside the board here, and looks different from board
 * focus: a wide, landscape window, the `room-wide` variant in globals.css (1280px and 5:4). Narrower
 * (phones, tablets, smaller windows) it would stack them, which board focus does better. And on wide,
 * short windows under 1312px (3:2 or wider, like a Nest Hub Max at 1280×800), board focus already
 * has the call in a column beside the board (`board-side`), the same as side by side. In both cases
 * the room doesn't offer it. True on the server and until the page runs, so a computer's first
 * render is the room it keeps.
 */
export const SIDE_BY_SIDE_FITS =
  "(width >= 82rem) and (min-aspect-ratio: 5/4), (width >= 80rem) and (5/4 <= aspect-ratio < 3/2)";

export function useSideBySideFits(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(SIDE_BY_SIDE_FITS).matches, () => true);
}

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(SIDE_BY_SIDE_FITS);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
