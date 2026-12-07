import { Suspense } from "react";
import { io } from "next/cache";
import { QuizBuilderWorkspace, type WorkspaceSearchParams } from "@/components/quizzes/QuizBuilderWorkspace";
import { PageHeader } from "@/components/shell/PageHeader";
import { getDemoSession } from "@/lib/data/profiles";
import { getQuizSourceDocuments } from "@/lib/data/resources";
import { isGeminiConfigured } from "@/lib/gemini";

async function ParentResources({ searchParams }: { searchParams: Promise<WorkspaceSearchParams> }) {
  await io();
  const [params, { parent }] = await Promise.all([searchParams, getDemoSession()]);
  const documents = await getQuizSourceDocuments(parent.id);

  return (
    <>
      <PageHeader
        title="Resources"
        subtitle="Browse official syllabi and past papers, organise study documents, review flashcards, and create practice quizzes."
      />
      <QuizBuilderWorkspace
        tutorId={parent.id}
        libraryDocuments={documents}
        geminiConfigured={isGeminiConfigured()}
        initialDocId={params.doc}
        initialSearchParams={params}
      />
    </>
  );
}

export default function ParentResourcesPage({
  searchParams,
}: {
  searchParams: Promise<WorkspaceSearchParams>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading">
          <div className="h-16 rounded-xl bg-divider-soft" />
          <div className="h-12 w-72 rounded-xl bg-divider-soft" />
          <div className="h-96 rounded-xl bg-divider-soft" />
        </div>
      }
    >
      <ParentResources searchParams={searchParams} />
    </Suspense>
  );
}
