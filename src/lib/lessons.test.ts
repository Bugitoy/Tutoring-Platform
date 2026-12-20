import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { monthGrid, monthOf } from "./calendar";
import { getParentUpNext, getParentWeek, getStudentLessons, getStudentWeek } from "./data/lessons";
import { gaboroneDate } from "./format";
import { joinIsOpen, lessonStatusView, parentPayerNote } from "./lessonStatus";
import { IDS, MOCK_NOW_ISO } from "./mock/ids";
import { LESSONS } from "./mock/lessons";
import { buildWeekTimeline, lessonProgress } from "./weekTimeline";

const now = MOCK_NOW_ISO;
const lesson = (id: string) => {
  const found = LESSONS.find((item) => item.id === id);
  assert.ok(found, id);
  return found;
};

describe("Student · My lessons month data (section 7.2)", () => {
  it("lays October 2026 out Monday-first with the adjacent months’ days", () => {
    const weeks = monthGrid("2026-10");
    assert.equal(weeks.length, 5);
    assert.deepEqual([weeks[0][0], weeks[4][6]], ["2026-09-28", "2026-11-01"]);
    assert.equal(weeks[3][3], "2026-10-22");
  });

  it("puts Neo’s lessons on each day of the grid, including 1 Nov", async () => {
    const lessons = await getStudentLessons(IDS.neo, "2026-09-28", "2026-11-01");
    const byDate = new Map<string, string[]>();
    for (const item of lessons) {
      const date = gaboroneDate(item.start);
      byDate.set(date, [...(byDate.get(date) ?? []), item.subjectId]);
    }
    assert.deepEqual(Object.fromEntries(byDate), {
      "2026-10-04": ["physics"],
      "2026-10-06": ["mathematics"],
      "2026-10-08": ["mathematics"],
      "2026-10-11": ["physics"],
      "2026-10-13": ["mathematics"],
      "2026-10-15": ["mathematics"],
      "2026-10-18": ["physics"],
      "2026-10-20": ["mathematics"],
      "2026-10-22": ["mathematics", "mathematics"],
      "2026-10-24": ["mathematics"],
      "2026-10-25": ["physics"],
      "2026-10-28": ["mathematics"],
      "2026-11-01": ["physics"],
    });
  });

  it("counts only the month’s own days for This month", async () => {
    const lessons = await getStudentLessons(IDS.neo, "2026-09-28", "2026-11-01");
    const october = lessons.filter((item) => monthOf(gaboroneDate(item.start)) === "2026-10");
    assert.deepEqual(lessonProgress(october, now), { lessons: 13, done: 8, missed: 1, toCome: 4, waiting: 0 });
  });
});

describe("Student · My lessons week data (section 7.2)", () => {
  it("lists Neo’s lessons for the week, earliest first", async () => {
    const lessons = await getStudentWeek(IDS.neo, "2026-10-19");
    assert.deepEqual(
      lessons.map((item) => item.id),
      ["lesson-neo-oct-20", "lesson-neo-oct-22-am", "lesson-neo-oct-22-pm", "lesson-neo-oct-24", "lesson-neo-oct-25"],
    );
  });

  it("counts each week’s lessons, with a missed one and a payment request apart", async () => {
    const counts = async (week: string) => lessonProgress(await getStudentWeek(IDS.neo, week), now);
    assert.deepEqual(await counts("2026-10-12"), { lessons: 3, done: 2, missed: 1, toCome: 0, waiting: 0 });
    assert.deepEqual(await counts("2026-10-19"), { lessons: 5, done: 2, missed: 0, toCome: 3, waiting: 0 });
    assert.deepEqual(await counts("2026-10-26"), { lessons: 1, done: 0, missed: 0, toCome: 1, waiting: 1 });
  });

  it("maps statuses through one helper", () => {
    const ctx = { now, parentName: "Masego" };
    const done = lessonStatusView(lesson("lesson-neo-oct-22-am"), "student", ctx);
    assert.equal(done.label, "Done");
    assert.equal(done.action?.label, "View summary");

    const next = lessonStatusView(lesson("lesson-neo-oct-22-pm"), "student", ctx);
    assert.equal(next.label, "Starts in 1 h 52 min");
    assert.equal(next.action?.href, "/lesson/lesson-neo-oct-22-pm");

    const missed = lessonStatusView(lesson("lesson-neo-oct-15"), "student", ctx);
    assert.equal(missed.key, "missed");
    assert.equal(missed.action?.label, "Rebook");

    const waiting = lessonStatusView(lesson("lesson-neo-nov-01"), "student", ctx);
    assert.equal(waiting.label, "Waiting for Masego to pay");
    assert.equal(waiting.key, "awaiting_payment");
  });

  it("opens the lesson room 10 minutes before the start, until the end", () => {
    const pm = lesson("lesson-neo-oct-22-pm");
    assert.equal(joinIsOpen(pm, now), false);
    assert.equal(joinIsOpen(pm, "2026-10-22T16:49:00+02:00"), false);
    assert.equal(joinIsOpen(pm, "2026-10-22T16:50:00+02:00"), true);
    assert.equal(joinIsOpen(pm, "2026-10-22T17:59:00+02:00"), true);
    assert.equal(joinIsOpen(pm, "2026-10-22T18:00:00+02:00"), false);
  });
});

