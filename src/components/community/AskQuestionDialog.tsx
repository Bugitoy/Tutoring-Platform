"use client";

import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Crop, ImagePlus, Maximize2, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { QuestionImageLightbox, type LightboxMode } from "@/components/community/QuestionImageLightbox";
import { MathContent } from "@/components/quizzes/MathContent";
import { QUICK_MATH, type MathSnippet } from "@/components/quizzes/MathField";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { askCommunityQuestion } from "@/lib/actions/community";
import { similarQuestions, validateQuestion, type QuestionErrors } from "@/lib/community";
import { consumeCommunityQuestionPrefill } from "@/lib/communityPrefill";
import { CURRICULA, getCurriculum } from "@/lib/curricula";
import {
  FULL_CROP_RECT,
  isFullCrop,
  readFileAsDataUrl,
  renderCroppedImageDataUrl,
  type NormalizedCropRect,
} from "@/lib/imageCrop";
import { insertMathSnippet } from "@/lib/mathText";

export type SimilarCandidate = { id: string; title: string; curriculumId: string; subjectId: string };

type AskQuestionDialogProps = {
  defaultCurriculumId: string;
  defaultSubjectId: string;
  pool: SimilarCandidate[];
  /** Pre-filled from the study helper's "Ask the community", which also opens the dialog. */
  initialTitle?: string;
  baseHref?: string;
};

const MAX_IMAGE_MB = 10;

