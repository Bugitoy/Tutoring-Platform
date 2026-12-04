"use server";

import { revalidatePath } from "next/cache";
import { setDevClock } from "@/lib/clock";
import { resetDemoLesson } from "@/lib/data/room";
import { attempt } from "./attempt";

/** Development only: move the demo clock (`null` goes back to the designed demo time). */
export async function moveDemoClock(iso: string | null) {
  return attempt(async () => {
    if (iso !== null && Number.isNaN(new Date(iso).getTime())) throw new Error("That isn’t a time.");
    setDevClock(iso);
    revalidatePath("/", "layout");
    return {};
  });
}

/** Development only: undo ending a lesson, to try it again. */
export async function resetLessonForDemo(lessonId: string) {
  return attempt(async () => {
    await resetDemoLesson(lessonId);
    revalidatePath("/", "layout");
    return {};
  });
}
