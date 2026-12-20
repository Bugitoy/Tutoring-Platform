import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gridRange, monthGrid } from "./calendar";
import { getLessonsForStudent, getParentUpNext, getParentWeek, getUpcomingLessons, getPastLessons } from "./data/lessons";
import { gaboroneDate } from "./format";
import { lessonStatusView, parentPayerNote } from "./lessonStatus";
import { IDS, MOCK_NOW_ISO } from "./mock/ids";
import { LESSONS } from "./mock/lessons";
import { buildWeekTimeline, lessonProgress } from "./weekTimeline";

const now = MOCK_NOW_ISO;
const lesson = (id: string) => {
  const found = LESSONS.find((item) => item.id === id);
  assert.ok(found, id);
  return found;
};

describe("month grid", () => {
  it("lays October 2026 out Monday-first with adjacent days", () => {
    const weeks = monthGrid("2026-10");
    assert.equal(weeks.length, 5);
    assert.deepEqual(gridRange("2026-10"), { from: "2026-09-28", to: "2026-11-01" });
    assert.equal(weeks[3][3], "2026-10-22");
  });
});

describe("Student · My lessons October data (section 7.2)", () => {
  it("puts the right lessons on each date, including 1 Nov", async () => {
    const lessons = await getLessonsForStudent(IDS.neo, "2026-10");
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

  it("maps statuses through one helper", () => {
    const ctx = { now, parentName: "Masego" };
    const done = lessonStatusView(lesson("lesson-neo-oct-22-am"), "student", ctx);
    assert.equal(done.label, "Done");
    assert.equal(done.chip, "done");
    assert.equal(done.action?.label, "View summary");

    const next = lessonStatusView(lesson("lesson-neo-oct-22-pm"), "student", ctx);
    assert.equal(next.label, "Starts in 1 h 52 min");
    assert.equal(next.action?.href, "/lesson/lesson-neo-oct-22-pm");

    const missed = lessonStatusView(lesson("lesson-neo-oct-15"), "student", ctx);
    assert.equal(missed.chip, "missed");
    assert.equal(missed.action?.label, "Rebook");

    const waiting = lessonStatusView(lesson("lesson-neo-nov-01"), "student", ctx);
    assert.equal(waiting.label, "Waiting for Masego to pay");
    assert.equal(waiting.chip, "pending");
  });

  it("lists the next 4 upcoming lessons after the hero and the last 3 done", async () => {
    const upcoming = await getUpcomingLessons(IDS.neo, now, 4, "lesson-neo-oct-22-pm");
    assert.deepEqual(
      upcoming.map((item) => item.id),
      ["lesson-neo-oct-24", "lesson-neo-oct-25", "lesson-neo-oct-28", "lesson-neo-nov-01"],
    );
    const past = await getPastLessons(IDS.neo, now, 3);
    assert.deepEqual(
      past.map((item) => item.title),
      ["Quadratics, part 1", "Completing the square", "Speed, distance and time"],
    );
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
