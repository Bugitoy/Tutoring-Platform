import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nowIso, setDevClock } from "./clock";
import { getReportsDue } from "./data/lessons";
import { sendReport } from "./data/reports";
import {
  endLesson,
  getLessonChat,
  getLessonRoom,
  markLessonChatRead,
  resetDemoLesson,
  sendLessonChat,
  setVideoQuality,
  shareLessonFile,
} from "./data/room";
import { STUDENT_FILES } from "./mock/resources";
import { lessonStatusView } from "./lessonStatus";
import { IDS, MOCK_NOW_ISO } from "./mock/ids";
import { LESSONS } from "./mock/lessons";
import { getStudentById } from "./mock/users";
import type { ReportInput } from "./types";
import {
  callConnection,
  CONNECTION_LABELS,
  connectionQuality,
  mergeChat,
  dataNote,
  elapsedMs,
  formatElapsed,
  leaveDescription,
  leaveHref,
  leavingEndsLesson,
  lessonPhase,
  modeBadge,
  reportDue,
  reportOpen,
  roomAccess,
  roomRoleParam,
  unreadCount,
} from "./room";

const PM = "lesson-neo-oct-22-pm";
const lesson = (id: string) => LESSONS.find((item) => item.id === id)!;
const AT = { now: MOCK_NOW_ISO };
// The demo lesson runs 17:00 to 18:00 Gaborone time; the demo clock says 15:08.
const DURING = "2026-10-22T17:30:00+02:00";
const AFTER = "2026-10-22T18:05:00+02:00";

describe("room access", () => {
  it("lets the lesson's own student and tutor in", () => {
    assert.deepEqual(roomAccess(lesson(PM), "student", IDS.neo, AT), { ok: true, role: "student" });
    assert.deepEqual(roomAccess(lesson(PM), "tutor", IDS.molefe, AT), { ok: true, role: "tutor" });
  });

  it("keeps parents and other people out", () => {
    assert.deepEqual(roomAccess(lesson(PM), "parent", IDS.masego, AT), { ok: false, reason: "parent" });
    assert.deepEqual(roomAccess(lesson(PM), "student", IDS.amantle, AT), { ok: false, reason: "not_participant" });
  });

  it("closes finished lessons", () => {
    assert.deepEqual(roomAccess(lesson("lesson-neo-oct-22-am"), "student", IDS.neo, AT), { ok: false, reason: "ended" });
  });

  it("reads the role from ?as=", () => {
    assert.equal(roomRoleParam("tutor"), "tutor");
    assert.equal(roomRoleParam("parent"), "parent");
    assert.equal(roomRoleParam(undefined), "student");
    assert.equal(roomRoleParam("admin"), "student");
  });
});

describe("live timer", () => {
  it("formats minutes and seconds, then hours", () => {
    assert.equal(formatElapsed((24 * 60 + 13) * 1000), "24:13");
    assert.equal(formatElapsed(0), "00:00");
    assert.equal(formatElapsed((62 * 60 + 5) * 1000), "1:02:05");
  });

  it("counts from the start, or from joining when early", () => {
    const start = "2026-10-22T17:00:00+02:00";
    const startMs = new Date(start).getTime();
    assert.equal(elapsedMs(start, startMs + 90_000, startMs - 60_000), 90_000);
    assert.equal(elapsedMs(start, startMs - 50_000, startMs - 60_000), 10_000);
  });
});

describe("quality and voice only", () => {
  it("shows the data note for the selection (section 7.1)", () => {
    assert.equal(dataNote("hd", false), "HD video · up to 3.2 GB per hour");
    assert.equal(dataNote("auto", false), "Auto quality · up to 1.4 GB per hour");
    assert.equal(dataNote("data_saver", false), "Data saver · up to 420 MB per hour");
    assert.equal(dataNote("hd", true), "Voice only · about 55 MB per hour");
  });

  it("adds the size arriving now, except in voice only", () => {
    assert.equal(dataNote("auto", false, "480p"), "Auto quality · 480p now · up to 1.4 GB per hour");
    assert.equal(dataNote("auto", true, "480p"), "Voice only · about 55 MB per hour");
  });

  it("labels the phone corner badge", () => {
    assert.equal(modeBadge("data_saver", false), "Data saver on");
    assert.equal(modeBadge("auto", true), "Voice only");
  });

  it("judges the connection from the browser estimate", () => {
    assert.equal(connectionQuality("4g"), "good");
    assert.equal(connectionQuality(undefined), "good");
    assert.equal(connectionQuality("3g"), "weak");
  });

  it("labels LiveKit's measured connection", () => {
    assert.equal(callConnection("excellent", false), "excellent");
    assert.equal(callConnection("good", false), "good");
    assert.equal(callConnection("unknown", false), "good");
    assert.equal(callConnection("poor", false), "weak");
    assert.equal(callConnection("lost", false), "reconnecting");
    assert.equal(callConnection("excellent", true), "reconnecting");
    assert.equal(CONNECTION_LABELS.weak, "Weak connection");
  });

  it("remembers the student's last choice in their profile", async () => {
    await setVideoQuality(IDS.neo, "data_saver");
    const neo = getStudentById(IDS.neo)!;
    assert.equal(neo.preferences?.videoQuality, "data_saver");
    assert.equal(neo.preferences?.remindBeforeLesson, true);
    await setVideoQuality(IDS.neo, "auto");
  });
});

