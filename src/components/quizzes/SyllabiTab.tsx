"use client";

import { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/EmptyState";
import { NoticeBox } from "@/components/shared/NoticeBox";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { MAX_OPEN_BYTES, uploadKind } from "@/lib/boardDocuments";
import { CURRICULA, getCurriculum, type Curriculum, type Subject } from "@/lib/curricula";
import type { OfficialSyllabus, SyllabusComponent, SyllabusTopic } from "@/lib/syllabi";
import { extractSyllabusFromPdf } from "./pageRendering";
import { deleteImportedSyllabus, saveImportedSyllabus } from "./syllabusStore";
import { ThanodiPdfReader } from "./ThanodiPdfReader";

const ALL = "all";

/** Display order matching Past papers: exam-heavy secondary curricula first, then primary. */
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

export function SyllabiTab({
  tutorId,
  syllabi,
  geminiConfigured,
  openFolder,
  onOpenFolderChange,
  readingSyllabusId,
  onReadingSyllabusIdChange,
  savedDocumentNames,
  onAddToDocuments,
}: {
  tutorId: string;
  syllabi: readonly OfficialSyllabus[];
  geminiConfigured: boolean;
  openFolder: { curriculumId: string; subjectId: string } | null;
  onOpenFolderChange: (next: { curriculumId: string; subjectId: string } | null) => void;
  readingSyllabusId: string | null;
  onReadingSyllabusIdChange: (next: string | null) => void;
  savedDocumentNames: ReadonlySet<string>;
  onAddToDocuments: (syllabus: OfficialSyllabus, options?: { silent?: boolean }) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [curriculumFilter, setCurriculumFilter] = useState(ALL);
  const [expandedCurricula, setExpandedCurricula] = useState<Set<string>>(() => new Set());
  const [addingSyllabusId, setAddingSyllabusId] = useState<string | null>(null);
  const readingSyllabus = readingSyllabusId ? (syllabi.find((s) => s.id === readingSyllabusId) ?? null) : null;

  function syllabusDocumentName(item: OfficialSyllabus): string {
    const years =
      item.examYears && !item.title.toLowerCase().includes(item.examYears.toLowerCase()) ? ` (${item.examYears})` : "";
    return `${item.title}${years}`;
  }

  function isSyllabusInDocuments(item: OfficialSyllabus): boolean {
    return (
      savedDocumentNames.has(syllabusDocumentName(item).trim().toLowerCase()) ||
      savedDocumentNames.has(item.title.trim().toLowerCase())
    );
  }

  async function handleAddSyllabus(item: OfficialSyllabus, options?: { silent?: boolean }) {
    setAddingSyllabusId(item.id);
    try {
      await onAddToDocuments(item, options);
    } finally {
      setAddingSyllabusId((prev) => (prev === item.id ? null : prev));
    }
  }

  // Syllabus PDF importer dialog state
  const [importOpen, setImportOpen] = useState(false);
  const [importCurriculumId, setImportCurriculumId] = useState("a-level");
  const [importSubjectId, setImportSubjectId] = useState("further-mathematics");
  const [importingStatus, setImportingStatus] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [draftSyllabus, setDraftSyllabus] = useState<OfficialSyllabus | null>(null);
  const [draftPdfFile, setDraftPdfFile] = useState<File | null>(null);
  const [importModelUsed, setImportModelUsed] = useState<string | null>(null);
  const [savingSyllabus, setSavingSyllabus] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const orderedCurricula = useMemo(() => {
    const rank = new Map<string, number>(CURRICULUM_ORDER.map((id, idx) => [id, idx]));
    return [...CURRICULA].sort((a, b) => (rank.get(a.id) ?? 99) - (rank.get(b.id) ?? 99));
  }, []);

  /** Group syllabi by `${curriculumId}:${subjectId}`. */
  const syllabiByCourse = useMemo(() => {
    const map = new Map<string, OfficialSyllabus[]>();
    for (const item of syllabi) {
      const key = `${item.curriculumId}:${item.subjectId}`;
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    return map;
  }, [syllabi]);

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
              const items = syllabiByCourse.get(`${curriculum.id}:${sub.id}`) ?? [];
              const hay = [
                sub.name,
                sub.code ?? "",
                ...items.flatMap((s) => [
                  s.code,
                  s.title,
                  s.examYears,
                  ...s.components.flatMap((c) => [c.name, ...c.topics.map((t) => t.label)]),
                ]),
              ]
                .join(" ")
                .toLowerCase();
              return hay.includes(needle);
            });
        return { curriculum, subjects: matchingSubjects };
      })
      .filter((entry) => entry.subjects.length > 0);
  }, [orderedCurricula, curriculumFilter, query, syllabiByCourse]);

  function toggleCurriculum(id: string) {
    setExpandedCurricula((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function openImportDialog(presetCurriculumId?: string, presetSubjectId?: string) {
    setImportError(null);
    setDraftSyllabus(null);
    setDraftPdfFile(null);
    setImportModelUsed(null);
    if (presetCurriculumId) {
      setImportCurriculumId(presetCurriculumId);
      const cur = getCurriculum(presetCurriculumId);
      if (presetSubjectId && cur?.subjects.some((s) => s.id === presetSubjectId)) {
        setImportSubjectId(presetSubjectId);
      } else if (cur?.subjects[0]) {
        setImportSubjectId(cur.subjects[0].id);
      }
    }
    setImportOpen(true);
  }

  const importCurriculum = getCurriculum(importCurriculumId) ?? CURRICULA[0];

  function handleImportCurriculumChange(nextId: string) {
    setImportCurriculumId(nextId);
    const cur = getCurriculum(nextId);
    if (cur && !cur.subjects.some((s) => s.id === importSubjectId)) {
      setImportSubjectId(cur.subjects[0]?.id ?? "mathematics");
    }
  }

  async function handleSyllabusPdfSelected(file: File) {
    if (uploadKind(file) !== "pdf") {
      toast.error("Please choose an official syllabus PDF file.");
      return;
    }
    if (file.size > MAX_OPEN_BYTES) {
      toast.error("That PDF is over 100 MB.");
      return;
    }

    setImportError(null);
    setImportingStatus("Reading syllabus PDF pages…");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const extracted = await extractSyllabusFromPdf(bytes, (status) => setImportingStatus(status));

      setImportingStatus(
        extracted.pagesText.length > 0
          ? `Asking Gemini to map papers & topics from ${extracted.pagesText.length} pages…`
          : `Asking Gemini to read ${extracted.pageImages.length} scanned syllabus pages…`,
      );

      const response = await fetch("/api/syllabi/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          curriculumId: importCurriculumId,
          subjectId: importSubjectId,
          fileName: file.name,
          pagesText: extracted.pagesText,
          pageImages: extracted.pageImages,
        }),
      });

      const payload = (await response.json().catch(() => ({ ok: false, error: "Unexpected response from server." }))) as
        | { ok: true; syllabus: OfficialSyllabus; modelUsed: string }
        | { ok: false; error: string };

      if (!response.ok || !payload.ok) {
        throw new Error(!payload.ok ? payload.error : "Couldn’t extract that syllabus PDF.");
      }

      setDraftSyllabus(payload.syllabus);
      setDraftPdfFile(file);
      setImportModelUsed(payload.modelUsed);
      const topicTotal = payload.syllabus.components.reduce((acc, c) => acc + c.topics.length, 0);
      toast.success(
        `Extracted ${payload.syllabus.components.length} ${payload.syllabus.components.length === 1 ? "paper" : "papers"} and ${topicTotal} topics — review and save.`,
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Couldn’t import that syllabus PDF.";
      setImportError(msg);
      toast.error(msg);
    } finally {
      setImportingStatus(null);
    }
  }

  function updateDraftComponent(compIndex: number, patch: Partial<SyllabusComponent>) {
    setDraftSyllabus((prev) =>
      prev
        ? {
            ...prev,
            components: prev.components.map((c, idx) => (idx === compIndex ? { ...c, ...patch } : c)),
          }
        : null,
    );
  }

  function removeDraftComponent(compIndex: number) {
    setDraftSyllabus((prev) =>
      prev ? { ...prev, components: prev.components.filter((_, idx) => idx !== compIndex) } : null,
    );
  }

  function addDraftComponent() {
    setDraftSyllabus((prev) => {
      if (!prev) return null;
      const num = String(prev.components.length + 1);
      return {
        ...prev,
        components: [
          ...prev.components,
          {
            id: `${prev.code.toLowerCase()}-p${num}-${Date.now().toString(36)}`,
            paperNumber: num,
            name: `Paper ${num}`,
            topics: [],
          },
        ],
      };
    });
  }

  function updateDraftTopic(compIndex: number, topicIndex: number, patch: Partial<Pick<SyllabusTopic, "code" | "title">>) {
    setDraftSyllabus((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        components: prev.components.map((comp, idx) => {
          if (idx !== compIndex) return comp;
          return {
            ...comp,
            topics: comp.topics.map((t, tIdx) => {
              if (tIdx !== topicIndex) return t;
              const code = patch.code !== undefined ? patch.code : t.code;
              const title = patch.title !== undefined ? patch.title : t.title;
              return {
                ...t,
                code,
                title,
                label: code.trim() ? `${code.trim()} ${title.trim()}`.trim() : title.trim(),
              };
            }),
          };
        }),
      };
    });
  }

  function addDraftTopic(compIndex: number) {
    setDraftSyllabus((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        components: prev.components.map((comp, idx) => {
          if (idx !== compIndex) return comp;
          const nextNum = `${comp.paperNumber}.${comp.topics.length + 1}`;
          return {
            ...comp,
            topics: [
              ...comp.topics,
              {
                id: `${comp.id}-t-${Date.now().toString(36)}`,
                code: nextNum,
                title: "",
                label: nextNum,
              },
            ],
          };
        }),
      };
    });
  }

  function removeDraftTopic(compIndex: number, topicIndex: number) {
    setDraftSyllabus((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        components: prev.components.map((comp, idx) =>
          idx === compIndex ? { ...comp, topics: comp.topics.filter((_, tIdx) => tIdx !== topicIndex) } : comp,
        ),
      };
    });
  }

  async function saveDraftSyllabus() {
    if (!draftSyllabus) return;
    const cleanTitle = draftSyllabus.title.trim();
    if (!cleanTitle) {
      toast.error("Give this syllabus a title before saving.");
      return;
    }
    const cleanedComponents = draftSyllabus.components
      .map((comp) => ({
        ...comp,
        name: comp.name.trim() || `Paper ${comp.paperNumber}`,
        topics: comp.topics
          .map((t) => {
            const code = t.code.trim();
            const title = t.title.trim();
            return { ...t, code, title, label: code ? `${code} ${title}` : title };
          })
          .filter((t) => t.title.length > 0),
      }))
      .filter((comp) => comp.topics.length > 0);

    if (cleanedComponents.length === 0) {
      toast.error("Keep at least one paper with at least one topic.");
      return;
    }

    setSavingSyllabus(true);
    try {
      const toSave: OfficialSyllabus = {
        ...draftSyllabus,
        title: cleanTitle,
        code: draftSyllabus.code.trim() || "CUSTOM",
        curriculumId: importCurriculumId,
        subjectId: importSubjectId,
        subjectName:
          draftSyllabus.subjectName.trim() ||
          importCurriculum.subjects.find((s) => s.id === importSubjectId)?.name ||
          draftSyllabus.subjectName,
        components: cleanedComponents,
        source: "imported",
        updatedAt: new Date().toISOString(),
      };
      await saveImportedSyllabus(tutorId, toSave, draftPdfFile ?? undefined);
      await onAddToDocuments(toSave, { silent: true });
      onOpenFolderChange({ curriculumId: toSave.curriculumId, subjectId: toSave.subjectId });
      setImportOpen(false);
      setDraftSyllabus(null);
      setDraftPdfFile(null);
      setImportModelUsed(null);
      toast.success(`Saved “${toSave.title}” — click it anytime to read in the Thanodi PDF reader.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t save that syllabus.");
    } finally {
      setSavingSyllabus(false);
    }
  }

  async function handleDeleteImported(syllabus: OfficialSyllabus) {
    const removed = await deleteImportedSyllabus(tutorId, syllabus.id);
    if (!removed) return;
    if (readingSyllabus?.id === syllabus.id) onReadingSyllabusIdChange(null);
    toast(`Removed imported syllabus “${syllabus.title}”`, {
      action: {
        label: "Undo",
        onClick: () => void saveImportedSyllabus(tutorId, removed.syllabus, removed.pdfBlob),
      },
    });
  }

  // Active folder view when a subject folder is opened
  const activeCurriculum: Curriculum | undefined = openFolder
    ? orderedCurricula.find((c) => c.id === openFolder.curriculumId)
    : undefined;
  const activeSubject: Subject | undefined =
    activeCurriculum && openFolder
      ? activeCurriculum.subjects.find((s) => s.id === openFolder.subjectId)
      : undefined;

  return (
    <div className="flex flex-col gap-4">
      {openFolder && activeCurriculum && activeSubject ? (
        /* ──── INSIDE A SUBJECT FOLDER ──── */
        <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-divider-soft pb-4">
            <div className="flex min-w-0 items-center gap-3">
              <Button type="button" variant="outline" size="sm" onClick={() => onOpenFolderChange(null)}>
                <ArrowLeft className="size-4" aria-hidden="true" />
                All curricula
              </Button>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <span>Syllabi</span>
                  <ChevronRight className="size-3.5" aria-hidden="true" />
                  <span>{activeCurriculum.name}</span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                  <FolderOpen className="size-5 shrink-0 text-primary" aria-hidden="true" />
                  <h2 className="text-base font-bold text-foreground">{activeSubject.name}</h2>
                  {activeSubject.code ? (
                    <span className="rounded-md bg-primary/10 px-2 py-0.5 font-mono text-xs font-bold text-primary">
                      {activeSubject.code}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            <Button
              type="button"
              size="sm"
              onClick={() => openImportDialog(activeCurriculum.id, activeSubject.id)}
            >
              <Upload className="size-4" aria-hidden="true" />
              Upload syllabus PDF
            </Button>
          </div>

          {(() => {
            const folderSyllabi = syllabiByCourse.get(`${activeCurriculum.id}:${activeSubject.id}`) ?? [];
            if (folderSyllabi.length === 0) {
              return (
                <EmptyState
                  title={`No ${activeCurriculum.name} ${activeSubject.name} syllabus yet`}
                  description="Upload an official syllabus PDF into this folder to read it in the Thanodi PDF reader and power exact topic tagging."
                />
              );
            }
            return (
              <ul className="flex flex-col gap-2.5" aria-label={`${activeSubject.name} syllabi`}>
                {folderSyllabi.map((item) => {
                  const heading = [item.subjectName, item.examYears, item.code].filter(Boolean).join(" · ");
                  const inDocuments = isSyllabusInDocuments(item);
                  const isAdding = addingSyllabusId === item.id;
                  return (
                    <li
                      key={item.id}
                      className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-subtle/50 p-4 transition-colors hover:border-primary/45 hover:bg-accent/40"
                    >
                      <button
                        type="button"
                        onClick={() => onReadingSyllabusIdChange(item.id)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-accent text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                          <FileText className="size-5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-foreground">{heading}</p>
                          <p className="mt-0.5 truncate text-xs text-muted-foreground">{activeCurriculum.fullName}</p>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          type="button"
                          variant={inDocuments ? "secondary" : "outline"}
                          size="xs"
                          disabled={inDocuments || isAdding}
                          onClick={() => void handleAddSyllabus(item)}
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

                        {item.source === "imported" ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Delete imported syllabus ${item.title}`}
                            className="shrink-0 text-muted-foreground hover:text-destructive"
                            onClick={() => void handleDeleteImported(item)}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            );
          })()}
        </section>
      ) : (
        /* ──── MAIN CURRICULUM → SUBJECT FOLDER BROWSER ──── */
        <>
          <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-bold text-foreground">Official exam syllabi</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Open a curriculum and subject folder to read its official syllabus in the Thanodi PDF reader, or
                  import a new syllabus PDF.
                </p>
              </div>
              <Button type="button" size="sm" onClick={() => openImportDialog()}>
                <Upload className="size-4" aria-hidden="true" />
                Import syllabus PDF
              </Button>
            </div>

            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label="Search syllabi by curriculum, subject or code"
                placeholder="Search curriculum, subject, or syllabus code (e.g. 9231, BGCSE, Physics)…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="h-10 rounded-[10px] pl-9 text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter syllabi by curriculum">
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
                All ({orderedCurricula.length})
              </button>
              {orderedCurricula.map((curriculum) => (
                <button
                  key={curriculum.id}
                  type="button"
                  onClick={() => {
                    const next = curriculumFilter === curriculum.id ? ALL : curriculum.id;
                    setCurriculumFilter(next);
                    if (next !== ALL) {
                      setExpandedCurricula((prev) => new Set(prev).add(next));
                    }
                  }}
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
            <div className="rounded-xl border border-border bg-card p-6">
              <EmptyState
                title="No matching curricula or syllabi"
                description="Try a different code or keyword, or import a new official syllabus PDF above."
              />
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {filteredCurricula.map(({ curriculum, subjects }) => {
                const isExpanded =
                  query.trim().length > 0 || curriculumFilter !== ALL || expandedCurricula.has(curriculum.id);
                const syllabusTotal = subjects.reduce(
                  (sum, sub) => sum + (syllabiByCourse.get(`${curriculum.id}:${sub.id}`)?.length ?? 0),
                  0,
                );

                // Show subjects with saved syllabi first so tutors find active syllabi immediately
                const sortedSubjects = [...subjects].sort((a, b) => {
                  const aCount = syllabiByCourse.get(`${curriculum.id}:${a.id}`)?.length ?? 0;
                  const bCount = syllabiByCourse.get(`${curriculum.id}:${b.id}`)?.length ?? 0;
                  if (aCount > 0 && bCount === 0) return -1;
                  if (bCount > 0 && aCount === 0) return 1;
                  return 0;
                });

                return (
                  <section key={curriculum.id} className="rounded-xl border border-border bg-card">
                    <button
                      type="button"
                      onClick={() => toggleCurriculum(curriculum.id)}
                      aria-expanded={isExpanded}
                      className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-surface-subtle/50 sm:px-5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-[15px] font-bold text-foreground">{curriculum.name}</h3>
                          <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-semibold text-text-secondary ring-1 ring-border">
                            {subjects.length} {subjects.length === 1 ? "subject" : "subjects"}
                          </span>
                          {syllabusTotal > 0 ? (
                            <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-primary">
                              {syllabusTotal} {syllabusTotal === 1 ? "syllabus" : "syllabi"}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">{curriculum.fullName}</p>
                      </div>

                      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground">
                        {isExpanded ? (
                          <>
                            Hide
                            <ChevronDown className="size-4" aria-hidden="true" />
                          </>
                        ) : (
                          <>
                            Show folders
                            <ChevronRight className="size-4" aria-hidden="true" />
                          </>
                        )}
                      </span>
                    </button>

                    {isExpanded ? (
                      <div className="border-t border-divider-soft p-4 sm:p-5">
                        <ul
                          className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
                          aria-label={`${curriculum.name} syllabus subject folders`}
                        >
                          {sortedSubjects.map((subject) => {
                            const courseKey = `${curriculum.id}:${subject.id}`;
                            const items = syllabiByCourse.get(courseKey) ?? [];
                            const code = items[0]?.code ?? subject.code;
                            const hasSyllabi = items.length > 0;

                            return (
                              <li key={subject.id} className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenFolderChange({ curriculumId: curriculum.id, subjectId: subject.id })
                                  }
                                  className={
                                    hasSyllabi
                                      ? "group flex w-full items-center gap-3 rounded-xl border border-primary/25 bg-accent/35 p-3 text-left transition-colors hover:border-primary/60 hover:bg-accent/65"
                                      : "group flex w-full items-center gap-3 rounded-xl border border-border bg-surface-subtle/40 p-3 text-left transition-colors hover:border-primary/45 hover:bg-accent/50"
                                  }
                                >
                                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                                    <Folder className="size-4" aria-hidden="true" />
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-[13px] font-semibold text-foreground">{subject.name}</p>
                                    <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                      {code ? (
                                        <span className="font-mono font-semibold text-primary">{code}</span>
                                      ) : null}
                                      {code ? <span>·</span> : null}
                                      <span className={hasSyllabi ? "font-semibold text-primary" : undefined}>
                                        {items.length === 0
                                          ? "Open folder"
                                          : `${items.length} ${items.length === 1 ? "syllabus" : "syllabi"}`}
                                      </span>
                                    </p>
                                  </div>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ) : null}
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ──── THANODI-THEMED PDF READER MODAL ──── */}
      {readingSyllabus ? (
        <ThanodiPdfReader
          key={readingSyllabus.id}
          syllabus={readingSyllabus}
          inDocuments={isSyllabusInDocuments(readingSyllabus)}
          addingToDocuments={addingSyllabusId === readingSyllabus.id}
          onAddToDocuments={() => void handleAddSyllabus(readingSyllabus)}
          onDownloaded={() => void handleAddSyllabus(readingSyllabus, { silent: true })}
          onClose={() => onReadingSyllabusIdChange(null)}
        />
      ) : null}

      {/* ──── IMPORT SYLLABUS PDF DIALOG ──── */}
      <Dialog
        open={importOpen}
        onOpenChange={(open) => {
          if (!importingStatus && !savingSyllabus) setImportOpen(open);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Import official syllabus PDF</DialogTitle>
            <DialogDescription>
              Upload any Cambridge, BGCSE, IEB or university syllabus PDF. Gemini reads its papers, durations and
              official numbered topics so you can review and save it once for every future past paper.
            </DialogDescription>
          </DialogHeader>

          {!geminiConfigured ? (
            <NoticeBox tone="warning" className="text-xs">
              Gemini isn’t connected yet. Add <code>GEMINI_API_KEY</code> in <code>.env.local</code> to extract
              syllabi automatically.
            </NoticeBox>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="import-syl-curriculum" className="text-xs font-semibold">
                Curriculum
              </Label>
              <Select
                value={importCurriculumId}
                onValueChange={(value) => handleImportCurriculumChange(String(value))}
                disabled={importingStatus !== null}
              >
                <SelectTrigger id="import-syl-curriculum" className="h-9 w-full bg-card text-xs">
                  <span className="truncate">{importCurriculum.name}</span>
                </SelectTrigger>
                <SelectContent className="text-xs">
                  {CURRICULA.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="import-syl-subject" className="text-xs font-semibold">
                Subject
              </Label>
              <Select
                value={importSubjectId}
                onValueChange={(value) => setImportSubjectId(String(value))}
                disabled={importingStatus !== null}
              >
                <SelectTrigger id="import-syl-subject" className="h-9 w-full bg-card text-xs">
                  <span className="truncate">
                    {importCurriculum.subjects.find((s) => s.id === importSubjectId)?.name ?? importSubjectId}
                  </span>
                </SelectTrigger>
                <SelectContent className="text-xs">
                  {importCurriculum.subjects.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void handleSyllabusPdfSelected(file);
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-border bg-surface-subtle p-4">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-foreground">
                {draftSyllabus ? "Re-upload a different syllabus PDF" : "Choose an official syllabus PDF"}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Text-based PDFs (like Cambridge 50-page syllabi) are read in seconds; scanned PDFs also work.
              </p>
            </div>
            <Button
              type="button"
              variant={draftSyllabus ? "outline" : "default"}
              size="sm"
              disabled={!geminiConfigured || importingStatus !== null}
              onClick={() => fileInputRef.current?.click()}
            >
              {importingStatus ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  {importingStatus}
                </>
              ) : (
                <>
                  <Sparkles className="size-4" aria-hidden="true" />
                  Choose syllabus PDF
                </>
              )}
            </Button>
          </div>

          {importError ? (
            <NoticeBox tone="warning" className="text-xs">
              {importError}
            </NoticeBox>
          ) : null}

          {draftSyllabus ? (
            <div className="flex flex-col gap-4 border-t border-divider-soft pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-foreground">
                  Review extracted syllabus {importModelUsed ? `(${importModelUsed})` : ""}
                </p>
                <Button type="button" variant="outline" size="xs" onClick={addDraftComponent}>
                  <Plus className="size-3.5" aria-hidden="true" />
                  Add paper
                </Button>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="flex flex-col gap-1 sm:col-span-2">
                  <Label htmlFor="draft-syl-title" className="text-[11px] font-semibold text-muted-foreground">
                    Syllabus title
                  </Label>
                  <Input
                    id="draft-syl-title"
                    value={draftSyllabus.title}
                    onChange={(event) => setDraftSyllabus({ ...draftSyllabus, title: event.target.value })}
                    className="h-8 text-xs font-semibold"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="draft-syl-code" className="text-[11px] font-semibold text-muted-foreground">
                    Syllabus code
                  </Label>
                  <Input
                    id="draft-syl-code"
                    value={draftSyllabus.code}
                    onChange={(event) => setDraftSyllabus({ ...draftSyllabus, code: event.target.value })}
                    placeholder="e.g. 9231"
                    className="h-8 font-mono text-xs font-bold"
                  />
                </div>
                <div className="flex flex-col gap-1 sm:col-span-2">
                  <Label htmlFor="draft-syl-body" className="text-[11px] font-semibold text-muted-foreground">
                    Exam board
                  </Label>
                  <Input
                    id="draft-syl-body"
                    value={draftSyllabus.examBody}
                    onChange={(event) => setDraftSyllabus({ ...draftSyllabus, examBody: event.target.value })}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="draft-syl-years" className="text-[11px] font-semibold text-muted-foreground">
                    Exam years
                  </Label>
                  <Input
                    id="draft-syl-years"
                    value={draftSyllabus.examYears}
                    onChange={(event) => setDraftSyllabus({ ...draftSyllabus, examYears: event.target.value })}
                    placeholder="e.g. 2026–2028"
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3">
                {draftSyllabus.components.map((comp, compIdx) => (
                  <div
                    key={comp.id}
                    className="flex flex-col gap-2.5 rounded-lg border border-border bg-surface-subtle p-3"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        aria-label={`Paper ${comp.paperNumber} number`}
                        value={comp.paperNumber}
                        onChange={(event) => updateDraftComponent(compIdx, { paperNumber: event.target.value })}
                        placeholder="1"
                        className="h-8 w-14 bg-card text-center font-mono text-xs font-bold"
                      />
                      <Input
                        aria-label={`Paper ${comp.paperNumber} name`}
                        value={comp.name}
                        onChange={(event) => updateDraftComponent(compIdx, { name: event.target.value })}
                        placeholder="Paper 1 Further Pure Mathematics 1"
                        className="h-8 min-w-44 flex-1 bg-card text-xs font-semibold"
                      />
                      <Input
                        type="number"
                        min={10}
                        max={360}
                        aria-label="Duration minutes"
                        value={comp.durationMinutes ?? ""}
                        onChange={(event) => {
                          const n = Number.parseInt(event.target.value, 10);
                          updateDraftComponent(compIdx, {
                            durationMinutes: Number.isFinite(n) && n > 0 ? n : undefined,
                          });
                        }}
                        placeholder="Min"
                        className="h-8 w-20 bg-card text-center text-xs"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Remove ${comp.name}`}
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => removeDraftComponent(compIdx)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      {comp.topics.map((t, tIdx) => (
                        <div key={t.id} className="flex items-center gap-1.5">
                          <Input
                            aria-label="Topic code"
                            value={t.code}
                            onChange={(event) => updateDraftTopic(compIdx, tIdx, { code: event.target.value })}
                            placeholder="1.1"
                            className="h-7 w-16 bg-card font-mono text-xs"
                          />
                          <Input
                            aria-label="Topic title"
                            value={t.title}
                            onChange={(event) => updateDraftTopic(compIdx, tIdx, { title: event.target.value })}
                            placeholder="Topic title"
                            className="h-7 flex-1 bg-card text-xs"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            aria-label={`Remove topic ${t.label}`}
                            onClick={() => removeDraftTopic(compIdx, tIdx)}
                          >
                            <X className="size-3" />
                          </Button>
                        </div>
                      ))}
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        className="self-start"
                        onClick={() => addDraftTopic(compIdx)}
                      >
                        <Plus className="size-3" aria-hidden="true" />
                        Add topic
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={importingStatus !== null || savingSyllabus}
              onClick={() => setImportOpen(false)}
            >
              Cancel
            </Button>
            {draftSyllabus ? (
              <Button type="button" disabled={savingSyllabus} onClick={() => void saveDraftSyllabus()}>
                {savingSyllabus ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="size-4" aria-hidden="true" />
                )}
                Save syllabus
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