export function AskQuestionDialog({
  defaultCurriculumId,
  defaultSubjectId,
  pool,
  initialTitle,
  baseHref = "/student/community",
}: AskQuestionDialogProps) {
  const id = useId();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const fileRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [open, setOpen] = useState(Boolean(initialTitle));
  const [title, setTitle] = useState(initialTitle ?? "");
  const [body, setBody] = useState("");
  const [curriculumId, setCurriculumId] = useState(defaultCurriculumId);
  const [subjectId, setSubjectId] = useState(defaultSubjectId);
  const [imageName, setImageName] = useState<string>();
  const [originalImageUrl, setOriginalImageUrl] = useState<string>();
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string>();
  const [cropRect, setCropRect] = useState<NormalizedCropRect>(FULL_CROP_RECT);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [photoModalMode, setPhotoModalMode] = useState<LightboxMode>("view");
  const [openedForCrop, setOpenedForCrop] = useState(false);
  const [errors, setErrors] = useState<QuestionErrors>({});
  const [pending, startTransition] = useTransition();

  const hasPrefillParam = searchParams.get("prefill") === "1";

  useEffect(() => {
    if (!hasPrefillParam) return;
    const frame = window.requestAnimationFrame(() => {
      const prefill = consumeCommunityQuestionPrefill();
      if (!prefill) return;
      setTitle(prefill.title);
      if (prefill.body) setBody(prefill.body);
      if (prefill.curriculumId && getCurriculum(prefill.curriculumId)) {
        setCurriculumId(prefill.curriculumId);
        const validSubs = getCurriculum(prefill.curriculumId)?.subjects ?? [];
        if (prefill.subjectId && validSubs.some((s) => s.id === prefill.subjectId)) {
          setSubjectId(prefill.subjectId);
        }
      }
      if (prefill.imageName) setImageName(prefill.imageName);
      if (prefill.imageDataUrl) {
        setOriginalImageUrl(prefill.imageDataUrl);
        setImagePreviewUrl(prefill.imageDataUrl);
        setCropRect(FULL_CROP_RECT);
        setPhotoModalOpen(false);
      }
      setOpen(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [hasPrefillParam]);

  const curriculum = getCurriculum(curriculumId);
  const subjects = curriculum?.subjects ?? [];
  const subjectName = subjects.find((subject) => subject.id === subjectId)?.name;
  const similar = similarQuestions(title, { curriculumId, subjectId }, pool);

  function insertQuickMath(snippet: MathSnippet) {
    const el = bodyRef.current;
    const start = el?.selectionStart ?? body.length;
    const end = el?.selectionEnd ?? body.length;
    const result = insertMathSnippet(body, start, end, snippet.latex, { display: snippet.display });
    setBody(result.value);
    window.requestAnimationFrame(() => {
      if (!bodyRef.current) return;
      bodyRef.current.focus();
      bodyRef.current.setSelectionRange(result.cursor, result.cursor);
    });
  }

  function openPhotoModal(mode: LightboxMode) {
    setPhotoModalMode(mode);
    setOpenedForCrop(mode === "crop");
    setPhotoModalOpen(true);
  }

  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) {
      setPhotoModalOpen(false);
      if (initialTitle || hasPrefillParam) router.replace(pathname, { scroll: false });
    }
  }

  function clearImage() {
    setImageName(undefined);
    setOriginalImageUrl(undefined);
    setImagePreviewUrl(undefined);
    setCropRect(FULL_CROP_RECT);
    setPhotoModalOpen(false);
  }

  async function handleFileSelect(file: File) {
    if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
      toast.error(`Photos can be up to ${MAX_IMAGE_MB} MB.`);
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setImageName(file.name);
      setOriginalImageUrl(dataUrl);
      setImagePreviewUrl(dataUrl);
      setCropRect(FULL_CROP_RECT);
      setPhotoModalOpen(false);
    } catch {
      toast.error("Could not load that photo. Try a PNG or JPG image.");
    }
  }

  function resetCrop() {
    if (!originalImageUrl) return;
    setImagePreviewUrl(originalImageUrl);
    setCropRect(FULL_CROP_RECT);
  }

  function chooseCurriculum(next: string) {
    setCurriculumId(next);
    const nextSubjects = getCurriculum(next)?.subjects ?? [];
    if (!nextSubjects.some((subject) => subject.id === subjectId)) setSubjectId("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validateQuestion({ title, body, subjectId });
    setErrors(found);
    if (found.title || found.body || found.subject) {
      const firstField = found.title ? "title" : found.body ? "body" : "subject";
      document.getElementById(`${id}-${firstField}`)?.focus();
      return;
    }
    startTransition(async () => {
      let finalImageUrl = imagePreviewUrl;
      if (finalImageUrl && finalImageUrl.length > 350_000) {
        try {
          finalImageUrl = await renderCroppedImageDataUrl(finalImageUrl, FULL_CROP_RECT, {
            maxSide: 1400,
            mimeType: "image/jpeg",
            quality: 0.84,
          });
        } catch {
          // Fall back to the existing preview URL if canvas compression fails.
        }
      }
      const result = await askCommunityQuestion({
        title,
        body,
        curriculumId,
        subjectId,
        imageName,
        imageUrl: finalImageUrl,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Question posted. You’ll get a message when someone answers.");
      setOpen(false);
      router.push(`${baseHref}/${result.questionId}`);
    });
  }

  const hasCroppedImage = Boolean(originalImageUrl && !isFullCrop(cropRect));

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger className={buttonVariants({ className: "h-11 px-4" })}>+ Ask a question</DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-[17px] font-bold">Ask a question</DialogTitle>
          <DialogDescription>Explain what you tried. Helpers answer with steps, not just the answer.</DialogDescription>
        </DialogHeader>
        <form id={`${id}-form`} onSubmit={submit} noValidate className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor={`${id}-title`} className="text-[13px] font-semibold text-foreground">
              Your question
            </label>
            <Input
              id={`${id}-title`}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. Why does 2023 Paper 1 Q5 use x = −2?"
              aria-invalid={Boolean(errors.title)}
              aria-describedby={errors.title ? `${id}-title-error` : undefined}
              className="h-11 rounded-[10px]"
            />
            {errors.title ? (
              <p id={`${id}-title-error`} className="text-[13px] text-destructive">
                {errors.title}
              </p>
            ) : null}
          </div>

          <div className="grid gap-1.5">
            <label htmlFor={`${id}-body`} className="text-[13px] font-semibold text-foreground">
              Details <span className="font-normal text-muted-foreground">(optional)</span>
            </label>

            <div className="flex flex-col gap-2 rounded-[10px] border border-border bg-card p-2.5">
              {/* Quick-insert math toolbar */}
              <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="Insert math symbols">
                {QUICK_MATH.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    title={item.title}
                    onClick={() => insertQuickMath(item)}
                    className="rounded border border-border bg-surface-subtle px-1.5 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-accent hover:text-primary"
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <Textarea
                ref={bodyRef}
                id={`${id}-body`}
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder="What did you try? Where did you get stuck? Use buttons above or $...$ for math."
                rows={4}
                aria-invalid={Boolean(errors.body)}
                aria-describedby={errors.body ? `${id}-body-error` : undefined}
                className="rounded-md bg-surface-subtle font-mono text-xs leading-relaxed"
              />

              {/* Always-visible live KaTeX preview */}
              <div className="rounded-md border border-divider-soft bg-white px-3 py-2">
                <p className="mb-1 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                  Live preview
                </p>
                <MathContent
                  text={body}
                  placeholder="Preview appears here as you type…"
                  className="text-sm text-foreground"
                />
              </div>
            </div>

            {errors.body ? (
              <p id={`${id}-body-error`} className="text-[13px] text-destructive">
                {errors.body}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                void handleFileSelect(file);
              }}
            />
            <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              <ImagePlus aria-hidden="true" />
              {imagePreviewUrl ? "Replace photo" : "Add photo"}
            </Button>
            {imageName ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-divider-soft py-1 pr-1 pl-3 text-xs text-text-secondary">
                {imagePreviewUrl ? (
                  <button
                    type="button"
                    onClick={() => openPhotoModal("view")}
                    title="Click to view full photo"
                    className="max-w-[200px] truncate font-medium text-foreground underline-offset-2 hover:text-primary hover:underline focus-visible:outline-none"
                  >
                    {imageName}
                  </button>
                ) : (
                  <span className="max-w-[200px] truncate">{imageName}</span>
                )}
                <button
                  type="button"
                  aria-label={`Remove ${imageName}`}
                  onClick={clearImage}
                  className="rounded-full p-1 hover:bg-border"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              </span>
            ) : null}
          </div>

          {imagePreviewUrl ? (
            <div className="overflow-hidden rounded-xl border border-border bg-surface-subtle p-2.5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-foreground">Attached photo</span>
                  {hasCroppedImage ? (
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                      Cropped
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openPhotoModal("view")}
                    className="h-7 gap-1 px-2 text-xs"
                  >
                    <Maximize2 className="size-3" aria-hidden="true" />
                    View
                  </Button>
                  {originalImageUrl ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openPhotoModal("crop")}
                      className="h-7 gap-1 px-2 text-xs"
                    >
                      <Crop className="size-3" aria-hidden="true" />
                      {hasCroppedImage ? "Adjust crop" : "Crop"}
                    </Button>
                  ) : null}
                  {hasCroppedImage ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={resetCrop}
                      className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                    >
                      <RotateCcw className="size-3" aria-hidden="true" />
                      Reset
                    </Button>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                onClick={() => openPhotoModal("view")}
                aria-label="View attached photo full size"
                className="group relative block w-full overflow-hidden rounded-lg border border-border bg-white p-2 text-left transition-colors hover:border-primary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imagePreviewUrl}
                  alt={imageName ?? "Attached question preview"}
                  className="mx-auto max-h-52 w-full object-contain object-top"
                />
                <span className="pointer-events-none absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-full bg-slate-900/80 px-2.5 py-1 text-[11px] font-medium text-white shadow-sm transition-colors group-hover:bg-primary">
                  <Maximize2 className="size-3" aria-hidden="true" />
                  Click to view
                </span>
              </button>
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <span id={`${id}-curriculum-label`} className="text-[13px] font-semibold text-foreground">
                Curriculum
              </span>
              <Select value={curriculumId} onValueChange={(value) => chooseCurriculum(String(value))}>
                <SelectTrigger aria-labelledby={`${id}-curriculum-label`} className="h-11 w-full rounded-[10px]">
                  <span className="truncate">{curriculum?.name ?? "Choose"}</span>
                </SelectTrigger>
                <SelectContent>
                  {CURRICULA.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <span id={`${id}-subject-label`} className="text-[13px] font-semibold text-foreground">
                Subject
              </span>
              <Select value={subjectId} onValueChange={(value) => setSubjectId(String(value))}>
                <SelectTrigger
                  id={`${id}-subject`}
                  aria-labelledby={`${id}-subject-label`}
                  aria-invalid={Boolean(errors.subject)}
                  aria-describedby={errors.subject ? `${id}-subject-error` : undefined}
                  className="h-11 w-full rounded-[10px]"
                >
                  <span className="truncate">{subjectName ?? "Choose a subject"}</span>
                </SelectTrigger>
                <SelectContent>
                  {subjects.map((subject) => (
                    <SelectItem key={subject.id} value={subject.id}>
                      {subject.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.subject ? (
                <p id={`${id}-subject-error`} className="text-[13px] text-destructive">
                  {errors.subject}
                </p>
              ) : null}
            </div>
          </div>

          {similar.length > 0 ? (
            <section aria-labelledby={`${id}-similar`} className="rounded-xl bg-accent p-4">
              <h3 id={`${id}-similar`} className="mb-2 text-sm font-bold text-foreground">
                Similar questions
              </h3>
              <p className="mb-2 text-[13px] text-text-secondary">One of these might already have your answer.</p>
              <ul className="flex flex-col gap-1.5">
                {similar.map((question) => (
                  <li key={question.id}>
                    <Link
                      href={`${baseHref}/${question.id}`}
                      onClick={() => setOpen(false)}
                      className="text-sm font-medium text-primary hover:underline"
                    >
                      {question.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => changeOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form={`${id}-form`} disabled={pending}>
            {pending ? "Posting…" : "Post question"}
          </Button>
        </DialogFooter>
      </DialogContent>
      {imagePreviewUrl ? (
        <QuestionImageLightbox
          open={photoModalOpen}
          onOpenChange={setPhotoModalOpen}
          src={imagePreviewUrl}
          originalSrc={originalImageUrl}
          cropRect={cropRect}
          mode={photoModalMode}
          onModeChange={setPhotoModalMode}
          openedForCrop={openedForCrop}
          alt={imageName ?? "Attached question photo"}
          caption={imageName ?? "Attached question photo"}
          onApplyCrop={({ dataUrl, rect }) => {
            setImagePreviewUrl(dataUrl);
            setCropRect(rect);
          }}
        />
      ) : null}
    </Dialog>
  );
}