describe("Parent · Calendar week data (section 7.14)", () => {
  const who = (item: { studentId: string; start: string }) =>
    `${item.studentId === IDS.neo ? "Neo" : "Lesego"} ${gaboroneDate(item.start)}`;

  it("shows both children’s lessons for a week, with the cancelled and refunded one", async () => {
    const lessons = await getParentWeek(IDS.masego, "2026-10-12");
    assert.deepEqual(lessons.map(who), ["Neo 2026-10-13", "Lesego 2026-10-14", "Neo 2026-10-15", "Lesego 2026-10-16", "Neo 2026-10-18"]);

    const lesego = await getParentWeek(IDS.masego, "2026-10-12", IDS.lesego);
    assert.deepEqual(lesego.map(who), ["Lesego 2026-10-14", "Lesego 2026-10-16"]);

    const cancelled = lessonStatusView(lesson("lesson-lesego-oct-16"), "parent", { now });
    assert.equal(cancelled.label, "Cancelled · refunded");
    assert.equal(cancelled.action?.label, "Payments");

    assert.equal(parentPayerNote(lesson("lesson-neo-oct-11"), "Neo"), "Neo paid");
    assert.equal(parentPayerNote(lesson("lesson-neo-nov-01"), "Neo"), "Neo asked you to pay");
    assert.equal(parentPayerNote(lesson("lesson-neo-oct-22-pm"), "Neo"), "you paid");
  });

  it("counts the week’s lessons by how they went, and payment requests apart", async () => {
    const counts = async (week: string) => lessonProgress(await getParentWeek(IDS.masego, week), now);
    assert.deepEqual(await counts("2026-10-12"), { lessons: 4, done: 3, missed: 1, toCome: 0, waiting: 0 });
    assert.deepEqual(await counts("2026-10-19"), { lessons: 8, done: 3, missed: 0, toCome: 5, waiting: 0 });
    assert.deepEqual(await counts("2026-10-26"), { lessons: 2, done: 0, missed: 0, toCome: 2, waiting: 1 });
  });

  it("lists every day of the week, with today’s now line before its next lesson", async () => {
    const days = buildWeekTimeline("2026-10-19", await getParentWeek(IDS.masego, "2026-10-19"), now);
    const rows = days.map((day) => day.items.map((item) => (item.kind === "now" ? "now" : item.lesson.id)));
    assert.deepEqual(rows, [
      [],
      ["lesson-neo-oct-20"],
      ["lesson-lesego-oct-21"],
      ["lesson-neo-oct-22-am", "now", "lesson-lesego-oct-22", "lesson-neo-oct-22-pm"],
      [],
      ["lesson-neo-oct-24", "lesson-lesego-oct-24"],
      ["lesson-neo-oct-25"],
    ]);
  });

  it("leaves the now line out of other weeks", async () => {
    const days = buildWeekTimeline("2026-10-26", await getParentWeek(IDS.masego, "2026-10-26"), now);
    assert.ok(days.every((day) => day.items.every((item) => item.kind === "lesson")));
  });

  it("picks the next booked lesson for Up next, for both children or one", async () => {
    assert.equal((await getParentUpNext(IDS.masego, now))?.id, "lesson-lesego-oct-22");
    assert.equal((await getParentUpNext(IDS.masego, now, IDS.neo))?.id, "lesson-neo-oct-22-pm");
    // Late on Sunday the next one is in the week after.
    assert.equal((await getParentUpNext(IDS.masego, "2026-10-25T12:00:00+02:00"))?.id, "lesson-lesego-oct-28");
  });
});
