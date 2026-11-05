import type { ReactNode } from "react";
import { Suspense } from "react";
import { ShellSkeleton } from "@/components/shared/PageSkeleton";
import { AppShell } from "@/components/shell/AppShell";
import { parentAccount } from "@/lib/account";
import { getChildrenForParent, getDemoSession } from "@/lib/data/profiles";

export default async function ParentLayout({ children }: { children: ReactNode }) {
  const { parent } = await getDemoSession();
  const childrenOfParent = await getChildrenForParent(parent.id);

  return (
    <Suspense fallback={<ShellSkeleton />}>
      <AppShell role="parent" account={parentAccount(parent, childrenOfParent)}>
        {children}
      </AppShell>
    </Suspense>
  );
}