describe("lesson chat", () => {
  it("starts with two unread messages from the tutor for Neo", async () => {
    const room = await getLessonRoom(PM);
    assert.ok(room);
    assert.equal(unreadCount(room.chat, IDS.neo), 2);
    assert.equal(unreadCount(room.chat, IDS.molefe), 0);
    assert.ok(room.board?.graph);
  });

  it("saves messages as typed, hiding nothing, and only lets participants post", async () => {
    const { message } = await sendLessonChat(PM, IDS.neo, "  Call me on 71 234 567 or me@example.com ", MOCK_NOW_ISO);
    assert.equal(message.text, "Call me on 71 234 567 or me@example.com");
    await assert.rejects(sendLessonChat(PM, IDS.amantle, "Hi", MOCK_NOW_ISO));
    await assert.rejects(sendLessonChat(PM, IDS.neo, "   ", MOCK_NOW_ISO));
  });

  it("marks the tutor's messages read when Neo opens chat", async () => {
    await markLessonChatRead(PM, IDS.neo, MOCK_NOW_ISO);
    const room = await getLessonRoom(PM);
    assert.equal(unreadCount(room!.chat, IDS.neo), 0);
  });

  it("lets only the lesson's student and tutor fetch the chat", async () => {
    const forTutor = await getLessonChat(PM, IDS.molefe);
    assert.ok(forTutor.some((message) => message.text === "Call me on 71 234 567 or me@example.com"));
    await assert.rejects(getLessonChat(PM, IDS.masego));
    await assert.rejects(getLessonChat(PM, IDS.amantle));
  });

  it("keeps a new message unread for the other person until they open the chat", async () => {
    const { message } = await sendLessonChat(PM, IDS.molefe, "Look at the graph", MOCK_NOW_ISO);
    assert.equal(message.readAt, undefined);
    assert.ok(unreadCount(await getLessonChat(PM, IDS.neo), IDS.neo) >= 1);
    assert.equal(unreadCount([message], IDS.molefe), 0, "your own message is never unread for you");
    await markLessonChatRead(PM, IDS.neo, MOCK_NOW_ISO);
    assert.equal(unreadCount(await getLessonChat(PM, IDS.neo), IDS.neo), 0);
  });

  it("merges fetched messages once each, in time order", () => {
    const at = (id: string, sentAt: string) => ({ id, lessonId: PM, senderId: IDS.molefe, sentAt, text: id });
    const a = at("a", "2026-10-22T17:01:00.000Z");
    const b = at("b", "2026-10-22T17:02:00.000Z");
    const c = at("c", "2026-10-22T17:03:00.000Z");
    const first = mergeChat([a, c], [a, b, c]);
    assert.deepEqual(first.messages.map((message) => message.id), ["a", "b", "c"]);
    assert.deepEqual(first.added.map((message) => message.id), ["b"]);
    // Mixed time zones still sort by the moment: 15:02:30Z is 17:02:30 in Gaborone.
    const utc = at("utc", "2026-10-22T15:02:30.000Z");
    const local = { ...at("local", "2026-10-22T17:02:00+02:00") };
    assert.deepEqual(mergeChat([local], [utc]).messages.map((message) => message.id), ["local", "utc"]);
    const again = mergeChat(first.messages, [a, b, c]);
    assert.equal(again.added.length, 0);
    assert.equal(again.messages, first.messages);
  });

  it("lets only the tutor share a PDF or photo, and adds it to the student's Resources under that lesson", async () => {
    const { message } = await shareLessonFile(PM, IDS.molefe, { name: " Factorising.pdf ", kind: "pdf", sizeKb: 210.4 }, MOCK_NOW_ISO);
    assert.deepEqual(message.file && { name: message.file.name, kind: message.file.kind, sizeKb: message.file.sizeKb }, {
      name: "Factorising.pdf",
      kind: "pdf",
      sizeKb: 210,
    });
    assert.ok(unreadCount(await getLessonChat(PM, IDS.neo), IDS.neo) >= 1, "a shared file is unread like a message");
    const saved = STUDENT_FILES.find((item) => item.id === `lib-${message.id}`);
    assert.equal(saved?.studentId, IDS.neo);
    assert.equal(saved?.source, "shared");
    assert.equal(saved?.lessonId, PM);
    await assert.rejects(shareLessonFile(PM, IDS.neo, { name: "mine.pdf", kind: "pdf", sizeKb: 10 }, MOCK_NOW_ISO));
    await assert.rejects(shareLessonFile(PM, IDS.masego, { name: "x.pdf", kind: "pdf", sizeKb: 10 }, MOCK_NOW_ISO));
    await assert.rejects(shareLessonFile(PM, IDS.molefe, { name: "big.pdf", kind: "pdf", sizeKb: 11 * 1024 }, MOCK_NOW_ISO));
  });

  it("puts the chat back to its starting messages when the lesson is reset (development)", async () => {
    await resetDemoLesson(PM);
    const chat = await getLessonChat(PM, IDS.neo);
    assert.deepEqual(chat.map((message) => message.id), ["chat-neo-pm-1", "chat-neo-pm-2", "chat-neo-pm-3"]);
    assert.equal(unreadCount(chat, IDS.neo), 2);
  });
});

