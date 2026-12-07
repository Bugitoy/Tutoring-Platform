import { NextResponse } from "next/server";
import { sessionUserId } from "@/lib/actions/attempt";
import { isGeminiConfigured, reSolveQuestionWithGemini, type SubmittedPageImage } from "@/lib/gemini";
import type { QuestionPart, QuestionType } from "@/lib/quizzes";

const MAX_CROP_IMAGES = 4;
const MAX_IMAGE_BASE64_CHARS = 3_000_000;
const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

function parseCropImage(entry: unknown, fallbackPage: number): SubmittedPageImage | null {
  if (!entry || typeof entry !== "object") return null;
  const { pageNumber, dataUrl } = entry as { pageNumber?: unknown; dataUrl?: unknown };
  if (typeof dataUrl !== "string" || dataUrl.length > MAX_IMAGE_BASE64_CHARS) return null;
  const match = DATA_URL.exec(dataUrl);
  if (!match) return null;
  const page = typeof pageNumber === "number" && Number.isInteger(pageNumber) && pageNumber >= 1 ? pageNumber : fallbackPage;
  return {
    pageNumber: page,
    mimeType: match[1] as SubmittedPageImage["mimeType"],
    base64: match[2],
  };
}

/**
 * Re-solves and reformats a single question with Gemini Deep Maths (thinking model) so tutors
 * can fix LaTeX formatting, break down sub-parts, or verify tricky algebra in one click.
 */
export async function POST(request: Request) {
  try {
    const tutorId = await sessionUserId("tutor");
    if (!tutorId) {
      return NextResponse.json({ ok: false, error: "Sign in as a tutor to re-solve questions." }, { status: 401 });
    }

    if (!isGeminiConfigured()) {
      return NextResponse.json(
        {
          ok: false,
          error: "Gemini isn’t configured yet. Add GEMINI_API_KEY to .env.local and restart the dev server.",
        },
        { status: 503 },
      );
    }

    const body = (await request.json().catch(() => null)) as {
      curriculumId?: unknown;
      subjectId?: unknown;
      questionNumber?: unknown;
      questionType?: unknown;
      promptText?: unknown;
      options?: unknown;
      parts?: unknown;
      marks?: unknown;
      cropImages?: unknown;
      instruction?: unknown;
    } | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json({ ok: false, error: "Send a valid question payload." }, { status: 400 });
    }

    const curriculumId = typeof body.curriculumId === "string" && body.curriculumId.trim() ? body.curriculumId.trim() : "bgcse";
    const subjectId = typeof body.subjectId === "string" && body.subjectId.trim() ? body.subjectId.trim() : "mathematics";
    const questionNumber = typeof body.questionNumber === "string" && body.questionNumber.trim() ? body.questionNumber.trim() : "1";
    const questionType: QuestionType =
      body.questionType === "mcq" || body.questionType === "long" ? body.questionType : "short";
    const promptText = typeof body.promptText === "string" ? body.promptText.slice(0, 6000) : "";
    const marks = typeof body.marks === "number" && Number.isFinite(body.marks) && body.marks >= 1 ? Math.round(body.marks) : 1;
    const instruction = typeof body.instruction === "string" ? body.instruction.slice(0, 500) : undefined;

    const rawImages = Array.isArray(body.cropImages) ? body.cropImages.slice(0, MAX_CROP_IMAGES) : [];
    const cropImages = rawImages
      .map((entry, idx) => parseCropImage(entry, idx + 1))
      .filter((img): img is SubmittedPageImage => img !== null);

    if (!promptText.trim() && cropImages.length === 0) {
      return NextResponse.json({ ok: false, error: "Provide question text or a paper crop to re-solve." }, { status: 400 });
    }

    const options = Array.isArray(body.options)
      ? body.options
          .filter((o): o is { label: string; text: string } => Boolean(o && typeof o === "object"))
          .slice(0, 6)
      : undefined;

    const parts = Array.isArray(body.parts)
      ? (body.parts.filter((p) => Boolean(p && typeof p === "object")).slice(0, 12) as Pick<
          QuestionPart,
          "label" | "promptText" | "marks" | "answer" | "workedSteps"
        >[])
      : undefined;

    const result = await reSolveQuestionWithGemini({
      curriculumId,
      subjectId,
      questionNumber,
      questionType,
      promptText,
      options,
      parts,
      marks,
      cropImages,
      instruction,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Couldn’t re-solve that question right now.";
    const status = message.includes("rate limit") ? 429 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
