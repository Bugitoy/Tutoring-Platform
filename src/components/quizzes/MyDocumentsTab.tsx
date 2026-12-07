"use client";

import { useMemo, useState } from "react";
import {
  BookOpen,
  FileCheck2,
  FileText,
  FolderOpen,
  ImageIcon,
  Loader2,
  Play,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import type { SavedUpload, UploadOrigin } from "@/components/room/documentStore";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { documentDateLabel, documentPagesLabel, searchDocuments } from "@/lib/boardDocuments";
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

type OriginFilter = "all" | UploadOrigin;

/** 10 rows × 3 columns on desktop. */
const DOCS_PER_PAGE = 30;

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
}) {
  const [query, setQuery] = useState("");
  const [originFilter, setOriginFilter] = useState<OriginFilter>("all");
  const [page, setPage] = useState(1);
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);

  const counts = useMemo(
    () => ({
      all: documents.length,
      past_paper: documents.filter((d) => d.origin === "past_paper").length,
      upload: documents.filter((d) => d.origin === "upload").length,
      syllabus: documents.filter((d) => d.origin === "syllabus").length,
    }),
    [documents],
  );

  const filtered = useMemo(() => {
    const byOrigin = originFilter === "all" ? [...documents] : documents.filter((d) => d.origin === originFilter);
    return searchDocuments(byOrigin, query);
  }, [documents, originFilter, query]);

  const savedPastPapers = useMemo(
    () => filtered.filter((doc) => doc.origin === "past_paper"),
    [filtered],
  );

  const otherDocuments = useMemo(
    () => filtered.filter((doc) => doc.origin !== "past_paper"),
    [filtered],
  );

  const pagedOther = useMemo(() => paginateItems(otherDocuments, page, DOCS_PER_PAGE), [otherDocuments, page]);
  const pagedFiltered = useMemo(() => paginateItems(filtered, page, DOCS_PER_PAGE), [filtered, page]);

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
              Your personal uploads, saved syllabi, and past papers added from Thanodi’s library. Open any past paper
              in Practice or Exam mode to write directly on the lines.
            </p>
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
            placeholder="Search your past papers, uploaded files, or syllabi…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            className="h-10 rounded-[10px] pl-9 text-sm"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter documents by source">
          {(
            [
              ["all", "All", counts.all],
              ["past_paper", "Past papers", counts.past_paper],
              ["upload", "Uploads", counts.upload],
              ["syllabus", "Syllabi", counts.syllabus],
            ] as const
          ).map(([value, label, count]) => (
            <button
              key={value}
              type="button"
              onClick={() => {
                setOriginFilter(value);
                setPage(1);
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

      {originFilter === "all" ? (
        <div className="flex flex-col gap-4">
          {/* Dedicated Past papers section (added from Thanodi's Past papers library) */}
          <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FolderOpen className="size-4 text-primary" aria-hidden="true" />
                <div>
                  <h3 className="text-sm font-bold text-foreground">
                    Past papers{" "}
                    <span className="font-normal text-muted-foreground">({savedPastPapers.length})</span>
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Papers added from Thanodi’s Past papers library — enter Practice or Exam mode to answer directly on
                    the paper.
                  </p>
                </div>
              </div>
              {onBrowsePastPapers ? (
                <Button type="button" variant="outline" size="xs" onClick={onBrowsePastPapers}>
                  Browse Past papers
                </Button>
              ) : null}
            </div>

            {savedPastPapers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-surface-subtle/50 px-4 py-5 text-center">
                <p className="text-sm font-semibold text-foreground">
                  {query.trim() ? "No matching past papers" : "No past papers added yet"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {query.trim()
                    ? "Try a different search term to find your saved past papers."
                    : "Open the Past papers tab and click Add to documents on any paper to practice it here."}
                </p>
              </div>
            ) : (
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Saved past papers">
                {savedPastPapers.map((doc) => renderDocumentCard(doc, { emphasizePractice: true }))}
              </ul>
            )}
          </section>

          {/* Uploaded documents & syllabi section */}
          <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Uploads &amp; syllabi{" "}
                <span className="font-normal text-muted-foreground">({otherDocuments.length})</span>
              </h3>
              <p className="text-xs text-muted-foreground">
                PDFs and photos you uploaded yourself, plus official syllabi saved from the Syllabi tab.
              </p>
            </div>

            {otherDocuments.length === 0 ? (
              <EmptyState
                title={query.trim() ? "No matching uploads or syllabi" : "No uploaded documents yet"}
                description={
                  query.trim()
                    ? "Try a different search term or clear your search."
                    : "Click Upload document above to keep a PDF or photo here, or save an official syllabus."
                }
              />
            ) : (
              <>
                <ul
                  className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
                  aria-label="Uploaded documents and syllabi"
                >
                  {pagedOther.items.map((doc) => renderDocumentCard(doc))}
                </ul>
                <PaginationBar
                  page={pagedOther.page}
                  totalPages={pagedOther.totalPages}
                  totalItems={pagedOther.totalItems}
                  startIndex={pagedOther.startIndex}
                  endIndex={pagedOther.endIndex}
                  itemLabel="documents"
                  onPageChange={setPage}
                />
              </>
            )}
          </section>
        </div>
      ) : filtered.length === 0 ? (
        <section className="rounded-xl border border-border bg-card p-6">
          <EmptyState
            title={
              originFilter === "past_paper" && counts.past_paper === 0
                ? "No past papers added yet"
                : "No matching documents"
            }
            description={
              originFilter === "past_paper" && counts.past_paper === 0
                ? "Browse Thanodi’s Past papers library and click Add to documents to practice them in Practice or Exam mode here."
                : "Try a different search term or clear your source filter."
            }
          />
        </section>
      ) : (
        <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="My documents">
            {pagedFiltered.items.map((doc) =>
              renderDocumentCard(doc, { emphasizePractice: doc.origin === "past_paper" }),
            )}
          </ul>

          <PaginationBar
            page={pagedFiltered.page}
            totalPages={pagedFiltered.totalPages}
            totalItems={pagedFiltered.totalItems}
            startIndex={pagedFiltered.startIndex}
            endIndex={pagedFiltered.endIndex}
            itemLabel="documents"
            onPageChange={setPage}
          />
        </section>
      )}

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

      <UploadDocumentDialog
        open={uploadDialogOpen}
        onOpenChange={setUploadDialogOpen}
        onSubmit={onUpload}
      />
    </div>
  );
}
