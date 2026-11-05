import { Suspense } from "react";
import { BookPage } from "@/components/booking/BookPage";
import { PageSkeleton } from "@/components/shared/PageSkeleton";

export default function StudentBookRoute({
  params,
  searchParams,
}: {
  params: Promise<{ tutorId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<PageSkeleton layout="split" label="Loading booking" />}>
      <BookPage role="student" params={params} searchParams={searchParams} />
    </Suspense>
  );
}
