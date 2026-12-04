import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { TokenVerifier } from "livekit-server-sdk";
import { CALL_MODES, QUALITY_LADDER } from "@/config/room";
import {
  decodeCallMode,
  encodeCallMode,
  LESSON_ROOM,
  ladderLabel,
  lessonRoomName,
  modeCeiling,
  sendLevels,
  startingQuality,
} from "./call";
import { buildLessonToken } from "./callToken";
import { IDS } from "./mock/ids";

const KEY = "test-key";
const SECRET = "test-secret-that-is-long-enough-for-hs256";

async function tokenFor(role: "student" | "tutor") {
  const jwt = await buildLessonToken({
    apiKey: KEY,
    apiSecret: SECRET,
    lessonId: "lesson-neo-oct-22-pm",
    identity: role === "tutor" ? IDS.molefe : IDS.neo,
    name: role === "tutor" ? "Ms. Kagiso Molefe" : "Neo",
    role,
  });
  return new TokenVerifier(KEY, SECRET).verify(jwt);
}

describe("lesson call tokens", () => {
  it("names one room per lesson", () => {
    assert.equal(lessonRoomName("lesson-neo-oct-22-pm"), "lesson-lesson-neo-oct-22-pm");
  });

  it("lets the participant join only that lesson's room", async () => {
    const claims = await tokenFor("student");
    assert.equal(claims.sub, IDS.neo);
    assert.equal(claims.name, "Neo");
    assert.equal(claims.video?.room, lessonRoomName("lesson-neo-oct-22-pm"));
    assert.equal(claims.video?.roomJoin, true);
    assert.equal(claims.video?.roomAdmin, undefined);
    assert.equal(claims.attributes?.role, "student");
  });

  it("allows camera, mic and screen share, and nothing else", async () => {
    const claims = await tokenFor("tutor");
    assert.deepEqual(
      [...(claims.video?.canPublishSources ?? [])].sort(),
      ["camera", "microphone", "screen_share", "screen_share_audio"].sort(),
    );
  });

  it("caps the room at the student and the tutor", async () => {
    const claims = await tokenFor("tutor");
    const config = claims.roomConfig as { maxParticipants?: number; emptyTimeout?: number } | undefined;
    assert.equal(LESSON_ROOM.maxParticipants, 2);
    assert.equal(config?.maxParticipants, LESSON_ROOM.maxParticipants);
    assert.equal(config?.emptyTimeout, LESSON_ROOM.emptyTimeoutSec);
  });
});

const sizes = (levels: { p: number }[]) => levels.map((level) => level.p);

describe("quality ladder", () => {
  it("sends the ceiling plus the next two levels down", () => {
    assert.deepEqual(sizes(sendLevels("hd", false)), [1080, 720, 480]);
    assert.deepEqual(sizes(sendLevels("auto", false)), [720, 480, 360]);
    assert.deepEqual(sizes(sendLevels("data_saver", false)), [480, 360, 240]);
  });

  it("caps HD at 720p on phones", () => {
    assert.equal(modeCeiling("hd", true).p, 720);
    assert.deepEqual(sizes(sendLevels("hd", true)), [720, 480, 360]);
  });

  it("starts from what the camera can do", () => {
    assert.deepEqual(sizes(sendLevels("hd", false, 720)), [720, 480, 360]);
    assert.deepEqual(sizes(sendLevels("auto", false, 480)), [480, 360, 240]);
    assert.deepEqual(sizes(sendLevels("hd", false, 100)), [240]);
  });

  it("never sends above the ceiling, and every ceiling is a level everyone sends", () => {
    for (const quality of ["hd", "auto", "data_saver"] as const) {
      for (const phone of [false, true]) {
        const ceiling = modeCeiling(quality, phone).p;
        assert.ok(sendLevels(quality, phone).every((level) => level.p <= ceiling));
        // A viewer with this ceiling gets a matching level from any sender at or above it.
        for (const sender of ["hd", "auto", "data_saver"] as const) {
          const sent = sizes(sendLevels(sender, phone));
          if (sent[0] >= ceiling) assert.ok(sent.includes(ceiling), `${sender} sends ${ceiling}p`);
        }
      }
    }
    assert.ok(Object.values(CALL_MODES).every((mode) => QUALITY_LADDER.some((level) => level.p === mode.ceiling)));
  });

  it("names the size arriving now", () => {
    assert.equal(ladderLabel(854, 480), "480p");
    assert.equal(ladderLabel(848, 477), "480p");
    assert.equal(ladderLabel(480, 854), "480p");
    assert.equal(ladderLabel(1280, 720), "720p");
    assert.equal(ladderLabel(560, 300), "300p");
  });

  it("starts on Data saver on mobile data until a quality is chosen", () => {
    assert.equal(startingQuality(undefined, "cellular"), "data_saver");
    assert.equal(startingQuality(undefined, "wifi"), "auto");
    assert.equal(startingQuality(undefined, undefined), "auto");
    assert.equal(startingQuality("hd", "cellular"), "hd");
  });
});

describe("telling the other person about voice only", () => {
  it("round-trips the state and ignores anything else", () => {
    assert.equal(decodeCallMode(encodeCallMode(true)), true);
    assert.equal(decodeCallMode(encodeCallMode(false)), false);
    assert.equal(decodeCallMode(new TextEncoder().encode("not json")), undefined);
    assert.equal(decodeCallMode(new TextEncoder().encode(JSON.stringify({ voiceOnly: "yes" }))), undefined);
    assert.equal(decodeCallMode(new TextEncoder().encode("null")), undefined);
  });
});
