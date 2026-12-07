"use client";

import { useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Crop,
  Expand,
  Eye,
  EyeOff,
  GripVertical,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { StatusPill } from "@/components/shared/StatusPill";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import {
  QUESTION_TYPE_LABEL,
  questionHasAnswer,
  questionWorkedSteps,
  summarizePartsAnswer,
  sumPartMarks,
  type McqOption,
  type QuestionPart,
  type QuestionType,
  type QuizQuestion,
  type ReSolveResult,
} from "@/lib/quizzes";
import { syllabusTopicsFor } from "@/lib/syllabusTopics";
import { MathContent } from "./MathContent";
import { MathField, MathStepsField } from "./MathField";

const CUSTOM_TOPIC = "__custom__";
const LETTERS = ["A", "B", "C", "D", "E", "F"];
const PART_LETTERS = ["(a)", "(b)", "(c)", "(d)", "(e)", "(f)", "(g)", "(h)"];
const MAX_ANSWER_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_ANSWER_IMAGE_SIDE = 1600;

/** Reads an uploaded question or answer image and scales oversized photos so IndexedDB stays fast and crisp. */
async function readUploadedImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
    throw new Error("Choose a PNG, JPG, WEBP, or GIF image.");
  }
  if (file.size > MAX_ANSWER_IMAGE_BYTES) {
    throw new Error("That image is over 15 MB. Try a smaller image.");
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Couldn’t read that image file."));
      el.src = objectUrl;
    });
    const maxDim = Math.max(img.naturalWidth, img.naturalHeight, 1);
    const scale = Math.min(1, MAX_ANSWER_IMAGE_SIDE / maxDim);
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Couldn’t process that image.");
    ctx.drawImage(img, 0, 0, width, height);
    const outType = file.type === "image/png" ? "image/png" : "image/jpeg";
    return canvas.toDataURL(outType, 0.88);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function AnswerImagePicker({
  label,
  imageUrl,
  onSelect,
  onRemove,
  onEnlarge,
}: {
  label: string;
  imageUrl?: string;
  onSelect: (dataUrl: string) => void;
  onRemove: () => void;
  onEnlarge: (dataUrl: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleFile(file: File) {
    try {
      const dataUrl = await readUploadedImage(file);
      onSelect(dataUrl);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t attach that image.");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void handleFile(file);
        }}
      />

      {imageUrl ? (
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-white p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl}
            alt={label}
            className="mx-auto max-h-56 w-full object-contain"
            draggable={false}
          />
          <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-divider-soft pt-2">
            <Button type="button" variant="ghost" size="xs" onClick={() => onEnlarge(imageUrl)}>
              <Expand className="size-3" aria-hidden="true" />
              Enlarge
            </Button>
            <Button type="button" variant="outline" size="xs" onClick={() => inputRef.current?.click()}>
              <ImagePlus className="size-3" aria-hidden="true" />
              Replace image
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="text-muted-foreground hover:text-destructive"
              onClick={onRemove}
            >
              <X className="size-3" aria-hidden="true" />
              Remove
            </Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-dashed border-border bg-card px-2.5 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-primary/45 hover:bg-accent/40 hover:text-primary"
        >
          <ImagePlus className="size-3.5" aria-hidden="true" />
          Upload answer image
        </button>
      )}
    </div>
  );
}

