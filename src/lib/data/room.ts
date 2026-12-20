import { LESSONS } from "@/lib/mock/lessons";
import { REPORTS } from "@/lib/mock/reports";
import { STUDENT_FILES } from "@/lib/mock/resources";
import { LESSON_CHAT, LESSON_CHAT_SEED, ROOM_BOARDS } from "@/lib/mock/room";
import { getTutorById } from "@/lib/mock/tutors";
import { getStudentById } from "@/lib/mock/users";
import { bySentAt } from "@/lib/room";
import type { FileRef, Lesson, LessonChatMessage, Student, Tutor, VideoQuality, WhiteboardPage } from "@/lib/types";

export type LessonRoomData = {
  lesson: Lesson;
  student: Student;
  tutor: Tutor;
  chat: LessonChatMessage[];
  board?: WhiteboardPage;
};

const MAX_CHAT_LENGTH = 500;
/** The same limit as files shared in Messages. */
const MAX_FILE_KB = 10 * 1024;

export async function getLessonRoom(lessonId: string): Promise<LessonRoomData | undefined> {
  const lesson = LESSONS.find((item) => item.id === lessonId);
  if (!lesson) return undefined;
  const student = getStudentById(lesson.studentId);
  const tutor = getTutorById(lesson.tutorId);
  if (!student || !tutor) return undefined;
  const chat = LESSON_CHAT.filter((message) => message.lessonId === lessonId).sort(bySentAt);
  return { lesson, student, tutor, chat, board: ROOM_BOARDS[lessonId] };
}

function participantLesson(lessonId: string, userId: string) {
  const lesson = LESSONS.find((item) => item.id === lessonId);
  if (!lesson || (lesson.studentId !== userId && lesson.tutorId !== userId)) {
    throw new Error("We couldn’t find that lesson.");
  }
  return lesson;
}

/** The lesson's chat, oldest first, for its student or tutor only. */
export async function getLessonChat(lessonId: string, userId: string): Promise<LessonChatMessage[]> {
  participantLesson(lessonId, userId);
  return LESSON_CHAT.filter((message) => message.lessonId === lessonId).sort(bySentAt);
}

let sequence = 0;

/** Saved as typed: unlike Messages, the lesson chat hides nothing (like the chat in a video call). */
export async function sendLessonChat(
  lessonId: string,
  senderId: string,
  text: string,
  now: string,
): Promise<{ message: LessonChatMessage }> {
  participantLesson(lessonId, senderId);
  const trimmed = text.trim();
  if (!trimmed) throw new Error("Type a message first.");
  if (trimmed.length > MAX_CHAT_LENGTH) throw new Error(`Keep messages under ${MAX_CHAT_LENGTH} characters.`);

  const message: LessonChatMessage = { ...newChatMessage(lessonId, senderId, now), text: trimmed };
  LESSON_CHAT.push(message);
  return { message };
}

/** A new chat message's id and time: never before the last one, so the order holds. */
function newChatMessage(lessonId: string, senderId: string, now: string) {
  const latest = LESSON_CHAT.filter((message) => message.lessonId === lessonId).reduce(
    (max, message) => Math.max(max, new Date(message.sentAt).getTime()),
    0,
  );
  sequence += 1;
  // Unread until the other person opens the chat (`readAt` is about the reader, not the sender).
  return {
    id: `chat-${Date.now().toString(36)}-${sequence}`,
    lessonId,
    senderId,
    sentAt: new Date(Math.max(new Date(now).getTime(), latest + 1000)).toISOString(),
  };
}

/**
 * The tutor shares a document (PDF or photo) in the lesson chat. It's also added to the student's
 * Resources, under that lesson in My documents → From my lessons.
 * TODO(spec): no file storage yet; the backend uploads the file and gives the message a `url` to open it.
 */
