"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FileCheck2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Loader2,
  Search,
} from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CURRICULA, type Curriculum, type Subject } from "@/lib/curricula";
import { documentDateLabel, documentPagesLabel } from "@/lib/boardDocuments";
import type { OfficialSyllabus } from "@/lib/syllabi";
import { ThanodiPaperPdfReader } from "./ThanodiPdfReader";

export type PastPaperEntry = {
  id: string;
  name: string;
  kind: "pdf" | "photo";
  addedAt: string;
  pageCount: number;
  source: "upload" | "library";
  url?: string;
  note?: string;
  thumbnail?: string | null;
  curriculumId: string;
  subjectId: string;
  markSchemeUrl?: string;
  markSchemeName?: string;
  hasStoredMarkScheme?: boolean;
};

/** Display order prioritizing exam-heavy secondary curricula first, then primary. */
const CURRICULUM_ORDER = [
  "bgcse",
  "igcse",
  "a-level",
  "bsse",
  "jce",
  "ib-dp",
  "ib-myp",
  "psle",
  "cambridge-primary",
  "ib-pyp",
] as const;

const ALL = "all";

/**
 * Read-only Past papers library provided by Thanodi.
 * Users can browse by curriculum & subject, read papers in the Thanodi PDF reader,
 * download PDFs, and copy papers into their own My documents tab (but cannot edit or upload here).
 */
