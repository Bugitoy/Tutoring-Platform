import { Suspense } from "react";
import { io } from "next/cache";
import { QuizBuilderWorkspace, type WorkspaceSearchParams } from "@/components/quizzes/QuizBuilderWorkspace";
import { PageHeader } from "@/components/shell/PageHeader";
import { getMainTutorId } from "@/lib/data/lessons";
import { getDemoSession } from "@/lib/data/profiles";
import { getQuizSourceDocuments, getStudentFiles } from "@/lib/data/resources";
import { getTutor } from "@/lib/data/tutors";
import { isGeminiConfigured } from "@/lib/gemini";

async function StudentResources({ searchParams }: { searchParams: Promise<WorkspaceSearchParams> }) {
  await io();
  const [params, { student }] = await Promise.all([searchParams, getDemoSession()]);
  const [documents, files, mainTutorId] = await Promise.all([
    getQuizSourceDocuments(student.id),
    getStudentFiles(student.id),
    getMainTutorId(student.id),
  ]);
  const tutor = mainTutorId ? await getTutor(mainTutorId) : undefined;

  return (
    <>
      <PageHeader
        title="Resources"
        subtitle="Your lesson notes and tutors’ files, past papers and syllabi, flashcards and practice quizzes, all in one place."
      />
      <QuizBuilderWorkspace
        tutorId={student.id}
        libraryDocuments={documents}
        geminiConfigured={isGeminiConfigured()}
        initialDocId={params.doc}
        initialSearchParams={params}
        studentFiles={files}
        studyHelper={{ tutorName: tutor?.fullName }}
        defaultCurriculumId={student.learningProfile.curriculumId}
      />
    </>
  );
}

export default function StudentResourcesPage({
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
      <StudentResources searchParams={searchParams} />
    </Suspense>
  );
}
