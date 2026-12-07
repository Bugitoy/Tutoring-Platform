"use client";

import { useRef, useState } from "react";
import { FileCheck2, FileText, Loader2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function UploadDocumentDialog({
  open,
  onOpenChange,
  title = "Upload document",
  description = "Upload a PDF or photo, and optionally attach its mark scheme so you can switch between both in the PDF reader.",
  primaryLabel = "Paper or document",
  submitLabel = "Upload",
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  primaryLabel?: string;
  submitLabel?: string;
  onSubmit: (paperFile: File, markSchemeFile?: File) => Promise<void>;
}) {
  const [paperFile, setPaperFile] = useState<File | null>(null);
  const [markSchemeFile, setMarkSchemeFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const paperInputRef = useRef<HTMLInputElement>(null);
  const markSchemeInputRef = useRef<HTMLInputElement>(null);

  function handleOpenChange(next: boolean) {
    if (submitting) return;
    if (!next) {
      setPaperFile(null);
      setMarkSchemeFile(null);
    }
    onOpenChange(next);
  }

  async function handleConfirm() {
    if (!paperFile || submitting) return;
    setSubmitting(true);
    try {
      await onSubmit(paperFile, markSchemeFile ?? undefined);
      setPaperFile(null);
      setMarkSchemeFile(null);
      onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-1">
          {/* Required paper / document picker */}
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-foreground">{primaryLabel}</span>
            <input
              ref={paperInputRef}
              type="file"
              accept="application/pdf,image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) setPaperFile(file);
              }}
            />
            {paperFile ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/35 bg-accent/40 px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <FileText className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="truncate text-xs font-semibold text-foreground">{paperFile.name}</span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Clear selected file"
                  onClick={() => setPaperFile(null)}
                >
                  <X className="size-3.5" />
                </Button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => paperInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-surface-subtle px-4 py-5 text-center transition-colors hover:border-primary/45 hover:bg-accent/30"
              >
                <Upload className="size-5 text-primary" aria-hidden="true" />
                <span className="text-xs font-semibold text-foreground">Choose PDF or photo</span>
                <span className="text-[11px] text-muted-foreground">PDF, PNG, JPG, or WEBP up to 100 MB</span>
              </button>
            )}
          </div>

          {/* Optional mark scheme picker */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">Mark scheme</span>
              <span className="text-[11px] text-muted-foreground">Optional</span>
            </div>
            <input
              ref={markSchemeInputRef}
              type="file"
              accept="application/pdf,image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) setMarkSchemeFile(file);
              }}
            />
            {markSchemeFile ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-status-success-fg/30 bg-status-success-bg/50 px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <FileCheck2 className="size-4 shrink-0 text-status-success-fg" aria-hidden="true" />
                  <span className="truncate text-xs font-semibold text-foreground">{markSchemeFile.name}</span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Remove mark scheme"
                  onClick={() => setMarkSchemeFile(null)}
                >
                  <X className="size-3.5" />
                </Button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => markSchemeInputRef.current?.click()}
                className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-surface-subtle/60 px-4 py-3 text-xs font-medium text-text-secondary transition-colors hover:border-primary/45 hover:bg-accent/30 hover:text-foreground"
              >
                <FileCheck2 className="size-4 text-muted-foreground" aria-hidden="true" />
                Attach mark scheme PDF or photo
              </button>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" disabled={submitting} onClick={() => handleOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={!paperFile || submitting} onClick={() => void handleConfirm()}>
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Uploading…
              </>
            ) : (
              submitLabel
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
