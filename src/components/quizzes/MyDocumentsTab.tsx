"use client";

import { useMemo, useOptimistic, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import {
  BookOpen,
  Check,
  Download,
  FileCheck2,
  FileText,
  FolderOpen,
  GraduationCap,
  ImageIcon,
  ListChecks,
  Loader2,
  Play,
  ScrollText,
  Search,
  Send,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "cn";
import type { SavedUpload, UploadOrigin } from "@/components/room/documentStore";
import { StatusPill } from "@/components/shared/StatusPill";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toggleSavedOffline } from "@/lib/actions/resources";
import { documentDateLabel, documentPagesLabel, searchDocuments } from "@/lib/boardDocuments";
import { formatDateShort } from "@/lib/format";
import type { StudentFileRow } from "@/lib/data/resources";
import { courseLabel } from "@/lib/lessonStatus";
import { paginateItems } from "@/lib/syllabi";
import { PaginationBar } from "./PaginationBar";
import type { PastPaperEntry } from "./PastPapersTab";
import { ThanodiPaperPdfReader } from "./ThanodiPdfReader";
import { UploadDocumentDialog } from "./UploadDocumentDialog";

export type MyDocumentEntry = SavedUpload & {
  curriculumId: string;
  subjectId: string;
  markSchemeUrl?: string;
  markSchemeName?: string;
};

/** Which section a student file is listed in: under its lesson, or "From my tutors" (shared in Messages). */
type FileSection = "lesson" | "tutor";

function sectionOf(file: StudentFileRow): FileSection {
  return file.lessonId ? "lesson" : "tutor";
}

type OriginFilter = "all" | UploadOrigin | FileSection;

const NO_FILES: readonly StudentFileRow[] = [];

const FILE_SECTION: Record<FileSection, { title: string; description: string; empty: string }> = {
  lesson: {
    title: "From my lessons",
    description: "Each lesson’s notes and whiteboard, and any files your tutor shared during it.",
    empty: "Notes from your lessons, and files shared during them, collect here after each lesson.",
  },
  tutor: {
    title: "From my tutors",
    description: "Files your tutors shared with you in Messages.",
    empty: "Files your tutors share in Messages appear here.",
  },
};

/** Each section pages on its own: a short overview when every section shows, more when one is chosen. */
const PAGE_SIZE = {
  overview: { files: 6, lessons: 3 },
  focused: { files: 12, lessons: 6 },
} as const;

/** The sections of My documents, top to bottom. */
type SectionId = "upload" | FileSection | "past_paper" | "syllabus";

const FIRST_PAGES: Record<SectionId, number> = { upload: 1, lesson: 1, tutor: 1, past_paper: 1, syllabus: 1 };

function plural(count: number, word: string) {
  return `${count} ${count === 1 ? word : `${word}s`}`;
}

function formatMb(mb: number) {
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
}


const ORIGIN_LABEL: Record<UploadOrigin, string> = {
  upload: "Uploaded",
  past_paper: "From past papers",
  syllabus: "From syllabi",
};

const ORIGIN_PILL_CLASS: Record<UploadOrigin, string> = {
  upload: "bg-surface-subtle text-text-secondary ring-1 ring-border",
  past_paper: "bg-accent text-primary",
  syllabus: "bg-status-info-bg text-status-info-fg",
};

export function MyDocumentsTab({
  tutorId,
  documents,
  readingDocId,
  onReadingDocIdChange,
  onUpload,
  onRemove,
  onPracticeDocument,
  practicingDocId = null,
  onBrowsePastPapers,
  onBrowseSyllabi,
  studentFiles,
  onPracticeFile,
  onMakeQuiz,
}: {
  tutorId: string;
  documents: readonly MyDocumentEntry[];
  readingDocId: string | null;
  onReadingDocIdChange: (next: string | null) => void;
  onUpload: (file: File, markSchemeFile?: File) => Promise<void>;
  onRemove: (doc: MyDocumentEntry) => Promise<void>;
  /** Launches Practice / Exam mode directly on a saved past paper or uploaded exam PDF. */
  onPracticeDocument?: (doc: MyDocumentEntry) => Promise<void>;
  practicingDocId?: string | null;
  /** Shortcut to jump to Thanodi's Past papers library when the Past papers section is empty. */
  onBrowsePastPapers?: () => void;
  /** Shortcut to the Syllabi tab when no syllabus is saved yet. */
  onBrowseSyllabi?: () => void;
  /** Students only: their lesson notes and the files their tutors shared, which can be saved offline. */
  studentFiles?: readonly StudentFileRow[];
  /** Opens one of the student's files in Practice / Exam mode, straight from its link. */
  onPracticeFile?: (file: StudentFileRow) => Promise<void>;
  /** Goes to Make a quiz with this document chosen: an upload, a past paper or a student file. */
  onMakeQuiz?: (documentId: string) => void;
}) {
  const isStudent = studentFiles !== undefined;
  const [query, setQuery] = useState("");
  const [originFilter, setOriginFilter] = useState<OriginFilter>("all");
  const [pages, setPages] = useState<Record<SectionId, number>>(FIRST_PAGES);
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [readingFileId, setReadingFileId] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [files, setFileSaved] = useOptimistic(studentFiles ?? NO_FILES, (current, change: { id: string; saved: boolean }) =>
    current.map((file) => (file.id === change.id ? { ...file, savedOffline: change.saved } : file)),
  );

  const counts = useMemo(
    () => ({
      all: documents.length + files.length,
      lesson: files.filter((f) => sectionOf(f) === "lesson").length,
      tutor: files.filter((f) => sectionOf(f) === "tutor").length,
      past_paper: documents.filter((d) => d.origin === "past_paper").length,
      upload: documents.filter((d) => d.origin === "upload").length,
      syllabus: documents.filter((d) => d.origin === "syllabus").length,
    }),
    [documents, files],
  );

  // The same order as the sections below: your own uploads first, official syllabi last.
  const filterChips: [OriginFilter, string, number][] = [
    ["all", "All", counts.all],
    ["upload", "Uploads", counts.upload],
    ...(isStudent
      ? ([
          ["lesson", "From my lessons", counts.lesson],
          ["tutor", "From my tutors", counts.tutor],
        ] satisfies [OriginFilter, string, number][])
      : []),
    ["past_paper", "Past papers", counts.past_paper],
    ["syllabus", "Syllabi", counts.syllabus],
  ];

  const pageSize = originFilter === "all" ? PAGE_SIZE.overview : PAGE_SIZE.focused;

  /** One section's items, a page at a time, with its own page bar. */
  function renderPaged<T>(
    section: SectionId,
    items: readonly T[],
    size: number,
    itemLabel: string,
    renderItems: (pageItems: T[]) => ReactNode,
  ) {
    const paged = paginateItems(items, pages[section], size);
    return (
      <>
        {renderItems(paged.items)}
        <PaginationBar
          page={paged.page}
          totalPages={paged.totalPages}
          totalItems={paged.totalItems}
          startIndex={paged.startIndex}
          endIndex={paged.endIndex}
          itemLabel={itemLabel}
          onPageChange={(next) => setPages((current) => ({ ...current, [section]: next }))}
        />
      </>
    );
  }

  function renderEmptyBox(title: string, description: string) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-surface-subtle/50 px-4 py-5 text-center">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      </div>
    );
  }

  const matchingFiles = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? files.filter((file) => `${file.documentName} ${file.meta}`.toLowerCase().includes(needle)) : files;
  }, [files, query]);
  const savedFiles = files.filter((file) => file.savedOffline);
  const savedMb = savedFiles.reduce((sum, file) => sum + file.sizeMb, 0);
  const readingFile = readingFileId ? files.find((file) => file.id === readingFileId) : undefined;

  function toggleOffline(file: StudentFileRow) {
    const next = !file.savedOffline;
    startTransition(async () => {
      setFileSaved({ id: file.id, saved: next });
      const result = await toggleSavedOffline(file.id, next);
      if (!result.ok) toast.error(result.error);
      else toast.success(next ? `“${file.documentName}” saved for offline` : `“${file.documentName}” removed from this device`);
    });
  }

  function renderFileSection(section: FileSection) {
    const copy = FILE_SECTION[section];
    const shown = matchingFiles.filter((file) => sectionOf(file) === section);
    const total = files.filter((file) => sectionOf(file) === section).length;
    return (
      <section key={section} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
        <div className="flex items-center gap-2">
          {section === "lesson" ? (
            <GraduationCap className="size-4 shrink-0 text-primary" aria-hidden="true" />
          ) : (
            <Send className="size-4 shrink-0 text-primary" aria-hidden="true" />
          )}
          <div>
            <h3 className="text-sm font-bold text-foreground">
              {copy.title} <span className="font-normal text-muted-foreground">({shown.length})</span>
            </h3>
            <p className="text-xs text-muted-foreground">{copy.description}</p>
          </div>
        </div>
        {shown.length === 0 ? (
          renderEmptyBox(
            total > 0 ? "Nothing matches" : "Nothing here yet",
            total > 0 ? "Try a different search term." : copy.empty,
          )
        ) : section === "lesson" ? (
          renderLessonGroups(shown)
        ) : (
          renderPaged(section, shown, pageSize.files, "files", (pageFiles) => (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label={copy.title}>
              {pageFiles.map((file) => renderFileCard(file))}
            </ul>
          ))
        )}
      </section>
    );
  }

  /** "From my lessons": a block per lesson, newest first, with all of that lesson's files in it. */
  function renderLessonGroups(shown: StudentFileRow[]) {
    const groups: { lesson: NonNullable<StudentFileRow["lesson"]>; files: StudentFileRow[] }[] = [];
    for (const file of shown) {
      if (!file.lesson) continue;
      const group = groups.find((item) => item.lesson.id === file.lesson?.id);
      if (group) group.files.push(file);
      else groups.push({ lesson: file.lesson, files: [file] });
    }
    groups.sort((a, b) => b.lesson.start.localeCompare(a.lesson.start));
    return renderPaged("lesson", groups, pageSize.lessons, "lessons", (visible) => (
      <div className="flex flex-col gap-4">
        {visible.map(({ lesson, files: lessonFiles }) => (
          <div key={lesson.id} className="flex flex-col gap-2.5 border-t border-divider-soft pt-4 first:border-t-0 first:pt-0">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <div className="min-w-0">
                <h4 className="text-sm font-semibold text-foreground">{lesson.title}</h4>
                <p className="text-xs text-muted-foreground">
                  {formatDateShort(lesson.start)} · {lesson.tutorName} · {plural(lessonFiles.length, "file")}
                </p>
              </div>
              <Link
                href={`/student/lessons/${lesson.id}?from=${encodeURIComponent("/student/resources")}`}
                className={buttonVariants({ variant: "ghost", size: "xs" })}
              >
                <GraduationCap className="size-3.5" aria-hidden="true" />
                Open lesson
              </Link>
            </div>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label={`Files from ${lesson.title}`}>
              {lessonFiles.map((file) => renderFileCard(file))}
            </ul>
          </div>
        ))}
      </div>
    ));
  }

  function renderFileCard(file: StudentFileRow) {
    const preview = (
      <>
        <span
          aria-hidden="true"
          className="flex h-14 w-11 shrink-0 items-center justify-center rounded-md border border-border bg-white text-muted-foreground"
        >
          {file.kind === "img" ? <ImageIcon className="size-4" /> : <FileText className="size-4 text-primary" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-snug font-semibold break-words text-foreground">
            {file.title}
            <span className="sr-only">, {file.kind === "pdf" ? "PDF" : "image"}</span>
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">{file.meta}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {formatMb(file.sizeMb)} · {documentDateLabel(file.addedAt)}
          </p>
        </div>
      </>
    );
    return (
      <li
        key={file.id}
        className={cn(
          "flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface-subtle/40 p-3.5 transition-colors",
          file.url && "hover:border-primary/45 hover:bg-accent/25",
        )}
      >
        {/* Like the other documents, the card opens the file in the reader. */}
        {file.url ? (
          <button
            type="button"
            onClick={() => setReadingFileId(file.id)}
            className="flex min-w-0 items-start gap-3 rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {preview}
          </button>
        ) : (
          <div className="flex min-w-0 items-start gap-3">{preview}</div>
        )}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-divider-soft pt-2.5">
          {onPracticeFile && file.url ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={Boolean(practicingDocId)}
              onClick={() => void onPracticeFile(file)}
            >
              {practicingDocId === file.id ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="size-3.5" aria-hidden="true" />
              )}
              {practicingDocId === file.id ? "Opening…" : "Practice / Exam"}
            </Button>
          ) : null}
          {onMakeQuiz && file.url ? (
            <Button type="button" variant="ghost" size="xs" onClick={() => onMakeQuiz(file.id)}>
              <ListChecks className="size-3.5" aria-hidden="true" />
              Make a quiz
            </Button>
          ) : null}
          {file.savedOffline ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              aria-pressed="true"
              aria-label={`${file.documentName} is saved offline. Remove it from this device`}
              onClick={() => toggleOffline(file)}
              className="text-status-success-fg hover:bg-status-success-bg hover:text-status-success-fg"
            >
              <Check className="size-3.5" aria-hidden="true" />
              Saved offline
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              aria-pressed="false"
              aria-label={`Save ${file.documentName} for offline`}
              onClick={() => toggleOffline(file)}
            >
              <Download className="size-3.5" aria-hidden="true" />
              Save offline
            </Button>
          )}
        </div>
      </li>
    );
  }

  const searched = useMemo(() => searchDocuments([...documents], query), [documents, query]);
  const uploadedDocuments = useMemo(() => searched.filter((doc) => doc.origin === "upload"), [searched]);
  const savedPastPapers = useMemo(() => searched.filter((doc) => doc.origin === "past_paper"), [searched]);
  const savedSyllabi = useMemo(() => searched.filter((doc) => doc.origin === "syllabus"), [searched]);

  const sectionOrder: SectionId[] = isStudent
    ? ["upload", "lesson", "tutor", "past_paper", "syllabus"]
    : ["upload", "past_paper", "syllabus"];

  /** A section of saved documents: uploads, past papers or syllabi. */
  function renderDocSection({
    section,
    title,
    description,
    icon,
    docs,
    empty,
    browse,
    emphasizePractice = false,
  }: {
    section: "upload" | "past_paper" | "syllabus";
    title: string;
    description: string;
    icon: ReactNode;
    docs: MyDocumentEntry[];
    empty: { title: string; description: string };
    browse?: { label: string; onClick: () => void };
    emphasizePractice?: boolean;
  }) {
    const searching = Boolean(query.trim());
    return (
      <section key={section} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {icon}
            <div>
              <h3 className="text-sm font-bold text-foreground">
                {title} <span className="font-normal text-muted-foreground">({docs.length})</span>
              </h3>
              <p className="text-xs text-muted-foreground">{description}</p>
            </div>
          </div>
          {browse ? (
            <Button type="button" variant="outline" size="xs" onClick={browse.onClick}>
              {browse.label}
            </Button>
          ) : null}
        </div>
        {docs.length === 0
          ? renderEmptyBox(
              searching ? `No matching ${title.toLowerCase()}` : empty.title,
              searching ? "Try a different search term or clear your search." : empty.description,
            )
          : renderPaged(section, docs, pageSize.files, title.toLowerCase(), (pageDocs) => (
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label={title}>
                {pageDocs.map((doc) => renderDocumentCard(doc, { emphasizePractice }))}
              </ul>
            ))}
      </section>
    );
  }

  function renderSection(section: SectionId) {
    switch (section) {
      case "lesson":
      case "tutor":
        return renderFileSection(section);
      case "upload":
        return renderDocSection({
          section,
          title: "My uploads",
          description: "PDFs and photos you uploaded yourself.",
          icon: <Upload className="size-4 shrink-0 text-primary" aria-hidden="true" />,
          docs: uploadedDocuments,
          empty: { title: "No uploads yet", description: "Click Upload document above to keep a PDF or photo here." },
        });
      case "past_paper":
        return renderDocSection({
          section,
          title: "Past papers",
          description:
            "Papers added from Thanodi’s Past papers library — enter Practice or Exam mode to answer directly on the paper. They’re kept on this device, so they open without using data.",
          icon: <FolderOpen className="size-4 shrink-0 text-primary" aria-hidden="true" />,
          docs: savedPastPapers,
          empty: {
            title: "No past papers added yet",
            description: "Open the Past papers tab and click Add to documents on any paper to practice it here.",
          },
          browse: onBrowsePastPapers ? { label: "Browse Past papers", onClick: onBrowsePastPapers } : undefined,
          emphasizePractice: true,
        });
      case "syllabus":
        return renderDocSection({
          section,
          title: "Syllabi",
          description: "Official syllabi you saved from the Syllabi tab.",
          icon: <ScrollText className="size-4 shrink-0 text-primary" aria-hidden="true" />,
          docs: savedSyllabi,
          empty: { title: "No syllabi saved yet", description: "Open the Syllabi tab and save a syllabus to keep it here." },
          browse: onBrowseSyllabi ? { label: "Browse Syllabi", onClick: onBrowseSyllabi } : undefined,
        });
    }
  }

  const readingDoc = readingDocId ? (documents.find((d) => d.id === readingDocId) ?? null) : null;
  const readingPaperEntry: PastPaperEntry | null = readingDoc
    ? {
        id: readingDoc.id,
        name: readingDoc.name,
        kind: readingDoc.kind,
        addedAt: readingDoc.addedAt,
        pageCount: readingDoc.pageCount,
        source: "upload",
        note: readingDoc.note,
        thumbnail: readingDoc.thumbnail,
        curriculumId: readingDoc.curriculumId,
        subjectId: readingDoc.subjectId,
        markSchemeUrl: readingDoc.markSchemeUrl,
        markSchemeName: readingDoc.markSchemeName,
        hasStoredMarkScheme: Boolean(readingDoc.hasMarkScheme),
      }
    : null;

  function renderDocumentCard(doc: MyDocumentEntry, options?: { emphasizePractice?: boolean }) {
    const isPracticing = practicingDocId === doc.id;
    const canPractice = Boolean(onPracticeDocument) && doc.origin !== "syllabus";
    const course =
      doc.curriculumId && doc.subjectId ? courseLabel(doc.curriculumId, doc.subjectId) : null;

    return (
      <li
        key={doc.id}
        className="group flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface-subtle/40 p-3.5 transition-colors hover:border-primary/45 hover:bg-accent/25"
      >
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => onReadingDocIdChange(doc.id)}
            className="flex min-w-0 flex-1 items-start gap-3 text-left"
          >
            <span
              aria-hidden="true"
              className="flex h-14 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-white text-muted-foreground"
            >
              {doc.thumbnail ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={doc.thumbnail}
                  alt=""
                  className="h-full w-full object-cover object-top"
                  draggable={false}
                />
              ) : doc.kind === "photo" ? (
                <ImageIcon className="size-4" />
              ) : (
                <FileText className="size-4 text-primary" />
              )}
            </span>

            <div className="min-w-0 flex-1">
              <p className="break-words text-sm leading-snug font-semibold text-foreground">{doc.name}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {documentPagesLabel(doc)} · {documentDateLabel(doc.addedAt)}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {course ? (
                  <span className="inline-flex items-center rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-primary">
                    {course}
                  </span>
                ) : (
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${ORIGIN_PILL_CLASS[doc.origin]}`}
                  >
                    {ORIGIN_LABEL[doc.origin]}
                  </span>
                )}
                {doc.markSchemeUrl || doc.hasMarkScheme ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-status-success-bg px-2 py-0.5 text-[10px] font-semibold text-status-success-fg">
                    <FileCheck2 className="size-3" aria-hidden="true" />
                    Mark scheme
                  </span>
                ) : null}
              </div>
            </div>
          </button>

          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={`Remove ${doc.name} from My documents`}
            title="Remove from My documents"
            className="shrink-0 text-muted-foreground hover:text-destructive"
            onClick={() => void onRemove(doc)}
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-divider-soft pt-2.5">
          {canPractice ? (
            <Button
              type="button"
              variant={options?.emphasizePractice ? "default" : "outline"}
              size="xs"
              disabled={Boolean(practicingDocId)}
              onClick={() => void onPracticeDocument?.(doc)}
            >
              {isPracticing ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="size-3.5" aria-hidden="true" />
              )}
              {isPracticing ? "Opening paper…" : "Practice / Exam"}
            </Button>
          ) : null}
          {onMakeQuiz && doc.origin !== "syllabus" ? (
            <Button type="button" variant="ghost" size="xs" onClick={() => onMakeQuiz(doc.id)}>
              <ListChecks className="size-3.5" aria-hidden="true" />
              Make a quiz
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => onReadingDocIdChange(doc.id)}
          >
            <BookOpen className="size-3.5" aria-hidden="true" />
            Read PDF
          </Button>
        </div>
      </li>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-foreground">My documents</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {isStudent
                ? "Notes from your lessons, files your tutors shared, past papers you added and your own uploads. Open any past paper in Practice or Exam mode to write directly on the lines."
                : "Your personal uploads, saved syllabi, and past papers added from Thanodi’s library. Open any past paper in Practice or Exam mode to write directly on the lines."}
            </p>
            {isStudent ? (
              <StatusPill tone="success" className="mt-2">
                {savedFiles.length} {savedFiles.length === 1 ? "file" : "files"} saved for offline · {formatMb(Math.round(savedMb * 10) / 10)} · open
                them without using data
              </StatusPill>
            ) : null}
          </div>
          <div className="shrink-0">
            <Button type="button" size="sm" onClick={() => setUploadDialogOpen(true)}>
              <Upload className="size-4" aria-hidden="true" />
              Upload document
            </Button>
          </div>
        </div>

        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Search my documents"
            placeholder={
              isStudent ? "Search your notes, tutor files, past papers or uploads…" : "Search your past papers, uploaded files, or syllabi…"
            }
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPages(FIRST_PAGES);
            }}
            className="h-10 rounded-[10px] pl-9 text-sm"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter documents by source">
          {filterChips.map(([value, label, count]) => (
            <button
              key={value}
              type="button"
              onClick={() => {
                setOriginFilter(value);
                setPages(FIRST_PAGES);
              }}
              aria-pressed={originFilter === value}
              className={
                originFilter === value
                  ? "rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground"
                  : "rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-medium text-text-secondary hover:border-primary/40 hover:text-foreground"
              }
            >
              {label} ({count})
            </button>
          ))}
        </div>
      </section>

      <div className="flex flex-col gap-4">
        {sectionOrder
          .filter((section) => originFilter === "all" || originFilter === section)
          .map((section) => renderSection(section))}
      </div>

      {readingPaperEntry && readingDoc ? (
        <ThanodiPaperPdfReader
          key={`my-doc-${readingDoc.id}`}
          paper={readingPaperEntry}
          tutorId={tutorId}
          curriculumName={ORIGIN_LABEL[readingDoc.origin]}
          subjectName={documentPagesLabel(readingDoc)}
          onClose={() => onReadingDocIdChange(null)}
        />
      ) : null}

      {readingFile?.url ? (
        <ThanodiPaperPdfReader
          key={`student-file-${readingFile.id}`}
          paper={{
            id: readingFile.id,
            name: readingFile.documentName,
            kind: readingFile.kind === "img" ? "photo" : "pdf",
            addedAt: readingFile.addedAt,
            pageCount: readingFile.pageCount ?? 1,
            source: "library",
            url: readingFile.url,
            note: readingFile.meta,
            curriculumId: readingFile.curriculumId,
            subjectId: readingFile.subjectId,
          }}
          tutorId={tutorId}
          subjectName={readingFile.meta}
          kindLabel={readingFile.kind === "img" ? "Photo" : "PDF"}
          onClose={() => setReadingFileId(null)}
        />
      ) : null}

      <UploadDocumentDialog
        open={uploadDialogOpen}
        onOpenChange={setUploadDialogOpen}
        onSubmit={onUpload}
      />
    </div>
  );
}
