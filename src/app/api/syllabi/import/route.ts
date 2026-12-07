import { NextResponse } from "next/server";
import { sessionUserId } from "@/lib/actions/attempt";
import { extractSyllabusWithGemini, isGeminiConfigured, type SubmittedPageImage } from "@/lib/gemini";

const MAX_TEXT_PAGES = 35;
const MAX_IMAGE_PAGES = 10;
const MAX_IMAGE_BASE64_CHARS = 3_000_000;
const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

function parseImage(entry: unknown, fallbackPage: number): SubmittedPageImage | null {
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
 * Parses an uploaded official syllabus PDF (extracted text pages or scanned page images) into
 * structured Paper/Component -> Official Numbered Topics using Gemini.
 */
export async function POST(request: Request) {
  try {
    const tutorId = await sessionUserId("tutor");
    if (!tutorId) {
      return NextResponse.json({ ok: false, error: "Sign in as a tutor to import syllabi." }, { status: 401 });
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
      fileName?: unknown;
      pagesText?: unknown;
      pageImages?: unknown;
    } | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json({ ok: false, error: "Send a valid syllabus payload." }, { status: 400 });
    }

    const curriculumId = typeof body.curriculumId === "string" && body.curriculumId.trim() ? body.curriculumId.trim() : "a-level";
    const subjectId = typeof body.subjectId === "string" && body.subjectId.trim() ? body.subjectId.trim() : "mathematics";
    const fileName = typeof body.fileName === "string" && body.fileName.trim() ? body.fileName.trim().slice(0, 120) : "Syllabus.pdf";

    const pagesText = Array.isArray(body.pagesText)
      ? body.pagesText
          .slice(0, MAX_TEXT_PAGES)
          .flatMap((entry, idx) => {
            if (!entry || typeof entry !== "object") return [];
            const rec = entry as { pageNumber?: unknown; text?: unknown };
            const text = typeof rec.text === "string" ? rec.text.trim().slice(0, 4500) : "";
            if (!text) return [];
            const pageNumber = typeof rec.pageNumber === "number" && Number.isInteger(rec.pageNumber) ? rec.pageNumber : idx + 1;
            return [{ pageNumber, text }];
          })
      : [];

    const pageImages = Array.isArray(body.pageImages)
      ? body.pageImages
          .slice(0, MAX_IMAGE_PAGES)
          .map((entry, idx) => parseImage(entry, idx + 1))
          .filter((img): img is SubmittedPageImage => img !== null)
      : [];

    if (pagesText.length === 0 && pageImages.length === 0) {
      return NextResponse.json({ ok: false, error: "No readable text or pages were found in that syllabus PDF." }, { status: 400 });
    }

    const result = await extractSyllabusWithGemini({
      curriculumId,
      subjectId,
      fileName,
      pagesText,
      pageImages,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Couldn’t import that syllabus right now.";
    const status = message.includes("rate limit") ? 429 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
