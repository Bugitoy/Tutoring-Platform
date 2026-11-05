import { cn } from "cn";

function Block({ className }: { className?: string }) {
  return <div className={cn("rounded-xl bg-divider-soft", className)} />;
}

type PageSkeletonProps = {
  /** `list`: header, filter bar and a stack of cards. `split`: header, main column and a side column. */
  layout: "list" | "split";
  label?: string;
};

export function PageSkeleton({ layout, label = "Loading" }: PageSkeletonProps) {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label={label}>
      <div className="flex flex-col gap-2">
        <Block className="h-8 w-56 rounded-lg" />
        <Block className="h-4 w-80 max-w-full rounded-md" />
      </div>
      {layout === "list" ? (
        <>
          <Block className="h-28" />
          <div className="flex flex-col gap-4">
            <Block className="h-40" />
            <Block className="h-40" />
            <Block className="h-40" />
          </div>
        </>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="flex flex-col gap-4">
            <Block className="h-48" />
            <Block className="h-64" />
          </div>
          <div className="flex flex-col gap-4">
            <Block className="h-44" />
            <Block className="h-32" />
          </div>
        </div>
      )}
    </div>
  );
}

export function ShellSkeleton() {
  return (
    <div className="min-h-dvh bg-background" aria-busy="true" aria-label="Loading">
      <div className="fixed inset-y-0 left-0 hidden w-[240px] border-r border-border bg-card lg:block" />
      <div className="h-14 border-b border-border bg-card lg:hidden" />
    </div>
  );
}
