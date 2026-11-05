import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "./EmptyState";

// TODO(spec): not-found copy isn't in the spec.
export function NotFoundState({ homeHref, homeLabel, className }: { homeHref: string; homeLabel: string; className?: string }) {
  return (
    <EmptyState
      className={className}
      title="We couldn’t find that page"
      description="It may have moved, or the link may be wrong."
      action={
        <Link href={homeHref} className={buttonVariants({ variant: "outline", size: "sm", className: "mt-1" })}>
          {homeLabel}
        </Link>
      }
    />
  );
}
