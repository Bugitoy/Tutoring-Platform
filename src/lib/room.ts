import { DATA_ESTIMATES, MODE_BADGES, MODE_NAMES, type RoomMode } from "@/config/room";
import type { Lesson, LessonChatMessage, Role, VideoQuality } from "./types";

export type RoomRole = "student" | "tutor";

export type RoomAccess =
  | { ok: true; role: RoomRole }
  | { ok: false; reason: "parent" | "not_participant" | "ended" | "not_paid" };

/** `?as=tutor` picks the demo tutor; everyone else is the demo student. */
// TODO(spec): the viewer comes from the signed-in session once auth exists.
export function roomRoleParam(as: string | undefined): Role {
  return as === "tutor" || as === "parent" ? as : "student";
}

/** Where "now" is against the booked time: before it starts, during it, or past its end time. */
export type LessonPhase = "before" | "during" | "after";

export function lessonEndIso(lesson: { start: string; durationMin: number }): string {
  return new Date(new Date(lesson.start).getTime() + lesson.durationMin * 60000).toISOString();
}

export function lessonPhase(lesson: { start: string; durationMin: number }, now: string): LessonPhase {
  const nowMs = new Date(now).getTime();
  if (nowMs < new Date(lesson.start).getTime()) return "before";
  return nowMs < new Date(lessonEndIso(lesson)).getTime() ? "during" : "after";
}

/**
 * Parents can't join; only the lesson's own student and tutor can, while the lesson is on. Past the
 * end time the room stays open only while someone is still in the call (`callInProgress`).
 */
export function roomAccess(
  lesson: Lesson,
  role: Role,
  userId: string,
  at: { now: string; callInProgress?: boolean },
): RoomAccess {
  if (role === "parent") return { ok: false, reason: "parent" };
  const participant = role === "tutor" ? lesson.tutorId === userId : lesson.studentId === userId;
  if (!participant) return { ok: false, reason: "not_participant" };
  if (lesson.status === "awaiting_payment") return { ok: false, reason: "not_paid" };
  if (lesson.status !== "booked" && lesson.status !== "live") return { ok: false, reason: "ended" };
  if (lessonPhase(lesson, at.now) === "after" && !at.callInProgress) return { ok: false, reason: "ended" };
  return { ok: true, role };
}

/**
 * Leaving never ends the lesson before its end time: either person can come back. After it, the
 * last person to leave ends it. `partnerInCall` is undefined when the call couldn't be checked,
 * and then the lesson is left open.
 */
export function leavingEndsLesson(phase: LessonPhase, partnerInCall: boolean | undefined): boolean {
  return phase === "after" && partnerInCall === false;
}

/** The tutor can write the after-class report once the lesson has started, until it's sent. */
export function reportOpen(lesson: Lesson, now: string): boolean {
  if (lesson.status === "completed") return lesson.reportStatus === "report_due";
  if (lesson.status !== "booked" && lesson.status !== "live") return false;
  return lesson.reportStatus !== "report_sent" && lessonPhase(lesson, now) !== "before";
}

/** It's due (Reports to write) from the lesson's end time, even if the tutor can start it sooner. */
export function reportDue(lesson: Lesson, now: string): boolean {
  return reportOpen(lesson, now) && (lesson.status === "completed" || lessonPhase(lesson, now) === "after");
}

type LeaveContext = {
  role: RoomRole;
  /** false in demo mode, where nobody else is really in the call. */
  live: boolean;
  phase: LessonPhase;
  partnerHere: boolean;
  /** "Neo", "Ms. Molefe" */
  partner: string;
  /** "18:00" */
  until: string;
};

