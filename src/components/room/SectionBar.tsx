"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "cn";
import {
  Eye,
  EyeOff,
  FileDown,
  FilePlus2,
  Footprints,
  Lock,
  Maximize,
  Minimize,
  MoreHorizontal,
  NotebookText,
  Pencil,
  PencilLine,
  Plus,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Upload,
} from "lucide-react";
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
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TileRadioGroup } from "@/components/shared/TileRadioGroup";
import { PaperPreview } from "./PaperPreview";
import type { BoardControls } from "@/lib/board";
import {
  CUSTOM_PAGE_SIDE,
  MAX_PAGES,
  PAPERS,
  PAPER_DENSITIES,
  PAPER_SPACING,
  SHEET_SHAPES,
  choiceLabel,
  choiceSize,
  cleanName,
  sameChoice,
  type Paper,
  type PaperDensity,
  type SectionChoice,
  type SectionRecord,
  type SectionShape,
} from "@/lib/sections";

type Section = SectionRecord;

type SectionBarProps = {
  sections: Section[];
  /** The section you're in. */
  current: string;
  /** The section the other person is in, marked with a dot. */
  partnerSection: string | null;
  /** "Ms. Molefe" or "Neo". */
  partnerLabel: string;
  /** The student is looking at another page than the tutor: offer the way back. */
  showBack: boolean;
  /** The student's board: the tutor is in a private section, preparing a page. */
  partnerPreparing?: boolean;
  /** The student's board, locked or hidden by the tutor: sections can be visited, not changed. */
  readOnly?: boolean;
  /** The tutor's board: the board controls menu, and private sections. */
  tutor?: boolean;
  controls?: BoardControls;
  onControlsChange?: (changes: Partial<BoardControls>) => void;
  onMakePrivate?: (section: Section) => void;
  onShowToStudent?: (section: Section) => void;
  onGo: (section: Section) => void;
  onBack: () => void;
  /** The kind the + chooser starts on: the one added last. */
  choice: SectionChoice;
  onAdd: (choice: SectionChoice, options?: { private?: boolean }) => void;
  onRename: (section: Section, name: string) => void;
  /** The section's paper changed, from its ⋯ menu. */
  onPaper: (section: Section, paper: Paper, density: PaperDensity) => void;
  /** How many things are in the section, so deleting an empty one needn't ask. */
  contentCount: (section: Section) => number;
  onDelete: (section: Section) => void;
  /** One more page at the end of the section you're in (also the + under its last page). */
  onAddPage: () => void;
  /** + → Upload PDF or photo: opens the file picker; it opens in a new section (private: the tutor's). */
  onUpload: (hidden: boolean) => void;
  /** The section's ⋯ → Export…: its pages as a PDF or an image (also on a locked board). */
  onExport: (section: Section) => void;
  /** The board is fullscreen; the last button toggles it. */
  full?: boolean;
  onToggleFull?: () => void;
};

/**
 * The whiteboard's sections, under the board: go to a section, add one, rename or delete the one
 * you're in. Each section is its own board, with its pages stacked in it (see `src/lib/sections.ts`).
 * The tutor's has the board controls too: private sections (made in + or from a section's ⋯, shown
 * with Show to Neo), and a menu to lock the board, hide it, and turn Follow me off and on.
 */
