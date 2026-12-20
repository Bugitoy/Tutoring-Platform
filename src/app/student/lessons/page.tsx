import { Suspense } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { MonthView } from "@/components/calendar/MonthView";
import { ViewSwitch } from "@/components/calendar/ViewSwitch";
import {
  TimelineKey,
  WeekGlance,
  WeekTimeline,
  type GlanceRow,
  type TimelineAction,
  type TimelineDayView,
  type TimelineLessonView,
  type TimelineMark,
  type TimelineRowView,
} from "@/components/calendar/WeekTimeline";
import { NextLessonHero } from "@/components/lessons/NextLessonHero";
import { ClassQueueCard } from "@/components/quizzes/ClassQueueCard";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shell/PageHeader";
import { buttonVariants } from "@/components/ui/button";
import { isYm, isYmd, monthGrid, monthOf, shiftMonth, subjectCat } from "@/lib/calendar";
import { nowIso } from "@/lib/clock";
import { getNextLesson, getStudentLessons } from "@/lib/data/lessons";
import { getThreads, threadHref } from "@/lib/data/messages";
import { getDemoSession, getParent } from "@/lib/data/profiles";
import { getReportForLesson } from "@/lib/data/reports";
import { listTutors } from "@/lib/data/tutors";
import {
  addGaboroneDays,
  formatLessonDay,
  formatMonthTitle,
  formatTime,
  formatTimeRange,
  formatWeekday,
  gaboroneDate,
} from "@/lib/format";
import { courseLabel, joinIsOpen, lessonStatusKey, lessonStatusView, subjectShort } from "@/lib/lessonStatus";
import { canBook } from "@/lib/permissions";
import { buildBookingDays } from "@/lib/slots";
import { formatWeekTitle, weekStartOf } from "@/lib/tutorWeek";
import type { Lesson, Report } from "@/lib/types";
import { buildWeekTimeline, lessonProgress } from "@/lib/weekTimeline";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const PATH = "/student/lessons";

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function plural(count: number, word: string) {
  return `${count} ${count === 1 ? word : `${word}s`}`;
}

/** "homework done", "homework due Sat" or "homework set", from the lesson's report. */
function homeworkNote(report: Report | undefined): string | undefined {
  const homework = report?.homework;
  if (!homework) return undefined;
  if (homework.done) return "homework done";
  return homework.due ? `homework due ${formatWeekday(homework.due)}` : "homework set";
}

