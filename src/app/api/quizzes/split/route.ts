import { NextResponse } from "next/server";
import { sessionUserId } from "@/lib/actions/attempt";
import {
  isGeminiConfigured,
  splitPaperPagesWithGemini,
  type OfficialTopicPromptItem,
  type SubmittedPageImage,
} from "@/lib/gemini";
import { PAGES_PER_SPLIT_BATCH } from "@/lib/quizzes";

const MAX_MARK_SCHEME_PAGES = 10;
const MAX_IMAGE_BASE64_CHARS = 3_000_000; // ~2.2 MB decoded per page image
const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

function parseImage(entry: unknown, label: string): SubmittedPageImage {
  if (!entry || typeof entry !== "object") throw new Error(`Invalid ${label} page.`);
  const { pageNumber, dataUrl } = entry as { pageNumber?: unknown; dataUrl?: unknown };
  if (typeof pageNumber !== "number" || !Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 200) {
    throw new Error(`Invalid ${label} page number.`);
  }
  if (typeof dataUrl !== "string" || dataUrl.length > MAX_IMAGE_BASE64_CHARS) {
    throw new Error(`One of the ${label} page images is too large to send.`);
  }
  const match = DATA_URL.exec(dataUrl);
  if (!match) {
    throw new Error(`${label} pages must be JPEG, PNG or WebP images.`);
  }
  return {
    pageNumber,
    mimeType: match[1] as SubmittedPageImage["mimeType"],
    base64: match[2],
  };
}

/**
 * Splits a batch of rendered paper pages (with optional mark-scheme pages) into structured
 * quiz questions + normalized bounding boxes using Gemini on the server.
 */
export async function POST(request: Request) {
  try {
    // Re-verify tutor session on the server (Route Handlers are public HTTP endpoints).
    const tutorId = await sessionUserId("tutor");
    if (!tutorId) {
      return NextResponse.json({ ok: false, error: "Sign in as a tutor to build quizzes." }, { status: 401 });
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
      mode?: unknown;
      paperPages?: unknown;
      markSchemePages?: unknown;
      officialTopics?: unknown;
      componentLabel?: unknown;
    } | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json({ ok: false, error: "Send a valid paper payload." }, { status: 400 });
    }

    const curriculumId = typeof body.curriculumId === "string" ? body.curriculumId.trim() : "";
    const subjectId = typeof body.subjectId === "string" ? body.subjectId.trim() : "";
    const mode = body.mode === "deep" ? "deep" : "standard";
    const componentLabel = typeof body.componentLabel === "string" ? body.componentLabel.trim().slice(0, 120) : undefined;
    const officialTopics: OfficialTopicPromptItem[] | undefined = Array.isArray(body.officialTopics)
      ? body.officialTopics
          .slice(0, 60)
          .flatMap((entry) => {
            if (!entry || typeof entry !== "object") return [];
            const rec = entry as { label?: unknown; objectives?: unknown };
            const label = typeof rec.label === "string" ? rec.label.trim().slice(0, 120) : "";
            if (!label) return [];
            const objectives = Array.isArray(rec.objectives)
              ? rec.objectives
                  .map((o) => (typeof o === "string" ? o.trim().slice(0, 180) : ""))
                  .filter(Boolean)
                  .slice(0, 3)
              : undefined;
            return [{ label, objectives }];
          })
      : undefined;

    if (!Array.isArray(body.paperPages) || body.paperPages.length === 0) {
      return NextResponse.json({ ok: false, error: "Choose at least one page of the paper to split." }, { status: 400 });
    }
    if (body.paperPages.length > PAGES_PER_SPLIT_BATCH) {
      return NextResponse.json(
        { ok: false, error: `Send at most ${PAGES_PER_SPLIT_BATCH} paper pages per request.` },
        { status: 400 },
      );
    }

    const paperPages = body.paperPages.map((entry) => parseImage(entry, "paper"));
    const rawMarkScheme = Array.isArray(body.markSchemePages) ? body.markSchemePages : [];
    if (rawMarkScheme.length > MAX_MARK_SCHEME_PAGES) {
      return NextResponse.json(
        { ok: false, error: `Send at most ${MAX_MARK_SCHEME_PAGES} mark scheme pages.` },
        { status: 400 },
      );
    }
    const markSchemePages = rawMarkScheme.map((entry) => parseImage(entry, "mark scheme"));

    const result = await splitPaperPagesWithGemini({
      curriculumId,
      subjectId,
      mode,
      paperPages,
      markSchemePages,
      officialTopics,
      componentLabel,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Couldn’t split that paper. Try again.";
    const status = message.includes("rate limit") ? 429 : message.includes("Invalid") || message.includes("must be") ? 400 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
