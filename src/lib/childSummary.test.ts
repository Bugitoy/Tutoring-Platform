import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { countTerm, termLabel } from "./childSummary";
import { IDS, MOCK_NOW_ISO } from "./mock/ids";
import { LESSONS } from "./mock/lessons";
import { REPORTS, TERMS } from "./mock/reports";
import type { Lesson, Report } from "./types";

const now = MOCK_NOW_ISO;
const lessonsOf = (studentId: string) => LESSONS.filter((lesson) => lesson.studentId === studentId);

function lesson(id: string, start: string, status: Lesson["status"]): Lesson {
  return { ...lessonsOf(IDS.neo)[0], id, start, status };
}

function report(lessonId: string, fields: Partial<Report>): Report {
  return { id: `report-${lessonId}`, lessonId, attendance: "on_time", comment: "Good lesson.", files: [], sentAt: now, ...fields };
}

describe("Parent · Home term counts (section 7.13)", () => {
  it("labels the week of the term, starting at week 1", () => {
    assert.equal(termLabel(TERMS[IDS.neo], now), "Term 3 · week 7");
    assert.equal(termLabel({ name: "Term 3", start: "2026-09-07" }, "2026-09-07T08:00:00+02:00"), "Term 3 · week 1");
    assert.equal(termLabel({ name: "Term 3", start: "2026-09-07" }, "2026-09-01T08:00:00+02:00"), "Term 3");
  });

  it("counts Neo's October lessons and homework from lessons and reports", () => {
    const term = countTerm(TERMS[IDS.neo], lessonsOf(IDS.neo), REPORTS, now);
    assert.deepEqual(
      { attended: term.attended, held: term.held, done: term.homeworkDone, set: term.homeworkSet, notDue: term.homeworkNotDue, tutors: term.tutors },
      { attended: 8, held: 9, done: 2, set: 2, notDue: 0, tutors: 2 },
    );
  });

  it("leaves homework that isn't due yet out of Lesego's count", () => {
    const term = countTerm(TERMS[IDS.lesego], lessonsOf(IDS.lesego), REPORTS, now);
    assert.deepEqual(
      { attended: term.attended, held: term.held, done: term.homeworkDone, set: term.homeworkSet, notDue: term.homeworkNotDue, tutors: term.tutors },
      { attended: 3, held: 3, done: 2, set: 2, notDue: 1, tutors: 1 },
    );
  });

  it("treats a report marked absent as missed and overdue homework as not handed in", () => {
    const lessons = [
      lesson("a", "2026-10-10T10:00:00+02:00", "completed"),
      lesson("b", "2026-10-12T10:00:00+02:00", "completed"),
      lesson("c", "2026-08-20T10:00:00+02:00", "completed"),
      lesson("d", "2026-10-30T10:00:00+02:00", "booked"),
    ];
    const reports = [
      report("a", { attendance: "absent" }),
      report("b", { homework: { text: "Worksheet", due: "2026-10-15T17:00:00+02:00", done: false } }),
      report("c", { homework: { text: "Last term", done: true } }),
    ];
    const term = countTerm({ name: "Term 3", start: "2026-09-07" }, lessons, reports, now);
    assert.equal(term.held, 2, "last term's lesson and the future one don't count");
    assert.equal(term.attended, 1);
    assert.equal(term.homeworkSet, 1);
    assert.equal(term.homeworkDone, 0);
  });
});
