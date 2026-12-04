import { MOCK_NOW_ISO } from "./mock/ids";

const MOCK_NOW_MS = new Date(MOCK_NOW_ISO).getTime();
/** Botswana is on UTC+2 all year. */
const GABORONE_OFFSET_MS = 2 * 60 * 60 * 1000;

let devOffsetMs = 0;

/** "2026-10-22T17:10:00+02:00", the same shape as the mock data's times. */
function gaboroneIso(ms: number): string {
  return `${new Date(ms + GABORONE_OFFSET_MS).toISOString().slice(0, 19)}+02:00`;
}

/** The demo clock. Every "now" in the UI reads from here until real data is connected. */
export function nowIso(): string {
  return devOffsetMs === 0 ? MOCK_NOW_ISO : gaboroneIso(MOCK_NOW_MS + devOffsetMs);
}

/**
 * Development only: move the demo clock, to try what happens during and after a lesson.
 * `null` goes back to the designed demo time. Like the mock data, it resets when the server restarts.
 */
export function setDevClock(iso: string | null): void {
  if (process.env.NODE_ENV === "production") throw new Error("The demo clock can’t be changed here.");
  devOffsetMs = iso === null ? 0 : new Date(iso).getTime() - MOCK_NOW_MS;
}
