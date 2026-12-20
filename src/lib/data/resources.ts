import { LESSONS } from "@/lib/mock/lessons";
import { DOCUMENT_SAMPLES, RESOURCES, STUDENT_FILES, SYLLABUS_DOCUMENTS } from "@/lib/mock/resources";
import { getTutorById } from "@/lib/mock/tutors";
import { sortDocuments, type DocumentEntry } from "@/lib/boardDocuments";
import type { Resource, ResourceInput, StudentFile, SyllabusDocument } from "@/lib/types";

export async function getTutorResources(tutorId: string): Promise<Resource[]> {
  return RESOURCES.filter((resource) => resource.tutorId === tutorId);
}

/** Resources other tutors have put up for sale. */
export async function getSharedResources(tutorId: string): Promise<Resource[]> {
  return RESOURCES.filter((resource) => resource.tutorId !== tutorId && resource.visibility === "for_sale");
}

export async function getSyllabusDocuments(): Promise<SyllabusDocument[]> {
  return SYLLABUS_DOCUMENTS;
}

/** A student file as Resources lists it: where to read it when it's stored, and its lesson. */
export type StudentFileRow = StudentFile & {
  /** The name it goes by in the reader, Practice and Make a quiz: "Quadratics, part 1 · Notes and whiteboard". */
  documentName: string;
  url?: string;
  pageCount?: number;
  lesson?: { id: string; title: string; start: string; tutorName: string };
};

/** A student's lesson notes and the files their tutors shared, newest first. */
export async function getStudentFiles(studentId: string): Promise<StudentFileRow[]> {
  return STUDENT_FILES.filter((file) => file.studentId === studentId)
    .sort((a, b) => b.addedAt.localeCompare(a.addedAt))
    .map((file) => {
      const found = file.lessonId ? LESSONS.find((lesson) => lesson.id === file.lessonId) : undefined;
      const lesson = found
        ? { id: found.id, title: found.title, start: found.start, tutorName: getTutorById(found.tutorId)?.fullName ?? "your tutor" }
        : undefined;
      // TODO(spec): until there's file storage, only the mock files with a sample can be opened.
      const sample = DOCUMENT_SAMPLES[file.id];
      return {
        ...file,
        documentName: lesson ? `${lesson.title} · ${file.title}` : file.title,
        lesson,
        ...(sample ? { url: sample.url, pageCount: file.kind === "img" ? 1 : sample.pageCount } : {}),
      };
    });
}

/** v1 only flips the flag; the service worker and Cache API do the real saving later. */
export async function setSavedOffline(studentId: string, fileId: string, saved: boolean): Promise<StudentFile> {
  const file = STUDENT_FILES.find((entry) => entry.id === fileId && entry.studentId === studentId);
  if (!file) throw new Error("We couldn’t find that file.");
  file.savedOffline = saved;
  return file;
}

export async function addResource(tutorId: string, input: ResourceInput, now: string): Promise<Resource> {
  const title = input.title.trim();
  if (!title) throw new Error("Give the resource a title.");
  if (!input.fileName) throw new Error("Choose a file to upload.");
  if (input.visibility === "for_sale" && input.price !== undefined && input.price <= 0) {
    throw new Error("Enter a price above P0.");
  }

  const resource: Resource = {
    id: `res-${Date.now().toString(36)}`,
    tutorId,
    title,
    kind: input.kind,
    curriculumId: input.curriculumId,
    subjectId: input.subjectId,
    visibility: input.visibility,
    price: input.visibility === "for_sale" ? input.price : undefined,
    usedInLessons: 0,
    updatedAt: now,
  };
  RESOURCES.unshift(resource);
  return resource;
}

/**
 * The library documents in the whiteboard's Documents tab: the tutor's own Resources, or for a
 * student the files their tutors shared with them. Newest first. (Lesson uploads are added on the
 * device.) Only documents with a file to open are listed.
 */
export async function getRoomDocuments(role: "tutor" | "student", viewerId: string): Promise<DocumentEntry[]> {
  const entry = (
    id: string,
    name: string,
    kind: "pdf" | "img",
    addedAt: string | undefined,
    note: string | undefined,
  ): DocumentEntry[] => {
    // TODO(spec): until there's file storage, only the mock documents with a sample file can be opened.
    const sample = DOCUMENT_SAMPLES[id];
    if (!sample) return [];
    return [
      {
        id,
        name,
        kind: kind === "img" ? "photo" : "pdf",
        addedAt: new Date(addedAt ?? 0).toISOString(),
        pageCount: kind === "img" ? 1 : sample.pageCount,
        source: "library",
        url: sample.url,
        note,
      },
    ];
  };
  const documents =
    role === "tutor"
      ? RESOURCES.filter((resource) => resource.tutorId === viewerId).flatMap((resource) =>
          entry(resource.id, resource.title, resource.kind, resource.updatedAt, "My resources"),
        )
      : STUDENT_FILES.filter((item) => item.source === "shared" && item.studentId === viewerId).flatMap((item) =>
          entry(item.id, item.title.replace(/\.pdf$/i, "").replaceAll("_", " "), item.kind, item.addedAt, item.meta),
        );
  return sortDocuments(documents);
}

/** A PDF or photo document a tutor can split into quiz questions (Stage 7a). */
export type QuizSourceDocument = DocumentEntry & {
  curriculumId: string;
  subjectId: string;
  markSchemeUrl?: string;
  markSchemeName?: string;
};

/**
 * Documents the tutor can pick in the Quiz Builder: syllabus past papers with sample files
 * plus the tutor's own PDF/photo Resources. Uploads kept in IndexedDB are merged on the client.
 */
export async function getQuizSourceDocuments(tutorId: string): Promise<QuizSourceDocument[]> {
  const pastPapers: QuizSourceDocument[] = SYLLABUS_DOCUMENTS.flatMap((doc) => {
    const sample = DOCUMENT_SAMPLES[doc.id];
    if (!sample) return [];
    return [
      {
        id: doc.id,
        name: doc.title,
        kind: "pdf" as const,
        addedAt: new Date("2026-10-21T09:00:00+02:00").toISOString(),
        pageCount: sample.pageCount,
        source: "library" as const,
        url: sample.url,
        note: doc.source,
        curriculumId: doc.curriculumId,
        subjectId: doc.subjectId ?? "mathematics",
        markSchemeUrl: sample.markSchemeUrl,
        markSchemeName: sample.markSchemeName,
      },
    ];
  });

  const mine: QuizSourceDocument[] = RESOURCES.filter((resource) => resource.tutorId === tutorId).flatMap((resource) => {
    const sample = DOCUMENT_SAMPLES[resource.id];
    if (!sample) return [];
    return [
      {
        id: resource.id,
        name: resource.title,
        kind: resource.kind === "img" ? "photo" : "pdf",
        addedAt: new Date(resource.updatedAt).toISOString(),
        pageCount: resource.kind === "img" ? 1 : sample.pageCount,
        source: "library" as const,
        url: sample.url,
        note: "My resources",
        curriculumId: resource.curriculumId,
        subjectId: resource.subjectId ?? "mathematics",
      },
    ];
  });

  return sortDocuments([...pastPapers, ...mine]);
}