describe("leaving and rejoining", () => {
  it("sends students to My lessons and tutors to the report once it can be written", () => {
    assert.equal(leaveHref("student", PM), "/student/lessons");
    assert.equal(leaveHref("tutor", PM), `/tutor?report=${PM}#after-class-report`);
    assert.equal(leaveHref("tutor", PM, false), "/tutor");
  });

  it("moves the dev clock in the same shape as the mock data's times, and back", () => {
    setDevClock(DURING);
    assert.equal(nowIso(), DURING);
    setDevClock(null);
    assert.equal(nowIso(), MOCK_NOW_ISO);
  });

  it("knows where now is against the booked time", () => {
    assert.equal(lessonPhase(lesson(PM), MOCK_NOW_ISO), "before");
    assert.equal(lessonPhase(lesson(PM), DURING), "during");
    assert.equal(lessonPhase(lesson(PM), "2026-10-22T18:00:00+02:00"), "after");
  });

  it("never ends the lesson before its end time; after it, the last person out ends it", () => {
    assert.equal(leavingEndsLesson("before", false), false);
    assert.equal(leavingEndsLesson("during", false), false);
    assert.equal(leavingEndsLesson("after", true), false);
    assert.equal(leavingEndsLesson("after", false), true);
    // LiveKit couldn't be asked: leave the lesson open rather than end it by mistake.
    assert.equal(leavingEndsLesson("after", undefined), false);
  });

  it("keeps the room open after the end time only while someone is still in the call", () => {
    assert.deepEqual(roomAccess(lesson(PM), "student", IDS.neo, { now: DURING }), { ok: true, role: "student" });
    assert.deepEqual(roomAccess(lesson(PM), "student", IDS.neo, { now: AFTER }), { ok: false, reason: "ended" });
    assert.deepEqual(roomAccess(lesson(PM), "tutor", IDS.molefe, { now: AFTER, callInProgress: true }), {
      ok: true,
      role: "tutor",
    });
  });

  it("opens the report at the start time and makes it due at the end time", () => {
    assert.equal(reportOpen(lesson(PM), MOCK_NOW_ISO), false);
    assert.equal(reportOpen(lesson(PM), DURING), true);
    assert.equal(reportDue(lesson(PM), DURING), false);
    assert.equal(reportDue(lesson(PM), AFTER), true);
    assert.equal(reportOpen({ ...lesson(PM), reportStatus: "report_sent" }, DURING), false);
  });

  it("says what leaving will do", () => {
    const base = { role: "tutor" as const, live: true, partner: "Neo", until: "18:00" };
    assert.equal(
      leaveDescription({ ...base, phase: "during", partnerHere: true }),
      "Neo stays in the lesson. You can rejoin until 18:00.",
    );
    assert.equal(leaveDescription({ ...base, phase: "before", partnerHere: false }), "You can rejoin until 18:00.");
    assert.equal(
      leaveDescription({ ...base, phase: "after", partnerHere: true }),
      "Neo stays in the lesson. You can rejoin while they’re still here.",
    );
    assert.equal(
      leaveDescription({ ...base, phase: "after", partnerHere: false }),
      "You’re the last one here, so this ends the lesson and opens your after-class report.",
    );
    assert.equal(
      leaveDescription({ ...base, live: false, phase: "before", partnerHere: true }),
      "This ends the lesson for Neo and opens your after-class report.",
    );
  });

  it("links tutors into the room as the tutor", () => {
    const live = { ...lesson(PM), status: "live" as const };
    assert.equal(lessonStatusView(live, "tutor", { now: MOCK_NOW_ISO }).action?.href, `/lesson/${PM}?as=tutor`);
    assert.equal(lessonStatusView(live, "student", { now: MOCK_NOW_ISO }).action?.href, `/lesson/${PM}`);
  });

  it("won't take a report before the lesson has started", async () => {
    const input: ReportInput = {
      lessonId: PM,
      attendance: "on_time",
      comment: "Neo factorised every quadratic on his own today.",
      takeaways: [],
      takeawaysChecked: false,
    };
    await assert.rejects(sendReport(input, IDS.molefe, MOCK_NOW_ISO), /once the lesson has started/);
  });

  it("lets either participant end the lesson, and then the report is due", async () => {
    await assert.rejects(endLesson(PM, IDS.amantle));
    const ended = await endLesson(PM, IDS.neo);
    assert.equal(ended.status, "completed");
    assert.equal(ended.reportStatus, "report_due");
    const due = await getReportsDue(IDS.molefe, MOCK_NOW_ISO);
    assert.ok(due.some((item) => item.id === PM));
    assert.deepEqual(roomAccess(ended, "student", IDS.neo, AT), { ok: false, reason: "ended" });
  });
});
