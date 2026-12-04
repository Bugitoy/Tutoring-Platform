import { AccessToken, RoomConfiguration, TrackSource } from "livekit-server-sdk";
import { LESSON_ROOM, LESSON_SOURCES, lessonRoomName, type LessonSource } from "./call";
import type { RoomRole } from "./room";

// Server-side only (it signs with the API secret). It isn't marked server-only so the tests can import it;
// the app reaches it through src/lib/livekit.ts, which is.

const TRACK_SOURCE: Record<LessonSource, TrackSource> = {
  camera: TrackSource.CAMERA,
  microphone: TrackSource.MICROPHONE,
  screen_share: TrackSource.SCREEN_SHARE,
  screen_share_audio: TrackSource.SCREEN_SHARE_AUDIO,
};

export type LessonTokenInput = {
  apiKey: string;
  apiSecret: string;
  lessonId: string;
  /** The user id, so the same person joining twice replaces their older connection. */
  identity: string;
  name: string;
  role: RoomRole;
};

/** A join token for one lesson's room. LiveKit refreshes it for people already connected. */
export async function buildLessonToken(input: LessonTokenInput): Promise<string> {
  const room = lessonRoomName(input.lessonId);
  const token = new AccessToken(input.apiKey, input.apiSecret, {
    identity: input.identity,
    name: input.name,
    attributes: { role: input.role },
    ttl: "2h",
  });
  token.addGrant({
    room,
    roomJoin: true,
    canSubscribe: true,
    canPublish: true,
    canPublishData: true,
    canPublishSources: LESSON_SOURCES.map((source) => TRACK_SOURCE[source]),
  });
  token.roomConfig = new RoomConfiguration({
    name: room,
    maxParticipants: LESSON_ROOM.maxParticipants,
    emptyTimeout: LESSON_ROOM.emptyTimeoutSec,
    departureTimeout: LESSON_ROOM.departureTimeoutSec,
  });
  return token.toJwt();
}
