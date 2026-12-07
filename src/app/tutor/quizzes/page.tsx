import { Suspense } from "react";
import { io } from "next/cache";
import { QuizBuilderWorkspace, type WorkspaceSearchParams } from "@/components/quizzes/QuizBuilderWorkspace";
import { PageHeader } from "@/components/shell/PageHeader";
import { getDemoSession } from "@/lib/data/profiles";
import { getQuizSourceDocuments } from "@/lib/data/resources";
import { isGeminiConfigured } from "@/lib/gemini";

async function TutorQuizzes({ searchParams }: { searchParams: Promise<WorkspaceSearchParams> }) {
  await io();
  const [params, { tutor }] = await Promise.all([searchParams, getDemoSession()]);
  const documents = await getQuizSourceDocuments(tutor.id);

  return (
    <>
      <PageHeader
        title="Resources"
        subtitle="Manage your documents, flashcards, past papers, syllabi, and question bank and turn papers into quizzes with Gemini."
      />
      <QuizBuilderWorkspace
        tutorId={tutor.id}
        libraryDocuments={documents}
        geminiConfigured={isGeminiConfigured()}
        initialDocId={params.doc}
        initialSearchParams={params}
      />
    </>
  );
}

export default function TutorQuizzesPage({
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
          <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="h-96 rounded-xl bg-divider-soft" />
            <div className="h-96 rounded-xl bg-divider-soft" />
          </div>
        </div>
      }
    >
      <TutorQuizzes searchParams={searchParams} />
    </Suspense>
  );
}
