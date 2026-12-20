import { gaboroneDate } from "@/lib/format";
import type { Lesson, Report, TermProgress } from "@/lib/types";

/** A school term as the calendar sets it: "Term 3" starting on "2026-09-07". */
export type Term = { name: string; start: string };

/** Attendance and homework over a stretch of lessons. */
export type LessonCounts = {
  attended: number;
  /** Lessons held so far: attended or missed. */
  held: number;
  homeworkDone: number;
  /** Homework handed in or past its due date. */
  homeworkSet: number;
  /** Homework set but not due yet. */
  homeworkNotDue: number;
};

export type MonthProgress = LessonCounts & {
  /** Paid lessons later this month that haven't ended yet. */
  stillToCome: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

function noon(yyyyMmDd: string) {
  return Date.parse(`${yyyyMmDd}T12:00:00+02:00`);
}

function endMs(lesson: Lesson) {
  return Date.parse(lesson.start) + lesson.durationMin * 60000;
}

/** A lesson the family has paid for (missed ones were paid too). */
function isPaid(lesson: Lesson) {
  return lesson.status === "completed" || lesson.status === "missed" || lesson.status === "booked" || lesson.status === "live";
}

/**
 * A lesson counts once it has started and is marked completed or missed; a report marked absent
 * makes it missed. Homework counts once it is handed in or its due date has passed; until then it
 * is "not due yet".
 */
function countLessons(lessons: Lesson[], reports: Report[], now: string): LessonCounts {
  const nowMs = Date.parse(now);
  const reportFor = new Map(reports.map((report) => [report.lessonId, report]));
  const counts: LessonCounts = { attended: 0, held: 0, homeworkDone: 0, homeworkSet: 0, homeworkNotDue: 0 };

  for (const lesson of lessons) {
    if (lesson.status !== "completed" && lesson.status !== "missed") continue;
    if (Date.parse(lesson.start) > nowMs) continue;
    const report = reportFor.get(lesson.id);
    counts.held += 1;
    if (lesson.status === "completed" && report?.attendance !== "absent") counts.attended += 1;

    const homework = report?.homework;
    if (!homework) continue;
    if (homework.done) {
      counts.homeworkSet += 1;
      counts.homeworkDone += 1;
    } else if (homework.due && Date.parse(homework.due) > nowMs) {
      counts.homeworkNotDue += 1;
    } else {
      counts.homeworkSet += 1;
    }
  }
  return counts;
}

/** "Term 3 · week 7". Week 1 starts on the term's first day. */
export function termLabel(term: Term, now: string): string {
  const days = Math.floor((noon(gaboroneDate(now)) - noon(term.start)) / DAY_MS);
  return days < 0 ? term.name : `${term.name} · week ${Math.floor(days / 7) + 1}`;
}

/** One student's term so far, counted from their lessons and the tutors' reports. */
export function countTerm(term: Term, lessons: Lesson[], reports: Report[], now: string): TermProgress {
  const inTerm = lessons.filter((lesson) => gaboroneDate(lesson.start) >= term.start);
  return {
    termLabel: termLabel(term, now),
    termStart: term.start,
    ...countLessons(inTerm, reports, now),
    tutors: new Set(inTerm.filter(isPaid).map((lesson) => lesson.tutorId)).size,
  };
}

/** One student's month ("2026-10") so far, plus the paid lessons still to come in it. */
export function countMonth(lessons: Lesson[], reports: Report[], month: string, now: string): MonthProgress {
  const nowMs = Date.parse(now);
  const inMonth = lessons.filter((lesson) => gaboroneDate(lesson.start).slice(0, 7) === month);
  return {
    ...countLessons(inMonth, reports, now),
    stillToCome: inMonth.filter((lesson) => (lesson.status === "booked" || lesson.status === "live") && endMs(lesson) > nowMs)
      .length,
  };
}