export async function shareLessonFile(
  lessonId: string,
  senderId: string,
  file: Pick<FileRef, "name" | "kind" | "sizeKb">,
  now: string,
): Promise<{ message: LessonChatMessage }> {
  const lesson = participantLesson(lessonId, senderId);
  if (lesson.tutorId !== senderId) throw new Error("Only the tutor can share files in the lesson.");
  const name = file.name.trim();
  if (!name) throw new Error("Choose a file to share.");
  if (file.kind !== "pdf" && file.kind !== "img") throw new Error("Share a PDF or a photo.");
  if (file.sizeKb > MAX_FILE_KB) throw new Error("Files can be up to 10 MB.");

  const base = newChatMessage(lessonId, senderId, now);
  const sizeKb = Math.max(1, Math.round(file.sizeKb));
  const message: LessonChatMessage = { ...base, text: "", file: { id: `file-${base.id}`, name, kind: file.kind, sizeKb } };
  LESSON_CHAT.push(message);

  const tutor = getTutorById(lesson.tutorId);
  STUDENT_FILES.unshift({
    id: `lib-${message.id}`,
    title: name,
    meta: `Shared by ${tutor?.fullName ?? "your tutor"} during the lesson`,
    kind: file.kind,
    sizeMb: Math.round((sizeKb / 1024) * 10) / 10,
    savedOffline: false,
    source: "shared",
    curriculumId: lesson.curriculumId,
    subjectId: lesson.subjectId,
    studentId: lesson.studentId,
    addedAt: message.sentAt,
    lessonId: lesson.id,
  });
  return { message };
}

export async function markLessonChatRead(lessonId: string, readerId: string, now: string): Promise<void> {
  participantLesson(lessonId, readerId);
  for (const message of LESSON_CHAT) {
    if (message.lessonId === lessonId && message.senderId !== readerId && !message.readAt) message.readAt = now;
  }
}

/** The room remembers the last choice through the student's profile preference. */
export async function setVideoQuality(studentId: string, quality: VideoQuality): Promise<void> {
  const student = getStudentById(studentId);
  if (!student) throw new Error("We couldn’t find your profile.");
  student.preferences = {
    videoQuality: quality,
    remindBeforeLesson: student.preferences?.remindBeforeLesson ?? true,
    homeworkReminders: student.preferences?.homeworkReminders ?? true,
    showOnLeaderboard: student.preferences?.showOnLeaderboard ?? false,
  };
}

/**
 * Marks the lesson finished; the after-class report is then due unless the tutor already sent it
 * (section 8.2). Called when the last person leaves after the end time, or when the tutor leaves in
 * demo mode. Who may end it, and when, is decided in `leaveLessonRoom`.
 */
// TODO(spec): the backend also ends lessons at their end time when both people left early (a scheduled
// job plus LiveKit's room_finished webhook). Until then the room and lists treat them as ended.
export async function endLesson(lessonId: string, userId: string): Promise<Lesson> {
  const lesson = participantLesson(lessonId, userId);
  if (lesson.status === "booked" || lesson.status === "live") {
    lesson.status = "completed";
    if (lesson.reportStatus !== "report_sent") lesson.reportStatus = "report_due";
  }
  return lesson;
}

/**
 * Development only: put a lesson back to booked, with no report, so ending it can be tried again
 * without restarting the server.
 */
export async function resetDemoLesson(lessonId: string): Promise<void> {
  if (process.env.NODE_ENV === "production") throw new Error("Lessons can’t be reset here.");
  const lesson = LESSONS.find((item) => item.id === lessonId);
  if (!lesson) throw new Error("We couldn’t find that lesson.");
  lesson.status = "booked";
  delete lesson.reportStatus;
  const sent = REPORTS.findIndex((report) => report.lessonId === lessonId);
  if (sent !== -1) REPORTS.splice(sent, 1);
  // The chat goes back to how the lesson started, unread messages included.
  const kept = LESSON_CHAT.filter((message) => message.lessonId !== lessonId);
  const seed = LESSON_CHAT_SEED.filter((message) => message.lessonId === lessonId).map((message) => ({ ...message }));
  LESSON_CHAT.splice(0, LESSON_CHAT.length, ...kept, ...seed);
}
