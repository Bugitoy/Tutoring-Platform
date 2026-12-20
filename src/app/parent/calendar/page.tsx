import { Suspense } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  WeekTimeline,
  TimelineKey,
  UpNextCard,
  WeekGlance,
  type TimelineAction,
  type TimelineDayView,
  type TimelineLessonView,
  type TimelineMark,
  type TimelineRowView,
  type UpNextView,
} from "@/components/calendar/WeekTimeline";
import { WeekPhone } from "@/components/calendar/WeekPhone";
import { UrlSegmentedControl } from "@/components/shared/UrlSegmentedControl";
import { PageHeader } from "@/components/shell/PageHeader";
import { buttonVariants } from "@/components/ui/button";
import { childCat, isYmd, type CatIndex } from "@/lib/calendar";
import { childKey, pickChild } from "@/lib/children";
import { nowIso } from "@/lib/clock";
import { getParentUpNext, getParentWeek } from "@/lib/data/lessons";
import { getThreads, threadHref } from "@/lib/data/messages";
import { getChildrenForParent, getDemoSession } from "@/lib/data/profiles";
import { listTutors } from "@/lib/data/tutors";
import {
  TIMEZONE_LABEL,
  addGaboroneDays,
  formatCountdown,
  formatTime,
  formatTimeRange,
  formatYmdLong,
  gaboroneDate,
  relativeDayWord,
} from "@/lib/format";
import { lessonStatusKey, lessonStatusView, parentPayerNote, subjectShort } from "@/lib/lessonStatus";
import { buildWeekTimeline, lessonProgress } from "@/lib/weekTimeline";
import { formatWeekTitle, weekStartOf } from "@/lib/tutorWeek";
import type { Lesson, Student } from "@/lib/types";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function plural(count: number, word: string) {
  return `${count} ${count === 1 ? word : `${word}s`}`;
}

/** "Up next · Starts in 57 min", "Up next · Tomorrow at 16:00" or "Happening now". */
function upNextEyebrow(lesson: Lesson, now: string): { eyebrow: string; live: boolean } {
  if (lesson.status === "live" || new Date(lesson.start).getTime() <= new Date(now).getTime()) {
    return { eyebrow: "Happening now", live: true };
  }
  const word = relativeDayWord(lesson.start, now);
  const when =
    word === "Today"
      ? formatCountdown(lesson.start, now).pill
      : `${word ?? formatYmdLong(gaboroneDate(lesson.start))} at ${formatTime(lesson.start)}`;
  return { eyebrow: `Up next · ${when}`, live: false };
}

