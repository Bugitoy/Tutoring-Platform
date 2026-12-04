import "server-only";
import { io } from "next/cache";
import { RoomServiceClient, ServerError } from "livekit-server-sdk";
import { lessonRoomName } from "./call";
import { buildLessonToken } from "./callToken";
import type { RoomRole } from "./room";

type CallConfig = { url: string; apiKey: string; apiSecret: string };

/** Set in .env.local (see .env.example). Without them the lesson room runs in demo mode. */
function callConfig(): CallConfig | undefined {
  const url = process.env.LIVEKIT_URL;
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  return url && apiKey && apiSecret ? { url, apiKey, apiSecret } : undefined;
}

export function isCallConfigured(): boolean {
  return callConfig() !== undefined;
}

export async function createLessonToken(input: {
  lessonId: string;
  identity: string;
  name: string;
  role: RoomRole;
}): Promise<{ url: string; token: string }> {
  const config = callConfig();
  if (!config) throw new Error("Video calls aren’t set up on this server yet.");
  const token = await buildLessonToken({ ...input, apiKey: config.apiKey, apiSecret: config.apiSecret });
  return { url: config.url, token };
}

function roomService(config: CallConfig): RoomServiceClient {
  const host = config.url.replace(/^ws(s?):\/\//, "http$1://");
  return new RoomServiceClient(host, config.apiKey, config.apiSecret);
}

/** LiveKit answers 404 for a room nobody is in: it closes empty rooms by itself. */
function roomNotFound(error: unknown): boolean {
  return error instanceof ServerError && (error.status === 404 || error.code === "not_found");
}

/**
 * Who is in the lesson's call right now (user ids). Undefined when it can't be checked: no LiveKit
 * keys, or LiveKit didn't answer.
 */
export async function lessonCallIdentities(lessonId: string): Promise<string[] | undefined> {
  const config = callConfig();
  if (!config) return undefined;
  // Who is in the call is per request, never part of a prerendered page (the SDK also reads the clock).
  await io();
  try {
    const participants = await roomService(config).listParticipants(lessonRoomName(lessonId));
    return participants.map((participant) => participant.identity);
  } catch (error) {
    if (roomNotFound(error)) return [];
    console.warn("[call] Couldn’t check who is in the lesson", lessonRoomName(lessonId), error);
    return undefined;
  }
}

/** Ends the call for everyone still in it. Best effort: a lesson must still end if LiveKit can't be reached. */
export async function closeLessonRoom(lessonId: string): Promise<void> {
  const config = callConfig();
  if (!config) return;
  try {
    await roomService(config).deleteRoom(lessonRoomName(lessonId));
  } catch (error) {
    if (roomNotFound(error)) return;
    console.warn("[call] Couldn’t close the lesson room", lessonRoomName(lessonId), error);
  }
}