async function MyLessons({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams;
  const now = nowIso();
  const today = gaboroneDate(now);
  const thisWeek = weekStartOf(today);
  const thisMonth = monthOf(today);

  // Month is the default view; `?view=week` shows the timeline. `?date=` opens either on that day.
  const dateParam = one(query.date);
  const focusDate = isYmd(dateParam) ? dateParam : undefined;
  const weekParam = one(query.week);
  const monthParam = one(query.month);
  const view = one(query.view) === "week" ? "week" : "month";
  const weekStart = isYmd(weekParam) ? weekStartOf(weekParam) : focusDate ? weekStartOf(focusDate) : thisWeek;
  const month = isYm(monthParam) ? monthParam : focusDate ? monthOf(focusDate) : thisMonth;
  const weeks = monthGrid(month);
  const [from, to] =
    view === "week" ? [weekStart, addGaboroneDays(weekStart, 6)] : [weeks[0][0], weeks[weeks.length - 1][6]];

  const { student } = await getDemoSession();
  const [parent, tutors, lessons, next, threads] = await Promise.all([
    student.linkedParentId ? getParent(student.linkedParentId) : undefined,
    listTutors(),
    getStudentLessons(student.id, from, to),
    getNextLesson(student.id, now),
    getThreads(student.id),
  ]);
  const reports = new Map(await Promise.all(lessons.map(async (lesson) => [lesson.id, await getReportForLesson(lesson.id)] as const)));

  const tutorName = (id: string) => tutors.find((tutor) => tutor.id === id)?.fullName ?? "your tutor";
  const parentName = parent?.firstName;
  const payer = parentName ?? "your parent";
  const bookable = canBook(student);
  const nextTutor = next ? tutorName(next.tutorId) : undefined;

  const monthHref = (yyyyMm: string) => (yyyyMm === thisMonth ? PATH : `${PATH}?month=${yyyyMm}`);
  const weekHref = (start: string) => `${PATH}?view=week${start === thisWeek ? "" : `&week=${start}`}`;
  /** This view, so a lesson summary's back link returns here (in Month view, on the lesson's day). */
  const hereFor = (lesson: Lesson) => {
    if (view === "week") return weekHref(weekStart);
    const href = monthHref(month);
    return `${href}${href.includes("?") ? "&" : "?"}date=${gaboroneDate(lesson.start)}`;
  };

  function toRow(lesson: Lesson): TimelineLessonView {
    const subject = subjectShort(lesson.curriculumId, lesson.subjectId);
    const status = lessonStatusView(lesson, "student", { now, parentName });
    const mark: TimelineMark =
      status.key === "live"
        ? "live"
        : status.key === "done"
          ? "done"
          : status.key === "missed" || status.key === "cancelled"
            ? "missed"
            : status.key === "awaiting_payment"
              ? "pending"
              : lesson.id === next?.id
                ? "next"
                : "upcoming";

    const actions: TimelineAction[] = [];
    // Join only shows once the room is open, as on the Next lesson card.
    const joinShut = status.action?.label === "Join" && !joinIsOpen(lesson, now);
    if (status.action && status.action.label !== "Message tutor" && !joinShut) {
      const href =
        status.action.label === "View summary"
          ? `${status.action.href}?from=${encodeURIComponent(hereFor(lesson))}`
          : status.action.href;
      actions.push({ ...status.action, href, primary: status.action.label === "Join" });
    }
    actions.push({ label: "Message tutor", href: threadHref(threads, "/student/messages", lesson.tutorId) });

    return {
      kind: "lesson",
      id: lesson.id,
      cat: subjectCat(lesson.subjectId),
      mark,
      start: formatTime(lesson.start),
      range: formatTimeRange(lesson.start, lesson.durationMin),
      struck: status.key === "cancelled",
      name: subject,
      title: lesson.title,
      meta: [`${tutorName(lesson.tutorId)} · ${lesson.durationMin} min`, homeworkNote(reports.get(lesson.id))]
        .filter(Boolean)
        .join(" · "),
      status: { label: status.label, tone: status.tone },
      actions,
    };
  }

  /** The side panel for a week's or a month's lessons. */
  function glance(eyebrow: string, list: Lesson[], showNow: boolean) {
    const progress = lessonProgress(list, now);
    const breakdown = [
      progress.done > 0 ? `${progress.done} done` : "",
      progress.missed > 0 ? `${progress.missed} missed` : "",
      progress.toCome > 0 ? `${progress.toCome} to come` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const counted = list.filter((lesson) => {
      const key = lessonStatusKey(lesson, now);
      return key !== "cancelled" && key !== "awaiting_payment";
    });
    const subjects: GlanceRow[] = [...new Set(counted.map((lesson) => lesson.subjectId))]
      .map((subjectId) => {
      const own = counted.filter((lesson) => lesson.subjectId === subjectId);
      const teachers = [...new Set(own.map((lesson) => tutorName(lesson.tutorId)))];
      return {
        id: subjectId,
        name: subjectShort(own[0].curriculumId, subjectId),
        cat: subjectCat(subjectId),
        line: `${plural(own.length, "lesson")} · ${teachers.join(", ")}`,
        count: own.length,
      };
    })
      // Busiest subject first.
      .sort((a, b) => b.count - a.count);
    return (
      <>
        <WeekGlance
          eyebrow={eyebrow}
          total={progress.lessons === 0 ? "No lessons" : plural(progress.lessons, "lesson")}
          breakdown={breakdown || undefined}
          rows={subjects}
          payment={
            progress.waiting > 0
              ? {
                  tone: "warning",
                  text: `${plural(progress.waiting, "lesson")} waiting for ${payer} to pay`,
                  href: "/student/payments",
                }
              : undefined
          }
        />
        <TimelineKey
          cat={subjects[0]?.cat ?? subjectCat("mathematics")}
          colourOf="subject’s colour"
          pendingLabel={`Waiting for ${payer} to pay`}
          showNow={showNow}
        />
      </>
    );
  }

  const bookLink = bookable ? (
    <Link href="/student/tutors" className={buttonVariants({ size: "sm" })}>
      + Book a lesson
    </Link>
  ) : null;

  // Switching view keeps you on the same stretch of time.
  const isThisWeek = weekStart === thisWeek;
  const weekMonth = isThisWeek ? thisMonth : monthOf(addGaboroneDays(weekStart, 3));
  const monthWeek = focusDate && monthOf(focusDate) === month ? weekStartOf(focusDate) : month === thisMonth ? thisWeek : weekStartOf(`${month}-01`);
  const switcher = (
    <ViewSwitch
      className="w-full sm:w-auto"
      options={[
        { label: "Month", href: monthHref(view === "week" ? weekMonth : month), current: view === "month" },
        { label: "Week", href: weekHref(view === "week" ? weekStart : monthWeek), current: view === "week" },
      ]}
    />
  );

  const nav =
    view === "week"
      ? {
          prev: weekHref(addGaboroneDays(weekStart, -7)),
          next: weekHref(addGaboroneDays(weekStart, 7)),
          current: weekHref(thisWeek),
          currentLabel: "This week",
          isCurrent: isThisWeek,
          title: formatWeekTitle(weekStart),
          prevLabel: "Previous week",
          nextLabel: "Next week",
        }
      : {
          prev: monthHref(shiftMonth(month, -1)),
          next: monthHref(shiftMonth(month, 1)),
          current: monthHref(thisMonth),
          currentLabel: "This month",
          isCurrent: month === thisMonth,
          title: formatMonthTitle(month, today),
          prevLabel: "Previous month",
          nextLabel: "Next month",
        };

  let body;
  if (view === "week") {
    const days: TimelineDayView[] = buildWeekTimeline(weekStart, lessons, now).map((day) => ({
      date: day.date,
      isToday: day.date === today,
      rows: day.items.map((item): TimelineRowView => (item.kind === "now" ? { kind: "now", time: formatTime(now) } : toRow(item.lesson))),
    }));
    body = (
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <WeekTimeline days={days} />
        <aside className="flex flex-col gap-4" aria-label="The week at a glance">
          {glance(isThisWeek ? "This week" : "That week", lessons, true)}
        </aside>
      </div>
    );
  } else {
    const byDate: Record<string, TimelineLessonView[]> = {};
    for (const lesson of lessons) {
      const date = gaboroneDate(lesson.start);
      (byDate[date] ??= []).push(toRow(lesson));
    }
    const gridDays = weeks.flat();
    const firstLessonDay = Object.keys(byDate).sort().find((date) => date.startsWith(month));
    const initialDate =
      focusDate && gridDays.includes(focusDate)
        ? focusDate
        : month === thisMonth
          ? today
          : (firstLessonDay ?? `${month}-01`);
    body = (
      <MonthView
        key={`${month}-${initialDate}`}
        month={month}
        weeks={weeks}
        today={today}
        initialDate={initialDate}
        lessons={byDate}
        weekHrefs={Object.fromEntries(weeks.map((week) => [week[0], weekHref(week[0])]))}
        emptyAction={bookable ? { label: "+ Book a lesson", href: "/student/tutors" } : undefined}
      >
        {glance(
          month === thisMonth ? "This month" : formatMonthTitle(month, today),
          lessons.filter((lesson) => monthOf(gaboroneDate(lesson.start)) === month),
          false,
        )}
      </MonthView>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {next ? (
        <NextLessonHero
          lessonId={next.id}
          title={next.title}
          timeLine={[
            `${formatLessonDay(next.start, now)}, ${formatTimeRange(next.start, next.durationMin)}`,
            nextTutor,
            courseLabel(next.curriculumId, next.subjectId),
          ]
            .filter(Boolean)
            .join(" · ")}
          goal={next.goal}
          start={next.start}
          durationMin={next.durationMin}
          now={now}
          tutorName={nextTutor ?? "your tutor"}
          rescheduleDays={buildBookingDays(next.tutorId, now)}
        />
      ) : (
        <EmptyState
          title="No lessons booked"
          description={bookable ? "Find a tutor and book your next lesson." : "Ask a parent to book your next lesson."}
          action={bookLink}
        />
      )}

      <ClassQueueCard audience="student" hideWhenEmpty />

      <section aria-label="Your lessons">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link href={nav.prev} aria-label={nav.prevLabel} className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
              <ChevronLeft aria-hidden="true" />
            </Link>
            <Link
              href={nav.current}
              aria-current={nav.isCurrent ? "page" : undefined}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              {nav.currentLabel}
            </Link>
            <Link href={nav.next} aria-label={nav.nextLabel} className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
              <ChevronRight aria-hidden="true" />
            </Link>
            <h2 className="ml-2 text-[17px] font-bold text-foreground" aria-live="polite">
              {nav.title}
            </h2>
          </div>
          <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
            {switcher}
            {bookLink}
          </div>
        </div>
        {body}
      </section>
    </div>
  );
}

export default function StudentLessonsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <PageHeader title="My lessons" />
      <Suspense
        fallback={
          <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading">
            <div className="h-40 rounded-2xl bg-divider-soft" />
            <div className="h-9 w-80 rounded-lg bg-divider-soft" />
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="h-[560px] rounded-2xl bg-divider-soft" />
              <div className="h-72 rounded-2xl bg-divider-soft" />
            </div>
          </div>
        }
      >
        <MyLessons searchParams={searchParams} />
      </Suspense>
    </>
  );
}
