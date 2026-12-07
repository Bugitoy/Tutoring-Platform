import Link from "next/link";
import { cn } from "cn";
import type { AccountChipData } from "@/lib/account";

type AccountChipProps = {
  account: AccountChipData;
  href: string;
  active?: boolean;
};

export function AccountChip({ account, href, active = false }: AccountChipProps) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-2.5 border-t border-border px-2.5 py-2.5",
        active && "bg-accent",
      )}
    >
      <span
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-foreground"
        aria-hidden="true"
      >
        {account.initials}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-semibold text-foreground">{account.name}</span>
        <span className="block truncate text-[11px] text-muted-foreground">{account.subline}</span>
      </span>
    </Link>
  );
}
