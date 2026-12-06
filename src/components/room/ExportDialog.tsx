"use client";

import { useState } from "react";
import { Copy, Download, LoaderCircle } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TileRadioGroup } from "@/components/shared/TileRadioGroup";
import {
  pagesLabel,
  pagesToExport,
  type ExportBackground,
  type ExportFormat,
  type ExportPages,
} from "@/lib/boardExport";
import type { SectionRecord } from "@/lib/sections";

export type ExportChoice = { pages: ExportPages; format: ExportFormat; background: ExportBackground };

type ExportDialogProps = {
  /** The section to export; null keeps the dialog closed. */
  section: SectionRecord | null;
  /** The page you're on in it (0-based). */
  currentPage: number;
  /** Whether this browser can put an image on the clipboard. */
  canCopy: boolean;
  onClose: () => void;
  /** Makes the file (or copies the image); the dialog shows it's busy until it's done. */
  onExport: (choice: ExportChoice) => Promise<void>;
};

type PagesChoice = "all" | "current" | "pick";

const PAPER_NAMES = { blank: "blank", lined: "lined paper", graph: "graph paper" } as const;

/**
 * A section's ⋯ → Export…: which pages (all, this page, or ticked ones), as a PDF, a PNG image or a
 * copied image, with the section's paper or on plain white. Exports stop at the page's edge, as the
 * board does.
 */
export function ExportDialog({ section, currentPage, canCopy, onClose, onExport }: ExportDialogProps) {
  return (
    <Dialog open={section !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        {/* Remade each time it opens, so it starts from this section and page. */}
        {section ? (
          <ExportForm
            key={`${section.id}:${currentPage}`}
            section={section}
            currentPage={currentPage}
            canCopy={canCopy}
            onClose={onClose}
            onExport={onExport}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ExportForm({
  section,
  currentPage,
  canCopy,
  onClose,
  onExport,
}: ExportDialogProps & { section: SectionRecord }) {
  const [pagesChoice, setPagesChoice] = useState<PagesChoice>(section.pageCount > 1 ? "all" : "current");
  const [ticked, setTicked] = useState<number[]>([currentPage]);
  const [format, setFormat] = useState<ExportFormat>("pdf");
  const [background, setBackground] = useState<ExportBackground>("paper");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const several = !section.endless && section.pageCount > 1;
  const pages: ExportPages = pagesChoice === "pick" ? ticked : pagesChoice;
  const chosen = pagesToExport(section, pages, currentPage);
  const hasPaper = section.paper !== "blank";

  const formats: { value: ExportFormat; label: string }[] = [
    { value: "pdf", label: "PDF" },
    { value: "png", label: "PNG image" },
    ...(canCopy ? [{ value: "copy" as const, label: "Copy image" }] : []),
  ];

  async function run() {
    if (chosen.length === 0 || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await onExport({ pages, format, background: hasPaper ? background : "white" });
      onClose();
    } catch (error) {
      console.error(error);
      setFailed(true);
      setBusy(false);
    }
  }

  const what = section.endless ? "the drawing" : several ? pagesLabel(chosen).toLowerCase() : "the page";
  const action =
    format === "copy"
      ? `Copy ${what}`
      : format === "pdf"
        ? "Download PDF"
        : chosen.length > 1
          ? `Download ${chosen.length} PNGs (zip)`
          : "Download PNG";

  return (
    <>
      <DialogHeader>
        <DialogTitle>Export &ldquo;{section.name}&rdquo;</DialogTitle>
        {section.endless ? (
          <DialogDescription>Everything drawn in this section, with a small margin.</DialogDescription>
        ) : null}
      </DialogHeader>

      {several ? (
        <div className="flex flex-col gap-1.5">
          <p aria-hidden="true" className="text-xs font-medium text-muted-foreground">
            Pages
          </p>
          <TileRadioGroup
            label="Pages"
            size="compact"
            value={pagesChoice}
            options={[
              { value: "all", label: `All ${section.pageCount}` },
              { value: "current", label: `This page (${currentPage + 1})` },
              { value: "pick", label: "Choose…" },
            ]}
            onChange={setPagesChoice}
            className="flex flex-wrap *:grow sm:grid sm:grid-cols-3"
          />
          {pagesChoice === "pick" ? (
            <ul aria-label="Pages to export" className="mt-1 flex flex-wrap gap-2">
              {Array.from({ length: section.pageCount }, (_, index) => (
                <li key={index}>
                  <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-input px-2.5 text-sm has-data-checked:border-primary has-data-checked:bg-accent">
                    <Checkbox
                      checked={ticked.includes(index)}
                      onCheckedChange={(checked) =>
                        setTicked((now) => (checked === true ? [...now, index] : now.filter((page) => page !== index)))
                      }
                    />
                    Page {index + 1}
                  </label>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <p aria-hidden="true" className="text-xs font-medium text-muted-foreground">
          As
        </p>
        <TileRadioGroup
          label="Export as"
          size="compact"
          value={format}
          options={formats}
          onChange={setFormat}
          // On phones the tiles wrap onto a second line rather than being cut off.
          className={cn("flex flex-wrap *:grow sm:grid", formats.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}
        />
        <p className="text-xs text-muted-foreground">
          {format === "pdf"
            ? section.endless
              ? "One PDF page, fitted to the drawing."
              : "One PDF page for each page. A4 pages print at real A4."
            : format === "png"
              ? chosen.length > 1
                ? "An image for each page, together in one zip file."
                : "One image file."
              : chosen.length > 1
                ? "One image, with the pages one under another. Paste it into WhatsApp Web, a document or the chat."
                : "Paste it into WhatsApp Web, a document or the chat."}
        </p>
      </div>

      {hasPaper ? (
        <div className="flex flex-col gap-1.5">
          <p aria-hidden="true" className="text-xs font-medium text-muted-foreground">
            Background
          </p>
          <TileRadioGroup
            label="Background"
            size="compact"
            value={background}
            options={[
              { value: "paper", label: `With ${PAPER_NAMES[section.paper]}` },
              { value: "white", label: "Plain white" },
            ]}
            onChange={setBackground}
            className="flex flex-wrap *:grow sm:grid sm:grid-cols-2"
          />
        </div>
      ) : null}

      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          {format === "copy"
            ? "The image couldn’t be copied. Try Download PNG instead."
            : "The export didn’t work. Please try again."}
        </p>
      ) : null}

      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button onClick={run} disabled={busy || chosen.length === 0}>
          {busy ? (
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          ) : format === "copy" ? (
            <Copy aria-hidden="true" className="size-4" />
          ) : (
            <Download aria-hidden="true" className="size-4" />
          )}
          {busy ? (format === "copy" ? "Copying…" : "Exporting…") : action}
        </Button>
      </DialogFooter>
    </>
  );
}
