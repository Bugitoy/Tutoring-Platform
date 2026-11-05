import type { ReactNode } from "react";
import { cn } from "cn";

/** A sideways-scrolling area that keyboard users can focus and scroll with the arrow keys. */
export function ScrollRegion({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className={cn("relative overflow-x-auto outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", className)}
    >
      {children}
    </div>
  );
}
