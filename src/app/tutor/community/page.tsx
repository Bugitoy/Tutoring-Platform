import { Suspense } from "react";
import { io } from "next/cache";
import { AskQuestionDialog } from "@/components/community/AskQuestionDialog";
import { CommunityFeed } from "@/components/community/CommunityFeed";
import { CommunityRulesCard, HowPointsWorkCard } from "@/components/community/CommunitySideCards";
import type { FeedQuestion } from "@/components/community/QuestionCard";
import { NavyCard } from "@/components/shared/NavyCard";
import { PageHeader } from "@/components/shell/PageHeader";
import { getMember, getQuestions } from "@/lib/data/community";
import { getDemoSession } from "@/lib/data/profiles";
import { formatAgo } from "@/lib/format";
import { courseLabel } from "@/lib/lessonStatus";
import { MOCK_NOW_ISO } from "@/lib/mock/ids";

async function TutorCommunity() {
  await io();
  const [{ tutor }, questions] = await Promise.all([getDemoSession(), getQuestions()]);

  const firstOffering = tutor.offerings.find((o) => o.subjectId) ?? tutor.offerings[0];
  const defaultCurriculumId = firstOffering?.curriculumId ?? "bgcse";
  const defaultSubjectId = firstOffering?.subjectId ?? "mathematics";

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
    isMine: question.authorId === tutor.id,
    isPastPaper: Boolean(question.pastPaperRef),
  }));

  const unansweredCount = questions.filter((q) => q.status === "unanswered").length;

  return (
    <>
      <PageHeader
        title="Community"
        subtitle="Answer student questions, share step-by-step explanations, and help learners across Botswana and beyond."
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-4">
          <div>
            <AskQuestionDialog
              defaultCurriculumId={defaultCurriculumId}
              defaultSubjectId={defaultSubjectId}
              pool={questions.map(({ id, title, curriculumId, subjectId }) => ({ id, title, curriculumId, subjectId }))}
              baseHref="/tutor/community"
            />
          </div>
          <CommunityFeed
            questions={feed}
            defaultCurriculumId={defaultCurriculumId}
            baseHref="/tutor/community"
          />
        </div>
        <aside className="flex flex-col gap-4">
          <NavyCard eyebrow="Help students today">
            <p className="text-[28px] leading-none font-bold text-on-navy">{unansweredCount}</p>
            <p className="mt-2 text-[13px] text-on-navy-muted">
              {unansweredCount === 1 ? "Unanswered question waiting for a step-by-step explanation." : "Unanswered questions waiting for step-by-step explanations."}
            </p>
          </NavyCard>
          <HowPointsWorkCard />
          <CommunityRulesCard />
        </aside>
      </div>
    </>
  );
}

export default function TutorCommunityPage() {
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
      <TutorCommunity />
    </Suspense>
  );
}
