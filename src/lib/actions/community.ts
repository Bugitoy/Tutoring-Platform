"use server";

import { revalidatePath } from "next/cache";
import { askQuestion, postAnswer, toggleFollow, toggleHelpful } from "@/lib/data/community";
import { MOCK_NOW_ISO } from "@/lib/mock/ids";
import type { QuestionInput } from "@/lib/types";
import { attempt, sessionUserId } from "./attempt";

function revalidateCommunity(questionId?: string) {
  for (const base of ["/student/community", "/parent/community", "/tutor/community"]) {
    revalidatePath(base);
    if (questionId) revalidatePath(`${base}/${questionId}`);
  }
}

export async function askCommunityQuestion(input: QuestionInput) {
  return attempt(async () => {
    const question = await askQuestion(await sessionUserId("student"), input, MOCK_NOW_ISO);
    revalidateCommunity();
    return { questionId: question.id };
  });
}

export async function postCommunityAnswer(questionId: string, input: { body: string; imageName?: string }) {
  return attempt(async () => {
    const answer = await postAnswer(await sessionUserId("student"), questionId, input, MOCK_NOW_ISO);
    revalidateCommunity(questionId);
    return { answerId: answer.id };
  });
}

export async function markHelpful(questionId: string, answerId: string) {
  return attempt(async () => {
    const result = await toggleHelpful(await sessionUserId("student"), answerId);
    revalidateCommunity(questionId);
    return result;
  });
}

export async function followQuestion(questionId: string) {
  return attempt(async () => {
    const following = await toggleFollow(await sessionUserId("student"), questionId);
    revalidateCommunity(questionId);
    return { following };
  });
}
