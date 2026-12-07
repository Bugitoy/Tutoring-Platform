/**
 * Stores a one-shot prefill payload in sessionStorage when a user clicks "Ask in Community"
 * from a quiz question, practice attempt, or question bank item — so the Community dialog opens
 * with title, details, curriculum, subject, and an image preview already populated.
 */

export type CommunityQuestionPrefill = {
  title: string;
  body?: string;
  curriculumId?: string;
  subjectId?: string;
  imageName?: string;
  imageDataUrl?: string;
};

const STORAGE_KEY = "thanodi-community-prefill";

export function communityHrefForPath(pathname: string): string {
  if (pathname.startsWith("/tutor")) return "/tutor/community";
  if (pathname.startsWith("/parent")) return "/parent/community";
  return "/student/community";
}

export function saveCommunityQuestionPrefill(prefill: CommunityQuestionPrefill): string {
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(prefill));
    } catch {
      // If a large image exceeds sessionStorage quota, fall back to text-only prefill
      try {
        const { imageDataUrl: _omit, ...lite } = prefill;
        void _omit;
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(lite));
      } catch {
        // ignore
      }
    }
    const base = communityHrefForPath(window.location.pathname);
    return `${base}?prefill=1`;
  }
  return "/student/community?prefill=1";
}

export function consumeCommunityQuestionPrefill(): CommunityQuestionPrefill | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(STORAGE_KEY);
    const parsed = JSON.parse(raw) as CommunityQuestionPrefill;
    return parsed && typeof parsed.title === "string" ? parsed : null;
  } catch {
    return null;
  }
}
