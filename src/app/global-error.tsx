"use client";

import { ErrorState } from "@/components/shared/ErrorState";
import "./globals.css";

export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">
        <title>Thanodi</title>
        <main className="mx-auto flex min-h-dvh max-w-lg items-center bg-background p-6">
          <ErrorState error={error} retry={retry} className="w-full" />
        </main>
      </body>
    </html>
  );
}
