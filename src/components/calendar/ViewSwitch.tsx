import Link from "next/link";
import { cn } from "cn";

export type ViewSwitchOption = { label: string; href: string; current: boolean };

/** Month | Week: links that look like a segmented control, so each view has its own URL. */
export function ViewSwitch({ options, className }: { options: ViewSwitchOption[]; className?: string }) {
  return (
    <nav aria-label="Calendar view" className={cn("flex rounded-xl bg-divider-soft p-1", className)}>
      {options.map((option) => (
        <Link
          key={option.label}
          href={option.href}
          aria-current={option.current ? "page" : undefined}
          className={cn(
            "flex min-h-9 flex-1 items-center justify-center rounded-lg px-4 text-[13px] font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
            option.current &&
              "bg-card font-bold text-primary shadow-[0_1px_2px_color-mix(in_srgb,var(--foreground)_15%,transparent)]",
          )}
        >
          {option.label}
        </Link>
      ))}
    </nav>
  );
}