export function SectionBar({
  sections,
  current,
  partnerSection,
  partnerLabel,
  showBack,
  partnerPreparing = false,
  readOnly = false,
  tutor = false,
  controls,
  onControlsChange,
  onMakePrivate,
  onShowToStudent,
  onGo,
  onBack,
  choice,
  onAdd,
  onRename,
  onPaper,
  contentCount,
  onDelete,
  onAddPage,
  onUpload,
  onExport,
  full = false,
  onToggleFull,
}: SectionBarProps) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Section | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // The page you're on stays in sight in the bar (a new page is added at its end).
  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-current="page"]')
      ?.closest("li")
      ?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [current, sections]);

  function finishRename(section: Section, value: string) {
    setRenaming(null);
    const name = cleanName(value);
    if (name && name !== section.name) onRename(section, name);
  }

  function askDelete(section: Section) {
    if (contentCount(section) === 0) onDelete(section);
    else setDeleting(section);
  }

  /** The sections the student has too: there's always at least one. */
  const shared = sections.filter((section) => !section.private).length;
  const currentRecord = sections.find((section) => section.id === current);

  return (
    <nav
      aria-label="Whiteboard sections"
      className="flex h-9 shrink-0 items-center gap-1 border-t border-border bg-card px-1.5 sm:h-11 sm:px-2 phone-land:h-9"
    >
      <ul ref={listRef} className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {sections.map((page) => {
          const here = page.id === current;
          const partnerHere = page.id === partnerSection;
          return (
            <li key={page.id} className="flex shrink-0 items-center">
              {renaming === page.id ? (
                <input
                  aria-label="Section name"
                  defaultValue={page.name}
                  maxLength={40}
                  autoFocus
                  onFocus={(event) => event.currentTarget.select()}
                  onBlur={(event) => finishRename(page, event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                    if (event.key === "Escape") setRenaming(null);
                  }}
                  className="h-7 w-40 rounded-md sm:h-8 border border-ring bg-background px-2 text-sm outline-none"
                />
              ) : (
                <button
                  type="button"
                  aria-current={here ? "page" : undefined}
                  title={
                    page.private
                      ? `Only you can see this section, until you show it to ${partnerLabel}`
                      : partnerHere
                        ? `${partnerLabel} is in this section`
                        : undefined
                  }
                  onClick={() => onGo(page)}
                  onDoubleClick={() => !readOnly && setRenaming(page.id)}
                  className={cn(
                    "flex h-7 max-w-48 items-center sm:h-8 gap-1.5 rounded-md px-3 text-sm whitespace-nowrap transition-colors phone-land:h-7 phone-land:px-2.5 phone-land:text-xs",
                    here
                      ? "bg-accent font-semibold text-primary"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {page.private ? (
                    <EyeOff aria-hidden="true" className="size-3.5 shrink-0" />
                  ) : null}
                  <span className="truncate">{page.name}</span>
                  {page.private ? <span className="sr-only">(private: only you can see it)</span> : null}
                  {partnerHere ? (
                    <>
                      {/* The colour of their pointer on the board. */}
                      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-[hsl(210_100%_68%)]" />
                      <span className="sr-only">({partnerLabel} is in this section)</span>
                    </>
                  ) : null}
                </button>
              )}
              {here && renaming !== page.id && readOnly ? (
                // A locked board can't be changed, but its pages can still be exported.
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={<Button variant="ghost" size="icon-xs" aria-label={`Options for ${page.name}`} />}
                  >
                    <MoreHorizontal aria-hidden="true" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent side="top" className="w-44">
                    <DropdownMenuItem onClick={() => onExport(page)}>
                      <FileDown aria-hidden="true" />
                      Export…
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
              {here && renaming !== page.id && !readOnly ? (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={<Button variant="ghost" size="icon-xs" aria-label={`Options for ${page.name}`} />}
                  >
                    <MoreHorizontal aria-hidden="true" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent side="top" className="w-44">
                    <DropdownMenuItem onClick={() => setRenaming(page.id)}>
                      <Pencil aria-hidden="true" />
                      Rename
                    </DropdownMenuItem>
                    {page.endless ? null : (
                      <DropdownMenuItem disabled={page.pageCount >= MAX_PAGES} onClick={onAddPage}>
                        <FilePlus2 aria-hidden="true" />
                        Add page
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>
                        <NotebookText aria-hidden="true" />
                        Paper
                        <span className="ml-auto text-xs text-muted-foreground">{paperLabel(page)}</span>
                      </DropdownMenuSubTrigger>
                      <DropdownMenuSubContent className="w-48">
                        <DropdownMenuGroup>
                          <DropdownMenuLabel>Paper</DropdownMenuLabel>
                          <DropdownMenuRadioGroup
                            value={page.paper}
                            onValueChange={(paper: Paper) => onPaper(page, paper, page.density)}
                          >
                            {PAPERS.map((paper) => (
                              <DropdownMenuRadioItem key={paper} value={paper}>
                                {PAPER_LABELS[paper]}
                              </DropdownMenuRadioItem>
                            ))}
                          </DropdownMenuRadioGroup>
                        </DropdownMenuGroup>
                        {page.paper === "blank" ? null : (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuGroup>
                              <DropdownMenuLabel>{page.paper === "graph" ? "Square size" : "Line spacing"}</DropdownMenuLabel>
                              <DropdownMenuRadioGroup
                                value={page.density}
                                onValueChange={(density: PaperDensity) => onPaper(page, page.paper, density)}
                              >
                                {PAPER_DENSITIES.map((density) => (
                                  <DropdownMenuRadioItem key={density} value={density}>
                                    {DENSITY_LABELS[density]}
                                    <span className="ml-auto text-xs text-muted-foreground">
                                      {PAPER_SPACING[page.paper as Exclude<Paper, "blank">][density]} px
                                    </span>
                                  </DropdownMenuRadioItem>
                                ))}
                              </DropdownMenuRadioGroup>
                            </DropdownMenuGroup>
                          </>
                        )}
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                    <DropdownMenuItem onClick={() => onExport(page)}>
                      <FileDown aria-hidden="true" />
                      Export…
                    </DropdownMenuItem>
                    {tutor && onMakePrivate && onShowToStudent ? (
                      <>
                        <DropdownMenuSeparator />
                        {page.private ? (
                          <DropdownMenuItem onClick={() => onShowToStudent(page)}>
                            <Eye aria-hidden="true" />
                            Show to {partnerLabel}
                          </DropdownMenuItem>
                        ) : (
                          // Not the last section the student has.
                          <DropdownMenuItem disabled={shared < 2} onClick={() => onMakePrivate(page)}>
                            <EyeOff aria-hidden="true" />
                            Make private
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                      </>
                    ) : null}
                    <DropdownMenuItem
                      variant="destructive"
                      // Not the last section, nor the last one the student has.
                      disabled={sections.length < 2 || (!page.private && shared < 2)}
                      onClick={() => askDelete(page)}
                    >
                      <Trash2 aria-hidden="true" />
                      Delete section
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </li>
          );
        })}
      </ul>

      {partnerPreparing ? (
        <p
          role="status"
          className="flex h-7 shrink-0 items-center gap-1.5 rounded-md bg-muted px-2.5 text-xs text-muted-foreground sm:h-8 phone-land:h-7"
        >
          <PencilLine aria-hidden="true" className="size-3.5" />
          <span className="max-w-64 truncate max-sm:hidden">{partnerLabel} is preparing a page</span>
          <span className="sm:hidden">Preparing…</span>
        </p>
      ) : null}
      {tutor && onShowToStudent && currentRecord?.private ? (
        <Button
          size="xs"
          className="h-7 shrink-0 px-2.5 text-sm sm:h-8 phone-land:h-7 phone-land:text-xs"
          onClick={() => onShowToStudent(currentRecord)}
        >
          <Eye aria-hidden="true" className="size-4" />
          <span className="max-sm:sr-only">Show to {partnerLabel}</span>
        </Button>
      ) : null}
      {showBack ? (
        <Button
          variant="secondary"
          size="xs"
          aria-label={`Back to ${partnerLabel}’s page`}
          className="h-7 shrink-0 px-2.5 text-sm sm:h-8 phone-land:h-7 phone-land:text-xs"
          onClick={onBack}
        >
          <Undo2 aria-hidden="true" className="size-4" />
          <span className="max-w-64 truncate max-sm:hidden">Back to {partnerLabel}&rsquo;s page</span>
          <span className="sm:hidden">Back</span>
        </Button>
      ) : null}
      {tutor && controls && onControlsChange ? (
        <BoardControlsMenu controls={controls} onChange={onControlsChange} partnerLabel={partnerLabel} />
      ) : null}
      {readOnly ? null : (
        <NewSectionChooser
          choice={choice}
          onAdd={onAdd}
          onUpload={onUpload}
          privateFor={tutor ? partnerLabel : undefined}
        />
      )}
      {onToggleFull ? (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={full ? "Exit fullscreen" : "Fullscreen whiteboard"}
          title={full ? "Exit fullscreen (Esc)" : "Fullscreen"}
          className="size-7 shrink-0 sm:size-8 phone-land:size-7"
          onClick={onToggleFull}
        >
          {full ? <Minimize aria-hidden="true" className="size-4" /> : <Maximize aria-hidden="true" className="size-4" />}
        </Button>
      ) : null}

      <Dialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete &ldquo;{deleting?.name}&rdquo;?</DialogTitle>
            <DialogDescription>
              Everything in this section, on all its pages, is deleted for both of you. You&rsquo;ll have 10
              seconds to undo it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Keep section</DialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                if (deleting) onDelete(deleting);
                setDeleting(null);
              }}
            >
              Delete section
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </nav>
  );
}

/**
 * The tutor's board controls, for the student's board: Lock the board, Hide the board from Neo, and
 * Follow me. The button shows what's on (a lock, a crossed-out eye) so the tutor never forgets.
 */
function BoardControlsMenu({
  controls,
  onChange,
  partnerLabel,
}: {
  controls: BoardControls;
  onChange: (changes: Partial<BoardControls>) => void;
  partnerLabel: string;
}) {
  const active = controls.locked || controls.hidden || !controls.follow;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="xs"
            title="Board controls"
            className={cn(
              "h-7 shrink-0 px-2.5 text-sm sm:h-8 phone-land:h-7 phone-land:text-xs",
              active && "bg-accent text-primary hover:bg-accent",
            )}
          />
        }
      >
        <SlidersHorizontal aria-hidden="true" className="size-4" />
        <span className="max-md:sr-only">Board controls</span>
        {controls.hidden ? (
          <>
            <EyeOff aria-hidden="true" className="size-3.5" />
            <span className="sr-only">(hidden from {partnerLabel})</span>
          </>
        ) : null}
        {controls.locked ? (
          <>
            <Lock aria-hidden="true" className="size-3.5" />
            <span className="sr-only">(locked)</span>
          </>
        ) : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end" className="w-72">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{partnerLabel}&rsquo;s board</DropdownMenuLabel>
          <DropdownMenuCheckboxItem
            checked={controls.locked}
            onCheckedChange={(locked) => onChange({ locked })}
            closeOnClick={false}
          >
            <Lock aria-hidden="true" />
            <span className="flex flex-col">
              Lock the board
              <span className="text-xs text-muted-foreground">They can look and scroll, but not draw</span>
            </span>
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={controls.hidden}
            onCheckedChange={(hidden) => onChange({ hidden })}
            closeOnClick={false}
          >
            <EyeOff aria-hidden="true" />
            <span className="flex flex-col">
              Hide the board from {partnerLabel}
              <span className="text-xs text-muted-foreground">Their board is covered; what you draw waits</span>
            </span>
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={controls.follow}
            onCheckedChange={(follow) => onChange({ follow })}
            closeOnClick={false}
          >
            <Footprints aria-hidden="true" />
            <span className="flex flex-col">
              Follow me
              <span className="text-xs text-muted-foreground">Their board goes to the page you&rsquo;re on</span>
            </span>
          </DropdownMenuCheckboxItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const SHAPE_OPTIONS: { value: SectionShape; label: string }[] = [
  ...(Object.entries(SHEET_SHAPES) as [SectionShape, { label: string }][]).map(([value, { label }]) => ({
    value,
    label,
  })),
  { value: "custom", label: "Custom" },
  { value: "endless", label: "Endless" },
];

const PAPER_LABELS: Record<Paper, string> = { blank: "Blank", lined: "Lined", graph: "Graph" };
const DENSITY_LABELS: Record<PaperDensity, string> = { small: "Small", medium: "Medium", large: "Large" };
const PAPER_OPTIONS = PAPERS.map((value) => ({ value, label: PAPER_LABELS[value] }));
const DENSITY_OPTIONS = PAPER_DENSITIES.map((value) => ({ value, label: DENSITY_LABELS[value] }));

/** "Graph, medium" or "Blank". */
function paperLabel(paper: { paper: Paper; density: PaperDensity }): string {
  return paper.paper === "blank" ? "Blank" : `${PAPER_LABELS[paper.paper]}, ${DENSITY_LABELS[paper.density].toLowerCase()}`;
}

/**
 * + opens a small panel with the new section's kind: its page size, or Endless. It starts on the one
 * added last, so adding another of the same kind is one more tap ("Add another A4 landscape section").
 * Below, its paper (blank, lined or graph) and how close the lines or squares are, and a small
 * preview of the page with that paper, to scale. Under it, Upload PDF or photo: a past paper or a
 * photo of a worksheet opens in a section of its own, its pages as they are.
 */
function NewSectionChooser({
  choice,
  onAdd,
  onUpload,
  privateFor,
}: {
  choice: SectionChoice;
  onAdd: (choice: SectionChoice, options?: { private?: boolean }) => void;
  onUpload: (hidden: boolean) => void;
  /** The tutor's chooser: "Private" keeps the new section from this student until it's shown. */
  privateFor?: string;
}) {
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [picked, setPicked] = useState(choice);
  // Typed sides, kept as text so a half-typed number isn't corrected under your fingers.
  const [width, setWidth] = useState(String(choice.width));
  const [height, setHeight] = useState(String(choice.height));

  function openChanged(next: boolean) {
    setOpen(next);
    if (!next) return;
    // Each time it opens, from the size picked last, and shared.
    setPicked(choice);
    setHidden(false);
    setWidth(String(choice.width));
    setHeight(String(choice.height));
  }

  const custom = picked.shape === "custom";
  const typed = { ...picked, width: Number(width), height: Number(height) };
  const inRange = (value: string) =>
    /^\d+$/.test(value) && Number(value) >= CUSTOM_PAGE_SIDE.min && Number(value) <= CUSTOM_PAGE_SIDE.max;
  const valid = !custom || (inRange(width) && inRange(height));
  const next: SectionChoice = custom ? { ...typed, ...choiceSize(typed) } : picked;
  const label = choiceLabel(next);

  function add() {
    if (!valid) return;
    setOpen(false);
    onAdd(next, { private: hidden });
  }

  return (
    <Popover open={open} onOpenChange={openChanged}>
      <PopoverTrigger
        render={<Button variant="ghost" size="xs" className="h-7 shrink-0 px-2.5 text-sm sm:h-8 phone-land:h-7 phone-land:text-xs" />}
      >
        <Plus aria-hidden="true" className="size-4" />
        <span className="max-sm:sr-only">Add section</span>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" className="max-h-(--available-height) w-[22rem] max-w-[calc(100vw-1rem)] gap-3 overflow-y-auto">
        <p className="font-semibold text-foreground">New section</p>
        <div className="flex flex-col gap-1.5">
          <p aria-hidden="true" className="text-xs font-medium text-muted-foreground">
            Page size
          </p>
          <TileRadioGroup
            label="Page size"
            size="compact"
            value={picked.shape}
            options={SHAPE_OPTIONS}
            onChange={(shape) => setPicked({ ...picked, shape })}
            className="grid grid-cols-2"
          />
        </div>
        {custom ? (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <Input
                aria-label="Width"
                inputMode="numeric"
                value={width}
                onChange={(event) => setWidth(event.currentTarget.value.trim())}
                onKeyDown={(event) => event.key === "Enter" && add()}
                aria-invalid={!inRange(width) || undefined}
                className="w-20"
              />
              <span aria-hidden="true" className="text-muted-foreground">
                ×
              </span>
              <Input
                aria-label="Height"
                inputMode="numeric"
                value={height}
                onChange={(event) => setHeight(event.currentTarget.value.trim())}
                onKeyDown={(event) => event.key === "Enter" && add()}
                aria-invalid={!inRange(height) || undefined}
                className="w-20"
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Each page&rsquo;s width × height, from {CUSTOM_PAGE_SIDE.min} to {CUSTOM_PAGE_SIDE.max}. A4 landscape is
              800 × 566.
            </p>
          </div>
        ) : null}
        <div className="flex flex-col gap-1.5">
          <p aria-hidden="true" className="text-xs font-medium text-muted-foreground">
            Paper
          </p>
          <TileRadioGroup
            label="Paper"
            size="compact"
            value={picked.paper}
            options={PAPER_OPTIONS}
            onChange={(paper) => setPicked({ ...picked, paper })}
            className="grid grid-cols-3"
          />
        </div>
        {picked.paper === "blank" ? null : (
          <div className="flex flex-col gap-1.5">
            <p aria-hidden="true" className="text-xs font-medium text-muted-foreground">
              {picked.paper === "graph" ? "Square size" : "Line spacing"}
            </p>
            <TileRadioGroup
              label={picked.paper === "graph" ? "Square size" : "Line spacing"}
              size="compact"
              value={picked.density}
              options={DENSITY_OPTIONS}
              onChange={(density) => setPicked({ ...picked, density })}
              className="grid grid-cols-3"
            />
          </div>
        )}
        <PaperPreview choice={next} />
        {privateFor ? (
          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-input p-2.5 text-sm has-data-checked:border-primary has-data-checked:bg-accent">
            <Checkbox checked={hidden} onCheckedChange={(checked) => setHidden(checked === true)} className="mt-0.5" />
            <span className="flex flex-col">
              <span className="font-medium text-foreground">Private</span>
              <span className="text-xs text-muted-foreground">
                Only you see it, until you show it to {privateFor}. Good for a question or an answer.
              </span>
            </span>
          </label>
        ) : null}
        <Button onClick={add} disabled={!valid}>
          {hidden
            ? `Add private ${label} section`
            : sameChoice(next, choice)
              ? `Add another ${label} section`
              : `Add ${label} section`}
        </Button>
        <div className="flex items-center gap-2 text-xs text-muted-foreground" aria-hidden="true">
          <span className="h-px flex-1 bg-border" />
          or
          <span className="h-px flex-1 bg-border" />
        </div>
        <Button
          variant="outline"
          onClick={() => {
            setOpen(false);
            onUpload(hidden);
          }}
        >
          <Upload aria-hidden="true" />
          {hidden ? "Upload private PDF or photo" : "Upload PDF or photo"}
        </Button>
        <p className="-mt-1.5 text-xs text-muted-foreground">
          A past paper or a photo of a worksheet opens in its own section, to write on.
        </p>
      </PopoverContent>
    </Popover>
  );
}
