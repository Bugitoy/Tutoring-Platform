"use client";

import { ErrorState } from "@/components/shared/ErrorState";

export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg items-center bg-background p-6">
      <ErrorState error={error} retry={retry} className="w-full" />
    </main>
  );
}