/** What the Leave dialog promises; the server decides for real when you leave. */
export function leaveDescription({ role, live, phase, partnerHere, partner, until }: LeaveContext): string {
  if (!live) {
    return role === "tutor"
      ? `This ends the lesson for ${partner} and opens your after-class report.`
      : `You can rejoin until ${until}.`;
  }
  if (phase !== "after") return partnerHere ? `${partner} stays in the lesson. You can rejoin until ${until}.` : `You can rejoin until ${until}.`;
  if (partnerHere) return `${partner} stays in the lesson. You can rejoin while they’re still here.`;
  return role === "tutor"
    ? "You’re the last one here, so this ends the lesson and opens your after-class report."
    : "You’re the last one here, so this ends the lesson.";
}

/** "24:13", or "1:02:05" past the hour. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

/** Time since the scheduled start; a lesson joined early counts from when you joined. */
export function elapsedMs(start: string, now: number, joinedAt: number): number {
  const startMs = new Date(start).getTime();
  return Math.max(0, now >= startMs ? now - startMs : now - joinedAt);
}

export function roomMode(quality: VideoQuality, voiceOnly: boolean): RoomMode {
  return voiceOnly ? "voice_only" : quality;
}

/**
 * "Auto quality · est. up to 1.4 GB per hour", or with the size you're receiving right now, as YouTube
 * shows it: "Auto quality · 480p now · est. up to 1.4 GB per hour".
 */
export function dataNote(quality: VideoQuality, voiceOnly: boolean, receiving?: string): string {
  const mode = roomMode(quality, voiceOnly);
  const now = receiving && mode !== "voice_only" ? ` · ${receiving} now` : "";
  return `${MODE_NAMES[mode]}${now} · ${DATA_ESTIMATES[mode]}`;
}

export function modeBadge(quality: VideoQuality, voiceOnly: boolean): string {
  return MODE_BADGES[roomMode(quality, voiceOnly)];
}

/** Students go back to My lessons; tutors go straight to the after-class report once it can be written. */
export function leaveHref(role: RoomRole, lessonId: string, reportReady = true): string {
  if (role === "student") return "/student/lessons";
  return reportReady ? `/tutor?report=${lessonId}#after-class-report` : "/tutor";
}

export function unreadCount(messages: LessonChatMessage[], viewerId: string): number {
  return messages.filter((message) => message.senderId !== viewerId && !message.readAt).length;
}

/**
 * Oldest first, by the moment sent. Times are compared as times, not text: saved messages are written
 * in UTC ("…Z") and the sample ones in Gaborone time ("…+02:00").
 */
export function bySentAt(a: { sentAt: string }, b: { sentAt: string }): number {
  return new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime();
}

/**
 * Adds messages fetched from the server to the ones on screen, once each and in time order. `added`
 * is what was new, to count unread messages.
 */
export function mergeChat(
  current: LessonChatMessage[],
  incoming: LessonChatMessage[],
): { messages: LessonChatMessage[]; added: LessonChatMessage[] } {
  const known = new Set(current.map((message) => message.id));
  const added = incoming.filter((message) => !known.has(message.id));
  if (added.length === 0) return { messages: current, added };
  const messages = [...current, ...added].sort(bySentAt);
  return { messages, added };
}

/** The badge on the video: Excellent, Good, Weak or Reconnecting connection. */
export type ConnectionQuality = "excellent" | "good" | "weak" | "reconnecting";

export const CONNECTION_LABELS: Record<ConnectionQuality, string> = {
  excellent: "Excellent connection",
  good: "Good connection",
  weak: "Weak connection",
  reconnecting: "Reconnecting…",
};

/** Demo mode only: the browser's own estimate, which reflects this side of the call. */
export function connectionQuality(effectiveType: string | undefined): ConnectionQuality {
  return effectiveType === undefined || effectiveType === "4g" ? "good" : "weak";
}

/**
 * In a call, LiveKit's measured quality one-to-one (its values: excellent, good, poor, lost; unknown
 * before the first measurement). Losing the connection shows as Reconnecting.
 */
export function callConnection(quality: string, reconnecting: boolean): ConnectionQuality {
  if (reconnecting || quality === "lost") return "reconnecting";
  if (quality === "excellent") return "excellent";
  return quality === "poor" ? "weak" : "good";
}
