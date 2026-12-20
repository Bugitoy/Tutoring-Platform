import { Suspense } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { PaymentRequestBanner } from "@/components/parent/PaymentRequestBanner";
import { ReportCard } from "@/components/reports/ReportCard";
import { Avatar } from "@/components/shared/Avatar";
import { EmptyState } from "@/components/shared/EmptyState";
import { StatCard } from "@/components/shared/StatCard";
import { StatusPill } from "@/components/shared/StatusPill";
import { UrlSegmentedControl } from "@/components/shared/UrlSegmentedControl";
import { PageHeader } from "@/components/shell/PageHeader";
import { buttonVariants } from "@/components/ui/button";
import { childKey, childLabel, pickChild } from "@/lib/children";
import { nowIso } from "@/lib/clock";
import { getChildMonth, getComingUp, getLesson, getPendingPaymentRequests, getTutorsForStudent } from "@/lib/data/lessons";
import { getThreads } from "@/lib/data/messages";
import { getChildrenForParent, getDemoSession, getStudent } from "@/lib/data/profiles";
import { getReportsForParent, getTermProgress } from "@/lib/data/reports";
import { listTutors } from "@/lib/data/tutors";
import { formatBookingWhen, formatLessonWhen, formatMoney, gaboroneDate, tutorShortName } from "@/lib/format";
import { subjectShort } from "@/lib/lessonStatus";
import type { Tutor } from "@/lib/types";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function joinAnd(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** The one trust line under a tutor's name, or nothing while checks are still open. */
function checksLine(tutor: Tutor): string | null {
  if (tutor.verification.id !== "verified") return null;
  return tutor.verification.qualification === "verified" ? "ID and qualification checked" : "ID checked";
}

async function ParentHome({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams;
  const now = nowIso();
  const { parent } = await getDemoSession();
  const children = await getChildrenForParent(parent.id);
  const childParam = Array.isArray(query.child) ? query.child[0] : query.child;
  const child = pickChild(children, childParam) ?? children[0];

  if (!child) {
    return (
      <>
        <PageHeader title="Home" />
        <EmptyState title="No children linked yet" description="Add a child to see their lessons and reports." />
      </>
    );
  }

  const [tutors, requests, progress, reports, comingUp, month, teaching, threads] = await Promise.all([
    listTutors(),
    getPendingPaymentRequests(parent.id),
    getTermProgress(child.id, now),
    getReportsForParent(parent.id, child.id),
    getComingUp(child.id, now, 4),
    getChildMonth(child.id, gaboroneDate(now).slice(0, 7), now),
    getTutorsForStudent(child.id),
    getThreads(parent.id),
  ]);
  const tutorOf = (id: string) => tutors.find((tutor) => tutor.id === id);

  const banners = await Promise.all(
    requests.map(async (request) => {
      const [lesson, student] = await Promise.all([getLesson(request.lessonId), getStudent(request.fromStudentId)]);
      if (!lesson || !student) return null;
      const tutor = tutorOf(lesson.tutorId);
      return {
        id: request.id,
        childName: student.firstName,
        summary: `${subjectShort(lesson.curriculumId, lesson.subjectId)} with ${tutor?.fullName ?? "a tutor"} · ${formatBookingWhen(lesson.start)} · ${formatMoney(request.amount)}`,
        note: `${student.firstName} booked this lesson. The time is held for 12 hours.`,
        reviewHref: `/parent/tutors/${lesson.tutorId}/book?request=${request.id}`,
      };
    }),
  );

  const [latest, ...older] = reports;
  const key = childKey(child);
  const childTutors = teaching.flatMap(({ tutorId, subjects }) => {
    const tutor = tutorOf(tutorId);
    if (!tutor) return [];
    const withTutor = threads.filter((thread) => thread.participantIds.includes(tutorId));
    const thread = withTutor.find((item) => item.aboutStudentId === child.id) ?? withTutor[0];
    return [
      {
        tutor,
        subjects: joinAnd([...new Set(subjects.map((item) => subjectShort(item.curriculumId, item.subjectId)))]),
        checks: checksLine(tutor),
        messageHref: thread ? `/parent/messages?thread=${thread.id}` : "/parent/messages",
      },
    ];
  });
  const calendarHref = (date?: string) => `/parent/calendar?child=${key}${date ? `&date=${date}` : ""}`;

  return (
    <>
      <PageHeader
        eyebrow={progress?.termLabel}
        eyebrowStyle="plain"
        title={`${child.firstName}’s progress`}
        actions={
          <UrlSegmentedControl
            param="child"
            label="Choose a child"
            value={key}
            options={children.map((item) => ({ value: childKey(item), label: childLabel(item) }))}
            className="w-full sm:w-72"
          />
        }
      />

      <div className="flex flex-col gap-6">
        {banners.map((banner) =>
          banner ? (
            <PaymentRequestBanner
              key={banner.id}
              requestId={banner.id}
              childName={banner.childName}
              summary={banner.summary}
              note={banner.note}
              reviewHref={banner.reviewHref}
            />
          ) : null,
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <StatCard
            label="Lessons attended this month"
            value={month.held > 0 ? `${month.attended} of ${month.held}` : "None yet"}
            subline={month.stillToCome > 0 ? `${month.stillToCome} more still to come` : undefined}
            progress={month.held > 0 ? Math.round((month.attended / month.held) * 100) : undefined}
          />
          <StatCard
            label="Homework handed in this month"
            value={month.homeworkSet > 0 ? `${month.homeworkDone} of ${month.homeworkSet}` : "None due yet"}
            subline={month.homeworkNotDue > 0 ? `${month.homeworkNotDue} more not due yet` : undefined}
            progress={month.homeworkSet > 0 ? Math.round((month.homeworkDone / month.homeworkSet) * 100) : undefined}
          />
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <section className="flex flex-col gap-3" aria-labelledby="latest-reports">
            <div className="flex items-center justify-between gap-3">
              <h2 id="latest-reports" className="text-[17px] font-bold text-foreground">
                Latest tutor reports
              </h2>
              <Link href={`/parent/reports?child=${key}`} className="text-[13px] font-semibold text-primary underline underline-offset-2">
                All reports
              </Link>
            </div>
            {latest ? (
              <>
                <ReportCard variant="feature" report={latest.report} lesson={latest.lesson} tutor={tutorOf(latest.lesson.tutorId)} now={now} />
                {older.slice(0, 2).map((item) => (
                  <ReportCard
                    key={item.report.id}
                    variant="compact"
                    report={item.report}
                    lesson={item.lesson}
                    tutor={tutorOf(item.lesson.tutorId)}
                    now={now}
                    href={`/parent/reports?child=${key}#report-${item.lesson.id}`}
                  />
                ))}
              </>
            ) : (
              <EmptyState
                title="No reports yet"
                description={`Tutors write a short report after each of ${child.firstName}’s lessons.`}
                action={
                  <Link href={`/parent/calendar?child=${key}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                    Open calendar
                  </Link>
                }
              />
            )}
          </section>

          <div className="flex flex-col gap-6">
            <section className="flex flex-col gap-3" aria-labelledby="child-tutors">
              <h2 id="child-tutors" className="text-[17px] font-bold text-foreground">
                {child.firstName}’s tutors
              </h2>
              {childTutors.length > 0 ? (
                <div className="rounded-xl border border-border bg-card">
                  <ul className="divide-y divide-border">
                    {childTutors.map(({ tutor, subjects, checks, messageHref }) => (
                      <li key={tutor.id} className="flex items-center gap-3 p-4">
                        <Avatar initials={tutor.initials} size={36} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-bold text-foreground">{tutor.fullName}</p>
                          <p className="text-xs text-muted-foreground">{subjects}</p>
                          {checks ? (
                            <p className="mt-1 flex items-center gap-1.5 text-xs text-foreground">
                              <Check aria-hidden="true" className="size-3.5 shrink-0 text-status-success-fg" />
                              {checks}
                            </p>
                          ) : null}
                        </div>
                        <Link
                          href={messageHref}
                          aria-label={`Message ${tutor.fullName}`}
                          className={buttonVariants({ variant: "outline", size: "sm" })}
                        >
                          Message
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
                    Lessons happen only in the app.
                  </p>
                </div>
              ) : (
                <EmptyState
                  title="No tutors yet"
                  description={`Find a tutor for ${child.firstName} and book a first lesson.`}
                  action={
                    <Link href="/parent/tutors" className={buttonVariants({ variant: "outline", size: "sm" })}>
                      Find tutors
                    </Link>
                  }
                />
              )}
            </section>

            <section className="flex flex-col gap-3" aria-labelledby="coming-up">
              <div className="flex items-center justify-between gap-3">
                <h2 id="coming-up" className="text-[17px] font-bold text-foreground">
                  Coming up
                </h2>
                <Link href={calendarHref()} className="text-[13px] font-semibold text-primary underline underline-offset-2">
                  Open calendar
                </Link>
              </div>
              {comingUp.length > 0 ? (
                <ul className="divide-y divide-border rounded-xl border border-border bg-card">
                  {comingUp.map((lesson) => {
                    const tutor = tutorOf(lesson.tutorId);
                    return (
                      <li key={lesson.id}>
                        <Link
                          href={calendarHref(gaboroneDate(lesson.start))}
                          className="flex items-center justify-between gap-3 px-4 py-3 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-surface-subtle"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground">{formatLessonWhen(lesson.start, now)}</p>
                            <p className="truncate text-xs text-muted-foreground">
                              {subjectShort(lesson.curriculumId, lesson.subjectId)} ·{" "}
                              {tutor ? tutorShortName(tutor.fullName) : "Tutor"} · {lesson.durationMin} min
                            </p>
                          </div>
                          {lesson.status === "live" ? (
                            <StatusPill tone="live">Live now</StatusPill>
                          ) : lesson.status === "awaiting_payment" ? (
                            <StatusPill tone="warning">Waiting for payment</StatusPill>
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <EmptyState
                  title="Nothing booked"
                  description={`${child.firstName} has no lessons coming up.`}
                  action={
                    <Link href="/parent/tutors" className={buttonVariants({ variant: "outline", size: "sm" })}>
                      Find tutors
                    </Link>
                  }
                />
              )}
            </section>
          </div>
        </div>
      </div>
    </>
  );
}

export default function ParentHomePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading">
          <div className="h-16 rounded-xl bg-divider-soft" />
          <div className="h-24 rounded-xl bg-divider-soft" />
          <div className="grid gap-4 md:grid-cols-3">
            <div className="h-28 rounded-xl bg-divider-soft" />
            <div className="h-28 rounded-xl bg-divider-soft" />
            <div className="h-28 rounded-xl bg-divider-soft" />
          </div>
        </div>
      }
    >
      <ParentHome searchParams={searchParams} />
    </Suspense>
  );
}
