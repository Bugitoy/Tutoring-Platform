"use client";

import { useEffect, useSyncExternalStore } from "react";
import { LIBRARY_CHANNEL } from "@/lib/board";

const noSubscription = () => () => {};

/** Passes the library to the lesson tab, which asks you to confirm and adds it. */
export function LibraryHandoff() {
  // Null while rendering on the server; the hash only exists in the browser.
  const hash = useSyncExternalStore(noSubscription, () => window.location.hash, () => null);
  const library = hash?.startsWith("#addLibrary=") && typeof BroadcastChannel !== "undefined" ? hash : undefined;

  useEffect(() => {
    if (!library) return;
    const channel = new BroadcastChannel(LIBRARY_CHANNEL);
    channel.postMessage(library);
    channel.close();
    // Browsers only let a page close a tab that a script opened; otherwise the message says what to do.
    const timer = window.setTimeout(() => window.close(), 1500);
    return () => window.clearTimeout(timer);
  }, [library]);

  return (
    <div className="w-full rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
      <h1 className="text-lg font-semibold text-foreground">
        {hash !== null && !library ? "No library to add" : "Library sent to your lesson"}
      </h1>
      <p aria-live="polite" className="mt-2 text-sm text-muted-foreground">
        {hash === null && "Sending…"}
        {library && "Go back to your lesson tab and confirm there to add it. You can close this tab."}
        {hash !== null &&
          !library &&
          "Open Library on the whiteboard, choose Browse libraries, then Add to Excalidraw on the one you want."}
      </p>
    </div>
  );
}
