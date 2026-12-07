"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { paginationRange } from "@/lib/syllabi";

/**
 * Compact numbered pagination bar (e.g. "Showing 1–6 of 14" + "‹ 1 2 3 ›").
 * Returns null when everything fits on a single page so short lists stay clean.
 */
export function PaginationBar({
  page,
  totalPages,
  totalItems,
  startIndex,
  endIndex,
  itemLabel = "items",
  onPageChange,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  itemLabel?: string;
  onPageChange: (nextPage: number) => void;
}) {
  if (totalPages <= 1) return null;

  const tokens = paginationRange(page, totalPages);

  return (
    <nav
      aria-label={`${itemLabel} pagination`}
      className="flex flex-wrap items-center justify-between gap-3 border-t border-divider-soft pt-3.5"
    >
      <p className="text-xs text-muted-foreground">
        Showing{" "}
        <span className="font-semibold text-foreground">
          {startIndex}–{endIndex}
        </span>{" "}
        of <span className="font-semibold text-foreground">{totalItems}</span> {itemLabel}
      </p>

      <div className="flex flex-wrap items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Previous page"
          className="h-8 px-2"
        >
          <ChevronLeft className="size-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Prev</span>
        </Button>

        {tokens.map((token, idx) =>
          token === "ellipsis" ? (
            <span
              key={`ellipsis-${idx}`}
              aria-hidden="true"
              className="flex h-8 w-7 items-center justify-center text-xs text-muted-foreground"
            >
              …
            </span>
          ) : (
            <button
              key={token}
              type="button"
              onClick={() => onPageChange(token)}
              aria-label={`Page ${token}`}
              aria-current={token === page ? "page" : undefined}
              className={
                token === page
                  ? "flex h-8 min-w-8 items-center justify-center rounded-md bg-primary px-2 text-xs font-bold text-primary-foreground shadow-2xs"
                  : "flex h-8 min-w-8 items-center justify-center rounded-md border border-border bg-card px-2 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-surface-subtle"
              }
            >
              {token}
            </button>
          ),
        )}

        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Next page"
          className="h-8 px-2"
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