export function QuestionEditorCard({
  question,
  officialTopics,
  index,
  total,
  canAdjustCrop,
  geminiConfigured = true,
  disabled = false,
  canDrag = false,
  isDragging = false,
  isDragOver = false,
  onChange,
  onAdjustCrop,
  onMove,
  onToggleDisabled,
  onRemove,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: {
  question: QuizQuestion;
  /** Official numbered syllabus topics for the matched syllabus/paper (takes precedence over generic list). */
  officialTopics?: readonly string[];
  index?: number;
  total?: number;
  canAdjustCrop: boolean;
  geminiConfigured?: boolean;
  /** When true, this question is temporarily excluded from the active quiz without deleting it. */
  disabled?: boolean;
  /** Enables the drag-and-drop grip handle for reordering inside the quiz editor. */
  canDrag?: boolean;
  isDragging?: boolean;
  isDragOver?: boolean;
  onChange: (next: QuizQuestion) => void;
  onAdjustCrop?: () => void;
  onMove?: (direction: -1 | 1) => void;
  onToggleDisabled?: () => void;
  onRemove?: () => void;
  onDragStart?: () => void;
  onDragOver?: (event: React.DragEvent) => void;
  onDrop?: () => void;
  onDragEnd?: () => void;
}) {
  const [zoomOpen, setZoomOpen] = useState(false);
  const [cropExpanded, setCropExpanded] = useState(false);
  const [cropIsTall, setCropIsTall] = useState(false);
  const [msZoomOpen, setMsZoomOpen] = useState(false);
  const [answerZoom, setAnswerZoom] = useState<{ title: string; dataUrl: string } | null>(null);
  const [editingOptionIdx, setEditingOptionIdx] = useState<number | null>(null);
  const [editingAllOptions, setEditingAllOptions] = useState(false);
  const [hasEditedPrompt, setHasEditedPrompt] = useState(false);
  const [dragArmed, setDragArmed] = useState(false);
  const questionImageInputRef = useRef<HTMLInputElement>(null);

  // Per-question "Re-solve with AI" state
  const [reSolveOpen, setReSolveOpen] = useState(false);
  const [reSolveNote, setReSolveNote] = useState("");
  const [reSolving, setReSolving] = useState(false);

  const topics =
    officialTopics && officialTopics.length > 0
      ? officialTopics
      : syllabusTopicsFor(question.curriculumId, question.subjectId);
  const isCustomTopic = !topics.includes(question.topic);
  const [customMode, setCustomMode] = useState(isCustomTopic);

  const cropPages =
    question.cropPages && question.cropPages.length > 0
      ? question.cropPages
      : question.cropDataUrl
        ? [{ page: question.crops[0]?.page ?? 1, dataUrl: question.cropDataUrl }]
        : [];
  const hasCrop = cropPages.length > 0;
  const isPaperCrop = question.crops.length > 0 || (question.cropPages !== undefined && question.cropPages.length > 0);
  const cropCollapsible = cropPages.length > 1 || cropIsTall;
  const cropPageSummary =
    cropPages.length === 1
      ? `page ${cropPages[0].page}`
      : cropPages.length > 1
        ? `pages ${cropPages[0].page}–${cropPages[cropPages.length - 1].page}`
        : "";

  const msCropPages =
    question.markSchemeCropPages && question.markSchemeCropPages.length > 0
      ? question.markSchemeCropPages
      : question.markSchemeCropDataUrl
        ? [{ page: question.markSchemeCrops?.[0]?.page ?? 1, dataUrl: question.markSchemeCropDataUrl }]
        : [];
  const hasMsCrop = msCropPages.length > 0;
  const msPageSummary =
    msCropPages.length === 1
      ? `page ${msCropPages[0].page}`
      : msCropPages.length > 1
        ? `pages ${msCropPages[0].page}–${msCropPages[msCropPages.length - 1].page}`
        : "";

  const parts = question.type === "mcq" ? [] : (question.parts ?? []);
  const hasParts = parts.length > 0;
  const topSteps = questionWorkedSteps(question);

  function update(patch: Partial<QuizQuestion>) {
    onChange({
      ...question,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  }

  function updateParts(nextParts: QuestionPart[], confirmAnswer = false) {
    const nextMarks = nextParts.length > 0 ? sumPartMarks(nextParts) : question.marks;
    const summary = nextParts.length > 0 ? summarizePartsAnswer(nextParts) : question.answer;
    update({
      parts: nextParts,
      marks: nextMarks,
      answer: summary,
      ...(confirmAnswer
        ? {
            answerSource: question.answerSource === "mark_scheme" ? "mark_scheme" : "tutor",
            answerConfirmed: true,
          }
        : {}),
    });
  }

  function handleTypeChange(nextType: QuestionType) {
    if (nextType === "mcq") {
      const options: McqOption[] =
        question.options.length >= 2
          ? question.options
          : [
              { label: "A", text: "" },
              { label: "B", text: "" },
              { label: "C", text: "" },
              { label: "D", text: "" },
            ];
      update({ type: nextType, options, parts: [] });
    } else {
      update({ type: nextType, options: [] });
    }
  }

  function updateOption(optionIndex: number, text: string) {
    const next = question.options.map((opt, idx) => (idx === optionIndex ? { ...opt, text } : opt));
    update({ options: next });
  }

  function addOption() {
    if (question.options.length >= LETTERS.length) return;
    const used = new Set(question.options.map((o) => o.label));
    const nextLabel = LETTERS.find((letter) => !used.has(letter)) ?? String(question.options.length + 1);
    const nextIndex = question.options.length;
    update({ options: [...question.options, { label: nextLabel, text: "" }] });
    setEditingOptionIdx(nextIndex);
  }

  function removeOption(optionIndex: number) {
    if (question.options.length <= 2) return;
    const removed = question.options[optionIndex];
    const next = question.options
      .filter((_, idx) => idx !== optionIndex)
      .map((opt, idx) => ({ ...opt, label: LETTERS[idx] ?? opt.label }));
    update({
      options: next,
      answer: question.answer === removed.label ? "" : question.answer,
    });
    setEditingOptionIdx((prev) => (prev === optionIndex ? null : prev !== null && prev > optionIndex ? prev - 1 : prev));
  }

  function addSubPart() {
    const nextLabel = PART_LETTERS[parts.length] ?? `(${parts.length + 1})`;
    const created: QuestionPart = {
      id: `part-${crypto.randomUUID().slice(0, 8)}`,
      label: nextLabel,
      promptText: "",
      marks: 2,
      answer: "",
      workedSteps: [],
    };
    const nextParts = [...parts, created];
    update({
      type: question.type === "mcq" ? "long" : question.type,
      parts: nextParts,
      marks: sumPartMarks(nextParts),
      answer: summarizePartsAnswer(nextParts) || question.answer,
    });
  }

  function updateSubPart(partId: string, patch: Partial<QuestionPart>, editedAnswer = false) {
    const nextParts = parts.map((part) => (part.id === partId ? { ...part, ...patch } : part));
    updateParts(nextParts, editedAnswer);
  }

  function removeSubPart(partId: string) {
    const nextParts = parts.filter((part) => part.id !== partId);
    updateParts(nextParts);
  }

  function handleAnswerEdit(value: string) {
    update({
      answer: value,
      answerSource: question.answerSource === "mark_scheme" ? "mark_scheme" : "tutor",
      answerConfirmed: true,
    });
  }

  function handleStepsEdit(nextSteps: string[]) {
    update({
      workedSteps: nextSteps,
      answerExplanation: nextSteps.join("\n"),
    });
  }

  async function runReSolve() {
    setReSolving(true);
    try {
      const response = await fetch("/api/quizzes/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          curriculumId: question.curriculumId,
          subjectId: question.subjectId,
          questionNumber: question.number,
          questionType: question.type,
          promptText: question.promptText,
          options: question.options,
          parts: parts.map(({ label, promptText, marks, answer, workedSteps }) => ({
            label,
            promptText,
            marks,
            answer,
            workedSteps,
          })),
          marks: question.marks,
          cropImages: cropPages.map((p) => ({ pageNumber: p.page, dataUrl: p.dataUrl })),
          instruction: reSolveNote.trim() || undefined,
        }),
      });

      const payload = (await response.json().catch(() => ({ ok: false, error: "Unexpected response from server." }))) as
        | ({ ok: true } & ReSolveResult)
        | { ok: false; error: string };

      if (!response.ok || !payload.ok) {
        throw new Error(!payload.ok ? payload.error : "Couldn’t re-solve this question right now.");
      }

      update({
        promptText: payload.promptText ?? question.promptText,
        options: payload.options ?? question.options,
        marks: payload.marks ?? question.marks,
        answer: payload.answer || question.answer,
        workedSteps: payload.workedSteps,
        answerExplanation: payload.workedSteps.join("\n"),
        parts: question.type === "mcq" ? [] : payload.parts,
        answerSource: "ai_suggested",
        answerConfirmed: false,
      });

      setReSolveOpen(false);
      setReSolveNote("");
      toast.success(`Re-solved Q${question.number} with ${payload.modelUsed} — check and confirm.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t re-solve this question.");
    } finally {
      setReSolving(false);
    }
  }

  async function handleQuestionImageFile(file: File) {
    try {
      const dataUrl = await readUploadedImage(file);
      setCropExpanded(false);
      setCropIsTall(false);
      update({ cropDataUrl: dataUrl, cropPages: [], crops: [] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t attach that image.");
    }
  }

  const hasAnyAnswer = questionHasAnswer(question);
  const answerPill =
    question.answerSource === "mark_scheme" || msCropPages.length > 0
      ? { label: "From mark scheme", tone: "success" as const }
      : question.answerSource === "tutor" && !hasAnyAnswer
        ? { label: "Add answer", tone: "neutral" as const }
        : question.answerConfirmed
          ? { label: "Answer confirmed", tone: "info" as const }
          : { label: "AI suggested · check & confirm", tone: "warning" as const };

  return (
    <article
      draggable={canDrag && dragArmed}
      onDragStart={(event) => {
        if (!canDrag || !dragArmed) {
          event.preventDefault();
          return;
        }
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", question.id);
        onDragStart?.();
      }}
      onDragOver={(event) => {
        if (!canDrag) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        onDragOver?.(event);
      }}
      onDrop={(event) => {
        if (!canDrag) return;
        event.preventDefault();
        setDragArmed(false);
        onDrop?.();
      }}
      onDragEnd={() => {
        setDragArmed(false);
        onDragEnd?.();
      }}
      className={[
        "rounded-xl border p-4 shadow-2xs transition-all sm:p-5",
        disabled ? "border-dashed border-border bg-surface-subtle/60" : "border-border bg-card",
        isDragging ? "opacity-55" : "",
        isDragOver ? "border-primary ring-2 ring-primary/40" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      aria-label={`Question ${question.number}${disabled ? " (disabled)" : ""}`}
    >
      {/* Top row: drag grip, number, type, marks, status, disable toggle, reorder & remove */}
      <div className="flex flex-wrap items-center gap-2 border-b border-divider-soft pb-3">
        {canDrag ? (
          <button
            type="button"
            onPointerDown={() => setDragArmed(true)}
            onPointerUp={() => setDragArmed(false)}
            onMouseLeave={() => {
              if (!isDragging) setDragArmed(false);
            }}
            aria-label={`Drag to reorder question ${question.number}`}
            title="Drag to reorder"
            className="flex h-8 w-6 cursor-grab items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:cursor-grabbing"
          >
            <GripVertical className="size-4" aria-hidden="true" />
          </button>
        ) : null}
        <div className="flex items-center gap-1.5">
          <Label htmlFor={`q-num-${question.id}`} className="text-xs font-semibold text-muted-foreground">
            Q
          </Label>
          <Input
            id={`q-num-${question.id}`}
            aria-label="Question number"
            value={question.number}
            onChange={(event) => update({ number: event.target.value })}
            className="h-8 w-16 rounded-md px-2 text-center text-sm font-bold"
          />
        </div>

        <Select
          value={question.type === "mcq" ? "mcq" : "long"}
          onValueChange={(value) => handleTypeChange(value as QuestionType)}
        >
          <SelectTrigger aria-label="Question type" size="sm" className="h-8 w-36 bg-card text-xs font-medium">
            <span>{QUESTION_TYPE_LABEL[question.type]}</span>
          </SelectTrigger>
          <SelectContent className="text-xs">
            <SelectItem value="mcq">Multiple choice</SelectItem>
            <SelectItem value="long">Long answer</SelectItem>
          </SelectContent>
        </Select>

        <div className="flex items-center gap-1.5">
          <Input
            id={`q-marks-${question.id}`}
            type="number"
            min={1}
            max={50}
            aria-label="Marks"
            value={question.marks}
            disabled={hasParts}
            title={hasParts ? "Total marks are summed automatically from sub-parts" : "Marks"}
            onChange={(event) => {
              const parsed = Number.parseInt(event.target.value, 10);
              if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 50) update({ marks: parsed });
            }}
            className="h-8 w-16 rounded-md px-2 text-center text-xs font-semibold"
          />
          <Label htmlFor={`q-marks-${question.id}`} className="text-xs text-muted-foreground">
            {question.marks === 1 ? "mark" : "marks"}
            {hasParts ? ` (${parts.length} parts)` : ""}
          </Label>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {disabled ? (
            <StatusPill tone="neutral">Disabled · skipped in quiz</StatusPill>
          ) : (
            <StatusPill tone={answerPill.tone}>{answerPill.label}</StatusPill>
          )}
          {onToggleDisabled ? (
            <Button
              type="button"
              variant={disabled ? "default" : "outline"}
              size="xs"
              onClick={onToggleDisabled}
              aria-pressed={disabled}
              title={disabled ? "Re-enable this question in the quiz" : "Temporarily disable this question in the quiz"}
            >
              {disabled ? (
                <>
                  <Eye className="size-3.5" aria-hidden="true" />
                  Enable
                </>
              ) : (
                <>
                  <EyeOff className="size-3.5" aria-hidden="true" />
                  Disable
                </>
              )}
            </Button>
          ) : null}
          {onMove && index !== undefined && total !== undefined ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={index === 0}
                onClick={() => onMove(-1)}
                aria-label={`Move question ${question.number} up`}
                title="Move up"
              >
                <ArrowUp className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={index === total - 1}
                onClick={() => onMove(1)}
                aria-label={`Move question ${question.number} down`}
                title="Move down"
              >
                <ArrowDown className="size-4" />
              </Button>
            </>
          ) : null}
          {onRemove ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={onRemove}
              aria-label={`Remove question ${question.number}`}
              title="Remove question"
              className="text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="size-4" />
            </Button>
          ) : null}
        </div>
      </div>

      {/* Main grid: Paper crop / question image on left; Topic, Answer/Sub-parts & Worked steps on right */}
      <div
        className={[
          "mt-4 grid grid-cols-1 gap-5 transition-opacity lg:grid-cols-[minmax(0,10fr)_minmax(0,11fr)]",
          disabled ? "opacity-50" : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {/* Left column: Full-width paper crop / uploaded question image + optional typed question */}
        <div className="flex min-w-0 flex-col gap-4">
          {/* Question image / original paper crop */}
          <div className="flex flex-col gap-2">
            <input
              ref={questionImageInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void handleQuestionImageFile(file);
              }}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted-foreground">
                {isPaperCrop
                  ? `Original paper crop${cropPageSummary ? ` · ${cropPageSummary}` : ""}`
                  : "Question image"}
              </span>

              <div className="flex flex-wrap items-center gap-1">
                {hasCrop ? (
                  <>
                    <Button type="button" variant="ghost" size="xs" onClick={() => setZoomOpen(true)}>
                      <Expand className="size-3.5" aria-hidden="true" />
                      Enlarge
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => questionImageInputRef.current?.click()}
                    >
                      <ImagePlus className="size-3.5" aria-hidden="true" />
                      Replace image
                    </Button>
                  </>
                ) : null}
                {canAdjustCrop && onAdjustCrop ? (
                  <Button type="button" variant="outline" size="xs" onClick={onAdjustCrop}>
                    <Crop className="size-3.5" aria-hidden="true" />
                    Adjust crop
                  </Button>
                ) : null}
                {hasCrop ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => {
                      setCropExpanded(false);
                      setCropIsTall(false);
                      update({ cropDataUrl: undefined, cropPages: [], crops: [] });
                    }}
                  >
                    <X className="size-3.5" aria-hidden="true" />
                    Remove
                  </Button>
                ) : null}
              </div>
            </div>

            {hasCrop ? (
              <div className="overflow-hidden rounded-lg border border-border bg-white p-2">
                <div className={!cropExpanded && cropCollapsible ? "relative max-h-[420px] overflow-hidden" : ""}>
                  <div className="flex flex-col gap-2">
                    {cropPages.map((slice, idx) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={`${slice.page}-${idx}`}
                        src={slice.dataUrl}
                        alt={
                          isPaperCrop
                            ? `Cropped paper view for question ${question.number}, page ${slice.page}`
                            : `Uploaded image for question ${question.number}`
                        }
                        onLoad={(event) => {
                          const img = event.currentTarget;
                          if (img.naturalHeight > img.naturalWidth * 1.15) {
                            setCropIsTall(true);
                          }
                        }}
                        className="block h-auto w-full rounded-xs"
                      />
                    ))}
                  </div>
                  {!cropExpanded && cropCollapsible ? (
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-white via-white/80 to-transparent" />
                  ) : null}
                </div>
                {cropCollapsible ? (
                  <div className="mt-1.5 flex justify-center">
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setCropExpanded((v) => !v)}
                    >
                      {cropExpanded ? (
                        <>
                          <ChevronUp className="size-3.5" aria-hidden="true" />
                          Show less
                        </>
                      ) : (
                        <>
                          <ChevronDown className="size-3.5" aria-hidden="true" />
                          Show full crop
                        </>
                      )}
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="flex min-h-28 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-surface-subtle p-4 text-center text-xs text-muted-foreground">
                <span>No question image or paper crop attached yet.</span>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => questionImageInputRef.current?.click()}
                  >
                    <ImagePlus className="size-3.5" aria-hidden="true" />
                    Upload question image
                  </Button>
                  {canAdjustCrop && onAdjustCrop ? (
                    <Button type="button" variant="outline" size="xs" onClick={onAdjustCrop}>
                      <Crop className="size-3.5" aria-hidden="true" />
                      Crop from paper
                    </Button>
                  ) : null}
                </div>
              </div>
            )}
          </div>

          {/* Typed question text — shown when there is no paper crop or when text has been entered */}
          {!hasCrop || hasEditedPrompt || question.promptText.trim().length > 0 ? (
            <MathField
              id={`q-stem-${question.id}`}
              label="Question"
              value={question.promptText}
              onChange={(next) => {
                setHasEditedPrompt(true);
                update({ promptText: next });
              }}
              placeholder="Write the question with LaTeX, e.g. Find $\\mathbf{M}^{-1}$ where $\\mathbf{M} = \\begin{pmatrix} k & k \\\\ 0 & 1 \\end{pmatrix}$."
              emptyLabel="Click to add question wording."
            />
          ) : null}
        </div>

        {/* Right column: Syllabus topic, AI Re-solve, MCQ options OR structured Sub-parts / Answer + Worked steps */}
        <div className="flex min-w-0 flex-col gap-3.5">
          {/* Syllabus topic + official paper tag */}
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor={`q-topic-${question.id}`} className="text-xs font-semibold text-foreground">
                Syllabus topic
              </Label>
              {question.syllabusCode || question.componentName ? (
                <span className="truncate rounded-full bg-surface-subtle px-2 py-0.5 text-[10px] font-semibold text-text-secondary ring-1 ring-border">
                  {[question.syllabusCode, question.componentName].filter(Boolean).join(" · ")}
                </span>
              ) : null}
            </div>
            {!customMode ? (
              <Select
                value={topics.includes(question.topic) ? question.topic : CUSTOM_TOPIC}
                onValueChange={(value) => {
                  const chosen = String(value);
                  if (chosen === CUSTOM_TOPIC) {
                    setCustomMode(true);
                  } else {
                    update({ topic: chosen });
                  }
                }}
              >
                <SelectTrigger id={`q-topic-${question.id}`} className="h-9 w-full bg-card text-xs">
                  <span className="truncate">{question.topic || "Pick a topic"}</span>
                </SelectTrigger>
                <SelectContent className="text-xs">
                  {topics.map((topic) => (
                    <SelectItem key={topic} value={topic}>
                      {topic}
                    </SelectItem>
                  ))}
                  <SelectItem value={CUSTOM_TOPIC}>Other / type custom topic…</SelectItem>
                </SelectContent>
              </Select>
            ) : (
              <div className="flex gap-1.5">
                <Input
                  id={`q-topic-${question.id}`}
                  value={question.topic}
                  onChange={(event) => update({ topic: event.target.value })}
                  placeholder="Enter syllabus topic"
                  className="h-9 text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setCustomMode(false);
                    if (!topics.includes(question.topic) && topics[0]) update({ topic: topics[0] });
                  }}
                >
                  List
                </Button>
              </div>
            )}
          </div>

          {/* MCQ Options: click letter to mark correct, click option text to edit inline */}
          {question.type === "mcq" ? (
            <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface-subtle p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">
                  Options (click letter to mark right answer)
                </span>
                <div className="flex items-center gap-1">
                  {editingAllOptions ? (
                    <Button
                      type="button"
                      variant="default"
                      size="xs"
                      onClick={() => {
                        setEditingAllOptions(false);
                        setEditingOptionIdx(null);
                      }}
                    >
                      <Eye className="size-3" aria-hidden="true" />
                      Done
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="default"
                      size="xs"
                      onClick={() => {
                        setEditingAllOptions(true);
                        setEditingOptionIdx(null);
                      }}
                    >
                      <Code2 className="size-3" aria-hidden="true" />
                      Edit LaTeX
                    </Button>
                  )}
                  {question.options.length < LETTERS.length ? (
                    <Button type="button" variant="ghost" size="xs" onClick={addOption}>
                      <Plus className="size-3" aria-hidden="true" />
                      Add
                    </Button>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                {question.options.map((option, optIdx) => {
                  const isCorrect = question.answer.toUpperCase() === option.label.toUpperCase();
                  const isEditingThis = editingAllOptions || editingOptionIdx === optIdx;
                  return (
                    <div key={`${option.label}-${optIdx}`} className="group flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleAnswerEdit(option.label)}
                        aria-pressed={isCorrect}
                        aria-label={`Mark option ${option.label} as correct`}
                        title="Mark as correct answer"
                        className={
                          isCorrect
                            ? "flex size-8 shrink-0 items-center justify-center rounded-md bg-status-success-fg text-xs font-bold text-white"
                            : "flex size-8 shrink-0 items-center justify-center rounded-md border border-input bg-card text-xs font-bold text-foreground hover:bg-accent hover:text-primary"
                        }
                      >
                        {option.label}
                      </button>

                      {isEditingThis ? (
                        <Input
                          autoFocus={!editingAllOptions && editingOptionIdx === optIdx}
                          value={option.text}
                          aria-label={`Option ${option.label} text`}
                          onChange={(event) => updateOption(optIdx, event.target.value)}
                          onBlur={() => {
                            if (!editingAllOptions) {
                              setEditingOptionIdx((prev) => (prev === optIdx ? null : prev));
                            }
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === "Escape") {
                              event.preventDefault();
                              if (editingAllOptions) {
                                setEditingAllOptions(false);
                              } else {
                                setEditingOptionIdx(null);
                              }
                            }
                          }}
                          placeholder={`Option ${option.label} (LaTeX supported)`}
                          className="h-8 flex-1 bg-card font-mono text-xs"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setEditingOptionIdx(optIdx)}
                          title="Click to edit option"
                          className={
                            isCorrect
                              ? "min-h-8 flex-1 cursor-text rounded-md border border-status-success-fg/40 bg-status-success-bg/50 px-2.5 py-1.5 text-left text-xs transition-colors hover:border-primary/45"
                              : "min-h-8 flex-1 cursor-text rounded-md border border-border bg-card px-2.5 py-1.5 text-left text-xs transition-colors hover:border-primary/45"
                          }
                        >
                          <MathContent text={option.text} placeholder={`Click to edit option ${option.label}`} inline />
                        </button>
                      )}

                      {question.options.length > 2 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => removeOption(optIdx)}
                          aria-label={`Remove option ${option.label}`}
                          className={
                            isEditingThis
                              ? "shrink-0 text-muted-foreground hover:text-destructive"
                              : "shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 hover:text-destructive"
                          }
                        >
                          <X className="size-3.5" />
                        </Button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Answer & Worked Solution Container */}
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface-subtle p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-foreground">
                {hasParts ? `Answers & worked steps (${parts.length} parts)` : "Answer & worked steps"}
              </span>

              <div className="flex flex-wrap items-center gap-1.5">
                {question.type !== "mcq" ? (
                  <Button type="button" variant="outline" size="xs" onClick={addSubPart}>
                    <Plus className="size-3" aria-hidden="true" />
                    Add sub-part
                  </Button>
                ) : null}
                {geminiConfigured ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={reSolving}
                    onClick={() => setReSolveOpen((v) => !v)}
                  >
                    {reSolving ? (
                      <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <RefreshCw className="size-3" aria-hidden="true" />
                    )}
                    Re-solve with AI
                  </Button>
                ) : null}
                {!question.answerConfirmed ? (
                  <Button type="button" size="xs" onClick={() => update({ answerConfirmed: true })}>
                    <Check className="size-3" aria-hidden="true" />
                    Confirm answer
                  </Button>
                ) : question.answerSource === "ai_suggested" ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-status-success-fg">
                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                    Confirmed
                  </span>
                ) : null}
              </div>
            </div>

            {/* Inline AI Re-solve drawer */}
            {reSolveOpen ? (
              <div className="flex flex-col gap-2 rounded-lg border border-primary/35 bg-accent/60 p-3">
                <p className="text-xs font-semibold text-primary">
                  Re-solve Q{question.number} with Gemini Deep Maths (thinking model)
                </p>
                <p className="text-[11px] text-text-secondary">
                  Reformats equations in clean LaTeX, breaks out sub-parts (a)/(b)/(c) and verifies every worked step.
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    value={reSolveNote}
                    onChange={(event) => setReSolveNote(event.target.value)}
                    placeholder="Optional note (e.g. 'Check part (d) determinant')"
                    className="h-8 flex-1 bg-card text-xs"
                  />
                  <div className="flex items-center gap-1.5">
                    <Button type="button" size="xs" disabled={reSolving} onClick={() => void runReSolve()}>
                      {reSolving ? (
                        <>
                          <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                          Solving…
                        </>
                      ) : (
                        <>
                          <Sparkles className="size-3" aria-hidden="true" />
                          Run Deep Maths
                        </>
                      )}
                    </Button>
                    <Button type="button" variant="ghost" size="xs" onClick={() => setReSolveOpen(false)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}

            {/* Crisp Mark Scheme crop preview when split from a Mark Scheme PDF */}
            {hasMsCrop ? (
              <div className="flex flex-col gap-2 rounded-lg border border-status-success-fg/25 bg-card p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-status-success-fg">
                    Mark scheme crop{msPageSummary ? ` · ${msPageSummary}` : ""}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button type="button" variant="ghost" size="xs" onClick={() => setMsZoomOpen(true)}>
                      <Expand className="size-3.5" aria-hidden="true" />
                      Enlarge
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() =>
                        update({
                          markSchemeCrops: [],
                          markSchemeCropDataUrl: undefined,
                          markSchemeCropPages: [],
                          ...(question.answerSource === "mark_scheme" ? { answerSource: "tutor" } : {}),
                        })
                      }
                    >
                      <X className="size-3.5" aria-hidden="true" />
                      Remove
                    </Button>
                  </div>
                </div>

                <div className="flex max-h-80 flex-col gap-2 overflow-y-auto rounded-md border border-border bg-white p-1.5">
                  {msCropPages.map((slice, idx) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={`ms-${slice.page}-${idx}`}
                      src={slice.dataUrl}
                      alt={`Mark scheme crop for question ${question.number}, page ${slice.page}`}
                      className="block h-auto w-full object-contain object-top"
                    />
                  ))}
                </div>
              </div>
            ) : null}

            {/* Structured Sub-parts OR Single-part Answer + Steps */}
            {hasParts ? (
              <div className="flex flex-col gap-3">
                {parts.map((part) => (
                  <div
                    key={part.id}
                    className="flex flex-col gap-2.5 rounded-lg border border-border bg-card p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-divider-soft pb-2">
                      <div className="flex items-center gap-2">
                        <Input
                          aria-label={`Sub-part ${part.label} label`}
                          value={part.label}
                          onChange={(event) => updateSubPart(part.id, { label: event.target.value })}
                          className="h-7 w-14 rounded px-1.5 text-center text-xs font-bold text-primary"
                        />
                        <div className="flex items-center gap-1">
                          <Input
                            type="number"
                            min={1}
                            max={50}
                            aria-label={`Sub-part ${part.label} marks`}
                            value={part.marks}
                            onChange={(event) => {
                              const parsed = Number.parseInt(event.target.value, 10);
                              if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 50) {
                                updateSubPart(part.id, { marks: parsed });
                              }
                            }}
                            className="h-7 w-14 rounded px-1.5 text-center text-xs font-semibold"
                          />
                          <span className="text-[11px] text-muted-foreground">
                            {part.marks === 1 ? "mark" : "marks"}
                          </span>
                        </div>
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Remove sub-part ${part.label}`}
                        title="Remove sub-part"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => removeSubPart(part.id)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>

                    <MathField
                      id={`part-answer-${part.id}`}
                      label={`Part ${part.label} answer`}
                      value={part.answer}
                      onChange={(next) => updateSubPart(part.id, { answer: next }, true)}
                      compact
                      emptyLabel="Click to enter the answer."
                    />

                    <AnswerImagePicker
                      label={`Question ${question.number} ${part.label} answer image`}
                      imageUrl={part.answerImageUrl}
                      onSelect={(dataUrl) => updateSubPart(part.id, { answerImageUrl: dataUrl }, true)}
                      onRemove={() => updateSubPart(part.id, { answerImageUrl: undefined })}
                      onEnlarge={(dataUrl) =>
                        setAnswerZoom({
                          title: `Question ${question.number} ${part.label} · answer image`,
                          dataUrl,
                        })
                      }
                    />

                    <MathStepsField
                      idPrefix={`part-steps-${part.id}`}
                      label={`Part ${part.label} worked steps`}
                      steps={part.workedSteps}
                      onChange={(nextSteps) => updateSubPart(part.id, { workedSteps: nextSteps })}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <>
                {question.type === "mcq" ? (
                  <div className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-xs">
                    <span className="font-semibold text-muted-foreground">Correct option:</span>
                    <Input
                      id={`q-ans-${question.id}`}
                      value={question.answer}
                      onChange={(event) => handleAnswerEdit(event.target.value.toUpperCase())}
                      placeholder="e.g. B"
                      className="h-7 w-16 text-center text-xs font-bold"
                    />
                    {question.options.find((o) => o.label.toUpperCase() === question.answer.toUpperCase()) ? (
                      <span className="min-w-0 flex-1">
                        <MathContent
                          text={
                            question.options.find((o) => o.label.toUpperCase() === question.answer.toUpperCase())!
                              .text
                          }
                          inline
                        />
                      </span>
                    ) : null}
                  </div>
                ) : (
                  <MathField
                    id={`q-ans-${question.id}`}
                    label="Answer / mark scheme"
                    value={question.answer}
                    onChange={handleAnswerEdit}
                    compact
                    emptyLabel="Click to add the expected answer."
                  />
                )}

                <AnswerImagePicker
                  label={`Question ${question.number} answer image`}
                  imageUrl={question.answerImageUrl}
                  onSelect={(dataUrl) =>
                    update({
                      answerImageUrl: dataUrl,
                      answerSource: question.answerSource === "mark_scheme" ? "mark_scheme" : "tutor",
                      answerConfirmed: true,
                    })
                  }
                  onRemove={() => update({ answerImageUrl: undefined })}
                  onEnlarge={(dataUrl) =>
                    setAnswerZoom({
                      title: `Question ${question.number} · answer image`,
                      dataUrl,
                    })
                  }
                />

                <MathStepsField
                  idPrefix={`q-steps-${question.id}`}
                  label="Worked steps / marking points"
                  steps={topSteps}
                  onChange={handleStepsEdit}
                />
              </>
            )}

            {question.answerSource === "ai_suggested" && !question.answerConfirmed ? (
              <p className="flex items-center gap-1.5 text-[11px] text-status-warning-fg">
                <Sparkles className="size-3 shrink-0" aria-hidden="true" />
                Suggested by Gemini — check the steps and maths before confirming, or click Re-solve with AI.
              </p>
            ) : null}
          </div>
        </div>
      </div>

      {/* Enlarged crop preview dialog */}
      {zoomOpen && hasCrop ? (
        <Dialog open={zoomOpen} onOpenChange={setZoomOpen}>
          <DialogContent className="sm:max-w-3xl">
            <DialogHeader>
              <DialogTitle>
                {isPaperCrop
                  ? `Question ${question.number} · original paper crop${cropPageSummary ? ` (${cropPageSummary})` : ""}`
                  : `Question ${question.number} · question image`}
              </DialogTitle>
            </DialogHeader>
            <div className="flex max-h-[78dvh] flex-col gap-3 overflow-y-auto rounded-lg border border-border bg-white p-3">
              {cropPages.map((slice, idx) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={`zoom-${slice.page}-${idx}`}
                  src={slice.dataUrl}
                  alt={`Full-size crop for question ${question.number}, page ${slice.page}`}
                  className="mx-auto h-auto w-full object-contain"
                />
              ))}
            </div>
          </DialogContent>
        </Dialog>
      ) : null}

      {/* Enlarged mark scheme crop preview dialog */}
      {msZoomOpen && hasMsCrop ? (
        <Dialog open={msZoomOpen} onOpenChange={setMsZoomOpen}>
          <DialogContent className="sm:max-w-3xl">
            <DialogHeader>
              <DialogTitle>
                Question {question.number} · mark scheme crop{msPageSummary ? ` (${msPageSummary})` : ""}
              </DialogTitle>
            </DialogHeader>
            <div className="flex max-h-[78dvh] flex-col gap-3 overflow-y-auto rounded-lg border border-border bg-white p-3">
              {msCropPages.map((slice, idx) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={`ms-zoom-${slice.page}-${idx}`}
                  src={slice.dataUrl}
                  alt={`Full-size mark scheme crop for question ${question.number}, page ${slice.page}`}
                  className="mx-auto h-auto w-full object-contain"
                />
              ))}
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
      {/* Enlarged uploaded answer image dialog */}
      {answerZoom ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setAnswerZoom(null);
          }}
        >
          <DialogContent className="sm:max-w-3xl">
            <DialogHeader>
              <DialogTitle>{answerZoom.title}</DialogTitle>
            </DialogHeader>
            <div className="flex max-h-[78dvh] items-center justify-center rounded-lg border border-border bg-white p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={answerZoom.dataUrl}
                alt={answerZoom.title}
                className="max-h-[72dvh] w-auto max-w-full object-contain"
              />
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </article>
  );
}