async function ParentCalendar({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams;
  const now = nowIso();
  const today = gaboroneDate(now);
  const thisWeek = weekStartOf(today);
  const weekParam = one(query.week);
  const dateParam = one(query.date);
  const weekStart = isYmd(weekParam) ? weekStartOf(weekParam) : isYmd(dateParam) ? weekStartOf(dateParam) : thisWeek;
  const isThisWeek = weekStart === thisWeek;
  const focusDate = isYmd(dateParam) && weekStartOf(dateParam) === weekStart ? dateParam : undefined;

  const { parent } = await getDemoSession();
  const children = await getChildrenForParent(parent.id);
  const childParam = one(query.child);
  const only = pickChild(children, childParam);
  const colours = new Map<string, { student: Student; key: string; cat: CatIndex }>(
    children.map((student, index) => [student.id, { student, key: childKey(student), cat: childCat(index) }]),
  );

  const [tutors, lessons, threads, upNext] = await Promise.all([
    listTutors(),
    getParentWeek(parent.id, weekStart, only?.id),
    getThreads(parent.id),
    getParentUpNext(parent.id, now, only?.id),
  ]);
  const tutorName = (id: string) => tutors.find((item) => item.id === id)?.fullName ?? "the tutor";
  const messageHref = (lesson: Lesson) => threadHref(threads, "/parent/messages", lesson.tutorId, lesson.studentId);
  // The Up next card belongs to the week you're in; other weeks show only their own lessons.
  const shownUpNext = isThisWeek ? upNext : undefined;

  function toRow(lesson: Lesson): TimelineLessonView[] {
    const child = colours.get(lesson.studentId);
    if (!child) return [];
    const name = child.student.firstName;
    const subject = subjectShort(lesson.curriculumId, lesson.subjectId);
    const view = lessonStatusView(lesson, "parent", { now, childKey: child.key });
    const mark: TimelineMark =
      view.key === "live"
        ? "live"
        : view.key === "done"
          ? "done"
          : view.key === "missed" || view.key === "cancelled"
            ? "missed"
            : view.key === "awaiting_payment"
              ? "pending"
              : lesson.id === shownUpNext?.id
                ? "next"
                : "upcoming";

    const actions: TimelineAction[] = [];
    if (view.action && view.action.label !== "Message tutor") {
      actions.push({ ...view.action, primary: view.key === "awaiting_payment" });
    }
    actions.push({ label: "Message tutor", href: messageHref(lesson) });

    return [
      {
        kind: "lesson",
        id: lesson.id,
        cat: child.cat,
        mark,
        start: formatTime(lesson.start),
        range: formatTimeRange(lesson.start, lesson.durationMin),
        struck: view.key === "cancelled",
        name: only ? undefined : name,
        title: lesson.title,
        meta: `${subject} with ${tutorName(lesson.tutorId)} · ${lesson.durationMin} min · ${parentPayerNote(lesson, name)}`,
        status: { label: view.label, tone: view.tone },
        actions,
      },
    ];
  }

  const days: TimelineDayView[] = buildWeekTimeline(weekStart, lessons, now).map((day) => ({
    date: day.date,
    isToday: day.date === today,
    rows: day.items.flatMap((item): TimelineRowView[] =>
      item.kind === "now" ? [{ kind: "now", time: formatTime(now) }] : toRow(item.lesson),
    ),
  }));

  let upNextView: UpNextView | undefined;
  const upNextChild = shownUpNext ? colours.get(shownUpNext.studentId) : undefined;
  if (shownUpNext && upNextChild) {
    const subject = subjectShort(shownUpNext.curriculumId, shownUpNext.subjectId);
    upNextView = {
      id: shownUpNext.id,
      ...upNextEyebrow(shownUpNext, now),
      cat: upNextChild.cat,
      name: upNextChild.student.firstName,
      title: shownUpNext.title,
      meta: `${formatTimeRange(shownUpNext.start, shownUpNext.durationMin)} · ${subject} with ${tutorName(shownUpNext.tutorId)} · ${shownUpNext.durationMin} min`,
      messageHref: messageHref(shownUpNext),
    };
  }

  const progress = lessonProgress(lessons, now);
  const breakdown = [
    progress.done > 0 ? `${progress.done} done` : "",
    progress.missed > 0 ? `${progress.missed} missed` : "",
    progress.toCome > 0 ? `${progress.toCome} to come` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const shownChildren = only ? [only] : children;
  const kids = shownChildren.map((student) => {
    const own = lessons.filter((lesson) => {
      const key = lessonStatusKey(lesson, now);
      return lesson.studentId === student.id && key !== "cancelled" && key !== "awaiting_payment";
    });
    const subjects = [...new Set(own.map((lesson) => subjectShort(lesson.curriculumId, lesson.subjectId)))];
    return {
      id: student.id,
      name: student.firstName,
      cat: colours.get(student.id)?.cat ?? 1,
      line: own.length === 0 ? "No lessons this week" : `${plural(own.length, "lesson")} · ${subjects.join(", ")}`,
    };
  });

  const weekHref = (start: string) => {
    const params = new URLSearchParams();
    if (childParam) params.set("child", childParam);
    if (start !== thisWeek) params.set("week", start);
    const search = params.toString();
    return search ? `/parent/calendar?${search}` : "/parent/calendar";
  };

  return (
    <>
      <PageHeader
        title="Calendar"
        subtitle={`Every lesson your children have had and have coming up, in ${TIMEZONE_LABEL}.`}
        actions={
          <UrlSegmentedControl
            param="child"
            label="Show lessons for"
            value={only ? childKey(only) : "both"}
            options={[
              { value: "both", label: children.length === 2 ? "Both children" : "All children" },
              ...children.map((child) => ({ value: childKey(child), label: child.firstName })),
            ]}
            className="w-full sm:w-96"
          />
        }
      />

      <div className="mb-4 hidden items-center gap-2 sm:flex">
        <Link
          href={weekHref(addGaboroneDays(weekStart, -7))}
          aria-label="Previous week"
          className={buttonVariants({ variant: "outline", size: "icon-sm" })}
        >
          <ChevronLeft aria-hidden="true" />
        </Link>
        <Link
          href={weekHref(thisWeek)}
          aria-current={isThisWeek ? "page" : undefined}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          This week
        </Link>
        <Link
          href={weekHref(addGaboroneDays(weekStart, 7))}
          aria-label="Next week"
          className={buttonVariants({ variant: "outline", size: "icon-sm" })}
        >
          <ChevronRight aria-hidden="true" />
        </Link>
        <h2 className="ml-2 text-[17px] font-bold text-foreground" aria-live="polite">
          {formatWeekTitle(weekStart)}
        </h2>
      </div>

      <WeekPhone
        className="sm:hidden"
        days={days}
        today={today}
        isThisWeek={isThisWeek}
        weekTitle={formatWeekTitle(weekStart)}
        summary={`${progress.lessons === 0 ? "No lessons" : plural(progress.lessons, "lesson")}${isThisWeek ? " this week" : ""}`}
        waiting={progress.waiting}
        prevHref={weekHref(addGaboroneDays(weekStart, -7))}
        nextHref={weekHref(addGaboroneDays(weekStart, 7))}
        thisWeekHref={weekHref(thisWeek)}
        upNext={upNextView}
        focusDate={focusDate}
      />

      <div className="hidden items-start gap-6 sm:grid lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="flex min-w-0 flex-col gap-4">
          {upNextView ? <UpNextCard view={upNextView} /> : null}
          <WeekTimeline days={days} />
        </div>
        <aside className="flex flex-col gap-4" aria-label="The week at a glance">
          <WeekGlance
            eyebrow={isThisWeek ? "This week" : "That week"}
            total={progress.lessons === 0 ? "No lessons" : plural(progress.lessons, "lesson")}
            breakdown={breakdown || undefined}
            rows={kids}
            payment={
              progress.waiting > 0
                ? {
                    tone: "warning",
                    text: `${plural(progress.waiting, "lesson")} waiting for your payment`,
                    href: "/parent/payments",
                  }
                : { tone: "success", text: "Nothing waiting for your payment" }
            }
          />
          <TimelineKey cat={kids[0]?.cat ?? 1} colourOf="child’s colour" pendingLabel="Needs your payment" />
        </aside>
      </div>
    </>
  );
}

export default function ParentCalendarPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading">
          <div className="h-16 rounded-xl bg-divider-soft" />
          <div className="h-9 w-80 rounded-lg bg-divider-soft" />
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
            <div className="h-[640px] rounded-2xl bg-divider-soft" />
            <div className="h-72 rounded-2xl bg-divider-soft" />
          </div>
        </div>
      }
    >
      <ParentCalendar searchParams={searchParams} />
    </Suspense>
  );
}