export function PastPapersTab({
  tutorId,
  libraryPapers,
  syllabi,
  savedDocumentNames,
  openFolder,
  onOpenFolderChange,
  readingPaperId,
  onReadingPaperIdChange,
  onAddToDocuments,
  defaultCurriculumId,
}: {
  tutorId: string;
  /** Official Thanodi-provided library documents (filtered to past papers). */
  libraryPapers: readonly PastPaperEntry[];
  syllabi: readonly OfficialSyllabus[];
  /** Lowercased names of documents currently saved in the user's My documents tab. */
  savedDocumentNames: ReadonlySet<string>;
  openFolder: { curriculumId: string; subjectId: string } | null;
  onOpenFolderChange: (next: { curriculumId: string; subjectId: string } | null) => void;
  readingPaperId: string | null;
  onReadingPaperIdChange: (next: string | null) => void;
  onAddToDocuments: (
    doc: PastPaperEntry,
    curriculumId: string,
    subjectId: string,
    options?: { silent?: boolean },
  ) => Promise<void>;
  /** Students: open on their own curriculum (from the learning profile), already expanded. */
  defaultCurriculumId?: string;
}) {
  const [query, setQuery] = useState("");
  const [curriculumFilter, setCurriculumFilter] = useState(defaultCurriculumId ?? ALL);
  const [expandedCurricula, setExpandedCurricula] = useState<Set<string>>(
    () => new Set(defaultCurriculumId ? [defaultCurriculumId] : []),
  );
  const [addingPaperId, setAddingPaperId] = useState<string | null>(null);

  async function handleAdd(
    paper: PastPaperEntry,
    curriculumId: string,
    subjectId: string,
    options?: { silent?: boolean },
  ) {
    setAddingPaperId(paper.id);
    try {
      await onAddToDocuments(paper, curriculumId, subjectId, options);
    } finally {
      setAddingPaperId((prev) => (prev === paper.id ? null : prev));
    }
  }

  function handleDownload(paper: PastPaperEntry) {
    if (!paper.url) return;
    const link = document.createElement("a");
    link.href = paper.url;
    link.download = `${paper.name.replace(/[^a-zA-Z0-9._ -]+/g, "-").trim() || paper.id}.${paper.kind === "photo" ? "png" : "pdf"}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  const orderedCurricula = useMemo(() => {
    const rank = new Map<string, number>(CURRICULUM_ORDER.map((id, idx) => [id, idx]));
    return [...CURRICULA].sort((a, b) => (rank.get(a.id) ?? 99) - (rank.get(b.id) ?? 99));
  }, []);

  /** Map `(curriculumId:subjectId)` -> syllabus code from `subject.code` or `syllabi`. */
  const syllabusCodeByCourse = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of syllabi) {
      const key = `${s.curriculumId}:${s.subjectId}`;
      if (!map.has(key) && s.code) map.set(key, s.code);
    }
    for (const c of CURRICULA) {
      for (const sub of c.subjects) {
        const key = `${c.id}:${sub.id}`;
        if (!map.has(key) && sub.code) map.set(key, sub.code);
      }
    }
    return map;
  }, [syllabi]);

  /** Index strictly Thanodi-provided library past papers into `(curriculumId:subjectId)` folders. */
  const papersByCourse = useMemo(() => {
    const map = new Map<string, PastPaperEntry[]>();
    for (const doc of libraryPapers) {
      if (doc.source !== "library") continue;
      const isLibraryPastPaper = Boolean(
        doc.markSchemeUrl || /\b(paper\s*\d|\d{4}\/\d{1,2}|past\s*paper|exam)\b/i.test(doc.name),
      );
      if (!isLibraryPastPaper) continue;
      if (!doc.curriculumId || !doc.subjectId) continue;

      const key = `${doc.curriculumId}:${doc.subjectId}`;
      const list = map.get(key) ?? [];
      list.push(doc);
      map.set(key, list);
    }
    return map;
  }, [libraryPapers]);

  const filteredCurricula = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return orderedCurricula
      .filter((c) => curriculumFilter === ALL || c.id === curriculumFilter)
      .map((curriculum) => {
        if (!needle) return { curriculum, subjects: curriculum.subjects };
        const curriculumMatches =
          curriculum.name.toLowerCase().includes(needle) ||
          curriculum.fullName.toLowerCase().includes(needle) ||
          curriculum.examBody.toLowerCase().includes(needle);
        const matchingSubjects = curriculumMatches
          ? curriculum.subjects
          : curriculum.subjects.filter((sub) => {
              const code = syllabusCodeByCourse.get(`${curriculum.id}:${sub.id}`) ?? "";
              return sub.name.toLowerCase().includes(needle) || code.toLowerCase().includes(needle);
            });
        return { curriculum, subjects: matchingSubjects };
      })
      .filter((entry) => entry.subjects.length > 0);
  }, [orderedCurricula, curriculumFilter, query, syllabusCodeByCourse]);

  function toggleCurriculum(id: string) {
    setExpandedCurricula((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Active folder view when a subject folder is clicked
  const activeCurriculum: Curriculum | undefined = openFolder
    ? orderedCurricula.find((c) => c.id === openFolder.curriculumId)
    : undefined;
  const activeSubject: Subject | undefined =
    activeCurriculum && openFolder
      ? activeCurriculum.subjects.find((s) => s.id === openFolder.subjectId)
      : undefined;

  if (openFolder && activeCurriculum && activeSubject) {
    const courseKey = `${activeCurriculum.id}:${activeSubject.id}`;
    const folderPapers = papersByCourse.get(courseKey) ?? [];
    const readingPaper = readingPaperId
      ? (folderPapers.find((p) => p.id === readingPaperId) ??
        libraryPapers.find((p) => p.id === readingPaperId) ??
        null)
      : null;
    const code = syllabusCodeByCourse.get(courseKey);

    return (
      <div className="flex flex-col gap-4">
        <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-divider-soft pb-4">
            <div className="flex min-w-0 items-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenFolderChange(null)}
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                All curricula
              </Button>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <span>Past papers</span>
                  <ChevronRight className="size-3.5" aria-hidden="true" />
                  <span>{activeCurriculum.name}</span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                  <FolderOpen className="size-5 shrink-0 text-primary" aria-hidden="true" />
                  <h2 className="text-base font-bold text-foreground">{activeSubject.name}</h2>
                  {code ? (
                    <span className="rounded-md bg-primary/10 px-2 py-0.5 font-mono text-xs font-bold text-primary">
                      {code}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            <span className="rounded-full bg-surface-subtle px-2.5 py-1 text-[11px] font-medium text-muted-foreground ring-1 ring-border">
              Thanodi library · Read-only
            </span>
          </div>

          {folderPapers.length === 0 ? (
            <EmptyState
              title={`No ${activeCurriculum.name} ${activeSubject.name} past papers yet`}
              description={`Official ${activeCurriculum.name} ${activeSubject.name} past papers provided by Thanodi will appear here to view, download, and add to My documents.`}
            />
          ) : (
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2" aria-label={`${activeSubject.name} past papers`}>
              {folderPapers.map((paper) => {
                const inDocuments = savedDocumentNames.has(paper.name.trim().toLowerCase());
                const isAdding = addingPaperId === paper.id;

                return (
                  <li
                    key={`${paper.source}-${paper.id}`}
                    className="group flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-subtle/50 p-3.5 transition-colors hover:border-primary/45 hover:bg-accent/40"
                  >
                    <button
                      type="button"
                      onClick={() => onReadingPaperIdChange(paper.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-accent text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                        <FileText className="size-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm leading-snug font-semibold text-foreground">{paper.name}</p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                          <span>
                            {documentPagesLabel(paper)} · {documentDateLabel(paper.addedAt)}
                          </span>
                          {paper.markSchemeUrl ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-status-success-bg px-2 py-0.5 text-[10px] font-semibold text-status-success-fg">
                              <FileCheck2 className="size-3" aria-hidden="true" />
                              Mark scheme
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {paper.url ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Download ${paper.name}`}
                          title="Download PDF"
                          onClick={() => handleDownload(paper)}
                        >
                          <Download className="size-3.5" />
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant={inDocuments ? "secondary" : "outline"}
                        size="xs"
                        disabled={inDocuments || isAdding}
                        onClick={() => void handleAdd(paper, activeCurriculum.id, activeSubject.id)}
                      >
                        {isAdding ? (
                          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : inDocuments ? (
                          <Check className="size-3.5" aria-hidden="true" />
                        ) : (
                          <FolderPlus className="size-3.5" aria-hidden="true" />
                        )}
                        {inDocuments ? "In documents" : isAdding ? "Adding…" : "Add to documents"}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {readingPaper ? (
          <ThanodiPaperPdfReader
            key={`${readingPaper.source}-${readingPaper.id}`}
            paper={readingPaper}
            tutorId={tutorId}
            curriculumName={activeCurriculum.name}
            subjectName={activeSubject.name}
            inDocuments={savedDocumentNames.has(readingPaper.name.trim().toLowerCase())}
            addingToDocuments={addingPaperId === readingPaper.id}
            onAddToDocuments={() => void handleAdd(readingPaper, activeCurriculum.id, activeSubject.id)}
            onDownloaded={() => void handleAdd(readingPaper, activeCurriculum.id, activeSubject.id, { silent: true })}
            onClose={() => onReadingPaperIdChange(null)}
          />
        ) : null}
      </div>
    );
  }

  // Root view: search + curriculum filter + curriculum sections with subject folders
  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-foreground">Past papers</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Official past papers provided by Thanodi across every curriculum and subject. View or download PDFs, or
              add them to My documents to answer in Practice or Exam mode.
            </p>
          </div>
          <span className="rounded-full bg-surface-subtle px-2.5 py-1 text-[11px] font-medium text-muted-foreground ring-1 ring-border">
            Thanodi library · Read-only
          </span>
        </div>

        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Search curricula, subjects, or syllabus codes"
            placeholder="Search curriculum, subject, or syllabus code (e.g. 9231, BGCSE, Further Maths)…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-10 rounded-[10px] pl-9 text-sm"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter past papers by curriculum">
          <button
            type="button"
            onClick={() => setCurriculumFilter(ALL)}
            aria-pressed={curriculumFilter === ALL}
            className={
              curriculumFilter === ALL
                ? "rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground"
                : "rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-medium text-text-secondary hover:border-primary/40 hover:text-foreground"
            }
          >
            All curricula
          </button>
          {orderedCurricula.map((curriculum) => (
            <button
              key={curriculum.id}
              type="button"
              onClick={() => setCurriculumFilter(curriculum.id)}
              aria-pressed={curriculumFilter === curriculum.id}
              className={
                curriculumFilter === curriculum.id
                  ? "rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground"
                  : "rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-medium text-text-secondary hover:border-primary/40 hover:text-foreground"
              }
            >
              {curriculum.name}
            </button>
          ))}
        </div>
      </section>

      {filteredCurricula.length === 0 ? (
        <section className="rounded-xl border border-border bg-card p-6">
          <EmptyState
            title="No matching curricula or subjects"
            description="Try a different search term or choose All curricula above."
          />
        </section>
      ) : (
        <div className="flex flex-col gap-3">
          {filteredCurricula.map(({ curriculum, subjects }) => {
            const totalPapers = subjects.reduce(
              (sum, sub) => sum + (papersByCourse.get(`${curriculum.id}:${sub.id}`)?.length ?? 0),
              0,
            );
            const isExpanded =
              query.trim().length > 0 || curriculumFilter !== ALL || expandedCurricula.has(curriculum.id);

            return (
              <section key={curriculum.id} className="overflow-hidden rounded-xl border border-border bg-card">
                <button
                  type="button"
                  onClick={() => toggleCurriculum(curriculum.id)}
                  aria-expanded={isExpanded}
                  className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-surface-subtle"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {isExpanded ? (
                      <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-foreground">{curriculum.name}</h3>
                        <span className="text-xs text-muted-foreground">{curriculum.examBody}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {subjects.length} {subjects.length === 1 ? "subject" : "subjects"}
                        {totalPapers > 0 ? ` · ${totalPapers} ${totalPapers === 1 ? "paper" : "papers"}` : ""}
                      </p>
                    </div>
                  </div>
                </button>

                {isExpanded ? (
                  <div className="border-t border-divider-soft p-4">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {subjects.map((subject) => {
                        const courseKey = `${curriculum.id}:${subject.id}`;
                        const count = papersByCourse.get(courseKey)?.length ?? 0;
                        const code = syllabusCodeByCourse.get(courseKey);

                        return (
                          <button
                            key={subject.id}
                            type="button"
                            onClick={() => onOpenFolderChange({ curriculumId: curriculum.id, subjectId: subject.id })}
                            className="group flex items-center gap-3 rounded-xl border border-border bg-surface-subtle/50 p-3 text-left transition-colors hover:border-primary/45 hover:bg-accent/40"
                          >
                            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-accent text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                              <Folder className="size-4" aria-hidden="true" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="truncate text-sm font-semibold text-foreground">{subject.name}</p>
                                {code ? (
                                  <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-primary">
                                    {code}
                                  </span>
                                ) : null}
                              </div>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                {count === 0 ? "No papers yet" : `${count} ${count === 1 ? "paper" : "papers"}`}
                              </p>
                            </div>
                            <ChevronRight
                              className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                              aria-hidden="true"
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
