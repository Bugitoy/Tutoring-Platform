import { Suspense } from "react";
import { io } from "next/cache";
import { AskQuestionDialog } from "@/components/community/AskQuestionDialog";
import { CommunityFeed } from "@/components/community/CommunityFeed";
import { CommunityRulesCard, HowPointsWorkCard, StuckCard } from "@/components/community/CommunitySideCards";
import type { FeedQuestion } from "@/components/community/QuestionCard";
import { PageHeader } from "@/components/shell/PageHeader";
import { getMember, getQuestions } from "@/lib/data/community";
import { getDemoSession } from "@/lib/data/profiles";
import { formatAgo } from "@/lib/format";
import { courseLabel } from "@/lib/lessonStatus";
import { MOCK_NOW_ISO } from "@/lib/mock/ids";

async function ParentCommunity() {
  await io();
  const [{ student, parent }, questions] = await Promise.all([getDemoSession(), getQuestions()]);
  const profile = student.learningProfile;
  const mainSubjectId = profile.goals[0]?.subjectId ?? profile.subjectIds[0];

  const feed: FeedQuestion[] = questions.map((question) => ({
    id: question.id,
    title: question.title,
    status: question.status,
    answerCount: question.answerCount,
    course: courseLabel(question.curriculumId, question.subjectId),
    topic: question.topic,
    byline: `${getMember(question.authorId).name} · ${formatAgo(question.createdAt, MOCK_NOW_ISO)}`,
    curriculumId: question.curriculumId,
    subjectId: question.subjectId,
    isMine: question.authorId === parent.id || question.authorId === student.id,
    isPastPaper: Boolean(question.pastPaperRef),
  }));

  return (
    <>
      <PageHeader
        title="Community"
        subtitle="Browse student questions and tutor-verified explanations across Botswana and beyond."
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-4">
          <div>
            <AskQuestionDialog
              defaultCurriculumId={profile.curriculumId}
              defaultSubjectId={mainSubjectId}
              pool={questions.map(({ id, title, curriculumId, subjectId }) => ({ id, title, curriculumId, subjectId }))}
              baseHref="/parent/community"
            />
          </div>
          <CommunityFeed
            questions={feed}
            defaultCurriculumId={profile.curriculumId}
            baseHref="/parent/community"
          />
        </div>
        <aside className="flex flex-col gap-4">
          <StuckCard href="/parent/tutors" />
          <HowPointsWorkCard />
          <CommunityRulesCard />
        </aside>
      </div>
    </>
  );
}

export default function ParentCommunityPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading">
          <div className="h-20 rounded-xl bg-divider-soft" />
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="h-[28rem] rounded-xl bg-divider-soft" />
            <div className="h-[28rem] rounded-xl bg-divider-soft" />
          </div>
        </div>
      }
    >
      <ParentCommunity />
    </Suspense>
  );
}
