import { NotFoundState } from "@/components/shared/NotFoundState";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg items-center bg-background p-6">
      <NotFoundState homeHref="/" homeLabel="Go to Thanodi" className="w-full" />
    </main>
  );
}
