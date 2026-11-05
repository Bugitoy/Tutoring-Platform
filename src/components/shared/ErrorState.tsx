"use client";

import { useEffect } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";

type ErrorStateProps = {
  error: unknown;
  retry: () => void;
  description?: string;
  className?: string;
};

export function ErrorState({
  error,
  retry,
  description = "We couldn’t load this page. Check your connection and try again.",
  className,
}: ErrorStateProps) {
  useEffect(() => {
    // TODO(spec): send to an error reporting service once one is chosen.
    console.error(error);
  }, [error]);

  return (
    <div role="alert" className={cn("flex flex-col items-start gap-2 rounded-xl border border-border bg-card p-6", className)}>
      <p className="text-[15px] font-semibold text-foreground">Something went wrong</p>
      <p className="text-sm text-muted-foreground">{description}</p>
      <Button variant="outline" size="sm" className="mt-1" onClick={() => retry()}>
        Try again
      </Button>
    </div>
  );
}
