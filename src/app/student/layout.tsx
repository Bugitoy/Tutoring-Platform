import type { ReactNode } from "react";
import { Suspense } from "react";
import { ShellSkeleton } from "@/components/shared/PageSkeleton";
import { AppShell } from "@/components/shell/AppShell";
import { studentAccount } from "@/lib/account";
import { getDemoSession } from "@/lib/data/profiles";
import { canBook } from "@/lib/permissions";

export default async function StudentLayout({ children }: { children: ReactNode }) {
  const { student } = await getDemoSession();

  return (
    <Suspense fallback={<ShellSkeleton />}>
      <AppShell
        role="student"
        account={studentAccount(student)}
        hideFindTutors={!canBook(student)}
      >
        {children}
      </AppShell>
    </Suspense>
  );
}
