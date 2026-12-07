import { NextResponse } from "next/server";
import { sessionUserId } from "@/lib/actions/attempt";
import { gradeStudentAnswerWithGemini, isGeminiConfigured, type SubmittedPageImage } from "@/lib/gemini";

const MAX_IMAGE_BASE64_CHARS = 3_500_000;
const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

function parseOptionalImage(raw: unknown, label: string): SubmittedPageImage | undefined {
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  if (raw.length > MAX_IMAGE_BASE64_CHARS) {
    throw new Error(`The ${label} image is too large to send.`);
  }
  const match = DATA_URL.exec(raw);
  if (!match) {
    throw new Error(`The ${label} must be a JPEG, PNG, or WebP image.`);
  }
  return {
    pageNumber: 1,
    mimeType: match[1] as SubmittedPageImage["mimeType"],
    base64: match[2],
  };
}

/**
 * Grades a student's structured answer (annotated exam paper, uploaded pen-and-paper photo,
 * or typed working) against the question and mark scheme using Gemini.
 */
export async function POST(request: Request) {
  try {
    const userId = await sessionUserId("student");
    if (!userId) {
      return NextResponse.json({ ok: false, error: "Sign in to grade answers." }, { status: 401 });
    }

    if (!isGeminiConfigured()) {
      return NextResponse.json(
        {
          ok: false,
          error: "Gemini isn’t configured yet. You can still self-grade against the mark scheme.",
        },
        { status: 503 },
      );
    }

    const body = (await request.json().catch(() => null)) as {
      questionNumber?: unknown;
      maxMarks?: unknown;
      promptText?: unknown;
      expectedAnswer?: unknown;
      workedSteps?: unknown;
      questionImageUrl?: unknown;
      markSchemeImageUrl?: unknown;
      studentImageUrls?: unknown;
      studentTypedAnswer?: unknown;
    } | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json({ ok: false, error: "Send a valid answer payload." }, { status: 400 });
    }

    const questionNumber = typeof body.questionNumber === "string" ? body.questionNumber.trim().slice(0, 16) : "1";
    const maxMarks = typeof body.maxMarks === "number" && Number.isFinite(body.maxMarks) ? body.maxMarks : 4;
    const promptText = typeof body.promptText === "string" ? body.promptText.trim().slice(0, 4000) : undefined;
    const expectedAnswer =
      typeof body.expectedAnswer === "string" ? body.expectedAnswer.trim().slice(0, 2000) : undefined;
    const workedSteps = Array.isArray(body.workedSteps)
      ? body.workedSteps
          .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
          .slice(0, 20)
      : undefined;
    const studentTypedAnswer =
      typeof body.studentTypedAnswer === "string" ? body.studentTypedAnswer.trim().slice(0, 6000) : undefined;

    const questionImage = parseOptionalImage(body.questionImageUrl, "question");
    const markSchemeImage = parseOptionalImage(body.markSchemeImageUrl, "mark scheme");
    const studentImages: SubmittedPageImage[] = Array.isArray(body.studentImageUrls)
      ? body.studentImageUrls
          .slice(0, 3)
          .map((item, idx) => parseOptionalImage(item, `working ${idx + 1}`))
          .filter((img): img is SubmittedPageImage => Boolean(img))
      : [];

    if (!studentTypedAnswer && studentImages.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Write on the paper, type an answer, or upload a photo of your working before grading." },
        { status: 400 },
      );
    }

    const result = await gradeStudentAnswerWithGemini({
      questionNumber,
      maxMarks,
      promptText,
      expectedAnswer,
      workedSteps,
      questionImage,
      markSchemeImage,
      studentImages,
      studentTypedAnswer,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Couldn’t grade that answer right now.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
