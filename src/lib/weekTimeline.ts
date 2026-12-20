import { gaboroneDate } from "./format";
import { lessonStatusKey } from "./lessonStatus";
import { weekDays } from "./tutorWeek";
import type { Lesson } from "./types";

/** One row of a day on a week timeline: a lesson, or the line marking the time now. */
export type TimelineItem = { kind: "lesson"; lesson: Lesson } | { kind: "now" };

export type TimelineDay = {
  /** yyyy-MM-dd in Botswana time */
  date: string;
  items: TimelineItem[];
};

const startMs = (lesson: Lesson) => new Date(lesson.start).getTime();

/**
 * The week as a list, Monday to Sunday, each day's lessons earliest first. When today has lessons
 * it also gets a "now" line, just before its first lesson still to start.
 */
export function buildWeekTimeline(weekStart: string, lessons: Lesson[], now: string): TimelineDay[] {
  const today = gaboroneDate(now);
  const nowMs = new Date(now).getTime();
  return weekDays(weekStart).map((date) => {
    const onDay = lessons.filter((lesson) => gaboroneDate(lesson.start) === date).sort((a, b) => startMs(a) - startMs(b));
    const items: TimelineItem[] = onDay.map((lesson) => ({ kind: "lesson", lesson }));
    if (date === today && items.length > 0) {
      const next = onDay.findIndex((lesson) => startMs(lesson) > nowMs);
      items.splice(next === -1 ? items.length : next, 0, { kind: "now" });
    }
    return { date, items };
  });
}

export type LessonProgress = {
  /** Lessons paid for: done, missed and still to come. */
  lessons: number;
  done: number;
  missed: number;
  toCome: number;
  /** Lessons a child asked for that still need the parent's payment. */
  waiting: number;
};

/** "8 lessons · 3 done · 5 to come", for a week or a month. Cancelled lessons don't count. */
export function lessonProgress(lessons: Lesson[], now: string): LessonProgress {
  const counts: LessonProgress = { lessons: 0, done: 0, missed: 0, toCome: 0, waiting: 0 };
  for (const lesson of lessons) {
    const key = lessonStatusKey(lesson, now);
    if (key === "cancelled") continue;
    if (key === "awaiting_payment") {
      counts.waiting += 1;
      continue;
    }
    counts.lessons += 1;
    if (key === "done") counts.done += 1;
    else if (key === "missed") counts.missed += 1;
    else counts.toCome += 1;
  }
  return counts;
}
