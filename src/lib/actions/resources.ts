"use server";

import { revalidatePath } from "next/cache";
import { setSavedOffline } from "@/lib/data/resources";
import { attempt, sessionUserId } from "./attempt";

/** Saves one of the student's files for offline use, or removes it from the device. */
export async function toggleSavedOffline(fileId: string, saved: boolean) {
  return attempt(async () => {
    const file = await setSavedOffline(await sessionUserId("student"), fileId, saved);
    revalidatePath("/student/resources");
    return { saved: file.savedOffline };
  });
}
