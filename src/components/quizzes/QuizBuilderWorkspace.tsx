"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Tabs } from "@base-ui/react/tabs";
import {
  ArrowLeft,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileCheck2,
  FileText,
  GalleryVerticalEnd,
  ImageIcon,
  Layers,
  ListOrdered,
  Loader2,
  Maximize2,
  MessageCircleQuestion,
  Pencil,
  Play,
  Plus,
  Scissors,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { libraryThumbnail, photoThumbnail, renderThumbnail, openPdf } from "@/components/room/boardUploads";
import {
  keepUpload,
  listUploads,
  onUploadsChanged,
  removeUpload,
  restoreUpload,
  uploadFile,
  uploadMarkSchemeFile,
  type SavedUpload,
} from "@/components/room/documentStore";
import { EmptyState } from "@/components/shared/EmptyState";
import { NoticeBox } from "@/components/shared/NoticeBox";
import { StatusPill } from "@/components/shared/StatusPill";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { StudyHelper } from "@/components/resources/StudyHelper";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  MAX_OPEN_BYTES,
  documentDateLabel,
  documentName,
  documentPagesLabel,
  formatPageList,
  parsePageList,
  searchDocuments,
  sortDocuments,
  uploadKind,
} from "@/lib/boardDocuments";
import { CURRICULA, getCurriculum } from "@/lib/curricula";
import { saveCommunityQuestionPrefill } from "@/lib/communityPrefill";
import type { QuizSourceDocument, StudentFileRow } from "@/lib/data/resources";
import { courseLabel } from "@/lib/lessonStatus";
import type { Flashcard, FlashcardDeck } from "@/lib/flashcards";
import { splitPaperWithoutAi, type PdfPageTextLayout } from "@/lib/pdfSplit";
import {
  MAX_SPLIT_PAGES,
  OTHER_QUIZ_GROUP_ID,
  PAGES_PER_SPLIT_BATCH,
  QUESTION_TYPE_LABEL,
  activeQuizQuestions,
  bankTopics,
  batchPages,
  formatPaperTitle,
  mergePaperMetadata,
  normalizeExtractedQuestions,
  parsePaperMetadataFromFileName,
  recommendedQuizMinutes,
  renumberQuestions,
  reorderItems,
  searchBankQuestions,
  totalMarks,
  unconfirmedCount,
  validateQuestionForSave,
  type CropBox,
  type PaperMetadata,
  type QuizGroup,
  type QuizQuestion,
  type SavedQuiz,
  type SplitMode,
  type SplitPaperResult,
} from "@/lib/quizzes";
import {
  BUILT_IN_SYLLABI,
  matchSyllabusForPaper,
  mergeSyllabi,
  paginateItems,
  topicsForMatchedSyllabus,
  type MatchedSyllabus,
  type OfficialSyllabus,
} from "@/lib/syllabi";
import { syllabusTopicsFor } from "@/lib/syllabusTopics";
import { CropEditorDialog } from "./CropEditorDialog";
import { MathContent } from "./MathContent";
import {
  cropQuestionPages,
  extractPdfTextPages,
  inspectPdfBytes,
  renderMarkSchemePages,
  renderPaperPdfPages,
  renderPaperPhoto,
  type RenderedPaperPage,
} from "./pageRendering";
import { FlashcardsTab } from "./FlashcardsTab";
import { loadFlashcardLibrary, onFlashcardsChanged } from "./flashcardStore";
import { AddBankQuestionDialog } from "./AddBankQuestionDialog";
import { MakeFlashcardsDialog } from "./MakeFlashcardsDialog";
import { QuestionImagePreview } from "./QuestionImagePreview";
import { MyDocumentsTab, type MyDocumentEntry } from "./MyDocumentsTab";
import { PaginationBar } from "./PaginationBar";
import { PastPapersTab, type PastPaperEntry } from "./PastPapersTab";
import { QuestionEditorCard } from "./QuestionEditorCard";
import { QuizPracticeRunner } from "./QuizPracticeRunner";
import { SaveForClassDialog, type SaveForClassDraft } from "./SaveForClassDialog";
import { SavedQuizzesSection } from "./SavedQuizzesSection";
import {
  deleteBankQuestion,
  deleteSavedQuiz,
  listBankQuestions,
  listSavedQuizzes,
  onQuizzesChanged,
  restoreBankQuestion,
  restoreSavedQuiz,
  saveBankQuestion,
  saveQuestionsToBank,
  saveQuiz,
} from "./quizStore";
import { SyllabiTab } from "./SyllabiTab";
import { loadSyllabusPdfBytes } from "./syllabusPdf";
import { listImportedSyllabi, onSyllabiChanged } from "./syllabusStore";
import { UploadDocumentDialog } from "./UploadDocumentDialog";

type TabId = "build" | "documents" | "bank" | "flashcards" | "past_papers" | "syllabi";
type DocSourceFilter = "all" | "uploads" | "past_papers" | "resources";

type FolderRef = { curriculumId: string; subjectId: string };

export type WorkspaceSearchParams = {
  doc?: string;
  /** Students: opens the study helper on this topic, e.g. a lesson's title. */
  helper?: string;
  tab?: string;
  view?: string;
  quiz?: string;
  practice?: string;
  curriculum?: string;
  subject?: string;
  reader?: string;
  deck?: string;
  mode?: string;
};

type WorkspaceNavState = {
  tab: TabId;
  editor: boolean;
  quizId: string | null;
  practiceQuizId?: string | null;
  folder: FolderRef | null;
  readerId: string | null;
  deckId?: string | null;
  studyMode?: boolean;
};

type SavedDraftSnapshot = {
  draftQuizId: string | null;
  draftTitle: string;
  draftPaperMeta: PaperMetadata | undefined;
  draftSyllabus: MatchedSyllabus | null;
  draftSourceName: string;
  draftDuration: number;
  durationFromPaper: boolean;
  draftModelUsed: string | null;
  draftQuestions: QuizQuestion[];
  draftDisabledIds: string[];
  draftCurriculumId: string;
  draftSubjectId: string;
  draftGroupId: string;
  renderedPages: RenderedPaperPage[];
};

const VALID_TABS = new Set<TabId>(["build", "documents", "bank", "flashcards", "past_papers", "syllabi"]);

/** The old Library page linked to `?tab=past-papers`; its links now redirect here. */
const TAB_ALIASES: Record<string, TabId> = { "past-papers": "past_papers" };

function parseWorkspaceParams(params?: WorkspaceSearchParams, defaultTab: TabId = "documents"): WorkspaceNavState {
  const rawTab = params?.tab ? (TAB_ALIASES[params.tab] ?? params.tab) : undefined;
  const impliedBuild = Boolean(params?.quiz || params?.practice || params?.view === "editor");
  const tab: TabId =
    rawTab && VALID_TABS.has(rawTab as TabId) ? (rawTab as TabId) : impliedBuild ? "build" : defaultTab;
  const practiceQuizId = tab === "build" && params?.practice ? params.practice : null;
  const quizId = tab === "build" && !practiceQuizId && params?.quiz ? params.quiz : null;
  const editor = tab === "build" && !practiceQuizId && (Boolean(quizId) || params?.view === "editor");
  const folder =
    (tab === "past_papers" || tab === "syllabi") && params?.curriculum && params?.subject
      ? { curriculumId: params.curriculum, subjectId: params.subject }
      : null;
  const readerId =
    tab === "documents"
      ? (params?.reader ?? null)
      : folder && params?.reader
        ? params.reader
        : null;
  const deckId = tab === "flashcards" && params?.deck ? params.deck : null;
  const studyMode = tab === "flashcards" && Boolean(deckId) && params?.mode === "study";
  return { tab, editor, quizId, practiceQuizId, folder, readerId, deckId, studyMode };
}

function parseWorkspaceSearch(search: string): WorkspaceNavState {
  const sp = new URLSearchParams(search);
  return parseWorkspaceParams(
    {
      tab: sp.get("tab") ?? undefined,
      view: sp.get("view") ?? undefined,
      quiz: sp.get("quiz") ?? undefined,
      practice: sp.get("practice") ?? undefined,
      curriculum: sp.get("curriculum") ?? undefined,
      subject: sp.get("subject") ?? undefined,
      reader: sp.get("reader") ?? undefined,
      deck: sp.get("deck") ?? undefined,
      mode: sp.get("mode") ?? undefined,
    },
    sp.get("doc") ? "build" : "documents",
  );
}

