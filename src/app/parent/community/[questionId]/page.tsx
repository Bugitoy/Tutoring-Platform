import { Suspense } from "react";
import { io } from "next/cache";
import { CommunityQuestionDetail } from "@/components/community/CommunityQuestionDetail";

type Params = Promise<{ questionId: string }>;

async function ParentQuestion({ params }: { params: Params }) {
  await io();
  const { questionId } = await params;
  return <CommunityQuestionDetail questionId={questionId} role="parent" />;
}

export default function ParentQuestionPage({ params }: { params: Params }) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading">
          <div className="h-6 w-40 rounded bg-divider-soft" />
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="h-[28rem] rounded-xl bg-divider-soft" />
            <div className="h-72 rounded-xl bg-divider-soft" />
          </div>
        </div>
      }
    >
      <ParentQuestion params={params} />
    </Suspense>
  );
}
