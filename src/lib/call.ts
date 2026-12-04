/** Shared by the server and the lesson room: nothing here may import server-only code. */
import { CALL_MODES, QUALITY_LADDER, type LadderLevel } from "@/config/room";
import type { VideoQuality } from "./types";

/** One LiveKit room per lesson. */
export function lessonRoomName(lessonId: string): string {
  return `lesson-${lessonId}`;
}

/** Lessons are one-to-one, so the room holds exactly the student and the tutor. */
export const LESSON_ROOM = {
  maxParticipants: 2,
  /** Seconds an empty room stays open waiting for the first person. */
  emptyTimeoutSec: 10 * 60,
  /** Seconds the room stays open after the last person leaves, so a dropped phone can rejoin. */
  departureTimeoutSec: 2 * 60,
} as const;

/** The only things a lesson participant may publish. */
export const LESSON_SOURCES = ["camera", "microphone", "screen_share", "screen_share_audio"] as const;
export type LessonSource = (typeof LESSON_SOURCES)[number];

/**
 * Data-channel topic: "there's a new chat message". It never carries the text: the other side fetches
 * messages from the server, which checks who may read them.
 */
export const CHAT_TOPIC = "chat";

/** Data-channel topic: tells the other person when you switch voice only on or off. */
export const CALL_MODE_TOPIC = "call-mode";

export function encodeCallMode(voiceOnly: boolean): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(JSON.stringify({ voiceOnly }));
}

/** The other person's voice-only state, or undefined for anything that isn't a valid message. */
export function decodeCallMode(payload: Uint8Array): boolean | undefined {
  try {
    const message: unknown = JSON.parse(new TextDecoder().decode(payload));
    if (typeof message !== "object" || message === null || !("voiceOnly" in message)) return undefined;
    return typeof message.voiceOnly === "boolean" ? message.voiceOnly : undefined;
  } catch {
    return undefined;
  }
}

/** The ladder level a mode tops out at, for sending and for receiving. */
export function modeCeiling(quality: VideoQuality, phone: boolean): LadderLevel {
  const mode = CALL_MODES[quality];
  const p = phone ? mode.phoneCeiling : mode.ceiling;
  return QUALITY_LADDER.find((level) => level.p === p) ?? QUALITY_LADDER[QUALITY_LADDER.length - 1];
}

/**
 * What to send: the mode's ceiling and the next two levels down, highest first. A camera that can't
 * reach the ceiling (most laptop webcams stop at 720p) starts from what it can do, so no two levels
 * are the same size. `cameraP` is the short side the camera actually delivers.
 */
export function sendLevels(quality: VideoQuality, phone: boolean, cameraP?: number): LadderLevel[] {
  const ceiling = modeCeiling(quality, phone);
  const top = QUALITY_LADDER.findIndex((level) => level.p <= ceiling.p && (cameraP === undefined || level.p <= cameraP));
  return top === -1 ? [QUALITY_LADDER[QUALITY_LADDER.length - 1]] : QUALITY_LADDER.slice(top, top + 3);
}

/**
 * "480p", from the size of the picture you're receiving. Within 15% of a ladder level it reads as
 * that level (encoders round sizes); otherwise the real short side, so a squeezed picture isn't
 * called 240p.
 */
export function ladderLabel(width: number, height: number): string {
  const short = Math.min(width, height);
  const level = QUALITY_LADDER.find((item) => Math.abs(item.p - short) <= item.p * 0.15);
  return `${level ? level.p : short}p`;
}

/**
 * Someone who hasn't chosen a quality starts on Data saver when the browser says it's on mobile data
 * (Android Chrome reports `navigator.connection.type`), and on Auto otherwise. HD only when picked.
 */
export function startingQuality(saved: VideoQuality | undefined, connectionType: string | undefined): VideoQuality {
  if (saved) return saved;
  return connectionType === "cellular" ? "data_saver" : "auto";
}