function buildWorkspaceUrl(pathname: string, state: WorkspaceNavState): string {
  const sp = new URLSearchParams();
  if (state.tab !== "documents") sp.set("tab", state.tab);
  if (state.tab === "build") {
    if (state.practiceQuizId) sp.set("practice", state.practiceQuizId);
    else if (state.quizId) sp.set("quiz", state.quizId);
    else if (state.editor) sp.set("view", "editor");
  } else if (state.tab === "documents") {
    if (state.readerId) sp.set("reader", state.readerId);
  } else if (state.tab === "flashcards") {
    if (state.deckId) {
      sp.set("deck", state.deckId);
      if (state.studyMode) sp.set("mode", "study");
    }
  } else if ((state.tab === "past_papers" || state.tab === "syllabi") && state.folder) {
    sp.set("curriculum", state.folder.curriculumId);
    sp.set("subject", state.folder.subjectId);
    if (state.readerId) sp.set("reader", state.readerId);
  }
  const qs = sp.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

type PickableDocument = {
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
  hiddenFromMyDocuments?: boolean;
};

/** What Practice / Exam needs from a document: one saved on this device, or one it loads from its link. */
type PracticeDocument = Pick<
  PickableDocument,
  "id" | "name" | "kind" | "curriculumId" | "subjectId" | "markSchemeUrl" | "url"
>;

type SelectedSource = {
  document: PickableDocument;
  /** Raw bytes for PDFs, or Blob for photos. */
  fileBlob: Blob;
  totalPages: number;
};

type MarkSchemeSelection =
  | { mode: "none" }
  | { mode: "linked"; name: string; url: string }
  | { mode: "file"; name: string; file: File };

const ALL = "all";
const NONE_OPTION = "__none__";
const DOCS_PER_PAGE = 12;
const BANK_PER_PAGE = 8;

function isPastPaperDoc(doc: PickableDocument): boolean {
  return Boolean(
    doc.markSchemeUrl ||
      doc.hasStoredMarkScheme ||
      /\b(paper\s*\d|\d{4}\/\d{1,2}|\d{4}[_\s-]+[smw]\d{2}|qp|midterm|past\s*paper|exam\s*paper)\b/i.test(doc.name),
  );
}

export function QuizBuilderWorkspace({
  tutorId,
  libraryDocuments,
  geminiConfigured,
  initialDocId,
  initialSearchParams,
  studentFiles,
  studyHelper,
  defaultCurriculumId,
}: {
  tutorId: string;
  libraryDocuments: readonly QuizSourceDocument[];
  geminiConfigured: boolean;
  initialDocId?: string;
  initialSearchParams?: WorkspaceSearchParams;
  /** Students only: their lesson notes and tutor files, shown in My documents. */
  studentFiles?: readonly StudentFileRow[];
  /** Students only: the study helper, with who its flags go to. */
  studyHelper?: { tutorName?: string };
  /** Students only: Past papers opens on this curriculum. */
  defaultCurriculumId?: string;
}) {
  const router = useRouter();
  // The helper opens on a topic from `?helper=` (a lesson's "Ask the study helper"), or on a practice question.
  const [helper, setHelper] = useState<{ open: boolean; workingOn?: string }>(() => ({
    open: Boolean(studyHelper && initialSearchParams?.helper),
    workingOn: initialSearchParams?.helper || undefined,
  }));
  // Question bank → Add question (keyed so each opening starts with a fresh question)
  const [addQuestion, setAddQuestion] = useState<{ open: boolean; key: number }>({ open: false, key: 0 });
  // Question bank → Add from a document: Make a quiz splits the document, and the questions are
  // saved straight to the bank, without making a quiz.
  const [bankOnly, setBankOnly] = useState(false);
  // Question bank: a question's picture shown large
  const [previewQuestion, setPreviewQuestion] = useState<QuizQuestion | null>(null);
  // Question bank → Make flashcards from the ticked questions
  const [makeCards, setMakeCards] = useState<{ open: boolean; key: number }>({ open: false, key: 0 });
  const askHelper = studyHelper
    ? (q: QuizQuestion) =>
        setHelper({
          open: true,
          workingOn: q.sourceDocumentName ? `${q.sourceDocumentName}, Q${q.number}` : `Q${q.number} · ${q.topic}`,
        })
    : undefined;
  const initialNav = parseWorkspaceParams(initialSearchParams, initialDocId ? "build" : "documents");
  const [tab, setTab] = useState<TabId>(initialNav.tab);
  const [myDocReaderId, setMyDocReaderId] = useState<string | null>(
    initialNav.tab === "documents" ? initialNav.readerId : null,
  );
  const [pastPapersFolder, setPastPapersFolder] = useState<FolderRef | null>(
    initialNav.tab === "past_papers" ? initialNav.folder : null,
  );
  const [pastPaperReaderId, setPastPaperReaderId] = useState<string | null>(
    initialNav.tab === "past_papers" ? initialNav.readerId : null,
  );
  const [syllabiFolder, setSyllabiFolder] = useState<FolderRef | null>(
    initialNav.tab === "syllabi" ? initialNav.folder : null,
  );
  const [syllabusReaderId, setSyllabusReaderId] = useState<string | null>(
    initialNav.tab === "syllabi" ? initialNav.readerId : null,
  );
  const [flashcardDeckId, setFlashcardDeckId] = useState<string | null>(
    initialNav.tab === "flashcards" ? (initialNav.deckId ?? null) : null,
  );
  const [flashcardStudyMode, setFlashcardStudyMode] = useState<boolean>(
    initialNav.tab === "flashcards" ? Boolean(initialNav.studyMode) : false,
  );
  const lastDraftRef = useRef<SavedDraftSnapshot | null>(null);
  const initialQuizIdRef = useRef(initialNav.quizId);
  const restoredInitialQuizRef = useRef(false);

  // IndexedDB state: uploaded documents, question bank, saved quizzes, imported syllabi, flashcards
  const [uploads, setUploads] = useState<SavedUpload[]>([]);
  const [bankQuestions, setBankQuestions] = useState<QuizQuestion[]>([]);
  const [savedQuizzes, setSavedQuizzes] = useState<SavedQuiz[]>([]);
  const [importedSyllabi, setImportedSyllabi] = useState<OfficialSyllabus[]>([]);
  const [flashcardDecks, setFlashcardDecks] = useState<FlashcardDeck[]>([]);
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [paperFolders, setPaperFolders] = useState<Record<string, { curriculumId: string; subjectId: string }>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = window.localStorage.getItem(`thanodi-past-paper-folders:${tutorId}`);
      return raw ? (JSON.parse(raw) as Record<string, { curriculumId: string; subjectId: string }>) : {};
    } catch {
      return {};
    }
  });
  const [quizGroups, setQuizGroups] = useState<QuizGroup[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(`thanodi-quiz-groups:${tutorId}`);
      const parsed = raw ? (JSON.parse(raw) as QuizGroup[]) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  // Source picker state
  const [docQuery, setDocQuery] = useState("");
  const [docSourceFilter, setDocSourceFilter] = useState<DocSourceFilter>("all");
  const [docPage, setDocPage] = useState(1);
  const [selectedSource, setSelectedSource] = useState<SelectedSource | null>(null);
  const [loadingSourceId, setLoadingSourceId] = useState<string | null>(null);
  const [pagesInput, setPagesInput] = useState("1");
  const [splitMode, setSplitMode] = useState<SplitMode>("standard");
  const [markScheme, setMarkScheme] = useState<MarkSchemeSelection>({ mode: "none" });
  const [uploadPaperDialogOpen, setUploadPaperDialogOpen] = useState(false);
  const markSchemeInputRef = useRef<HTMLInputElement>(null);

  // Active splitting & draft review state
  const [splittingStatus, setSplittingStatus] = useState<string | null>(null);
  const [splittingEngine, setSplittingEngine] = useState<"gemini" | "local" | null>(null);
  const [splitError, setSplitError] = useState<string | null>(null);
  const [renderedPages, setRenderedPages] = useState<RenderedPaperPage[]>([]);
  const [draftQuizId, setDraftQuizId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftPaperMeta, setDraftPaperMeta] = useState<PaperMetadata | undefined>(undefined);
  const [draftSyllabus, setDraftSyllabus] = useState<MatchedSyllabus | null>(null);
  const [draftDuration, setDraftDuration] = useState(15);
  const [durationFromPaper, setDurationFromPaper] = useState(false);
  const [draftSourceName, setDraftSourceName] = useState("");
  const [draftCurriculumId, setDraftCurriculumId] = useState("");
  const [draftSubjectId, setDraftSubjectId] = useState("");
  const [draftGroupId, setDraftGroupId] = useState("");
  const [draftModelUsed, setDraftModelUsed] = useState<string | null>(null);
  const [draftQuestions, setDraftQuestions] = useState<QuizQuestion[] | null>(null);
  const [practicingSession, setPracticingSession] = useState<{ quiz: SavedQuiz; questions: QuizQuestion[] } | null>(
    null,
  );
  const [docPracticeSession, setDocPracticeSession] = useState<{ quiz: SavedQuiz; questions: QuizQuestion[] } | null>(
    null,
  );
  const [practicingDocId, setPracticingDocId] = useState<string | null>(null);
  const [saveClassDraft, setSaveClassDraft] = useState<SaveForClassDraft | null>(null);
  const [draftDisabledIds, setDraftDisabledIds] = useState<string[]>([]);
  const [draggingQuestionId, setDraggingQuestionId] = useState<string | null>(null);
  const [dragOverQuestionId, setDragOverQuestionId] = useState<string | null>(null);
  const [importQuizOpen, setImportQuizOpen] = useState(false);
  const [importSourceQuizId, setImportSourceQuizId] = useState<string>(ALL);
  const [importQuery, setImportQuery] = useState("");
  const [selectedImportIds, setSelectedImportIds] = useState<Set<string>>(() => new Set());
  const [cropEditingId, setCropEditingId] = useState<string | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);

  // Question bank tab filters & selection
  const [bankQuery, setBankQuery] = useState("");
  const [bankTopicFilter, setBankTopicFilter] = useState(ALL);
  const [bankSubjectFilter, setBankSubjectFilter] = useState(ALL);
  const [bankComponentFilter, setBankComponentFilter] = useState(ALL);
  const [bankTypeFilter, setBankTypeFilter] = useState<"all" | "mcq" | "long">(ALL);
  const [unconfirmedOnly, setUnconfirmedOnly] = useState(false);
  const [bankPage, setBankPage] = useState(1);
  const [selectedBankIds, setSelectedBankIds] = useState<Set<string>>(() => new Set());
  const [editingBankQuestion, setEditingBankQuestion] = useState<QuizQuestion | null>(null);
  const [bankQuizTitle, setBankQuizTitle] = useState("");
  const [bankQuizDialogOpen, setBankQuizDialogOpen] = useState(false);

  // Load IndexedDB uploads, question bank, saved quizzes & imported syllabi
  useEffect(() => {
    let alive = true;
    const loadUploads = () =>
      void listUploads(tutorId).then((items) => {
        if (alive) setUploads(items);
      });
    const loadQuizzes = () =>
      void Promise.all([listBankQuestions(tutorId), listSavedQuizzes(tutorId)]).then(([qs, quizzes]) => {
        if (!alive) return;
        setBankQuestions(qs);
        setSavedQuizzes(quizzes);
        if (initialQuizIdRef.current && !restoredInitialQuizRef.current) {
          const match = quizzes.find((item) => item.id === initialQuizIdRef.current);
          if (match) {
            restoredInitialQuizRef.current = true;
            const byId = new Map(qs.map((q) => [q.id, q]));
            const loaded = match.questionIds.map((id) => byId.get(id)).filter((q): q is QuizQuestion => Boolean(q));
            const matched = matchSyllabusForPaper(allSyllabiRef.current, {
              paperCode: match.syllabusCode ?? match.paperMeta?.paperCode,
              curriculumId: match.curriculumId,
              subjectId: match.subjectId,
              paperName: match.componentName ?? match.paperMeta?.paperName,
            });
            setDraftQuizId(match.id);
            setDraftTitle(match.title);
            setDraftPaperMeta(match.paperMeta);
            setDraftSyllabus(matched);
            setDraftSourceName(match.sourceDocumentName);
            setDraftDuration(match.durationMinutes);
            setDurationFromPaper(Boolean(match.durationFromPaper));
            setDraftCurriculumId(match.curriculumId);
            setDraftSubjectId(match.subjectId);
            setDraftGroupId(match.groupId ?? "");
            setRenderedPages([]);
            setDraftModelUsed(null);
            setDraftDisabledIds(match.disabledQuestionIds ?? []);
            setDraftQuestions(loaded);
          }
        }
      });
    const loadSyllabi = () =>
      void listImportedSyllabi(tutorId).then((items) => {
        if (alive) setImportedSyllabi(items);
      });
    const loadFlashcards = () =>
      void loadFlashcardLibrary(tutorId).then(({ decks, cards }) => {
        if (!alive) return;
        setFlashcardDecks(decks);
        setFlashcards(cards);
      });

    loadUploads();
    loadQuizzes();
    loadSyllabi();
    loadFlashcards();
    const stopUploads = onUploadsChanged(loadUploads);
    const stopQuizzes = onQuizzesChanged(loadQuizzes);
    const stopSyllabi = onSyllabiChanged(loadSyllabi);
    const stopFlashcards = onFlashcardsChanged(loadFlashcards);
    return () => {
      alive = false;
      stopUploads();
      stopQuizzes();
      stopSyllabi();
      stopFlashcards();
    };
  }, [tutorId]);

  const allSyllabi = useMemo(() => mergeSyllabi(importedSyllabi, BUILT_IN_SYLLABI), [importedSyllabi]);

  // Refs kept in sync inside effects so popstate / async callbacks read the latest state cleanly
  const allSyllabiRef = useRef<OfficialSyllabus[]>(allSyllabi);
  const savedQuizzesRef = useRef<SavedQuiz[]>(savedQuizzes);
  const bankQuestionsRef = useRef<QuizQuestion[]>(bankQuestions);

  useEffect(() => {
    allSyllabiRef.current = allSyllabi;
  }, [allSyllabi]);

  useEffect(() => {
    savedQuizzesRef.current = savedQuizzes;
  }, [savedQuizzes]);

  useEffect(() => {
    bankQuestionsRef.current = bankQuestions;
  }, [bankQuestions]);

  useEffect(() => {
    if (draftQuestions !== null) {
      lastDraftRef.current = {
        draftQuizId,
        draftTitle,
        draftPaperMeta,
        draftSyllabus,
        draftSourceName,
        draftDuration,
        durationFromPaper,
        draftModelUsed,
        draftQuestions,
        draftDisabledIds,
        draftCurriculumId,
        draftSubjectId,
        draftGroupId,
        renderedPages,
      };
    }
  }, [
    draftQuestions,
    draftDisabledIds,
    draftQuizId,
    draftTitle,
    draftPaperMeta,
    draftSyllabus,
    draftSourceName,
    draftDuration,
    durationFromPaper,
    draftModelUsed,
    draftCurriculumId,
    draftSubjectId,
    draftGroupId,
    renderedPages,
  ]);

  function pushWorkspaceUrl(next: WorkspaceNavState) {
    if (typeof window === "undefined") return;
    const nextUrl = buildWorkspaceUrl(window.location.pathname, next);
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (nextUrl === currentUrl) return;
    window.history.pushState(null, "", nextUrl);
  }

  function replaceWorkspaceUrl(next: WorkspaceNavState) {
    if (typeof window === "undefined") return;
    const nextUrl = buildWorkspaceUrl(window.location.pathname, next);
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (nextUrl === currentUrl) return;
    window.history.replaceState(null, "", nextUrl);
  }

  // Keep in-workspace tabs, quiz editor, folders, and PDF readers synced with browser Back/Forward
  useEffect(() => {
    function onPopState() {
      const next = parseWorkspaceSearch(window.location.search);
      setTab(next.tab);
      setMyDocReaderId(next.tab === "documents" ? next.readerId : null);
      setPastPapersFolder(next.tab === "past_papers" ? next.folder : null);
      setPastPaperReaderId(next.tab === "past_papers" ? next.readerId : null);
      setSyllabiFolder(next.tab === "syllabi" ? next.folder : null);
      setSyllabusReaderId(next.tab === "syllabi" ? next.readerId : null);
      setFlashcardDeckId(next.tab === "flashcards" ? (next.deckId ?? null) : null);
      setFlashcardStudyMode(next.tab === "flashcards" ? Boolean(next.studyMode) : false);

      if (next.tab === "build") {
        if (next.practiceQuizId) {
          const quiz = savedQuizzesRef.current.find((item) => item.id === next.practiceQuizId);
          if (quiz) {
            const byId = new Map(bankQuestionsRef.current.map((q) => [q.id, q]));
            const resolved = quiz.questionIds.map((id) => byId.get(id)).filter((q): q is QuizQuestion => Boolean(q));
            setPracticingSession({ quiz, questions: activeQuizQuestions(resolved, quiz.disabledQuestionIds) });
            return;
          }
        }
        setPracticingSession(null);
        if (!next.editor && !next.quizId) {
          setDraftQuestions(null);
          setDraftDisabledIds([]);
          setDraftQuizId(null);
          setSplitError(null);
        } else if (next.quizId) {
          const quiz = savedQuizzesRef.current.find((item) => item.id === next.quizId);
          if (quiz) {
            const byId = new Map(bankQuestionsRef.current.map((q) => [q.id, q]));
            const loaded = quiz.questionIds.map((id) => byId.get(id)).filter((q): q is QuizQuestion => Boolean(q));
            const matched = matchSyllabusForPaper(allSyllabiRef.current, {
              paperCode: quiz.syllabusCode ?? quiz.paperMeta?.paperCode,
              curriculumId: quiz.curriculumId,
              subjectId: quiz.subjectId,
              paperName: quiz.componentName ?? quiz.paperMeta?.paperName,
            });
            setDraftQuizId(quiz.id);
            setDraftTitle(quiz.title);
            setDraftPaperMeta(quiz.paperMeta);
            setDraftSyllabus(matched);
            setDraftSourceName(quiz.sourceDocumentName);
            setDraftDuration(quiz.durationMinutes);
            setDurationFromPaper(Boolean(quiz.durationFromPaper));
            setDraftCurriculumId(quiz.curriculumId);
            setDraftSubjectId(quiz.subjectId);
            setDraftGroupId(quiz.groupId ?? "");
            setRenderedPages([]);
            setDraftModelUsed(null);
            setDraftDisabledIds(quiz.disabledQuestionIds ?? []);
            setDraftQuestions(loaded);
          }
        } else if (next.editor && lastDraftRef.current) {
          const snap = lastDraftRef.current;
          setDraftQuizId(snap.draftQuizId);
          setDraftTitle(snap.draftTitle);
          setDraftPaperMeta(snap.draftPaperMeta);
          setDraftSyllabus(snap.draftSyllabus);
          setDraftSourceName(snap.draftSourceName);
          setDraftDuration(snap.draftDuration);
          setDurationFromPaper(snap.durationFromPaper);
          setDraftModelUsed(snap.draftModelUsed);
          setDraftCurriculumId(snap.draftCurriculumId);
          setDraftSubjectId(snap.draftSubjectId);
          setDraftGroupId(snap.draftGroupId);
          setRenderedPages(snap.renderedPages);
          setDraftDisabledIds(snap.draftDisabledIds);
          setDraftQuestions(snap.draftQuestions);
        }
      }
    }

    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  function handleTabChange(nextTab: TabId) {
    if (nextTab === tab) return;
    if (nextTab !== "documents") setDocPracticeSession(null);
    setTab(nextTab);
    pushWorkspaceUrl({
      tab: nextTab,
      editor: nextTab === "build" && draftQuestions !== null,
      quizId: nextTab === "build" && draftQuestions !== null ? draftQuizId : null,
      folder: nextTab === "past_papers" ? pastPapersFolder : nextTab === "syllabi" ? syllabiFolder : null,
      readerId:
        nextTab === "documents"
          ? myDocReaderId
          : nextTab === "past_papers"
            ? pastPaperReaderId
            : nextTab === "syllabi"
              ? syllabusReaderId
              : null,
      deckId: nextTab === "flashcards" ? flashcardDeckId : null,
      studyMode: nextTab === "flashcards" ? flashcardStudyMode : false,
    });
  }

  /** After Make flashcards: clear the ticks and offer to open the deck the cards went into. */
  function handleFlashcardsMade(deck: FlashcardDeck, added: number, skipped: number) {
    setSelectedBankIds(new Set());
    const openDeck = {
      label: "Open deck",
      onClick: () => {
        setTab("flashcards");
        handleOpenFlashcardDeck(deck.id, false);
      },
    };
    if (added === 0) {
      toast(`Those questions are already in “${deck.title}”.`, { action: openDeck });
      return;
    }
    const already = skipped > 0 ? ` ${skipped} ${skipped === 1 ? "was" : "were"} already there.` : "";
    toast.success(`Added ${added} ${added === 1 ? "card" : "cards"} to “${deck.title}”.${already}`, { action: openDeck });
  }

  function handleOpenFlashcardDeck(nextDeckId: string | null, nextStudyMode: boolean) {
    setFlashcardDeckId(nextDeckId);
    setFlashcardStudyMode(nextStudyMode);
    pushWorkspaceUrl({
      tab: "flashcards",
      editor: false,
      quizId: null,
      folder: null,
      readerId: null,
      deckId: nextDeckId,
      studyMode: nextStudyMode,
    });
  }

  function handleMyDocReaderChange(next: string | null) {
    setMyDocReaderId(next);
    pushWorkspaceUrl({
      tab: "documents",
      editor: false,
      quizId: null,
      folder: null,
      readerId: next,
    });
  }

  function handlePastPapersFolderChange(next: FolderRef | null) {
    setPastPapersFolder(next);
    setPastPaperReaderId(null);
    pushWorkspaceUrl({
      tab: "past_papers",
      editor: false,
      quizId: null,
      folder: next,
      readerId: null,
    });
  }

  function handlePastPaperReaderChange(next: string | null) {
    setPastPaperReaderId(next);
    pushWorkspaceUrl({
      tab: "past_papers",
      editor: false,
      quizId: null,
      folder: pastPapersFolder,
      readerId: next,
    });
  }

  function handleSyllabiFolderChange(next: FolderRef | null) {
    setSyllabiFolder(next);
    setSyllabusReaderId(null);
    pushWorkspaceUrl({
      tab: "syllabi",
      editor: false,
      quizId: null,
      folder: next,
      readerId: null,
    });
  }

  function handleSyllabusReaderChange(next: string | null) {
    setSyllabusReaderId(next);
    pushWorkspaceUrl({
      tab: "syllabi",
      editor: false,
      quizId: null,
      folder: syllabiFolder,
      readerId: next,
    });
  }

  const myDocuments = useMemo<MyDocumentEntry[]>(() => {
    const libraryByName = new Map(libraryDocuments.map((item) => [item.name.trim().toLowerCase(), item]));
    return uploads
      .filter((item) => !item.hiddenFromMyDocuments)
      .map((item) => {
        const match = libraryByName.get(item.name.trim().toLowerCase());
        const folderOverride = paperFolders[item.id];
        return {
          ...item,
          curriculumId: folderOverride?.curriculumId ?? match?.curriculumId ?? "",
          subjectId: folderOverride?.subjectId ?? match?.subjectId ?? "",
          ...(match?.markSchemeUrl ? { markSchemeUrl: match.markSchemeUrl, markSchemeName: match.markSchemeName } : {}),
        };
      });
  }, [uploads, libraryDocuments, paperFolders]);

  const savedDocumentNames = useMemo(
    () => new Set(myDocuments.map((item) => item.name.trim().toLowerCase())),
    [myDocuments],
  );

  // A student's lesson and tutor files open by their link, like Thanodi's past papers: no re-uploading.
  const studentFileDocuments = useMemo<PickableDocument[]>(
    () =>
      (studentFiles ?? []).flatMap((file) =>
        file.url
          ? [
              {
                id: file.id,
                name: file.documentName,
                kind: file.kind === "img" ? ("photo" as const) : ("pdf" as const),
                addedAt: new Date(file.addedAt).toISOString(),
                pageCount: file.pageCount ?? 1,
                source: "library" as const,
                url: file.url,
                note: file.meta,
                curriculumId: file.curriculumId,
                subjectId: file.subjectId,
              },
            ]
          : [],
      ),
    [studentFiles],
  );

  const isStudentFile = (documentId: string) => studentFileDocuments.some((doc) => doc.id === documentId);

  const allDocuments = useMemo<PickableDocument[]>(() => {
    const uploaded: PickableDocument[] = myDocuments.map((item) => ({
      ...item,
      hasStoredMarkScheme: Boolean(item.hasMarkScheme),
    }));
    const library: PickableDocument[] = [...libraryDocuments, ...studentFileDocuments]
      .filter((item) => !savedDocumentNames.has(item.name.trim().toLowerCase()))
      .map((item) => ({ ...item }));
    return sortDocuments([...uploaded, ...library]);
  }, [myDocuments, libraryDocuments, studentFileDocuments, savedDocumentNames]);

  const docSourceCounts = useMemo(
    () => ({
      all: allDocuments.length,
      uploads: allDocuments.filter((d) => d.source === "upload").length,
      past_papers: allDocuments.filter((d) => isPastPaperDoc(d)).length,
      resources: allDocuments.filter((d) => d.source === "library" && !isPastPaperDoc(d)).length,
    }),
    [allDocuments],
  );

  const filteredDocuments = useMemo(() => {
    const bySource = allDocuments.filter((doc) => {
      if (docSourceFilter === "uploads") return doc.source === "upload";
      if (docSourceFilter === "past_papers") return isPastPaperDoc(doc);
      if (docSourceFilter === "resources") return doc.source === "library" && !isPastPaperDoc(doc);
      return true;
    });
    return searchDocuments(bySource, docQuery);
  }, [allDocuments, docSourceFilter, docQuery]);

  const pagedDocuments = useMemo(
    () => paginateItems(filteredDocuments, docPage, DOCS_PER_PAGE),
    [filteredDocuments, docPage],
  );

  // Pre-select a document when linked from /tutor/resources?doc=... or the whiteboard Documents tab
  const preselectedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!initialDocId || preselectedRef.current === initialDocId) return;
    const matchIdx = allDocuments.findIndex((doc) => doc.id === initialDocId);
    if (matchIdx === -1) return;
    preselectedRef.current = initialDocId;
    void pickDocument(allDocuments[matchIdx], { jumpToPage: Math.floor(matchIdx / DOCS_PER_PAGE) + 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDocId, allDocuments]);

  const draftCurriculum = draftCurriculumId ? getCurriculum(draftCurriculumId) : undefined;

  function handleDraftCurriculumChange(nextId: string) {
    if (nextId === NONE_OPTION || !nextId) {
      setDraftCurriculumId("");
      setDraftSubjectId("");
      setDraftSyllabus(null);
      setDraftQuestions(
        (prev) =>
          prev?.map((q) => ({
            ...q,
            curriculumId: "",
            subjectId: "",
            syllabusId: undefined,
            syllabusCode: undefined,
            componentId: undefined,
            componentName: undefined,
          })) ?? null,
      );
      return;
    }
    const nextCurriculum = getCurriculum(nextId);
    const nextSubjectId =
      nextCurriculum && nextCurriculum.subjects.some((s) => s.id === draftSubjectId)
        ? draftSubjectId
        : (nextCurriculum?.subjects[0]?.id ?? "");
    setDraftCurriculumId(nextId);
    setDraftSubjectId(nextSubjectId);
    const matched = matchSyllabusForPaper(allSyllabi, {
      curriculumId: nextId,
      subjectId: nextSubjectId,
    });
    setDraftSyllabus(matched);
    setDraftQuestions(
      (prev) =>
        prev?.map((q) => ({
          ...q,
          curriculumId: nextId,
          subjectId: nextSubjectId,
          syllabusId: matched?.syllabus.id,
          syllabusCode: matched?.syllabus.code,
          componentId: matched?.component?.id,
          componentName: matched?.component?.name,
        })) ?? null,
    );
  }

  function handleDraftSubjectChange(nextSubjectId: string) {
    setDraftSubjectId(nextSubjectId);
    const matched = draftCurriculumId
      ? matchSyllabusForPaper(allSyllabi, {
          curriculumId: draftCurriculumId,
          subjectId: nextSubjectId,
        })
      : null;
    setDraftSyllabus(matched);
    setDraftQuestions(
      (prev) =>
        prev?.map((q) => ({
          ...q,
          curriculumId: draftCurriculumId,
          subjectId: nextSubjectId,
          syllabusId: matched?.syllabus.id,
          syllabusCode: matched?.syllabus.code,
          componentId: matched?.component?.id,
          componentName: matched?.component?.name,
        })) ?? null,
    );
  }

  function officialTopicsForQuestion(question: QuizQuestion): string[] | undefined {
    const byId = question.syllabusId ? allSyllabi.find((s) => s.id === question.syllabusId) : undefined;
    if (byId) {
      const comp = question.componentId
        ? byId.components.find((c) => c.id === question.componentId)
        : question.componentName
          ? byId.components.find((c) => c.name === question.componentName)
          : undefined;
      return topicsForMatchedSyllabus({ syllabus: byId, component: comp }).map((t) => t.label);
    }
    if (!question.syllabusCode && !question.curriculumId && !question.subjectId) {
      return draftSyllabus ? topicsForMatchedSyllabus(draftSyllabus).map((t) => t.label) : undefined;
    }
    const matched = matchSyllabusForPaper(allSyllabi, {
      paperCode: question.syllabusCode,
      curriculumId: question.curriculumId || draftCurriculumId,
      subjectId: question.subjectId || draftSubjectId,
      paperName: question.componentName,
    });
    return matched ? topicsForMatchedSyllabus(matched).map((t) => t.label) : undefined;
  }

  async function pickDocument(doc: PickableDocument, options?: { jumpToPage?: number }) {
    setLoadingSourceId(doc.id);
    setSplitError(null);
    try {
      let blob: Blob;
      if (doc.source === "upload") {
        const stored = await uploadFile(tutorId, doc.id);
        if (!stored) throw new Error("We couldn’t find that uploaded file on this device.");
        blob = stored;
      } else if (doc.url) {
        const response = await fetch(doc.url);
        if (!response.ok) throw new Error("Couldn’t load that document.");
        blob = await response.blob();
      } else {
        throw new Error("That document has no file attached.");
      }

      let totalPages = doc.pageCount || 1;
      if (doc.kind === "pdf") {
        const inspected = await inspectPdfBytes(new Uint8Array(await blob.arrayBuffer()));
        totalPages = inspected.pageCount;
      }

      if (options?.jumpToPage !== undefined) {
        setDocSourceFilter("all");
        setDocPage(options.jumpToPage);
      }
      setSelectedSource({ document: doc, fileBlob: blob, totalPages });
      const defaultEnd = Math.min(totalPages, MAX_SPLIT_PAGES);
      setPagesInput(defaultEnd === 1 ? "1" : `1-${defaultEnd}`);
      if (doc.markSchemeUrl && doc.markSchemeName) {
        setMarkScheme({ mode: "linked", name: doc.markSchemeName, url: doc.markSchemeUrl });
      } else if (doc.source === "upload" && doc.hasStoredMarkScheme) {
        const storedMs = await uploadMarkSchemeFile(tutorId, doc.id);
        setMarkScheme(
          storedMs
            ? { mode: "file", name: doc.markSchemeName ?? documentName(storedMs.name), file: storedMs }
            : { mode: "none" },
        );
      } else {
        setMarkScheme({ mode: "none" });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t open that document.");
    } finally {
      setLoadingSourceId(null);
    }
  }

  async function handleDirectPaperUpload(file: File, markSchemeFile?: File) {
    const kind = uploadKind(file);
    if (kind !== "pdf" && kind !== "photo") {
      toast.error("Choose a PDF or a photo of a past paper or worksheet.");
      return;
    }
    if (file.size > MAX_OPEN_BYTES) {
      toast.error("That file is over 100 MB. Try a smaller PDF or photo.");
      return;
    }
    if (markSchemeFile) {
      const msKind = uploadKind(markSchemeFile);
      if (msKind !== "pdf" && msKind !== "photo") {
        toast.error("Choose a PDF or photo for the mark scheme.");
        return;
      }
      if (markSchemeFile.size > MAX_OPEN_BYTES) {
        toast.error("That mark scheme file is over 100 MB. Try a smaller file.");
        return;
      }
    }

    setLoadingSourceId("uploading");
    setSplitError(null);
    try {
      const name = documentName(file.name);
      const msName = markSchemeFile ? documentName(markSchemeFile.name) : undefined;
      let totalPages = 1;
      let thumbnail: string | null = null;
      if (kind === "pdf") {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const pdf = await openPdf(bytes);
        try {
          totalPages = pdf.numPages;
          thumbnail = (await renderThumbnail(pdf, 1)).dataURL;
        } finally {
          void pdf.destroy();
        }
      } else {
        thumbnail = await photoThumbnail(file).catch(() => null);
      }

      // Also save to the tutor's Documents store so it shows up in My documents and the whiteboard Documents tab.
      await keepUpload(tutorId, file, {
        name,
        kind,
        pageCount: totalPages,
        thumbnail,
        origin: "upload",
        ...(markSchemeFile && msName ? { markScheme: { file: markSchemeFile, name: msName } } : {}),
      });

      const doc: PickableDocument = {
        id: `local-${Date.now().toString(36)}`,
        name,
        kind,
        addedAt: new Date().toISOString(),
        pageCount: totalPages,
        source: "upload",
        note: "Uploaded on this device",
        thumbnail,
        curriculumId: "",
        subjectId: "",
        ...(markSchemeFile && msName ? { hasStoredMarkScheme: true, markSchemeName: msName } : {}),
      };
      setSelectedSource({ document: doc, fileBlob: file, totalPages });
      const defaultEnd = Math.min(totalPages, MAX_SPLIT_PAGES);
      setPagesInput(defaultEnd === 1 ? "1" : `1-${defaultEnd}`);
      setMarkScheme(
        markSchemeFile && msName ? { mode: "file", name: msName, file: markSchemeFile } : { mode: "none" },
      );
      setDocPage(1);
      toast.success(
        markSchemeFile
          ? `Loaded “${name}” with its mark scheme (${totalPages === 1 ? "1 page" : `${totalPages} pages`}).`
          : `Loaded “${name}” (${totalPages === 1 ? "1 page" : `${totalPages} pages`}).`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t read that file.");
    } finally {
      setLoadingSourceId(null);
    }
  }

  function handleMarkSchemeUpload(file: File) {
    const kind = uploadKind(file);
    if (kind !== "pdf" && kind !== "photo") {
      toast.error("Choose a PDF or photo for the mark scheme.");
      return;
    }
    setMarkScheme({ mode: "file", name: documentName(file.name), file });
  }

  async function handleAddPastPaperToDocuments(
    doc: PastPaperEntry,
    targetCurriculumId: string,
    targetSubjectId: string,
    options?: { silent?: boolean },
  ) {
    if (savedDocumentNames.has(doc.name.trim().toLowerCase())) {
      if (!options?.silent) toast(`“${doc.name}” is already in My documents.`);
      return;
    }
    if (!doc.url) {
      if (!options?.silent) toast.error("That past paper has no file attached.");
      return;
    }

    try {
      const response = await fetch(doc.url);
      if (!response.ok) throw new Error("Couldn’t download that past paper.");
      const blob = await response.blob();
      const mime = blob.type || (doc.kind === "photo" ? "image/png" : "application/pdf");
      const ext = doc.kind === "photo" ? (mime.includes("jpeg") ? "jpg" : mime.includes("webp") ? "webp" : "png") : "pdf";
      const safeFileName = `${doc.name.replace(/[^a-zA-Z0-9._ -]+/g, "-").trim() || doc.id}.${ext}`;
      const file = new File([blob], safeFileName, { type: mime });

      // Also bundle the official mark scheme into My documents if attached to this library paper
      let markSchemePayload: { file: File; name: string } | undefined;
      if (doc.markSchemeUrl) {
        try {
          const msResp = await fetch(doc.markSchemeUrl);
          if (msResp.ok) {
            const msBlob = await msResp.blob();
            const msMime = msBlob.type || "application/pdf";
            const msName = doc.markSchemeName || `${doc.name} · Mark scheme`;
            const msFileName = `${msName.replace(/[^a-zA-Z0-9._ -]+/g, "-").trim() || `${doc.id}-ms`}.pdf`;
            markSchemePayload = {
              file: new File([msBlob], msFileName, { type: msMime }),
              name: msName,
            };
          }
        } catch {
          // Proceed even if mark scheme couldn't be fetched
        }
      }

      let totalPages = doc.pageCount || 1;
      let thumbnail = doc.thumbnail ?? null;
      if (doc.kind === "pdf") {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const pdf = await openPdf(bytes);
        try {
          totalPages = pdf.numPages;
          if (!thumbnail) thumbnail = (await renderThumbnail(pdf, 1)).dataURL;
        } finally {
          void pdf.destroy();
        }
      } else if (!thumbnail) {
        thumbnail = await photoThumbnail(file).catch(() => null);
      }

      await keepUpload(tutorId, file, {
        name: doc.name,
        kind: doc.kind,
        pageCount: totalPages,
        thumbnail,
        origin: "past_paper",
        ...(markSchemePayload ? { markScheme: markSchemePayload } : {}),
      });
      const fresh = await listUploads(tutorId);
      const saved = fresh.find((item) => item.name.trim().toLowerCase() === doc.name.trim().toLowerCase());
      if (saved) {
        setPaperFolders((prev) => {
          const next = { ...prev, [saved.id]: { curriculumId: targetCurriculumId, subjectId: targetSubjectId } };
          try {
            window.localStorage.setItem(`thanodi-past-paper-folders:${tutorId}`, JSON.stringify(next));
          } catch {
            // ignore quota errors
          }
          return next;
        });
      }
      if (!options?.silent) {
        toast.success(`Added “${doc.name}” to My documents — ready for Practice or Exam mode.`);
      }
    } catch (error) {
      if (!options?.silent) {
        toast.error(error instanceof Error ? error.message : "Couldn’t add that past paper to My documents.");
      }
    }
  }

  async function handleAddSyllabusToDocuments(syllabus: OfficialSyllabus, options?: { silent?: boolean }) {
    const years =
      syllabus.examYears && !syllabus.title.toLowerCase().includes(syllabus.examYears.toLowerCase())
        ? ` (${syllabus.examYears})`
        : "";
    const docName = `${syllabus.title}${years}`;
    if (
      savedDocumentNames.has(docName.trim().toLowerCase()) ||
      savedDocumentNames.has(syllabus.title.trim().toLowerCase())
    ) {
      if (!options?.silent) toast(`“${docName}” is already in My documents.`);
      return;
    }

    try {
      const { bytes } = await loadSyllabusPdfBytes(syllabus);
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const safeFileName = `${syllabus.code}-${syllabus.subjectName}-${syllabus.examYears || "syllabus"}`
        .replace(/[^a-zA-Z0-9._-]+/g, "-")
        .replace(/-+/g, "-");
      const file = new File([copy], `${safeFileName}.pdf`, { type: "application/pdf" });

      let totalPages = 1;
      let thumbnail: string | null = null;
      const pdf = await openPdf(new Uint8Array(copy));
      try {
        totalPages = pdf.numPages;
        thumbnail = (await renderThumbnail(pdf, 1)).dataURL;
      } finally {
        void pdf.destroy();
      }

      await keepUpload(tutorId, file, {
        name: docName,
        kind: "pdf",
        pageCount: totalPages,
        thumbnail,
        origin: "syllabus",
      });
      if (!options?.silent) toast.success(`Added “${docName}” to My documents.`);
    } catch (error) {
      if (!options?.silent) {
        toast.error(error instanceof Error ? error.message : "Couldn’t add that syllabus to My documents.");
      }
    }
  }

  async function handleUploadToMyDocuments(file: File, markSchemeFile?: File) {
    const kind = uploadKind(file);
    if (kind !== "pdf" && kind !== "photo") {
      toast.error("Choose a PDF or a photo to upload.");
      return;
    }
    if (file.size > MAX_OPEN_BYTES) {
      toast.error("That file is over 100 MB. Try a smaller PDF or photo.");
      return;
    }
    if (markSchemeFile) {
      const msKind = uploadKind(markSchemeFile);
      if (msKind !== "pdf" && msKind !== "photo") {
        toast.error("Choose a PDF or photo for the mark scheme.");
        return;
      }
      if (markSchemeFile.size > MAX_OPEN_BYTES) {
        toast.error("That mark scheme file is over 100 MB. Try a smaller file.");
        return;
      }
    }

    try {
      const name = documentName(file.name);
      const msName = markSchemeFile ? documentName(markSchemeFile.name) : undefined;
      let totalPages = 1;
      let thumbnail: string | null = null;
      if (kind === "pdf") {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const pdf = await openPdf(bytes);
        try {
          totalPages = pdf.numPages;
          thumbnail = (await renderThumbnail(pdf, 1)).dataURL;
        } finally {
          void pdf.destroy();
        }
      } else {
        thumbnail = await photoThumbnail(file).catch(() => null);
      }

      await keepUpload(tutorId, file, {
        name,
        kind,
        pageCount: totalPages,
        thumbnail,
        origin: "upload",
        ...(markSchemeFile && msName ? { markScheme: { file: markSchemeFile, name: msName } } : {}),
      });
      toast.success(
        markSchemeFile
          ? `Uploaded “${name}” with its mark scheme to My documents.`
          : `Uploaded “${name}” to My documents.`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t upload that document.");
    }
  }

  async function handleRemoveFromMyDocuments(doc: MyDocumentEntry) {
    const removed = await removeUpload(tutorId, doc.id);
    if (myDocReaderId === doc.id) handleMyDocReaderChange(null);
    toast(`Removed “${doc.name}” from My documents`, {
      action: removed
        ? {
            label: "Undo",
            onClick: () => void restoreUpload(removed),
          }
        : undefined,
    });
  }

  /**
   * Opens any saved past paper or uploaded PDF/photo in My documents directly inside Practice / Exam mode:
   * reuses a matching saved quiz if one already exists, otherwise runs our instant crop-only question &
   * mark-scheme splitter (falling back cleanly to page-by-page sheets for image-only scans).
   */
  async function handlePracticeDocument(doc: PracticeDocument) {
    setPracticingDocId(doc.id);
    try {
      const normalizedDocName = doc.name.trim().toLowerCase();
      const existingQuiz = savedQuizzes.find(
        (q) => q.sourceDocumentName.trim().toLowerCase() === normalizedDocName,
      );
      if (existingQuiz) {
        const byId = new Map(bankQuestions.map((q) => [q.id, q]));
        const resolved = existingQuiz.questionIds
          .map((id) => byId.get(id))
          .filter((q): q is QuizQuestion => Boolean(q));
        const active = activeQuizQuestions(resolved, existingQuiz.disabledQuestionIds);
        if (active.length > 0) {
          setDocPracticeSession({ quiz: existingQuiz, questions: active });
          return;
        }
      }

      // Saved documents are on this device; a student's lesson and tutor files load from their link.
      let file: Blob | null | undefined = await uploadFile(tutorId, doc.id);
      if (!file && doc.url) {
        const response = await fetch(doc.url);
        if (response.ok) file = await response.blob();
      }
      if (!file) {
        toast.error(
          doc.url
            ? "Couldn’t load that file. Check your connection and try again."
            : "Couldn’t load that file from this browser. Try re-adding it from Past papers.",
        );
        return;
      }

      const now = new Date().toISOString();
      let questions: QuizQuestion[] = [];
      let resolvedCurriculumId = doc.curriculumId || "";
      let resolvedSubjectId = doc.subjectId || "";
      let resolvedDuration: number | null = null;
      let resolvedTitle = doc.name;

      if (doc.kind === "pdf") {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const { pageCount } = await inspectPdfBytes(bytes);
        const pageNumbers = Array.from({ length: Math.min(pageCount, MAX_SPLIT_PAGES) }, (_, i) => i + 1);

        // Load optional attached mark scheme (from IndexedDB or linked library URL)
        let msPdfBytes: Uint8Array | null = null;
        let msTextPages: PdfPageTextLayout[] | undefined;
        const storedMs = await uploadMarkSchemeFile(tutorId, doc.id);
        if (storedMs && uploadKind(storedMs) === "pdf") {
          msPdfBytes = new Uint8Array(await storedMs.arrayBuffer());
        } else if (doc.markSchemeUrl) {
          try {
            const resp = await fetch(doc.markSchemeUrl);
            if (resp.ok) msPdfBytes = new Uint8Array(await resp.arrayBuffer());
          } catch {
            // continue without mark scheme
          }
        }
        if (msPdfBytes) {
          try {
            const msMeta = await inspectPdfBytes(msPdfBytes);
            const allMsPages = Array.from({ length: Math.min(msMeta.pageCount, 30) }, (_, i) => i + 1);
            msTextPages = await extractPdfTextPages(msPdfBytes, allMsPages);
          } catch {
            msTextPages = undefined;
          }
        }

        const rendered = await renderPaperPdfPages(bytes, pageNumbers);
        const pageMap = new Map<number, RenderedPaperPage>(rendered.map((p) => [p.pageNumber, p]));
        const textPages = await extractPdfTextPages(bytes, pageNumbers);

        const fileHints = parsePaperMetadataFromFileName(doc.name);
        const sourcePreMatch =
          fileHints.paperCode || resolvedCurriculumId
            ? matchSyllabusForPaper(allSyllabi, {
                paperCode: fileHints.paperCode,
                curriculumId: resolvedCurriculumId || undefined,
                subjectId: resolvedSubjectId || undefined,
                paperName: fileHints.paperName ?? doc.name,
              })
            : null;
        const fallbackTopics = syllabusTopicsFor(resolvedCurriculumId, resolvedSubjectId).map((label) => ({
          label,
          title: label,
        }));

        const localResult = splitPaperWithoutAi({
          pages: textPages,
          markSchemePages: msTextPages,
          tutorId,
          curriculumId: resolvedCurriculumId,
          subjectId: resolvedSubjectId,
          sourceDocumentId: doc.id,
          sourceDocumentName: doc.name,
          syllabi: allSyllabi,
          fallbackMatch: sourcePreMatch,
          fallbackTopics,
        });

        const postMatch = localResult.matchedSyllabus ?? sourcePreMatch;
        resolvedCurriculumId = postMatch?.syllabus.curriculumId ?? resolvedCurriculumId;
        resolvedSubjectId = postMatch?.syllabus.subjectId ?? resolvedSubjectId;
        resolvedDuration = localResult.durationMinutes ?? postMatch?.component?.durationMinutes ?? null;
        // A file opened from its link (a student's lesson or tutor file) keeps its own name; a saved paper
        // takes the title printed on it.
        resolvedTitle = (doc.url ? doc.name : localResult.paperTitle) || doc.name;

        if (localResult.questions.length > 0) {
          const neededMsPages = [
            ...new Set(localResult.questions.flatMap((q) => (q.markSchemeCrops ?? []).map((c) => c.page))),
          ].sort((a, b) => a - b);
          const msPageMap = new Map<number, RenderedPaperPage>();
          if (msPdfBytes && neededMsPages.length > 0) {
            const renderedMs = await renderPaperPdfPages(new Uint8Array(msPdfBytes), neededMsPages);
            for (const p of renderedMs) msPageMap.set(p.pageNumber, p);
          }

          for (const question of localResult.questions) {
            const { cropPages, cropDataUrl } = await cropQuestionPages(question.crops, pageMap);
            const msCropped =
              question.markSchemeCrops && question.markSchemeCrops.length > 0 && msPageMap.size > 0
                ? await cropQuestionPages(question.markSchemeCrops, msPageMap)
                : { cropPages: [], cropDataUrl: undefined };

            questions.push({
              ...question,
              sourceDocumentName: resolvedTitle,
              cropPages,
              cropDataUrl,
              ...(msCropped.cropPages.length > 0
                ? {
                    markSchemeCropPages: msCropped.cropPages,
                    markSchemeCropDataUrl: msCropped.cropDataUrl,
                  }
                : {}),
            });
          }
        } else {
          // Scanned / non-numbered fallback: one write-on-paper sheet per page
          questions = rendered.map((page, idx) => ({
            id: `doc-q-${doc.id}-${idx + 1}`,
            tutorId,
            number: String(idx + 1),
            type: "long" as const,
            promptText: "",
            options: [],
            marks: 5,
            topic: `Page ${page.pageNumber}`,
            curriculumId: resolvedCurriculumId,
            subjectId: resolvedSubjectId,
            answer: "",
            answerExplanation: "",
            answerSource: "tutor" as const,
            answerConfirmed: true,
            crops: [{ page: page.pageNumber, ymin: 0, xmin: 0, ymax: 1000, xmax: 1000 }],
            cropDataUrl: page.cropSourceUrl,
            cropPages: [{ page: page.pageNumber, dataUrl: page.cropSourceUrl }],
            sourceDocumentId: doc.id,
            sourceDocumentName: resolvedTitle,
            createdAt: now,
            updatedAt: now,
          }));
        }
      } else {
        const rendered = await renderPaperPhoto(file);
        const firstPage = rendered[0];
        if (!firstPage) {
          toast.error("Couldn’t render that photo.");
          return;
        }
        questions = [
          {
            id: `doc-q-${doc.id}-1`,
            tutorId,
            number: "1",
            type: "long",
            promptText: "",
            options: [],
            marks: 5,
            topic: doc.name,
            curriculumId: resolvedCurriculumId,
            subjectId: resolvedSubjectId,
            answer: "",
            answerExplanation: "",
            answerSource: "tutor",
            answerConfirmed: true,
            crops: [{ page: 1, ymin: 0, xmin: 0, ymax: 1000, xmax: 1000 }],
            cropDataUrl: firstPage.cropSourceUrl,
            cropPages: [{ page: 1, dataUrl: firstPage.cropSourceUrl }],
            sourceDocumentId: doc.id,
            sourceDocumentName: doc.name,
            createdAt: now,
            updatedAt: now,
          },
        ];
      }

      const paperQuiz: SavedQuiz = {
        id: `doc-practice-${doc.id}`,
        tutorId,
        title: resolvedTitle,
        curriculumId: resolvedCurriculumId,
        subjectId: resolvedSubjectId,
        sourceDocumentName: doc.name,
        durationMinutes: recommendedQuizMinutes(questions, resolvedDuration),
        durationFromPaper: resolvedDuration !== null,
        questionIds: questions.map((q) => q.id),
        createdAt: now,
        updatedAt: now,
      };
      setDocPracticeSession({ quiz: paperQuiz, questions });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t open that paper in Practice mode.");
    } finally {
      setPracticingDocId(null);
    }
  }

  const parsedSelectedPages = useMemo(() => {
    if (!selectedSource) return null;
    if (selectedSource.document.kind === "photo") return [1];
    return parsePageList(pagesInput, selectedSource.totalPages);
  }, [selectedSource, pagesInput]);

  async function splitPaperWithGemini() {
    if (!selectedSource) return;
    const pages = parsedSelectedPages;
    if (!pages || pages.length === 0) {
      setSplitError(`Enter page numbers between 1 and ${selectedSource.totalPages}, like 1-3 or 1, 2, 4.`);
      return;
    }
    if (pages.length > MAX_SPLIT_PAGES) {
      setSplitError(`Split up to ${MAX_SPLIT_PAGES} pages at a time (currently ${pages.length} selected).`);
      return;
    }

    setSplitError(null);
    setSplittingEngine("gemini");
    setSplittingStatus(`Rendering ${pages.length === 1 ? "1 page" : `${pages.length} pages`}…`);

    try {
      // 1. Render chosen paper pages in the browser (works for digital PDFs, scanned PDFs & photos)
      const rendered =
        selectedSource.document.kind === "pdf"
          ? await renderPaperPdfPages(
              new Uint8Array(await selectedSource.fileBlob.arrayBuffer()),
              pages,
              (doneCount, totalCount) => setSplittingStatus(`Rendering page ${doneCount} of ${totalCount}…`),
            )
          : await renderPaperPhoto(selectedSource.fileBlob);

      // 2. Render optional mark scheme pages
      let markSchemePages: { pageNumber: number; dataUrl: string }[] = [];
      if (markScheme.mode === "linked") {
        setSplittingStatus("Reading linked mark scheme…");
        const res = await fetch(markScheme.url);
        if (res.ok) {
          markSchemePages = await renderMarkSchemePages(new Uint8Array(await res.arrayBuffer()));
        }
      } else if (markScheme.mode === "file") {
        setSplittingStatus("Reading uploaded mark scheme…");
        const msKind = uploadKind(markScheme.file);
        if (msKind === "pdf") {
          markSchemePages = await renderMarkSchemePages(new Uint8Array(await markScheme.file.arrayBuffer()));
        } else {
          const photoPages = await renderPaperPhoto(markScheme.file);
          markSchemePages = photoPages.map((p) => ({ pageNumber: p.pageNumber, dataUrl: p.aiDataUrl }));
        }
      }

      // 3. Auto-detect any official syllabus from filename/folder, then send batches of up to 6 pages to /api/quizzes/split
      const fileHints = parsePaperMetadataFromFileName(selectedSource.document.name);
      const sourceCurriculumId = selectedSource.document.curriculumId || "";
      const sourceSubjectId = selectedSource.document.subjectId || "";
      const sourcePreMatch =
        fileHints.paperCode || sourceCurriculumId
          ? matchSyllabusForPaper(allSyllabi, {
              paperCode: fileHints.paperCode,
              curriculumId: sourceCurriculumId || undefined,
              subjectId: sourceSubjectId || undefined,
              paperName: fileHints.paperName ?? selectedSource.document.name,
            })
          : null;
      const preMatchTopics = sourcePreMatch ? topicsForMatchedSyllabus(sourcePreMatch) : [];
      const officialTopicsPayload = preMatchTopics.map((t) => ({
        label: t.label,
        ...(t.objectives && t.objectives.length > 0 ? { objectives: t.objectives } : {}),
      }));
      const componentLabelPayload = sourcePreMatch
        ? [sourcePreMatch.syllabus.code, sourcePreMatch.component?.name].filter(Boolean).join(" · ")
        : undefined;

      const batches = batchPages(
        rendered.map((p) => p.pageNumber),
        PAGES_PER_SPLIT_BATCH,
      );
      const pageMap = new Map(rendered.map((page) => [page.pageNumber, page]));
      const allRawQuestions: SplitPaperResult["questions"] = [];
      let detectedTitle: string | undefined;
      let detectedMeta: PaperMetadata = {};
      let detectedDuration: number | null = null;
      let modelUsed = "gemini";

      for (let index = 0; index < batches.length; index += 1) {
        const batch = batches[index];
        const rangeLabel = batch.length === 1 ? `page ${batch[0]}` : `pages ${batch[0]}–${batch[batch.length - 1]}`;
        setSplittingStatus(
          batches.length === 1
            ? `Asking Gemini to split ${rangeLabel} into questions…`
            : `Asking Gemini to split ${rangeLabel} (batch ${index + 1} of ${batches.length})…`,
        );

        const response = await fetch("/api/quizzes/split", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            curriculumId: sourcePreMatch?.syllabus.curriculumId ?? sourceCurriculumId,
            subjectId: sourcePreMatch?.syllabus.subjectId ?? sourceSubjectId,
            mode: splitMode,
            officialTopics: officialTopicsPayload.length > 0 ? officialTopicsPayload : undefined,
            componentLabel: componentLabelPayload,
            paperPages: batch.map((pageNumber) => ({
              pageNumber,
              dataUrl: pageMap.get(pageNumber)!.aiDataUrl,
            })),
            markSchemePages,
          }),
        });

        const payload = (await response.json().catch(() => ({ ok: false, error: "Unexpected response from server." }))) as
          | ({ ok: true } & SplitPaperResult)
          | { ok: false; error: string };

        if (!response.ok || !payload.ok) {
          throw new Error(!payload.ok ? payload.error : "Gemini couldn’t split that paper.");
        }

        if (!detectedTitle && payload.paperTitle) detectedTitle = payload.paperTitle;
        if (payload.paperMeta) detectedMeta = mergePaperMetadata(detectedMeta, payload.paperMeta);
        if (detectedDuration === null && payload.durationMinutes) detectedDuration = payload.durationMinutes;
        modelUsed = payload.modelUsed;
        allRawQuestions.push(...payload.questions);
      }

      // Match official syllabus strictly from detected paper code / known folder (never force BGCSE on unrelated papers).
      const postMatch =
        detectedMeta.paperCode || fileHints.paperCode || sourceCurriculumId
          ? (matchSyllabusForPaper(allSyllabi, {
              paperCode: detectedMeta.paperCode ?? fileHints.paperCode,
              curriculumId: sourceCurriculumId || undefined,
              subjectId: sourceSubjectId || undefined,
              paperName: detectedMeta.paperName ?? detectedTitle,
            }) ?? sourcePreMatch)
          : null;

      const resolvedCurriculumId = postMatch?.syllabus.curriculumId ?? sourceCurriculumId;
      const resolvedSubjectId = postMatch?.syllabus.subjectId ?? sourceSubjectId;
      const resolvedDuration = detectedDuration ?? postMatch?.component?.durationMinutes ?? null;
      const selectedSubjectName =
        postMatch?.syllabus.subjectName ??
        (resolvedCurriculumId
          ? getCurriculum(resolvedCurriculumId)?.subjects.find((s) => s.id === resolvedSubjectId)?.name
          : undefined);
      const mergedMeta = mergePaperMetadata(
        detectedMeta,
        fileHints,
        {
          paperName: postMatch?.component?.name,
          durationMinutes: resolvedDuration,
        },
        (detectedMeta.paperCode ||
          detectedMeta.paperName ||
          detectedMeta.examYear ||
          fileHints.paperCode ||
          postMatch?.component) &&
          selectedSubjectName
          ? { subject: selectedSubjectName }
          : undefined,
      );
      // A student's lesson or tutor file keeps its own name; other papers take the title printed on them.
      const finalTitle = isStudentFile(selectedSource.document.id)
        ? selectedSource.document.name
        : formatPaperTitle(mergedMeta, detectedTitle || selectedSource.document.name);

      // 4. Normalise questions and crop every region from the crisp 1600 px rendered pages
      setSplittingStatus(`Cropping ${allRawQuestions.length} questions from the paper…`);
      const now = new Date().toISOString();
      const postOfficialTopics = postMatch ? topicsForMatchedSyllabus(postMatch).map((t) => t.label) : undefined;
      const normalized = normalizeExtractedQuestions(allRawQuestions, {
        tutorId,
        curriculumId: resolvedCurriculumId,
        subjectId: resolvedSubjectId,
        officialTopics: postOfficialTopics,
        syllabusId: postMatch?.syllabus.id,
        syllabusCode: postMatch?.syllabus.code,
        componentId: postMatch?.component?.id,
        componentName: postMatch?.component?.name,
        sourceDocumentId: selectedSource.document.id,
        sourceDocumentName: finalTitle,
        hasMarkScheme: markSchemePages.length > 0,
        pageCount: selectedSource.totalPages,
        now,
      });

      const withCrops: QuizQuestion[] = [];
      for (const question of normalized) {
        const { cropPages, cropDataUrl } = await cropQuestionPages(question.crops, pageMap);
        withCrops.push({ ...question, cropPages, cropDataUrl });
      }

      setRenderedPages(rendered);
      setDraftQuizId(null);
      setDraftPaperMeta(mergedMeta);
      setDraftSyllabus(postMatch ?? null);
      setDraftCurriculumId(resolvedCurriculumId);
      setDraftSubjectId(resolvedSubjectId);
      setDraftGroupId("");
      setDraftTitle(finalTitle);
      setDraftSourceName(finalTitle);
      setDraftDuration(recommendedQuizMinutes(withCrops, resolvedDuration));
      setDurationFromPaper(resolvedDuration !== null);
      setDraftModelUsed(modelUsed);
      setDraftDisabledIds([]);
      setDraftQuestions(withCrops);
      pushWorkspaceUrl({ tab: "build", editor: true, quizId: null, folder: null, readerId: null });

      if (withCrops.length === 0) {
        toast("Gemini didn’t spot any questions on those pages. You can add them manually below.");
      } else {
        const pending = unconfirmedCount(withCrops);
        toast.success(
          pending > 0
            ? `Split into ${withCrops.length} questions — review crops and confirm ${pending} AI-suggested ${pending === 1 ? "answer" : "answers"}.`
            : `Split into ${withCrops.length} questions with answers from the mark scheme. Review everything before saving.`,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Couldn’t split that paper.";
      setSplitError(message);
      toast.error(message);
    } finally {
      setSplittingStatus(null);
      setSplittingEngine(null);
    }
  }

  async function splitPaperLocally() {
    if (!selectedSource) return;
    const pages = parsedSelectedPages;
    if (!pages || pages.length === 0) {
      toast.error(`Enter valid page numbers between 1 and ${selectedSource.totalPages} (e.g. 1-4).`);
      return;
    }

    setSplitError(null);
    setSplittingEngine("local");
    setSplittingStatus("Reading PDF layout…");
    try {
      const isPdf = selectedSource.document.kind === "pdf";
      const pdfBytes = isPdf ? new Uint8Array(await selectedSource.fileBlob.arrayBuffer()) : null;

      // 1. Render high-res pages for crisp question cropping
      const rendered =
        isPdf && pdfBytes
          ? await renderPaperPdfPages(new Uint8Array(pdfBytes), pages, (done, total) =>
              setSplittingStatus(`Rendering page ${done} of ${total}…`),
            )
          : await renderPaperPhoto(selectedSource.fileBlob);

      const pageMap = new Map(rendered.map((page) => [page.pageNumber, page]));

      // 2. Extract PDF text coordinates (empty items for photo -> graceful 1-per-page fallback)
      const textPages: PdfPageTextLayout[] =
        isPdf && pdfBytes
          ? await extractPdfTextPages(new Uint8Array(pdfBytes), pages)
          : rendered.map((p) => ({ pageNumber: p.pageNumber, width: p.width, height: p.height, items: [] }));

      // 3. Extract optional mark scheme text coordinates if a PDF mark scheme is attached
      let msPdfBytes: Uint8Array | null = null;
      let msTextPages: PdfPageTextLayout[] = [];
      if (markScheme.mode === "linked") {
        setSplittingStatus("Reading mark scheme…");
        const res = await fetch(markScheme.url);
        if (res.ok) {
          msPdfBytes = new Uint8Array(await res.arrayBuffer());
          msTextPages = await extractPdfTextPages(new Uint8Array(msPdfBytes));
        }
      } else if (markScheme.mode === "file" && uploadKind(markScheme.file) === "pdf") {
        setSplittingStatus("Reading mark scheme…");
        msPdfBytes = new Uint8Array(await markScheme.file.arrayBuffer());
        msTextPages = await extractPdfTextPages(new Uint8Array(msPdfBytes));
      }

      // 4. Split deterministically (crop-only: crisp question + mark scheme crops, zero garbled text)
      const fileHints = parsePaperMetadataFromFileName(selectedSource.document.name);
      const sourceCurriculumId = selectedSource.document.curriculumId || "";
      const sourceSubjectId = selectedSource.document.subjectId || "";
      const sourcePreMatch =
        fileHints.paperCode || sourceCurriculumId
          ? matchSyllabusForPaper(allSyllabi, {
              paperCode: fileHints.paperCode,
              curriculumId: sourceCurriculumId || undefined,
              subjectId: sourceSubjectId || undefined,
              paperName: fileHints.paperName ?? selectedSource.document.name,
            })
          : null;
      const fallbackTopics = syllabusTopicsFor(sourceCurriculumId, sourceSubjectId).map((label) => ({
        label,
        title: label,
      }));

      const localResult = splitPaperWithoutAi({
        pages: textPages,
        markSchemePages: msTextPages,
        tutorId,
        curriculumId: sourceCurriculumId,
        subjectId: sourceSubjectId,
        sourceDocumentId: selectedSource.document.id,
        sourceDocumentName: selectedSource.document.name,
        syllabi: allSyllabi,
        fallbackMatch: sourcePreMatch,
        fallbackTopics,
      });

      const postMatch = localResult.matchedSyllabus ?? sourcePreMatch;
      const resolvedCurriculumId = postMatch?.syllabus.curriculumId ?? sourceCurriculumId;
      const resolvedSubjectId = postMatch?.syllabus.subjectId ?? sourceSubjectId;
      const resolvedDuration = localResult.durationMinutes ?? postMatch?.component?.durationMinutes ?? null;
      const selectedSubjectName =
        postMatch?.syllabus.subjectName ??
        (resolvedCurriculumId
          ? getCurriculum(resolvedCurriculumId)?.subjects.find((s) => s.id === resolvedSubjectId)?.name
          : undefined);
      const mergedMeta = mergePaperMetadata(
        localResult.paperMeta,
        fileHints,
        {
          paperName: postMatch?.component?.name,
          durationMinutes: resolvedDuration,
        },
        (localResult.paperMeta?.paperCode ||
          localResult.paperMeta?.paperName ||
          localResult.paperMeta?.examYear ||
          fileHints.paperCode ||
          postMatch?.component) &&
          selectedSubjectName
          ? { subject: selectedSubjectName }
          : undefined,
      );
      // A student's lesson or tutor file keeps its own name; other papers take the title printed on them.
      const finalTitle = isStudentFile(selectedSource.document.id)
        ? selectedSource.document.name
        : formatPaperTitle(mergedMeta, localResult.paperTitle || selectedSource.document.name);

      // 5. Render only the Mark Scheme pages referenced by matched questions (fast!)
      const neededMsPages = [
        ...new Set(localResult.questions.flatMap((q) => (q.markSchemeCrops ?? []).map((c) => c.page))),
      ].sort((a, b) => a - b);
      const msPageMap = new Map<number, RenderedPaperPage>();
      if (msPdfBytes && neededMsPages.length > 0) {
        const renderedMs = await renderPaperPdfPages(new Uint8Array(msPdfBytes), neededMsPages, (done, total) =>
          setSplittingStatus(`Cropping mark scheme ${done}/${total}…`),
        );
        for (const page of renderedMs) msPageMap.set(page.pageNumber, page);
      }

      // 6. Crop crisp question images & matching mark scheme images
      setSplittingStatus(`Cropping ${localResult.questions.length} questions…`);
      const withCrops: QuizQuestion[] = [];
      for (const question of localResult.questions) {
        const { cropPages, cropDataUrl } = await cropQuestionPages(question.crops, pageMap);
        const msCropped =
          question.markSchemeCrops && question.markSchemeCrops.length > 0 && msPageMap.size > 0
            ? await cropQuestionPages(question.markSchemeCrops, msPageMap)
            : { cropPages: [], cropDataUrl: undefined };

        withCrops.push({
          ...question,
          sourceDocumentName: finalTitle,
          cropPages,
          cropDataUrl,
          ...(msCropped.cropPages.length > 0
            ? {
                markSchemeCropPages: msCropped.cropPages,
                markSchemeCropDataUrl: msCropped.cropDataUrl,
              }
            : {}),
        });
      }

      setRenderedPages(rendered);
      setDraftQuizId(null);
      setDraftPaperMeta(mergedMeta);
      setDraftSyllabus(postMatch ?? null);
      setDraftCurriculumId(resolvedCurriculumId);
      setDraftSubjectId(resolvedSubjectId);
      setDraftGroupId("");
      setDraftTitle(finalTitle);
      setDraftSourceName(finalTitle);
      setDraftDuration(recommendedQuizMinutes(withCrops, resolvedDuration));
      setDurationFromPaper(resolvedDuration !== null);
      setDraftModelUsed("Crop-only (no AI)");
      setDraftDisabledIds([]);
      setDraftQuestions(withCrops);
      pushWorkspaceUrl({ tab: "build", editor: true, quizId: null, folder: null, readerId: null });

      if (localResult.usedPageFallback) {
        toast(
          `No selectable text found — created ${withCrops.length} page ${withCrops.length === 1 ? "crop" : "crops"}. Use Adjust crop or try Split with Gemini for scanned pages.`,
        );
      } else if (localResult.matchedMarkSchemeCount > 0) {
        toast.success(
          `Cropped ${withCrops.length} questions and paired ${localResult.matchedMarkSchemeCount} mark scheme crops (no AI).`,
        );
      } else {
        toast.success(
          `Cropped ${withCrops.length} questions without AI — adjust crops or click Re-solve with AI on any question.`,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Couldn’t split that paper locally.";
      setSplitError(message);
      toast.error(message);
    } finally {
      setSplittingStatus(null);
      setSplittingEngine(null);
    }
  }

  function startManualQuiz() {
    const now = new Date().toISOString();
    const sourceName = "Manual quiz";
    setDraftQuizId(null);
    setDraftTitle("New practice quiz");
    setDraftPaperMeta(undefined);
    setDraftSyllabus(null);
    setDraftCurriculumId("");
    setDraftSubjectId("");
    setDraftGroupId("");
    setDraftSourceName(sourceName);
    setDraftDuration(15);
    setDurationFromPaper(false);
    setDraftModelUsed(null);
    setDraftDisabledIds([]);
    setDraftQuestions([
      {
        id: `q-${crypto.randomUUID().slice(0, 12)}`,
        tutorId,
        number: "1",
        type: "long",
        promptText: "",
        options: [],
        marks: 2,
        topic: "General",
        curriculumId: "",
        subjectId: "",
        answer: "",
        answerExplanation: "",
        workedSteps: [],
        parts: [],
        answerSource: "tutor",
        answerConfirmed: true,
        crops: [],
        sourceDocumentName: sourceName,
        createdAt: now,
        updatedAt: now,
      },
    ]);
    pushWorkspaceUrl({ tab: "build", editor: true, quizId: null, folder: null, readerId: null });
  }

  function updateDraftQuestion(id: string, next: QuizQuestion) {
    setDraftQuestions((prev) => prev?.map((q) => (q.id === id ? next : q)) ?? null);
  }

  function moveDraftQuestion(index: number, direction: -1 | 1) {
    setDraftQuestions((prev) => {
      if (!prev) return null;
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      return reorderItems(prev, index, target);
    });
  }

  function reorderDraftQuestions(fromId: string, toId: string) {
    if (fromId === toId) return;
    setDraftQuestions((prev) => {
      if (!prev) return null;
      const fromIndex = prev.findIndex((q) => q.id === fromId);
      const toIndex = prev.findIndex((q) => q.id === toId);
      if (fromIndex === -1 || toIndex === -1) return prev;
      return reorderItems(prev, fromIndex, toIndex);
    });
  }

  function toggleDraftQuestionDisabled(id: string) {
    setDraftDisabledIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function renumberDraftQuestions() {
    setDraftQuestions((prev) => (prev ? renumberQuestions(prev) : null));
    toast.success("Renumbered questions in order.");
  }

  function openImportFromQuizDialog() {
    setImportSourceQuizId(ALL);
    setImportQuery("");
    setSelectedImportIds(new Set());
    setImportQuizOpen(true);
  }

  function toggleImportSelect(id: string) {
    setSelectedImportIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function addSelectedImportQuestions() {
    if (!draftQuestions) return;
    const existingIds = new Set(draftQuestions.map((q) => q.id));
    const toAdd = bankQuestions.filter((q) => selectedImportIds.has(q.id) && !existingIds.has(q.id));
    if (toAdd.length === 0) {
      toast.error("Select at least one new question to add.");
      return;
    }
    setDraftQuestions([...draftQuestions, ...toAdd]);
    setImportQuizOpen(false);
    setSelectedImportIds(new Set());
    toast.success(
      `Added ${toAdd.length} ${toAdd.length === 1 ? "question" : "questions"} to this quiz.`,
    );
  }

  function removeDraftQuestion(id: string) {
    if (!draftQuestions) return;
    const index = draftQuestions.findIndex((q) => q.id === id);
    if (index === -1) return;
    const removed = draftQuestions[index];
    const wasDisabled = draftDisabledIds.includes(id);
    setDraftQuestions(draftQuestions.filter((q) => q.id !== id));
    if (wasDisabled) {
      setDraftDisabledIds((prev) => prev.filter((item) => item !== id));
    }
    toast(`Removed question ${removed.number}`, {
      action: {
        label: "Undo",
        onClick: () => {
          setDraftQuestions((prev) => {
            if (!prev) return [removed];
            const copy = [...prev];
            copy.splice(Math.min(index, copy.length), 0, removed);
            return copy;
          });
          if (wasDisabled) {
            setDraftDisabledIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
          }
        },
      },
    });
  }

  function addBlankDraftQuestion() {
    const now = new Date().toISOString();
    const list = draftQuestions ?? [];
    const activeMatch = draftSyllabus;
    const official = activeMatch ? topicsForMatchedSyllabus(activeMatch).map((t) => t.label) : [];
    const topics = official.length > 0 ? official : syllabusTopicsFor(draftCurriculumId, draftSubjectId);
    const nextNumber = String(list.length + 1);
    const created: QuizQuestion = {
      id: `q-${crypto.randomUUID().slice(0, 12)}`,
      tutorId,
      number: nextNumber,
      type: "long",
      promptText: "",
      options: [],
      marks: 2,
      topic: topics[0] ?? "General",
      curriculumId: draftCurriculumId,
      subjectId: draftSubjectId,
      syllabusId: activeMatch?.syllabus.id,
      syllabusCode: activeMatch?.syllabus.code,
      componentId: activeMatch?.component?.id,
      componentName: activeMatch?.component?.name,
      answer: "",
      answerExplanation: "",
      answerSource: "tutor",
      answerConfirmed: true,
      crops: [],
      sourceDocumentId: selectedSource?.document.id,
      sourceDocumentName: draftSourceName || selectedSource?.document.name || "Manual question",
      createdAt: now,
      updatedAt: now,
    };
    setDraftQuestions([...list, created]);
  }

  function confirmAllAiAnswers() {
    const now = new Date().toISOString();
    setDraftQuestions(
      (prev) =>
        prev?.map((q) => (q.answerConfirmed ? q : { ...q, answerConfirmed: true, updatedAt: now })) ?? null,
    );
    toast.success("Marked all AI-suggested answers as confirmed.");
  }

  async function applyAdjustedCrops(questionId: string, boxes: CropBox[]) {
    const pageMap = new Map(renderedPages.map((p) => [p.pageNumber, p]));
    const { cropPages, cropDataUrl } = await cropQuestionPages(boxes, pageMap);
    setDraftQuestions(
      (prev) =>
        prev?.map((q) =>
          q.id === questionId ? { ...q, crops: boxes, cropPages, cropDataUrl, updatedAt: new Date().toISOString() } : q,
        ) ?? null,
    );
    toast.success("Updated the question crop.");
  }

  async function saveDraftQuizAndQuestions() {
    if (!draftQuestions || draftQuestions.length === 0) {
      toast.error("Add at least one question before saving.");
      return;
    }
    const cleanTitle = draftTitle.trim();
    if (!cleanTitle) {
      toast.error("Give this quiz a title.");
      return;
    }
    for (const q of draftQuestions) {
      const error = validateQuestionForSave(q);
      if (error) {
        toast.error(`Question ${q.number || "?"}: ${error}`);
        return;
      }
    }

    const questionIdSet = new Set(draftQuestions.map((q) => q.id));
    const cleanDisabledIds = draftDisabledIds.filter((id) => questionIdSet.has(id));
    const activeForSave = activeQuizQuestions(draftQuestions, cleanDisabledIds);
    if (activeForSave.length === 0) {
      toast.error("Enable at least one question before saving.");
      return;
    }

    setSavingDraft(true);
    try {
      const now = new Date().toISOString();
      const stamped = draftQuestions.map((q) => ({
        ...q,
        tutorId,
        curriculumId: q.curriculumId || draftCurriculumId,
        subjectId: q.subjectId || draftSubjectId,
        updatedAt: now,
      }));
      await saveQuestionsToBank(stamped);
      const activeStamped = activeQuizQuestions(stamped, cleanDisabledIds);

      const quiz: SavedQuiz = {
        id: draftQuizId ?? `quiz-${crypto.randomUUID().slice(0, 12)}`,
        tutorId,
        title: cleanTitle,
        curriculumId: draftCurriculumId,
        subjectId: draftSubjectId,
        sourceDocumentName: draftSourceName || cleanTitle,
        syllabusId: draftSyllabus?.syllabus.id,
        syllabusCode: draftSyllabus?.syllabus.code,
        componentName: draftSyllabus?.component?.name,
        paperMeta: draftPaperMeta,
        durationMinutes: Math.max(1, Math.round(draftDuration || recommendedQuizMinutes(activeStamped))),
        durationFromPaper,
        questionIds: stamped.map((q) => q.id),
        ...(cleanDisabledIds.length > 0 ? { disabledQuestionIds: cleanDisabledIds } : {}),
        ...(draftGroupId ? { groupId: draftGroupId } : {}),
        createdAt: draftQuizId
          ? (savedQuizzes.find((item) => item.id === draftQuizId)?.createdAt ?? now)
          : now,
        updatedAt: now,
      };
      await saveQuiz(quiz);
      setDraftQuizId(quiz.id);

      const remaining = unconfirmedCount(stamped);
      const qWord = stamped.length === 1 ? "question" : "questions";
      toast.success(
        remaining > 0
          ? `Saved “${cleanTitle}” and added ${stamped.length} ${qWord} to your bank (${remaining} still need answer confirmation).`
          : `Saved “${cleanTitle}” and added ${stamped.length} ${qWord} to your question bank.`,
      );
      resetDraft();
      setBankOnly(false);
      setTab("build");
      replaceWorkspaceUrl({ tab: "build", editor: false, quizId: null, folder: null, readerId: null });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t save the quiz on this device.");
    } finally {
      setSavingDraft(false);
    }
  }

  /** Saves the enabled questions of a new draft to the bank only: no quiz, so no title is needed. */
  async function saveDraftToBankOnly() {
    if (!draftQuestions || draftQuestions.length === 0) {
      toast.error("Add at least one question before saving.");
      return;
    }
    const active = activeQuizQuestions(draftQuestions, draftDisabledIds);
    if (active.length === 0) {
      toast.error("Enable at least one question before saving.");
      return;
    }
    for (const q of active) {
      const error = validateQuestionForSave(q);
      if (error) {
        toast.error(`Question ${q.number || "?"}: ${error}`);
        return;
      }
    }

    setSavingDraft(true);
    try {
      const now = new Date().toISOString();
      const stamped = active.map((q) => ({
        ...q,
        tutorId,
        curriculumId: q.curriculumId || draftCurriculumId,
        subjectId: q.subjectId || draftSubjectId,
        updatedAt: now,
      }));
      await saveQuestionsToBank(stamped);
      const remaining = unconfirmedCount(stamped);
      const added = `${stamped.length} ${stamped.length === 1 ? "question" : "questions"}`;
      toast.success(
        remaining > 0
          ? `Added ${added} to your question bank (${remaining} still need answer confirmation).`
          : `Added ${added} to your question bank.`,
      );
      resetDraft();
      setBankOnly(false);
      setTab("bank");
      replaceWorkspaceUrl({ tab: "bank", editor: false, quizId: null, folder: null, readerId: null });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t save those questions on this device.");
    } finally {
      setSavingDraft(false);
    }
  }

  /** Question bank → Add from a document: open Make a quiz for the bank, unless a quiz is in progress. */
  function startBankImport() {
    handleTabChange("build");
    if (draftQuestions !== null || practicingSession) {
      toast("You’re already working on a quiz in Make a quiz. Save or close it first.");
      return;
    }
    setBankOnly(true);
  }

  function resetDraft() {
    setDraftQuestions(null);
    setDraftDisabledIds([]);
    setDraggingQuestionId(null);
    setDragOverQuestionId(null);
    setDraftQuizId(null);
    setDraftPaperMeta(undefined);
    setDraftSyllabus(null);
    setDraftCurriculumId("");
    setDraftSubjectId("");
    setDraftGroupId("");
    setRenderedPages([]);
    setDraftModelUsed(null);
    setSplitError(null);
  }

  function handleEditorBack() {
    resetDraft();
    setTab("build");
    pushWorkspaceUrl({ tab: "build", editor: false, quizId: null, folder: null, readerId: null });
  }

  // Question bank derived data
  const bankSubjects = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    for (const q of bankQuestions) {
      if (!q.curriculumId && !q.subjectId) continue;
      const label = courseLabel(q.curriculumId, q.subjectId);
      if (!label) continue;
      const key = `${q.curriculumId}:${q.subjectId}`;
      const existing = map.get(key);
      if (existing) existing.count += 1;
      else map.set(key, { label, count: 1 });
    }
    return [...map.entries()]
      .map(([key, { label, count }]) => ({ key, label, count }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [bankQuestions]);

  const bankComponents = useMemo(() => {
    const [curFilter, subFilter] =
      bankSubjectFilter === ALL ? [undefined, undefined] : bankSubjectFilter.split(":");
    const counts = new Map<string, number>();
    for (const q of bankQuestions) {
      if (curFilter && q.curriculumId !== curFilter) continue;
      if (subFilter && q.subjectId !== subFilter) continue;
      if (!q.componentName) continue;
      counts.set(q.componentName, (counts.get(q.componentName) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [bankQuestions, bankSubjectFilter]);

  const bankScopedForTopics = useMemo(() => {
    const [curFilter, subFilter] =
      bankSubjectFilter === ALL ? [undefined, undefined] : bankSubjectFilter.split(":");
    return bankQuestions.filter((q) => {
      if (curFilter && q.curriculumId !== curFilter) return false;
      if (subFilter && q.subjectId !== subFilter) return false;
      if (bankComponentFilter !== ALL && q.componentName !== bankComponentFilter) return false;
      return true;
    });
  }, [bankQuestions, bankSubjectFilter, bankComponentFilter]);

  const topicCounts = useMemo(() => bankTopics(bankScopedForTopics), [bankScopedForTopics]);

  const bankTypeCounts = useMemo(() => {
    const scoped =
      bankTopicFilter === ALL
        ? bankScopedForTopics
        : bankScopedForTopics.filter((q) => q.topic === bankTopicFilter);
    let mcq = 0;
    let long = 0;
    for (const q of scoped) {
      if (q.type === "mcq") mcq += 1;
      else long += 1;
    }
    return { all: scoped.length, mcq, long };
  }, [bankScopedForTopics, bankTopicFilter]);

  const filteredBank = useMemo(() => {
    const [curFilter, subFilter] =
      bankSubjectFilter === ALL ? [undefined, undefined] : bankSubjectFilter.split(":");
    return searchBankQuestions(bankQuestions, {
      query: bankQuery,
      topic: bankTopicFilter,
      curriculumId: curFilter,
      subjectId: subFilter,
      componentName: bankComponentFilter,
      type: bankTypeFilter,
      unconfirmedOnly,
    });
  }, [bankQuestions, bankQuery, bankTopicFilter, bankSubjectFilter, bankComponentFilter, bankTypeFilter, unconfirmedOnly]);

  const pagedBank = useMemo(
    () => paginateItems(filteredBank, bankPage, BANK_PER_PAGE),
    [filteredBank, bankPage],
  );

  const bankUnconfirmedTotal = useMemo(() => unconfirmedCount(bankQuestions), [bankQuestions]);

  function persistQuizGroups(next: QuizGroup[]) {
    setQuizGroups(next);
    try {
      window.localStorage.setItem(`thanodi-quiz-groups:${tutorId}`, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  }

  function createQuizGroup(name: string): QuizGroup | null {
    const clean = name.trim().replace(/\s+/g, " ");
    if (!clean) return null;
    const created: QuizGroup = {
      id: `qgrp-${crypto.randomUUID().slice(0, 10)}`,
      name: clean,
      createdAt: new Date().toISOString(),
    };
    persistQuizGroups([created, ...quizGroups]);
    toast.success(`Created group “${clean}”.`);
    return created;
  }

  function renameQuizGroup(groupId: string, name: string) {
    const clean = name.trim().replace(/\s+/g, " ");
    if (!clean) return;
    persistQuizGroups(quizGroups.map((g) => (g.id === groupId ? { ...g, name: clean } : g)));
    toast.success(`Renamed group to “${clean}”.`);
  }

  async function deleteQuizGroup(group: QuizGroup) {
    persistQuizGroups(quizGroups.filter((g) => g.id !== group.id));
    const affected = savedQuizzes.filter((q) => q.groupId === group.id);
    const now = new Date().toISOString();
    for (const quiz of affected) {
      const { groupId: _removed, ...rest } = quiz;
      void _removed;
      await saveQuiz({ ...rest, updatedAt: now });
    }
    if (draftGroupId === group.id) setDraftGroupId("");
    toast(`Deleted group “${group.name}”`, {
      description: affected.length > 0 ? "Its quizzes were moved back to their default groups." : undefined,
    });
  }

  async function moveSavedQuizToGroup(quiz: SavedQuiz, nextGroupId: string | undefined) {
    const now = new Date().toISOString();
    const { groupId: _prev, ...rest } = quiz;
    void _prev;
    await saveQuiz({
      ...rest,
      ...(nextGroupId ? { groupId: nextGroupId } : {}),
      updatedAt: now,
    });
    const label =
      nextGroupId === OTHER_QUIZ_GROUP_ID
        ? "Other"
        : nextGroupId
          ? (quizGroups.find((g) => g.id === nextGroupId)?.name ?? "group")
          : courseLabel(quiz.curriculumId, quiz.subjectId) || "Other";
    toast.success(`Moved “${quiz.title}” to ${label}.`);
  }

  function toggleBankSelect(id: string) {
    setSelectedBankIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function createQuizFromSelectedBank() {
    const picked = bankQuestions.filter((q) => selectedBankIds.has(q.id));
    if (picked.length === 0) return;
    const title = bankQuizTitle.trim() || `Practice quiz (${picked.length} questions)`;
    const first = picked[0];
    const now = new Date().toISOString();
    const quiz: SavedQuiz = {
      id: `quiz-${crypto.randomUUID().slice(0, 12)}`,
      tutorId,
      title,
      curriculumId: first.curriculumId,
      subjectId: first.subjectId,
      sourceDocumentName: "Question bank",
      durationMinutes: recommendedQuizMinutes(picked),
      questionIds: picked.map((q) => q.id),
      createdAt: now,
      updatedAt: now,
    };
    await saveQuiz(quiz);
    setSelectedBankIds(new Set());
    setBankQuizTitle("");
    setBankQuizDialogOpen(false);
    toast.success(`Created “${title}” from ${picked.length} bank questions.`);
    setDraftQuestions(null);
    setTab("build");
  }

  async function removeFromBank(question: QuizQuestion) {
    const removed = await deleteBankQuestion(tutorId, question.id);
    setSelectedBankIds((prev) => {
      const next = new Set(prev);
      next.delete(question.id);
      return next;
    });
    toast(`Removed Q${question.number} from your question bank`, {
      action: removed
        ? {
            label: "Undo",
            onClick: () => void restoreBankQuestion(removed),
          }
        : undefined,
    });
  }

  async function saveEditedBankQuestion() {
    if (!editingBankQuestion) return;
    const error = validateQuestionForSave(editingBankQuestion);
    if (error) {
      toast.error(error);
      return;
    }
    await saveBankQuestion(editingBankQuestion);
    setEditingBankQuestion(null);
    toast.success("Saved question changes.");
  }

  function openSavedQuizInEditor(quiz: SavedQuiz) {
    setPracticingSession(null);
    const byId = new Map(bankQuestions.map((q) => [q.id, q]));
    const loaded = quiz.questionIds.map((id) => byId.get(id)).filter((q): q is QuizQuestion => Boolean(q));
    const matched = matchSyllabusForPaper(allSyllabi, {
      paperCode: quiz.syllabusCode ?? quiz.paperMeta?.paperCode,
      curriculumId: quiz.curriculumId,
      subjectId: quiz.subjectId,
      paperName: quiz.componentName ?? quiz.paperMeta?.paperName,
    });
    setDraftQuizId(quiz.id);
    setDraftTitle(quiz.title);
    setDraftPaperMeta(quiz.paperMeta);
    setDraftSyllabus(matched);
    setDraftSourceName(quiz.sourceDocumentName);
    setDraftDuration(quiz.durationMinutes);
    setDurationFromPaper(Boolean(quiz.durationFromPaper));
    setDraftCurriculumId(quiz.curriculumId);
    setDraftSubjectId(quiz.subjectId);
    setDraftGroupId(quiz.groupId ?? "");
    setRenderedPages([]);
    setDraftModelUsed(null);
    setDraftDisabledIds(quiz.disabledQuestionIds ?? []);
    setDraftQuestions(loaded);
    setTab("build");
    pushWorkspaceUrl({ tab: "build", editor: true, quizId: quiz.id, folder: null, readerId: null });
  }

  function startPracticeForQuiz(quiz: SavedQuiz) {
    const resolved = quiz.questionIds
      .map((id) => bankById.get(id))
      .filter((q): q is QuizQuestion => Boolean(q));
    const active = activeQuizQuestions(resolved, quiz.disabledQuestionIds);
    if (active.length === 0) {
      toast.error("This quiz has no active questions to practice.");
      return;
    }
    setPracticingSession({ quiz, questions: active });
    setTab("build");
    pushWorkspaceUrl({
      tab: "build",
      editor: false,
      quizId: null,
      practiceQuizId: quiz.id,
      folder: null,
      readerId: null,
    });
  }

  function startPracticeForDraft() {
    if (!draftQuestions || activeDraftQuestions.length === 0) {
      toast.error("Add or enable at least one question to practice.");
      return;
    }
    const now = new Date().toISOString();
    const transientQuiz: SavedQuiz = {
      id: draftQuizId ?? `preview-${Date.now().toString(36)}`,
      tutorId,
      title: draftTitle.trim() || "Practice quiz",
      curriculumId: draftCurriculumId,
      subjectId: draftSubjectId,
      sourceDocumentName: draftSourceName || draftTitle || "Practice quiz",
      durationMinutes: Math.max(1, Math.round(draftDuration || recommendedQuizMinutes(activeDraftQuestions))),
      questionIds: activeDraftQuestions.map((q) => q.id),
      createdAt: now,
      updatedAt: now,
    };
    setPracticingSession({ quiz: transientQuiz, questions: activeDraftQuestions });
  }

  function exitPracticeSession() {
    setPracticingSession(null);
    pushWorkspaceUrl({
      tab: "build",
      editor: draftQuestions !== null,
      quizId: draftQuestions !== null ? draftQuizId : null,
      practiceQuizId: null,
      folder: null,
      readerId: null,
    });
  }

  /** A card's "Make a quiz": go to Make a quiz with that document chosen, ready to split into questions. */
  function makeQuizFrom(documentId: string) {
    const index = allDocuments.findIndex((doc) => doc.id === documentId);
    handleTabChange("build");
    if (draftQuestions !== null || practicingSession) {
      toast("You’re already working on a quiz. Save or close it to start one from this document.");
      return;
    }
    if (index === -1) {
      toast.error("Couldn’t find that document in Make a quiz.");
      return;
    }
    void pickDocument(allDocuments[index], { jumpToPage: Math.floor(index / DOCS_PER_PAGE) + 1 });
  }

  function askQuestionInCommunity(q: QuizQuestion, attemptImageUrl?: string) {
    const cropImg = attemptImageUrl || q.cropDataUrl || q.cropPages?.[0]?.dataUrl;
    const title = q.sourceDocumentName
      ? `Need help with Q${q.number} (${q.sourceDocumentName})`
      : `Need help with Q${q.number} — ${q.topic}`;
    const bodyParts = [
      q.topic ? `Topic: ${q.topic}` : "",
      q.promptText.trim() ? `Question:\n${q.promptText.trim()}` : "",
      "Here’s where I got stuck: ",
    ].filter(Boolean);
    const url = saveCommunityQuestionPrefill({
      title,
      body: bodyParts.join("\n\n"),
      curriculumId: q.curriculumId || draftCurriculumId || "bgcse",
      subjectId: q.subjectId || draftSubjectId || "mathematics",
      imageName: cropImg ? `question-${q.number}.jpg` : undefined,
      imageDataUrl: cropImg,
    });
    router.push(url);
  }

  function openSaveBankQuestionForClass(q: QuizQuestion) {
    const cropImg = q.cropDataUrl || q.cropPages?.[0]?.dataUrl;
    setSaveClassDraft({
      studentId: tutorId,
      sourceQuestionId: q.id,
      title: q.sourceDocumentName ? `Q${q.number} · ${q.sourceDocumentName}` : `Q${q.number} · ${q.topic}`,
      questionNumber: q.number,
      topic: q.topic,
      curriculumId: q.curriculumId,
      subjectId: q.subjectId,
      sourceLabel: q.sourceDocumentName,
      promptText: q.promptText,
      questionImageUrl: cropImg,
    });
  }

  async function removeSavedQuiz(quiz: SavedQuiz) {
    const removed = await deleteSavedQuiz(tutorId, quiz.id);
    toast(`Deleted quiz “${quiz.title}”`, {
      description: "Its questions stay in your question bank.",
      action: removed
        ? {
            label: "Undo",
            onClick: () => void restoreSavedQuiz(removed),
          }
        : undefined,
    });
  }

  const cropEditingQuestion = useMemo(
    () => draftQuestions?.find((q) => q.id === cropEditingId) ?? null,
    [draftQuestions, cropEditingId],
  );

  const bankById = useMemo(() => new Map(bankQuestions.map((q) => [q.id, q])), [bankQuestions]);

  const draftDisabledSet = useMemo(() => new Set(draftDisabledIds), [draftDisabledIds]);
  const activeDraftQuestions = useMemo(
    () => activeQuizQuestions(draftQuestions ?? [], draftDisabledSet),
    [draftQuestions, draftDisabledSet],
  );
  const draftDisabledCount = (draftQuestions?.length ?? 0) - activeDraftQuestions.length;

  const importableQuizzes = useMemo(
    () => savedQuizzes.filter((q) => q.id !== draftQuizId),
    [savedQuizzes, draftQuizId],
  );

  const importCandidateQuestions = useMemo(() => {
    const sourceList: QuizQuestion[] =
      importSourceQuizId === ALL
        ? bankQuestions
        : (savedQuizzes.find((q) => q.id === importSourceQuizId)?.questionIds ?? [])
            .map((id) => bankById.get(id))
            .filter((q): q is QuizQuestion => Boolean(q));
    const needle = importQuery.trim().toLowerCase();
    if (!needle) return sourceList;
    return sourceList.filter((q) => {
      const hay = `${q.number} ${q.promptText} ${q.topic} ${q.answer} ${q.sourceDocumentName} ${q.syllabusCode ?? ""}`.toLowerCase();
      return hay.includes(needle);
    });
  }, [importSourceQuizId, bankQuestions, savedQuizzes, bankById, importQuery]);

  const draftQuestionIdSet = useMemo(
    () => new Set((draftQuestions ?? []).map((q) => q.id)),
    [draftQuestions],
  );

  return (
    <Tabs.Root value={tab} onValueChange={(value) => handleTabChange(value as TabId)} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs.List
          aria-label="Resource sections"
          className="flex w-full flex-wrap gap-1 rounded-xl border border-border bg-card p-1 sm:w-auto"
        >
          <Tabs.Tab
            value="documents"
            className="h-9 flex-1 rounded-lg px-3.5 text-[13px] font-medium whitespace-nowrap text-text-secondary transition-colors not-data-active:hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none data-active:bg-primary data-active:font-semibold data-active:text-primary-foreground sm:flex-none"
          >
            My documents · {uploads.length + (studentFiles?.length ?? 0)}
          </Tabs.Tab>
          <Tabs.Tab
            value="build"
            className="h-9 flex-1 rounded-lg px-3.5 text-[13px] font-medium whitespace-nowrap text-text-secondary transition-colors not-data-active:hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none data-active:bg-primary data-active:font-semibold data-active:text-primary-foreground sm:flex-none"
          >
            Make a quiz
          </Tabs.Tab>
          <Tabs.Tab
            value="bank"
            className="h-9 flex-1 rounded-lg px-3.5 text-[13px] font-medium whitespace-nowrap text-text-secondary transition-colors not-data-active:hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none data-active:bg-primary data-active:font-semibold data-active:text-primary-foreground sm:flex-none"
          >
            Question bank · {bankQuestions.length}
          </Tabs.Tab>
          <Tabs.Tab
            value="flashcards"
            className="h-9 flex-1 rounded-lg px-3.5 text-[13px] font-medium whitespace-nowrap text-text-secondary transition-colors not-data-active:hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none data-active:bg-primary data-active:font-semibold data-active:text-primary-foreground sm:flex-none"
          >
            Flashcards · {flashcardDecks.length}
          </Tabs.Tab>
          <Tabs.Tab
            value="past_papers"
            className="h-9 flex-1 rounded-lg px-3.5 text-[13px] font-medium whitespace-nowrap text-text-secondary transition-colors not-data-active:hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none data-active:bg-primary data-active:font-semibold data-active:text-primary-foreground sm:flex-none"
          >
            Past papers
          </Tabs.Tab>
          <Tabs.Tab
            value="syllabi"
            className="h-9 flex-1 rounded-lg px-3.5 text-[13px] font-medium whitespace-nowrap text-text-secondary transition-colors not-data-active:hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none data-active:bg-primary data-active:font-semibold data-active:text-primary-foreground sm:flex-none"
          >
            Syllabi · {allSyllabi.length}
          </Tabs.Tab>
        </Tabs.List>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {tab === "bank" && bankUnconfirmedTotal > 0 ? (
            <button
              type="button"
              onClick={() => {
                setUnconfirmedOnly((v) => !v);
                setBankPage(1);
              }}
              aria-pressed={unconfirmedOnly}
              className={
                unconfirmedOnly
                  ? "ml-auto rounded-full bg-status-warning-fg px-3.5 py-1.5 text-xs font-semibold text-white transition-colors"
                  : "ml-auto rounded-full bg-status-warning-bg px-3.5 py-1.5 text-xs font-semibold text-status-warning-fg transition-opacity hover:opacity-90"
              }
            >
              Needs confirmation ({bankUnconfirmedTotal})
            </button>
          ) : null}
          {studyHelper ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setHelper({ open: true })}>
              <Sparkles aria-hidden="true" />
              Study helper
            </Button>
          ) : null}
        </div>
      </div>

      {studyHelper ? (
        <Sheet open={helper.open} onOpenChange={(open) => setHelper((current) => ({ ...current, open }))}>
          <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
            <StudyHelper
              key={helper.workingOn ?? "anything"}
              workingOn={helper.workingOn}
              tutorName={studyHelper.tutorName}
              heading={<SheetTitle className="text-[15px] font-bold text-foreground">Study helper</SheetTitle>}
              bare
            />
          </SheetContent>
        </Sheet>
      ) : null}

      {/* ──────────────── TAB 1: BUILD FROM PAPER ──────────────── */}
      <Tabs.Panel value="build" className="flex flex-col gap-5 outline-none">
        {bankOnly ? (
          <NoticeBox tone="info" className="flex flex-wrap items-center justify-between gap-3 text-[13px]">
            <span>
              <strong>Adding questions to your question bank.</strong> Pick a document and split it into questions, then
              save them straight to your bank. No quiz is made.
            </span>
            <Button type="button" variant="outline" size="xs" onClick={() => setBankOnly(false)}>
              Make a quiz instead
            </Button>
          </NoticeBox>
        ) : null}
        {!geminiConfigured ? (
          <NoticeBox tone="warning" className="text-[13px]">
            <strong>Gemini isn’t connected yet.</strong> Add <code>GEMINI_API_KEY</code> in <code>.env.local</code> and
            restart the dev server to split PDFs automatically. You can still build questions manually below.
          </NoticeBox>
        ) : null}

        {practicingSession ? (
          <QuizPracticeRunner
            quiz={practicingSession.quiz}
            questions={practicingSession.questions}
            studentId={tutorId}
            geminiConfigured={geminiConfigured}
            onBack={exitPracticeSession}
            onAskCommunity={askQuestionInCommunity}
            onAskHelper={askHelper}
          />
        ) : draftQuestions === null ? (
          <div className="flex flex-col gap-5">
            {/* 1. Pick a paper from Documents or upload */}
            <section className="flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-card p-5 sm:p-6">
              <div>
                <h2 className="text-base font-bold text-foreground">1. Pick a paper from my documents</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Choose a past paper, worksheet or scanned photo from your documents, or upload a new file.
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                  <div className="relative min-w-0 flex-1">
                    <Search
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                    />
                    <Input
                      type="search"
                      aria-label="Search documents"
                      placeholder="Search past papers and your Documents"
                      value={docQuery}
                      onChange={(event) => {
                        setDocQuery(event.target.value);
                        setDocPage(1);
                      }}
                      className="h-10 rounded-[10px] pl-9 text-sm"
                    />
                  </div>

                  <div className="shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={loadingSourceId !== null}
                      onClick={() => setUploadPaperDialogOpen(true)}
                      className="h-10 w-full rounded-[10px] sm:w-auto"
                    >
                      <Upload className="size-4" aria-hidden="true" />
                      Upload PDF or photo
                    </Button>
                  </div>
                </div>

                {/* Quick document source filter chips */}
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter documents by type">
                  {(
                    [
                      ["all", "All", docSourceCounts.all],
                      ["uploads", "Uploads", docSourceCounts.uploads],
                      ["past_papers", "Past papers", docSourceCounts.past_papers],
                      ["resources", studentFiles ? "Lessons & tutors" : "Resources", docSourceCounts.resources],
                    ] as const
                  ).map(([value, label, count]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => {
                        setDocSourceFilter(value);
                        setDocPage(1);
                      }}
                      aria-pressed={docSourceFilter === value}
                      className={
                        docSourceFilter === value
                          ? "rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground"
                          : "rounded-full border border-border bg-surface-subtle px-2.5 py-1 text-xs font-medium text-text-secondary hover:border-primary/40 hover:text-foreground"
                      }
                    >
                      {label} ({count})
                    </button>
                  ))}
                </div>
              </div>

              {filteredDocuments.length === 0 ? (
                <EmptyState
                  title="No matching documents"
                  description="Upload a PDF or photo of a past paper, or clear your search or filter."
                />
              ) : (
                <>
                  <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4" aria-label="Documents">
                    {pagedDocuments.items.map((doc) => {
                      const isSelected = selectedSource?.document.id === doc.id;
                      const isLoading = loadingSourceId === doc.id;
                      return (
                        <li key={`${doc.source}-${doc.id}`} className="min-w-0">
                          <button
                            type="button"
                            onClick={() => void pickDocument(doc)}
                            aria-pressed={isSelected}
                            className={
                              isSelected
                                ? "flex h-full w-full items-start gap-3 rounded-xl border-2 border-primary bg-accent/60 p-3.5 text-left transition-colors"
                                : "flex h-full w-full items-start gap-3 rounded-xl border border-border bg-card p-3.5 text-left transition-colors hover:border-primary/40 hover:bg-surface-subtle"
                            }
                          >
                            <DocThumb doc={doc} />
                            <div className="min-w-0 flex-1">
                              <p className="break-words text-sm leading-snug font-semibold text-foreground">
                                {doc.name}
                              </p>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                {documentPagesLabel(doc)} · {documentDateLabel(doc.addedAt)}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                {doc.markSchemeUrl || doc.hasStoredMarkScheme ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-status-success-bg px-2 py-0.5 text-[10px] font-semibold text-status-success-fg">
                                    <FileCheck2 className="size-3" aria-hidden="true" />
                                    Mark scheme included
                                  </span>
                                ) : doc.note ? (
                                  <span className="truncate text-[11px] text-text-faint">{doc.note}</span>
                                ) : null}
                              </div>
                            </div>
                            {isLoading ? (
                              <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
                            ) : isSelected ? (
                              <CheckCircle2 className="size-5 shrink-0 text-primary" aria-hidden="true" />
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>

                  <div className="mt-auto">
                    <PaginationBar
                      page={pagedDocuments.page}
                      totalPages={pagedDocuments.totalPages}
                      totalItems={pagedDocuments.totalItems}
                      startIndex={pagedDocuments.startIndex}
                      endIndex={pagedDocuments.endIndex}
                      itemLabel="documents"
                      onPageChange={setDocPage}
                    />
                  </div>
                </>
              )}
            </section>

            {/* 2. Quiz settings & optional mark scheme */}
            <section className="flex min-w-0 flex-col gap-5 rounded-xl border border-border bg-card p-5 sm:p-6">
              <div>
                <h2 className="text-base font-bold text-foreground">{bankOnly ? "2. Split settings" : "2. Quiz settings"}</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Attach an optional mark scheme and choose how you’d like to split this paper — syllabus codes and topics are detected automatically.
                </p>
              </div>

              <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-2">
                {/* Left column: Selected paper, Pages & Mark scheme */}
                <div className="flex min-w-0 flex-col gap-3.5">
                  {selectedSource ? (
                    <div className="flex min-h-[104px] flex-1 flex-col justify-between gap-2 rounded-xl border border-primary/25 bg-accent/50 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-primary">Selected paper</span>
                        <span className="rounded-full bg-card px-2 py-0.5 text-[11px] font-medium text-muted-foreground ring-1 ring-border">
                          {selectedSource.document.kind === "photo"
                            ? "Photo"
                            : `${selectedSource.totalPages} ${selectedSource.totalPages === 1 ? "page" : "pages"}`}
                        </span>
                      </div>
                      <p className="truncate text-sm font-bold text-foreground">{selectedSource.document.name}</p>
                    </div>
                  ) : (
                    <div className="flex min-h-[104px] flex-1 flex-col justify-between gap-2 rounded-xl border border-dashed border-border bg-surface-subtle p-4">
                      <span className="text-xs font-semibold text-foreground">Selected paper</span>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Pick a paper above (try <strong className="text-foreground">BGCSE Mathematics 2023 · Paper 1</strong> to see MCQ, diagrams and mark-scheme matching).
                      </p>
                    </div>
                  )}

                  {/* Pages selector for multi-page PDFs */}
                  {selectedSource && selectedSource.document.kind === "pdf" && selectedSource.totalPages > 1 ? (
                    <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface-subtle/60 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label htmlFor="split-pages" className="text-xs font-semibold text-foreground">
                          Pages to split (1–{selectedSource.totalPages}, max {MAX_SPLIT_PAGES})
                        </Label>
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => {
                            const all = Array.from(
                              { length: Math.min(selectedSource.totalPages, MAX_SPLIT_PAGES) },
                              (_, i) => i + 1,
                            );
                            setPagesInput(formatPageList(all));
                          }}
                        >
                          All {Math.min(selectedSource.totalPages, MAX_SPLIT_PAGES)}
                        </Button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <Input
                          id="split-pages"
                          value={pagesInput}
                          onChange={(event) => setPagesInput(event.target.value)}
                          placeholder={`e.g. 1-${Math.min(selectedSource.totalPages, 5)}`}
                          className="h-9 flex-1 bg-card text-sm"
                        />
                        {parsedSelectedPages ? (
                          <span className="shrink-0 text-xs font-medium text-muted-foreground">
                            {parsedSelectedPages.length} {parsedSelectedPages.length === 1 ? "page" : "pages"}
                          </span>
                        ) : (
                          <span className="text-xs text-destructive">Use numbers like 1-3 or 1, 3, 5</span>
                        )}
                      </div>
                    </div>
                  ) : null}

                  {/* Optional Mark Scheme */}
                  <div className="flex min-h-[104px] flex-1 flex-col justify-between gap-2 rounded-xl border border-border bg-surface-subtle p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">Mark scheme (optional)</span>
                      <input
                        ref={markSchemeInputRef}
                        type="file"
                        accept="application/pdf,image/png,image/jpeg,image/webp"
                        className="sr-only"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          if (file) handleMarkSchemeUpload(file);
                        }}
                      />
                      <Button type="button" variant="outline" size="xs" onClick={() => markSchemeInputRef.current?.click()}>
                        <Upload className="size-3.5" aria-hidden="true" />
                        Upload mark scheme
                      </Button>
                    </div>

                    {selectedSource?.document.markSchemeUrl && selectedSource.document.markSchemeName ? (
                      <label className="flex cursor-pointer items-start gap-2.5 text-xs text-foreground">
                        <Checkbox
                          checked={markScheme.mode === "linked"}
                          onCheckedChange={(checked) => {
                            if (checked) {
                              setMarkScheme({
                                mode: "linked",
                                name: selectedSource.document.markSchemeName!,
                                url: selectedSource.document.markSchemeUrl!,
                              });
                            } else {
                              setMarkScheme({ mode: "none" });
                            }
                          }}
                        />
                        <span>
                          Use matching mark scheme:{" "}
                          <strong className="font-semibold">{selectedSource.document.markSchemeName}</strong>
                        </span>
                      </label>
                    ) : null}

                    {markScheme.mode === "file" ? (
                      <div className="flex items-center justify-between gap-2 rounded-md border border-status-success-fg/25 bg-status-success-bg/70 px-2.5 py-1.5 text-xs text-status-success-fg">
                        <span className="truncate font-medium">{markScheme.name}</span>
                        <button
                          type="button"
                          onClick={() => setMarkScheme({ mode: "none" })}
                          className="shrink-0 font-semibold underline"
                        >
                          Remove
                        </button>
                      </div>
                    ) : null}

                    {markScheme.mode === "none" ? (
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        No mark scheme attached — Gemini will suggest LaTeX answers and worked steps for you to confirm.
                      </p>
                    ) : null}
                  </div>
                </div>

                {/* Right column: AI solving mode & Actions */}
                <div className="flex min-w-0 flex-col gap-3.5">
                  {/* AI solving quality mode: Standard (500/day) vs Deep maths (20/day thinking) */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold text-foreground">AI solving mode</span>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="group" aria-label="AI solving mode">
                      <button
                        type="button"
                        aria-pressed={splitMode === "standard"}
                        onClick={() => setSplitMode("standard")}
                        className={
                          splitMode === "standard"
                            ? "rounded-xl border-2 border-primary bg-accent/60 px-3.5 py-2.5 text-left transition-colors"
                            : "rounded-xl border border-border bg-card px-3.5 py-2.5 text-left transition-colors hover:border-primary/40"
                        }
                      >
                        <span className="block text-xs font-bold text-foreground">Standard</span>
                        <span className="mt-0.5 block text-[11px] text-muted-foreground">
                          Fast · 500/day · great with mark schemes
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={splitMode === "deep"}
                        onClick={() => setSplitMode("deep")}
                        className={
                          splitMode === "deep"
                            ? "rounded-xl border-2 border-primary bg-accent/60 px-3.5 py-2.5 text-left transition-colors"
                            : "rounded-xl border border-border bg-card px-3.5 py-2.5 text-left transition-colors hover:border-primary/40"
                        }
                      >
                        <span className="block text-xs font-bold text-foreground">Deep maths</span>
                        <span className="mt-0.5 block text-[11px] text-muted-foreground">
                          Thinking · 20/day · tough proofs &amp; matrices
                        </span>
                      </button>
                    </div>
                  </div>

                  {splitError ? (
                    <NoticeBox tone="warning" className="text-xs">
                      {splitError}
                    </NoticeBox>
                  ) : null}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Button
                      type="button"
                      size="default"
                      disabled={!selectedSource || !geminiConfigured || splittingStatus !== null || !parsedSelectedPages}
                      onClick={() => void splitPaperWithGemini()}
                      className="w-full min-w-0 px-3"
                    >
                      {splittingEngine === "gemini" && splittingStatus ? (
                        <>
                          <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
                          <span className="truncate">{splittingStatus}</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="size-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">Split with Gemini</span>
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="default"
                      disabled={!selectedSource || splittingStatus !== null || !parsedSelectedPages}
                      onClick={() => void splitPaperLocally()}
                      title="Instant, offline splitting for digital PDFs and mark schemes — no AI usage"
                      className="w-full min-w-0 px-3"
                    >
                      {splittingEngine === "local" && splittingStatus ? (
                        <>
                          <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
                          <span className="truncate">{splittingStatus}</span>
                        </>
                      ) : (
                        <>
                          <Scissors className="size-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">Split without AI</span>
                        </>
                      )}
                    </Button>
                  </div>

                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    <strong>Split without AI</strong> works offline on digital exam PDFs &amp; mark schemes.{" "}
                    <strong>Split with Gemini</strong> uses the $0 Google AI Studio Free Tier for scans, photos, and
                    worked LaTeX solutions — only split public or sample past papers with AI.
                  </p>
                </div>
              </div>
            </section>

            {/* Saved quizzes organized into collapsible groups (auto + custom + Other) */}
            <SavedQuizzesSection
              quizzes={savedQuizzes}
              bankById={bankById}
              customGroups={quizGroups}
              busy={splittingStatus !== null}
              onAddManually={startManualQuiz}
              onOpenQuiz={openSavedQuizInEditor}
              onPracticeQuiz={startPracticeForQuiz}
              onDeleteQuiz={(quiz) => void removeSavedQuiz(quiz)}
              onMoveQuizToGroup={(quiz, nextGroupId) => void moveSavedQuizToGroup(quiz, nextGroupId)}
              onCreateGroup={createQuizGroup}
              onRenameGroup={renameQuizGroup}
              onDeleteGroup={(group) => void deleteQuizGroup(group)}
            />
          </div>
        ) : (
          /* ──── REVIEW & EDIT SPLIT QUESTIONS ──── */
          <div className="flex flex-col gap-5">
            <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1 basis-64">
                  {bankOnly ? (
                    <>
                      <p className="text-xs font-semibold text-muted-foreground">For your question bank</p>
                      <h2 className="mt-1 text-base font-bold text-foreground">
                        Questions from {draftSourceName || "your document"}
                      </h2>
                    </>
                  ) : (
                    <>
                      <Label htmlFor="draft-quiz-title" className="text-xs font-semibold text-muted-foreground">
                        Quiz title
                      </Label>
                      <Input
                        id="draft-quiz-title"
                        value={draftTitle}
                        onChange={(event) => setDraftTitle(event.target.value)}
                        placeholder="e.g. BGCSE Mathematics 2023 · Paper 1"
                        className="mt-1 h-10 text-base font-bold"
                      />
                    </>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    {courseLabel(draftCurriculumId, draftSubjectId) ? (
                      <>
                        <span>{courseLabel(draftCurriculumId, draftSubjectId)}</span>
                        <span>·</span>
                      </>
                    ) : null}
                    {draftSyllabus ? (
                      <>
                        <span className="font-semibold text-primary">
                          {[draftSyllabus.syllabus.code, draftSyllabus.component?.name].filter(Boolean).join(" · ")}
                        </span>
                        <span>·</span>
                      </>
                    ) : null}
                    <span>
                      {activeDraftQuestions.length}{" "}
                      {draftDisabledCount > 0
                        ? `active ${activeDraftQuestions.length === 1 ? "question" : "questions"} (${draftDisabledCount} disabled)`
                        : activeDraftQuestions.length === 1
                          ? "question"
                          : "questions"}
                    </span>
                    <span>·</span>
                    <span>{totalMarks(activeDraftQuestions)} marks</span>
                    {draftModelUsed ? (
                      <>
                        <span>·</span>
                        <span>Split with {draftModelUsed}</span>
                      </>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-end gap-3">
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="draft-curriculum" className="text-xs font-semibold text-muted-foreground">
                      Curriculum (optional)
                    </Label>
                    <Select
                      value={draftCurriculumId || NONE_OPTION}
                      onValueChange={(value) => handleDraftCurriculumChange(String(value))}
                    >
                      <SelectTrigger id="draft-curriculum" className="h-9 w-36 bg-card text-xs">
                        <span className="truncate">{draftCurriculum?.name ?? "None"}</span>
                      </SelectTrigger>
                      <SelectContent className="text-xs">
                        <SelectItem value={NONE_OPTION}>None</SelectItem>
                        {CURRICULA.map((curriculum) => (
                          <SelectItem key={curriculum.id} value={curriculum.id}>
                            {curriculum.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {draftCurriculum ? (
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="draft-subject" className="text-xs font-semibold text-muted-foreground">
                        Subject
                      </Label>
                      <Select
                        value={draftSubjectId}
                        onValueChange={(value) => handleDraftSubjectChange(String(value))}
                      >
                        <SelectTrigger id="draft-subject" className="h-9 w-44 bg-card text-xs">
                          <span className="truncate">
                            {draftCurriculum.subjects.find((s) => s.id === draftSubjectId)?.name ?? draftSubjectId}
                          </span>
                        </SelectTrigger>
                        <SelectContent className="text-xs">
                          {draftCurriculum.subjects.map((subject) => (
                            <SelectItem key={subject.id} value={subject.id}>
                              {subject.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ) : null}

                  {bankOnly ? null : (
                    <>
                      <div className="flex flex-col gap-1">
                        <Label htmlFor="draft-group" className="text-xs font-semibold text-muted-foreground">
                          Group
                        </Label>
                        <Select
                          value={
                            draftGroupId === OTHER_QUIZ_GROUP_ID
                              ? OTHER_QUIZ_GROUP_ID
                              : draftGroupId && quizGroups.some((g) => g.id === draftGroupId)
                                ? draftGroupId
                                : courseLabel(draftCurriculumId, draftSubjectId)
                                  ? NONE_OPTION
                                  : OTHER_QUIZ_GROUP_ID
                          }
                          onValueChange={(value) => {
                            const next = String(value);
                            setDraftGroupId(next === NONE_OPTION ? "" : next);
                          }}
                        >
                          <SelectTrigger id="draft-group" className="h-9 w-40 bg-card text-xs">
                            <span className="truncate">
                              {draftGroupId === OTHER_QUIZ_GROUP_ID
                                ? "Other"
                                : draftGroupId && quizGroups.some((g) => g.id === draftGroupId)
                                  ? (quizGroups.find((g) => g.id === draftGroupId)?.name ?? "Other")
                                  : courseLabel(draftCurriculumId, draftSubjectId) || "Other"}
                            </span>
                          </SelectTrigger>
                          <SelectContent className="text-xs">
                            {courseLabel(draftCurriculumId, draftSubjectId) ? (
                              <SelectItem value={NONE_OPTION}>
                                Auto ({courseLabel(draftCurriculumId, draftSubjectId)})
                              </SelectItem>
                            ) : null}
                            {quizGroups.map((group) => (
                              <SelectItem key={group.id} value={group.id}>
                                {group.name}
                              </SelectItem>
                            ))}
                            <SelectItem value={OTHER_QUIZ_GROUP_ID}>Other</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="flex flex-col gap-1">
                        <Label htmlFor="draft-duration" className="text-xs font-semibold text-muted-foreground">
                          Exam time (min)
                        </Label>
                        <div className="flex items-center gap-2">
                          <Input
                            id="draft-duration"
                            type="number"
                            min={1}
                            max={360}
                            value={draftDuration}
                            onChange={(event) => {
                              const n = Number.parseInt(event.target.value, 10);
                              if (Number.isFinite(n) && n >= 1 && n <= 360) {
                                setDraftDuration(n);
                                setDurationFromPaper(false);
                              }
                            }}
                            className="h-9 w-20 text-center text-sm font-semibold"
                          />
                          <StatusPill tone={durationFromPaper ? "info" : "neutral"}>
                            <Clock className="size-3" aria-hidden="true" />
                            {durationFromPaper ? "Read from paper" : "About 1 min/mark"}
                          </StatusPill>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Action bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-divider-soft pt-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={handleEditorBack}>
                    <ArrowLeft className="size-3.5" aria-hidden="true" />
                    Back
                  </Button>
                  {activeDraftQuestions.length > 0 ? (
                    <Button type="button" variant="outline" size="sm" onClick={startPracticeForDraft}>
                      <Play className="size-3.5" aria-hidden="true" />
                      Practice quiz
                    </Button>
                  ) : null}
                  {draftQuestions.length > 1 ? (
                    <Button type="button" variant="outline" size="sm" onClick={renumberDraftQuestions}>
                      <ListOrdered className="size-3.5" aria-hidden="true" />
                      Renumber 1–{draftQuestions.length}
                    </Button>
                  ) : null}
                  {unconfirmedCount(activeDraftQuestions) > 0 ? (
                    <Button type="button" variant="outline" size="sm" onClick={confirmAllAiAnswers}>
                      <Check className="size-3.5" aria-hidden="true" />
                      {unconfirmedCount(activeDraftQuestions) === 1
                        ? "Confirm 1 AI answer"
                        : `Confirm all ${unconfirmedCount(activeDraftQuestions)} AI answers`}
                    </Button>
                  ) : null}
                </div>

                {bankOnly ? (
                  <Button
                    type="button"
                    size="default"
                    disabled={savingDraft || activeDraftQuestions.length === 0}
                    onClick={() => void saveDraftToBankOnly()}
                  >
                    {savingDraft ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <ClipboardCheck className="size-4" aria-hidden="true" />
                    )}
                    Save {activeDraftQuestions.length} {activeDraftQuestions.length === 1 ? "question" : "questions"} to
                    question bank
                  </Button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {/* A new draft can go to the bank without becoming a quiz; a saved quiz is edited as a quiz. */}
                    {draftQuizId ? null : (
                      <Button
                        type="button"
                        variant="outline"
                        size="default"
                        disabled={savingDraft || activeDraftQuestions.length === 0}
                        onClick={() => void saveDraftToBankOnly()}
                      >
                        Save to question bank only
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="default"
                      disabled={savingDraft || draftQuestions.length === 0}
                      onClick={() => void saveDraftQuizAndQuestions()}
                    >
                      {savingDraft ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <ClipboardCheck className="size-4" aria-hidden="true" />
                      )}
                      Save quiz &amp; add to question bank
                    </Button>
                  </div>
                )}
              </div>
            </section>

            {(draftModelUsed && !draftModelUsed.toLowerCase().includes("no ai")) ||
            draftQuestions.some((q) => q.answerSource === "ai_suggested") ? (
              <NoticeBox tone="info" className="text-[13px]">
                <strong>Check every question before using it.</strong> AI can misread a diagram, crop tightly or miss a
                mark — use <strong>Adjust crop</strong> or edit any field below.
              </NoticeBox>
            ) : null}

            {draftQuestions.length === 0 ? (
              <div className="rounded-xl border border-border bg-card p-6">
                <EmptyState
                  title="No questions in this draft yet"
                  description="Add a question manually, or go back and split another paper."
                />
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                {draftQuestions.map((question, index) => (
                  <QuestionEditorCard
                    key={question.id}
                    question={question}
                    officialTopics={officialTopicsForQuestion(question)}
                    index={index}
                    total={draftQuestions.length}
                    canAdjustCrop={renderedPages.length > 0}
                    geminiConfigured={geminiConfigured}
                    disabled={draftDisabledSet.has(question.id)}
                    canDrag={draftQuestions.length > 1}
                    isDragging={draggingQuestionId === question.id}
                    isDragOver={dragOverQuestionId === question.id && draggingQuestionId !== question.id}
                    onChange={(next) => updateDraftQuestion(question.id, next)}
                    onAdjustCrop={() => setCropEditingId(question.id)}
                    onMove={(dir) => moveDraftQuestion(index, dir)}
                    onToggleDisabled={() => toggleDraftQuestionDisabled(question.id)}
                    onRemove={() => removeDraftQuestion(question.id)}
                    onDragStart={() => {
                      setDraggingQuestionId(question.id);
                      setDragOverQuestionId(question.id);
                    }}
                    onDragOver={() => {
                      if (draggingQuestionId && draggingQuestionId !== question.id) {
                        setDragOverQuestionId(question.id);
                      }
                    }}
                    onDrop={() => {
                      if (draggingQuestionId && draggingQuestionId !== question.id) {
                        reorderDraftQuestions(draggingQuestionId, question.id);
                      }
                      setDraggingQuestionId(null);
                      setDragOverQuestionId(null);
                    }}
                    onDragEnd={() => {
                      setDraggingQuestionId(null);
                      setDragOverQuestionId(null);
                    }}
                  />
                ))}
              </div>
            )}

            {/* Bottom append bar — adds a blank question or imports from another quiz */}
            <div className="flex flex-wrap items-center justify-center gap-2.5 rounded-xl border border-dashed border-border bg-card/80 p-4">
              <Button type="button" variant="outline" size="sm" onClick={addBlankDraftQuestion}>
                <Plus className="size-4" aria-hidden="true" />
                Add question
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={bankQuestions.length === 0}
                onClick={openImportFromQuizDialog}
              >
                <Layers className="size-4" aria-hidden="true" />
                Add from another quiz
              </Button>
            </div>
          </div>
        )}
      </Tabs.Panel>

      {/* ──────────────── TAB 2: QUESTION BANK ──────────────── */}
      <Tabs.Panel value="bank" className="flex flex-col gap-4 outline-none">
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
          <div className="flex flex-col gap-3 lg:flex-row">
            <div className="relative min-w-0 flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label="Search question bank"
                placeholder="Search by topic, paper, question text or answer"
                value={bankQuery}
                onChange={(event) => {
                  setBankQuery(event.target.value);
                  setBankPage(1);
                }}
                className="h-10 rounded-[10px] pl-9"
              />
            </div>

            {bankSubjects.length > 1 ? (
              <Select
                value={bankSubjectFilter}
                onValueChange={(value) => {
                  setBankSubjectFilter(String(value));
                  setBankComponentFilter(ALL);
                  setBankTopicFilter(ALL);
                  setBankPage(1);
                }}
              >
                <SelectTrigger aria-label="Filter by subject" className="h-10 w-full bg-card lg:w-44">
                  <span className="truncate">
                    {bankSubjectFilter === ALL
                      ? "All subjects"
                      : (bankSubjects.find((s) => s.key === bankSubjectFilter)?.label ?? "All subjects")}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All subjects ({bankQuestions.length})</SelectItem>
                  {bankSubjects.map(({ key, label, count }) => (
                    <SelectItem key={key} value={key}>
                      {label} ({count})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}

            {bankComponents.length > 0 ? (
              <Select
                value={bankComponentFilter}
                onValueChange={(value) => {
                  setBankComponentFilter(String(value));
                  setBankTopicFilter(ALL);
                  setBankPage(1);
                }}
              >
                <SelectTrigger aria-label="Filter by paper or component" className="h-10 w-full bg-card lg:w-52">
                  <span className="truncate">
                    {bankComponentFilter === ALL ? "All papers" : bankComponentFilter}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>
                    All papers ({bankComponents.reduce((sum, item) => sum + item.count, 0)})
                  </SelectItem>
                  {bankComponents.map(({ name, count }) => (
                    <SelectItem key={name} value={name}>
                      {name} ({count})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}

            <Select
              value={bankTopicFilter}
              onValueChange={(value) => {
                setBankTopicFilter(String(value));
                setBankPage(1);
              }}
            >
              <SelectTrigger aria-label="Filter by syllabus topic" className="h-10 w-full bg-card lg:w-52">
                <span className="truncate">
                  {bankTopicFilter === ALL ? "All syllabus topics" : bankTopicFilter}
                </span>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All syllabus topics ({bankScopedForTopics.length})</SelectItem>
                {topicCounts.map(({ topic, count }) => (
                  <SelectItem key={topic} value={topic}>
                    {topic} ({count})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={bankTypeFilter}
              onValueChange={(value) => {
                setBankTypeFilter(value as "all" | "mcq" | "long");
                setBankPage(1);
              }}
            >
              <SelectTrigger aria-label="Filter by question type" className="h-10 w-full bg-card lg:w-40">
                <span className="truncate">
                  {bankTypeFilter === ALL ? "All types" : QUESTION_TYPE_LABEL[bankTypeFilter]}
                </span>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All types ({bankTypeCounts.all})</SelectItem>
                <SelectItem value="mcq">Multiple choice ({bankTypeCounts.mcq})</SelectItem>
                <SelectItem value="long">Long answer ({bankTypeCounts.long})</SelectItem>
              </SelectContent>
            </Select>

            <Button type="button" variant="outline" className="h-10 shrink-0" onClick={startBankImport}>
              <FileText className="size-4" aria-hidden="true" />
              Add from a document
            </Button>
            <Button
              type="button"
              className="h-10 shrink-0"
              onClick={() => setAddQuestion((current) => ({ open: true, key: current.key + 1 }))}
            >
              <Plus className="size-4" aria-hidden="true" />
              Add question
            </Button>
          </div>
        </div>

        {/* Multi-select action bar */}
        {selectedBankIds.size > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-accent px-4 py-3">
            <span className="text-sm font-semibold text-primary">
              {selectedBankIds.size} {selectedBankIds.size === 1 ? "question" : "questions"} selected
            </span>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setSelectedBankIds(new Set())}>
                Clear
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setMakeCards((current) => ({ open: true, key: current.key + 1 }))}
              >
                <GalleryVerticalEnd className="size-4" aria-hidden="true" />
                Make flashcards
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setBankQuizTitle("");
                  setBankQuizDialogOpen(true);
                }}
              >
                <Layers className="size-4" aria-hidden="true" />
                Create quiz from selection
              </Button>
            </div>
          </div>
        ) : null}

        {filteredBank.length === 0 ? (
          <div className="rounded-xl border border-border bg-card p-6">
            <EmptyState
              title={bankQuestions.length === 0 ? "Your question bank is empty" : "No questions match those filters"}
              description={
                bankQuestions.length === 0
                  ? "Add a question yourself, or split a past paper in “Make a quiz”, to fill your reusable question bank."
                  : "Try clearing a topic filter or searching with different words."
              }
              action={
                bankQuestions.length === 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setAddQuestion((current) => ({ open: true, key: current.key + 1 }))}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    Add question
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2" aria-label="Question bank">
              {pagedBank.items.map((question) => {
                const checked = selectedBankIds.has(question.id);
                return (
                  <li
                    key={question.id}
                    className={
                      checked
                        ? "flex min-w-0 flex-col gap-3 rounded-xl border-2 border-primary bg-card p-4"
                        : "flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-4"
                    }
                  >
                    <div className="flex items-start justify-between gap-2">
                      <label className="flex cursor-pointer items-center gap-2.5">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => toggleBankSelect(question.id)}
                          aria-label={`Select question ${question.number}`}
                        />
                        <span className="text-sm font-bold text-foreground">Q{question.number}</span>
                        <StatusPill tone="info">{QUESTION_TYPE_LABEL[question.type]}</StatusPill>
                        <span className="text-xs font-semibold text-muted-foreground">
                          {question.marks} {question.marks === 1 ? "mark" : "marks"}
                        </span>
                      </label>

                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Save question ${question.number} for next class`}
                          title="Save for next class"
                          onClick={() => openSaveBankQuestionForClass(question)}
                        >
                          <BookmarkPlus className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Ask question ${question.number} in Community`}
                          title="Ask in Community"
                          onClick={() => askQuestionInCommunity(question)}
                        >
                          <MessageCircleQuestion className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Edit question ${question.number}`}
                          title="Edit question"
                          onClick={() => setEditingBankQuestion(question)}
                        >
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Delete question ${question.number}`}
                          title="Delete question"
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() => void removeFromBank(question)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </div>

                    {question.cropDataUrl ? (
                      // The picture opens a large preview; the corner icon says so.
                      <button
                        type="button"
                        onClick={() => setPreviewQuestion(question)}
                        aria-label={`Enlarge question ${question.number}`}
                        title="Enlarge"
                        className="group relative block w-full cursor-zoom-in overflow-hidden rounded-lg border border-border bg-white p-2 outline-none transition-colors hover:border-primary/45 focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={question.cropDataUrl} alt="" className="mx-auto max-h-56 w-full object-contain object-top" />
                        <span
                          aria-hidden="true"
                          className="absolute top-2 right-2 flex size-8 items-center justify-center rounded-md bg-card/95 text-muted-foreground shadow-sm ring-1 ring-border transition-colors group-hover:text-primary"
                        >
                          <Maximize2 className="size-4" />
                        </span>
                      </button>
                    ) : (
                      <MathContent text={question.promptText} className="text-sm" />
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {question.syllabusCode || question.componentName ? (
                        <span className="rounded-md bg-surface-subtle px-2 py-0.5 font-medium text-text-secondary ring-1 ring-border">
                          {[question.syllabusCode, question.componentName].filter(Boolean).join(" · ")}
                        </span>
                      ) : null}
                      <span className="rounded-md bg-accent px-2 py-0.5 font-semibold text-primary">
                        {question.topic}
                      </span>
                      {question.parts && question.parts.length > 0 ? (
                        <span className="rounded-md bg-surface-subtle px-2 py-0.5 font-medium text-text-secondary ring-1 ring-border">
                          {question.parts.length} parts
                        </span>
                      ) : null}
                      <StatusPill
                        tone={
                          question.answerSource === "mark_scheme"
                            ? "success"
                            : question.answerConfirmed
                              ? "info"
                              : "warning"
                        }
                      >
                        {question.answerSource === "mark_scheme"
                          ? "Mark scheme"
                          : question.answerConfirmed
                            ? "Confirmed"
                            : "AI suggested"}
                      </StatusPill>
                    </div>

                    <div className="mt-auto flex flex-wrap items-baseline justify-between gap-2 border-t border-divider-soft pt-2.5 text-xs text-muted-foreground">
                      <div className="min-w-0 flex-1">
                        <strong className="font-semibold text-foreground">Answer:</strong>{" "}
                        {question.answer ? (
                          <MathContent text={question.answer} inline />
                        ) : question.answerImageUrl || question.parts?.some((p) => p.answerImageUrl) ? (
                          <span className="font-medium text-status-success-fg">Answer image attached</span>
                        ) : question.markSchemeCropDataUrl ? (
                          <span className="font-medium text-status-success-fg">Mark scheme crop attached</span>
                        ) : (
                          "Not set"
                        )}
                      </div>
                      <span className="shrink-0 truncate text-[11px]">{question.sourceDocumentName}</span>
                    </div>
                  </li>
                );
              })}
            </ul>

            {pagedBank.totalPages > 1 ? (
              <div className="rounded-xl border border-border bg-card px-4 pb-3">
                <PaginationBar
                  page={pagedBank.page}
                  totalPages={pagedBank.totalPages}
                  totalItems={pagedBank.totalItems}
                  startIndex={pagedBank.startIndex}
                  endIndex={pagedBank.endIndex}
                  itemLabel="questions"
                  onPageChange={setBankPage}
                />
              </div>
            ) : null}
          </div>
        )}
      </Tabs.Panel>

      {/* ──────────────── TAB 1: MY DOCUMENTS ──────────────── */}
      <Tabs.Panel value="documents" className="outline-none">
        {docPracticeSession ? (
          <QuizPracticeRunner
            quiz={docPracticeSession.quiz}
            questions={docPracticeSession.questions}
            studentId={tutorId}
            geminiConfigured={geminiConfigured}
            onBack={() => setDocPracticeSession(null)}
            onAskCommunity={askQuestionInCommunity}
            onAskHelper={askHelper}
          />
        ) : (
          <MyDocumentsTab
            tutorId={tutorId}
            documents={myDocuments}
            readingDocId={myDocReaderId}
            onReadingDocIdChange={handleMyDocReaderChange}
            onUpload={handleUploadToMyDocuments}
            onRemove={handleRemoveFromMyDocuments}
            onPracticeDocument={handlePracticeDocument}
            practicingDocId={practicingDocId}
            onBrowsePastPapers={() => handleTabChange("past_papers")}
            onBrowseSyllabi={() => handleTabChange("syllabi")}
            studentFiles={studentFiles}
            onPracticeFile={(file) => {
              const doc = studentFileDocuments.find((item) => item.id === file.id);
              return doc ? handlePracticeDocument(doc) : Promise.resolve();
            }}
            onMakeQuiz={makeQuizFrom}
          />
        )}
      </Tabs.Panel>

      {/* ──────────────── TAB 4: FLASHCARDS ──────────────── */}
      <Tabs.Panel value="flashcards" className="outline-none">
        <FlashcardsTab
          ownerId={tutorId}
          decks={flashcardDecks}
          cards={flashcards}
          bankQuestions={bankQuestions}
          activeDeckId={flashcardDeckId}
          studyMode={flashcardStudyMode}
          onOpenDeck={handleOpenFlashcardDeck}
        />
      </Tabs.Panel>

      {/* ──────────────── TAB 5: PAST PAPERS ──────────────── */}
      <Tabs.Panel value="past_papers" className="outline-none">
        <PastPapersTab
          tutorId={tutorId}
          libraryPapers={libraryDocuments}
          syllabi={allSyllabi}
          savedDocumentNames={savedDocumentNames}
          openFolder={pastPapersFolder}
          onOpenFolderChange={handlePastPapersFolderChange}
          readingPaperId={pastPaperReaderId}
          onReadingPaperIdChange={handlePastPaperReaderChange}
          onAddToDocuments={handleAddPastPaperToDocuments}
          defaultCurriculumId={defaultCurriculumId}
        />
      </Tabs.Panel>

      {/* ──────────────── TAB 5: OFFICIAL SYLLABI ──────────────── */}
      <Tabs.Panel value="syllabi" className="outline-none">
        <SyllabiTab
          tutorId={tutorId}
          syllabi={allSyllabi}
          geminiConfigured={geminiConfigured}
          openFolder={syllabiFolder}
          onOpenFolderChange={handleSyllabiFolderChange}
          readingSyllabusId={syllabusReaderId}
          onReadingSyllabusIdChange={handleSyllabusReaderChange}
          savedDocumentNames={savedDocumentNames}
          onAddToDocuments={handleAddSyllabusToDocuments}
        />
      </Tabs.Panel>

      {/* ──────────────── DIALOGS ──────────────── */}

      {/* Question bank: a question's picture, large */}
      <QuestionImagePreview
        key={previewQuestion?.id ?? "none"}
        question={previewQuestion}
        onClose={() => setPreviewQuestion(null)}
      />

      {/* Question bank → Make flashcards from the ticked questions */}
      <MakeFlashcardsDialog
        key={`make-cards-${makeCards.key}`}
        open={makeCards.open}
        onOpenChange={(open) => setMakeCards((current) => ({ ...current, open }))}
        ownerId={tutorId}
        questions={bankQuestions.filter((q) => selectedBankIds.has(q.id))}
        decks={flashcardDecks}
        cards={flashcards}
        onMade={handleFlashcardsMade}
      />

      {/* Question bank → Add question: starts on the bank's chosen subject, or the student's curriculum */}
      <AddBankQuestionDialog
        key={addQuestion.key}
        open={addQuestion.open}
        onOpenChange={(open) => setAddQuestion((current) => ({ ...current, open }))}
        ownerId={tutorId}
        geminiConfigured={geminiConfigured}
        defaultCurriculumId={
          bankSubjectFilter !== ALL ? bankSubjectFilter.split(":")[0] : (defaultCurriculumId ?? "")
        }
        defaultSubjectId={bankSubjectFilter !== ALL ? (bankSubjectFilter.split(":")[1] ?? "") : ""}
        onSave={saveBankQuestion}
      />
      <UploadDocumentDialog
        open={uploadPaperDialogOpen}
        onOpenChange={setUploadPaperDialogOpen}
        title="Upload PDF or photo"
        primaryLabel="Paper or worksheet"
        submitLabel="Upload & select"
        onSubmit={handleDirectPaperUpload}
      />

      {cropEditingQuestion && renderedPages.length > 0 ? (
        <CropEditorDialog
          key={`${cropEditingQuestion.id}-${cropEditingQuestion.crops.map((c) => c.page).join(",")}`}
          open
          onOpenChange={(open) => {
            if (!open) setCropEditingId(null);
          }}
          questionNumber={cropEditingQuestion.number}
          pages={renderedPages}
          initialCrops={cropEditingQuestion.crops}
          onApply={(boxes) => void applyAdjustedCrops(cropEditingQuestion.id, boxes)}
        />
      ) : null}

      {editingBankQuestion ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setEditingBankQuestion(null);
          }}
        >
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl">
            <DialogHeader>
              <DialogTitle>Edit question in bank</DialogTitle>
              <DialogDescription>
                Changes update this question everywhere in your bank and in quizzes that use it.
              </DialogDescription>
            </DialogHeader>
            <QuestionEditorCard
              question={editingBankQuestion}
              officialTopics={officialTopicsForQuestion(editingBankQuestion)}
              canAdjustCrop={false}
              geminiConfigured={geminiConfigured}
              onChange={setEditingBankQuestion}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingBankQuestion(null)}>
                Cancel
              </Button>
              <Button type="button" onClick={() => void saveEditedBankQuestion()}>
                Save changes
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      <Dialog open={bankQuizDialogOpen} onOpenChange={setBankQuizDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create quiz from {selectedBankIds.size} bank questions</DialogTitle>
            <DialogDescription>
              Give this quiz a title so you can run it in a lesson or assign it for practice.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="bank-quiz-title">Quiz title</Label>
            <Input
              id="bank-quiz-title"
              value={bankQuizTitle}
              onChange={(event) => setBankQuizTitle(event.target.value)}
              placeholder="e.g. Quadratics & Trigonometry revision"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setBankQuizDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void createQuizFromSelectedBank()}>
              Create quiz
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Import questions from another quiz or the question bank into the active quiz */}
      <Dialog open={importQuizOpen} onOpenChange={setImportQuizOpen}>
        <DialogContent className="flex max-h-[88dvh] flex-col sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>Add questions from another quiz</DialogTitle>
            <DialogDescription>
              Pick a saved quiz or search your question bank, then tick the questions you want to append to this quiz.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3 sm:flex-row">
            <Select
              value={importSourceQuizId}
              onValueChange={(value) => {
                setImportSourceQuizId(String(value));
                setSelectedImportIds(new Set());
              }}
            >
              <SelectTrigger aria-label="Filter by source quiz" className="h-9 w-full bg-card text-xs sm:w-72">
                <span className="truncate">
                  {importSourceQuizId === ALL
                    ? `All quizzes & bank (${bankQuestions.length})`
                    : (importableQuizzes.find((q) => q.id === importSourceQuizId)?.title ?? "All quizzes & bank")}
                </span>
              </SelectTrigger>
              <SelectContent className="text-xs">
                <SelectItem value={ALL}>All quizzes &amp; question bank ({bankQuestions.length})</SelectItem>
                {importableQuizzes.map((quiz) => {
                  const count = quiz.questionIds.filter((id) => bankById.has(id)).length;
                  return (
                    <SelectItem key={quiz.id} value={quiz.id}>
                      {quiz.title} ({count} {count === 1 ? "question" : "questions"})
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>

            <div className="relative min-w-0 flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label="Search questions to import"
                value={importQuery}
                onChange={(event) => setImportQuery(event.target.value)}
                placeholder="Search by topic, question number, text, or paper…"
                className="h-9 pl-9 text-xs"
              />
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            {importCandidateQuestions.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border bg-surface-subtle p-6 text-center text-xs text-muted-foreground">
                No matching questions found. Try switching the quiz filter or clearing your search.
              </div>
            ) : (
              <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {importCandidateQuestions.map((q) => {
                  const alreadyInDraft = draftQuestionIdSet.has(q.id);
                  const checked = selectedImportIds.has(q.id);
                  const cropSrc = q.cropDataUrl || q.cropPages?.[0]?.dataUrl;
                  return (
                    <li
                      key={q.id}
                      className={[
                        "flex flex-col gap-2.5 rounded-xl border p-3.5 transition-colors",
                        alreadyInDraft
                          ? "border-border bg-surface-subtle/60 opacity-65"
                          : checked
                            ? "border-2 border-primary bg-accent/25"
                            : "border-border bg-card hover:border-primary/40",
                      ].join(" ")}
                    >
                      <label className={alreadyInDraft ? "flex flex-col gap-2.5" : "flex cursor-pointer flex-col gap-2.5"}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Checkbox
                              checked={alreadyInDraft || checked}
                              disabled={alreadyInDraft}
                              onCheckedChange={() => {
                                if (!alreadyInDraft) toggleImportSelect(q.id);
                              }}
                              aria-label={`Select question ${q.number}`}
                            />
                            <span className="text-sm font-bold text-foreground">Q{q.number}</span>
                            <StatusPill tone="info">{QUESTION_TYPE_LABEL[q.type]}</StatusPill>
                            <span className="text-xs font-semibold text-muted-foreground">
                              {q.marks} {q.marks === 1 ? "mark" : "marks"}
                            </span>
                          </div>
                          {alreadyInDraft ? <StatusPill tone="neutral">Already in quiz</StatusPill> : null}
                        </div>

                        {cropSrc ? (
                          <div className="overflow-hidden rounded-lg border border-border bg-white p-2">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={cropSrc}
                              alt={`Question ${q.number} preview`}
                              className="mx-auto max-h-44 w-full object-contain object-top"
                              draggable={false}
                            />
                          </div>
                        ) : (
                          <MathContent text={q.promptText} placeholder={`Question ${q.number}`} className="text-sm" />
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="rounded-md bg-accent px-2 py-0.5 font-semibold text-primary">{q.topic}</span>
                          <span className="truncate text-[11px] text-muted-foreground">{q.sourceDocumentName}</span>
                        </div>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setImportQuizOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={selectedImportIds.size === 0}
              onClick={addSelectedImportQuestions}
            >
              <Plus className="size-4" aria-hidden="true" />
              Add{" "}
              {selectedImportIds.size === 0
                ? "questions"
                : `${selectedImportIds.size} ${selectedImportIds.size === 1 ? "question" : "questions"}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SaveForClassDialog draft={saveClassDraft} onOpenChange={(open) => !open && setSaveClassDraft(null)} />
    </Tabs.Root>
  );
}

/** First-page thumbnail for the Documents picker, reusing the whiteboard's cached thumbnail helper. */
function DocThumb({ doc }: { doc: PickableDocument }) {
  const known = doc.thumbnail ?? (doc.kind === "photo" && doc.url ? doc.url : null);
  const [drawn, setDrawn] = useState<string | null>(null);

  useEffect(() => {
    if (known || doc.kind !== "pdf" || !doc.url) return;
    let alive = true;
    void libraryThumbnail(doc.url).then((src) => {
      if (alive) setDrawn(src);
    });
    return () => {
      alive = false;
    };
  }, [known, doc.kind, doc.url]);

  const src = known ?? drawn;
  return (
    <span
      aria-hidden="true"
      className="flex h-14 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-white text-muted-foreground"
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full object-cover object-top" draggable={false} />
      ) : doc.kind === "photo" ? (
        <ImageIcon className="size-4" />
      ) : (
        <FileText className="size-4" />
      )}
    </span>
  );
}
