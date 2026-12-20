"use server";

import { revalidatePath } from "next/cache";
import { nowIso } from "@/lib/clock";
import {
  endLesson,
  getLessonChat,
  getLessonRoom,
  markLessonChatRead,
  sendLessonChat,
  setVideoQuality,
  shareLessonFile,
} from "@/lib/data/room";
import { closeLessonRoom, createLessonToken, isCallConfigured, lessonCallIdentities } from "@/lib/livekit";
import {
  leaveHref,
  leavingEndsLesson,
  lessonPhase,
  reportOpen,
  roomAccess,
  type RoomAccess,
  type RoomRole,
} from "@/lib/room";
import type { FileRef, VideoQuality } from "@/lib/types";
import { attempt, sessionUserId } from "./attempt";

const QUALITIES = new Set<VideoQuality>(["hd", "auto", "data_saver"]);

const CALL_REFUSED: Record<Extract<RoomAccess, { ok: false }>["reason"], string> = {
  parent: "Parents can’t join lessons.",
  not_participant: "This isn’t your lesson.",
  ended: "This lesson has ended.",
  not_paid: "This lesson isn’t paid yet.",
};

/**
 * A LiveKit join token for the lesson's own student or tutor. Actions are public endpoints,
 * so access is checked here again rather than trusted from the page.
 */
export async function joinLessonCall(lessonId: string, role: RoomRole) {
  return attempt(async () => {
    if (role !== "student" && role !== "tutor") throw new Error(CALL_REFUSED.not_participant);
    const userId = await sessionUserId(role);
    const room = await getLessonRoom(lessonId);
    if (!room) throw new Error("We couldn’t find that lesson.");
    const now = nowIso();
    // Past the end time you can only come back while someone is still in the call.
    const callInProgress =
      lessonPhase(room.lesson, now) === "after" && ((await lessonCallIdentities(lessonId))?.length ?? 0) > 0;
    const access = roomAccess(room.lesson, role, userId, { now, callInProgress });
    if (!access.ok) throw new Error(CALL_REFUSED[access.reason]);
    const person = role === "tutor" ? room.tutor : room.student;
    return createLessonToken({ lessonId, identity: userId, name: person.fullName, role });
  });
}

export async function postLessonChat(lessonId: string, role: RoomRole, text: string) {
  return attempt(async () => sendLessonChat(lessonId, await sessionUserId(role), text, nowIso()));
}

/** Tutors only: share a PDF or photo in the lesson chat. It's added to the student's Resources too. */
export async function shareLessonChatFile(lessonId: string, role: RoomRole, file: Pick<FileRef, "name" | "kind" | "sizeKb">) {
  return attempt(async () => {
    if (role !== "tutor") throw new Error("Only the tutor can share files in the lesson.");
    const result = await shareLessonFile(lessonId, await sessionUserId(role), file, nowIso());
    revalidatePath("/student/resources");
    return result;
  });
}

/**
 * The lesson's chat, fetched when the other person says there's a new message. Only the lesson's
 * student and tutor can read it; parents can't, as in the room itself.
 */
export async function getLessonChatMessages(lessonId: string, role: RoomRole) {
  return attempt(async () => {
    if (role !== "student" && role !== "tutor") throw new Error(CALL_REFUSED.not_participant);
    return { messages: await getLessonChat(lessonId, await sessionUserId(role)) };
  });
}

export async function readLessonChat(lessonId: string, role: RoomRole) {
  return attempt(async () => {
    await markLessonChatRead(lessonId, await sessionUserId(role), nowIso());
    return {};
  });
}

// TODO(spec): tutors have no quality preference in their profile; only the student's choice is remembered.
export async function saveRoomQuality(role: RoomRole, quality: VideoQuality) {
  return attempt(async () => {
    if (!QUALITIES.has(quality)) throw new Error("Choose HD, Auto or Data saver.");
    if (role === "student") {
      await setVideoQuality(await sessionUserId("student"), quality);
      revalidatePath("/student/profile");
    }
    return {};
  });
}

/**
 * Leaving never ends the lesson before its end time, so either person can come back. After it, the
 * last person to leave ends it. Without LiveKit (demo mode) the tutor leaving ends it, as designed.
 */
export async function leaveLessonRoom(lessonId: string, role: RoomRole) {
  return attempt(async () => {
    if (role !== "student" && role !== "tutor") throw new Error(CALL_REFUSED.not_participant);
    const userId = await sessionUserId(role);
    const room = await getLessonRoom(lessonId);
    if (!room) throw new Error("We couldn’t find that lesson.");
    const { lesson } = room;
    const now = nowIso();

    let ends: boolean;
    if (!isCallConfigured()) {
      ends = role === "tutor";
    } else {
      const phase = lessonPhase(lesson, now);
      // Only ask LiveKit when it matters. Your own connection may still be listed for a moment.
      const inCall = phase === "after" ? await lessonCallIdentities(lessonId) : undefined;
      const partnerInCall = inCall?.some((identity) => identity !== userId);
      ends = leavingEndsLesson(phase, partnerInCall);
    }

    const open = lesson.status === "booked" || lesson.status === "live";
    if (ends && open) {
      await endLesson(lessonId, userId);
      await closeLessonRoom(lessonId);
      revalidatePath("/tutor", "layout");
      revalidatePath("/student", "layout");
      revalidatePath("/parent", "layout");
    }
    return {
      href: leaveHref(role, lessonId, reportOpen(lesson, now)),
      ended: lesson.status !== "booked" && lesson.status !== "live",
    };
  });
}
