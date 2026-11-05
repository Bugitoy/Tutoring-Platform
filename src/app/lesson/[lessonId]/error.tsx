"use client";

import { useEffect } from "react";
import { Logo } from "@/components/shell/Logo";
import { Button } from "@/components/ui/button";

export default function LessonRoomError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    // TODO(spec): send to an error reporting service once one is chosen.
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-dvh flex-col bg-room-bg text-room-text">
      <header className="border-b border-room-control px-4 py-3">
        <Logo wordmarkClassName="text-room-text" />
      </header>
      <main className="flex flex-1 items-center justify-center p-6">
        <div role="alert" className="max-w-md text-center">
          <h1 className="text-lg font-semibold">Something went wrong</h1>
          <p className="mt-2 text-sm text-room-muted">We couldn’t open the lesson room. Check your connection and try again.</p>
          <Button variant="accent-navy" className="mt-6" onClick={() => retry()}>
            Try again
          </Button>
        </div>
      </main>
    </div>
  );
}
