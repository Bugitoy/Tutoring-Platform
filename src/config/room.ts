import type { VideoQuality } from "@/lib/types";

export type RoomMode = VideoQuality | "voice_only";

export const QUALITY_OPTIONS: { value: VideoQuality; label: string }[] = [
  { value: "hd", label: "HD" },
  { value: "auto", label: "Auto" },
  { value: "data_saver", label: "Data saver" },
];

/**
 * One YouTube-style ladder for every call. `p` is the short side of the picture, so a phone held
 * upright sends 480×854 as "480p". Bitrates are ceilings; the encoder uses less for a still picture.
 * Starting values, to be tuned against the dev `[call-stats]` readout.
 */
export const QUALITY_LADDER = [
  { p: 1080, width: 1920, height: 1080, maxBitrate: 2_500_000, maxFramerate: 30 },
  { p: 720, width: 1280, height: 720, maxBitrate: 1_200_000, maxFramerate: 30 },
  { p: 480, width: 854, height: 480, maxBitrate: 300_000, maxFramerate: 15 },
  { p: 360, width: 640, height: 360, maxBitrate: 200_000, maxFramerate: 15 },
  { p: 240, width: 426, height: 240, maxBitrate: 120_000, maxFramerate: 15 },
] as const;

export type LadderLevel = (typeof QUALITY_LADDER)[number];
export type LadderP = LadderLevel["p"];

/**
 * Each mode is a ceiling on the ladder, for what you send and what you receive. You send the ceiling
 * plus the next two levels down (WebRTC allows three); below it video slides down and back up with
 * the connection. Phones cap HD at 720p: 1080p heats budget phones and the tile is too small to show it.
 */
export const CALL_MODES: Record<VideoQuality, { ceiling: LadderP; phoneCeiling: LadderP }> = {
  hd: { ceiling: 1080, phoneCeiling: 720 },
  auto: { ceiling: 720, phoneCeiling: 720 },
  data_saver: { ceiling: 480, phoneCeiling: 480 },
};

/**
 * Shared screens: sharp enough to read text and maths, at a low frame rate. A still screen sends far
 * less than the cap; scrolling briefly drops the frame rate, never the sharpness. One level only: a
 * blurry low level of a screen is no use for reading.
 */
export const SCREEN_SHARE = { width: 1920, height: 1080, maxFramerate: 5, maxBitrate: 500_000 } as const;

/** "Auto quality · 480p now · est. up to 1.4 GB per hour" uses the name and the estimate. */
export const MODE_NAMES: Record<RoomMode, string> = {
  hd: "HD video",
  auto: "Auto quality",
  data_saver: "Data saver",
  voice_only: "Voice only",
};

/**
 * Estimates for both directions together, the most a mode uses, shown next to the quality switch so
 * learners can budget their data. Measured with the dev-only `[call-stats]` readout (5 Dec 2026), as a
 * data plan counts it (packet headers included), with someone talking the whole time:
 * - HD, 1080p cameras both sides: up 1.94 GB (1080p, 720p and 480p levels) + down 1.22 GB.
 * - Auto: up 0.83 GB (720p, 480p, 360p) + down 0.58 GB.
 * - Data saver: up 240 MB (480p, 240p) + down 180 MB.
 * - Voice only: 55 MB, mostly the one talking.
 * You upload every level up to the one the other person watches (LiveKit keeps the lower ones ready for
 * a quick step down), so you use less when they pick a lower mode, go voice only or turn video off.
 */
export const DATA_ESTIMATES: Record<RoomMode, string> = {
  hd: "est. up to 3.2 GB per hour",
  auto: "est. up to 1.4 GB per hour",
  data_saver: "est. up to 420 MB per hour",
  voice_only: "est. 55 MB per hour",
};

/** The phone layout has no room for the note, so the video corner says what's on. */
export const MODE_BADGES: Record<RoomMode, string> = {
  hd: "HD on",
  auto: "Auto quality",
  data_saver: "Data saver on",
  voice_only: "Voice only",
};

