"use client";

import { ErrorState } from "@/components/shared/ErrorState";

export default function TutorError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorState error={error} retry={retry} />;
}
