"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Code2, Eye, Plus, X } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { insertMathSnippet } from "@/lib/mathText";
import { MathContent } from "./MathContent";

export type MathSnippet = {
  label: string;
  title: string;
  latex: string;
  display?: boolean;
};

export const QUICK_MATH: readonly MathSnippet[] = [
  { label: "a/b", title: "Fraction", latex: "\\frac{}{}" },
  { label: "x²", title: "x squared", latex: "x^{2}" },
  { label: "aⁿ", title: "Superscript / power", latex: "^{}" },
  { label: "aₙ", title: "Subscript", latex: "_{}" },
  { label: "√", title: "Square root", latex: "\\sqrt{}" },
  { label: "±", title: "Plus-minus", latex: "\\pm" },
  { label: "≠", title: "Not equal", latex: "\\neq" },
  { label: "≤", title: "Less than or equal", latex: "\\leq" },
  { label: "≥", title: "Greater than or equal", latex: "\\geq" },
  { label: "°", title: "Degrees", latex: "^{\\circ}" },
  { label: "θ", title: "Theta", latex: "\\theta" },
  { label: "π", title: "Pi", latex: "\\pi" },
  { label: "∫", title: "Integral", latex: "\\int " },
  {
    label: "2×2 matrix",
    title: "2×2 matrix",
    latex: "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}",
  },
  { label: "$$", title: "Display equation block", latex: "", display: true },
];

/** Auto-resizes a textarea to fit its content cleanly without showing vertical scrollbars. */
function useAutoHeight(ref: React.RefObject<HTMLTextAreaElement | null>, value: string, active: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !active) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(el.scrollHeight, 56)}px`;
  }, [ref, value, active]);
}

/**
 * Rendered-first KaTeX math field: click directly on the text/equation to edit in place with
 * quick-insert math buttons, auto-growing source editor, and live KaTeX preview.
 */
export function MathField({
  id,
  label,
  value,
  placeholder,
  emptyLabel = "Click to add text or equations.",
  onChange,
  compact = false,
  headerExtra,
  className,
}: {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  emptyLabel?: string;
  onChange: (next: string) => void;
  compact?: boolean;
  headerExtra?: React.ReactNode;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useAutoHeight(textareaRef, value, editing);

  // Close editor automatically when clicking outside this field
  useEffect(() => {
    if (!editing) return;
    function onPointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setEditing(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [editing]);

  function openEditor() {
    setEditing(true);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  }

  function insert(snippet: MathSnippet) {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const result = insertMathSnippet(value, start, end, snippet.latex, { display: snippet.display });
    onChange(result.value);
    requestAnimationFrame(() => {
      if (!textareaRef.current) return;
      textareaRef.current.focus();
      textareaRef.current.setSelectionRange(result.cursor, result.cursor);
    });
  }

  return (
    <div ref={containerRef} className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {editing ? (
          <label htmlFor={id} className="text-xs font-semibold text-foreground">
            {label}
          </label>
        ) : (
          <span className="text-xs font-semibold text-foreground">{label}</span>
        )}
        <div className="flex items-center gap-1.5">
          {headerExtra}
          {editing ? (
            <Button type="button" variant="default" size="xs" onClick={() => setEditing(false)}>
              <Eye className="size-3" aria-hidden="true" />
              Done
            </Button>
          ) : (
            <Button type="button" variant="default" size="xs" onClick={openEditor}>
              <Code2 className="size-3" aria-hidden="true" />
              Edit LaTeX
            </Button>
          )}
        </div>
      </div>

      {!editing ? (
        <div
          role="button"
          tabIndex={0}
          onClick={openEditor}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              openEditor();
            }
          }}
          title="Click to edit"
          className={cn(
            "cursor-text rounded-lg border border-border bg-card text-sm transition-colors hover:border-primary/45 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none",
            compact ? "px-3 py-2 text-[13px]" : "px-3.5 py-2.5",
          )}
        >
          <MathContent text={value} placeholder={emptyLabel} />
        </div>
      ) : (
        <div className="flex flex-col gap-2 rounded-lg border border-primary/40 bg-card p-2.5">
          {/* Quick-insert math toolbar */}
          <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label={`Insert math into ${label}`}>
            {QUICK_MATH.map((item) => (
              <button
                key={item.label}
                type="button"
                title={item.title}
                onClick={() => insert(item)}
                className="rounded border border-border bg-surface-subtle px-1.5 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-accent hover:text-primary"
              >
                {item.label}
              </button>
            ))}
          </div>

          <textarea
            ref={textareaRef}
            id={id}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                setEditing(false);
              }
            }}
            placeholder={placeholder ?? "Write text with LaTeX, e.g. $x^2 - 9 = (x-3)(x+3)$"}
            rows={compact ? 2 : 3}
            className="w-full resize-none overflow-hidden rounded-md border border-input bg-surface-subtle px-2.5 py-2 font-mono text-xs leading-relaxed text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
          />

          {/* Live KaTeX preview */}
          <div className="rounded-md border border-divider-soft bg-white px-3 py-2">
            <p className="mb-1 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
              Live output
            </p>
            <MathContent
              text={value}
              placeholder="Preview appears here as you type…"
              className={compact ? "text-[13px]" : "text-sm"}
            />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Rendered-first numbered step-by-step worked solution: click any step (or empty area) to edit
 * directly with per-step quick-insert math buttons, live KaTeX preview, and add/remove controls.
 */
export function MathStepsField({
  idPrefix,
  label = "Worked steps",
  steps,
  onChange,
  emptyLabel = "Click to add worked steps.",
}: {
  idPrefix: string;
  label?: string;
  steps: readonly string[];
  onChange: (next: string[]) => void;
  emptyLabel?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [focusIndex, setFocusIndex] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!editing) return;
    function onPointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setEditing(false);
        setFocusIndex(null);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [editing]);

  function openStepsEditor(index?: number) {
    if (steps.length === 0) {
      onChange([""]);
      setFocusIndex(0);
    } else {
      setFocusIndex(index ?? 0);
    }
    setEditing(true);
  }

  function updateStep(index: number, value: string) {
    onChange(steps.map((step, i) => (i === index ? value : step)));
  }

  function addStep() {
    const nextIdx = steps.length;
    onChange([...steps, ""]);
    setFocusIndex(nextIdx);
    setEditing(true);
  }

  function removeStep(index: number) {
    onChange(steps.filter((_, i) => i !== index));
  }

  const nonEmptyEntries = steps
    .map((step, originalIndex) => ({ step, originalIndex }))
    .filter(({ step }) => step.trim().length > 0);

  return (
    <div ref={containerRef} className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted-foreground">{label}</span>
        {editing ? (
          <div className="flex items-center gap-1.5">
            <Button type="button" variant="ghost" size="xs" onClick={addStep}>
              <Plus className="size-3" aria-hidden="true" />
              Add step
            </Button>
            <Button
              type="button"
              variant="default"
              size="xs"
              onClick={() => {
                setEditing(false);
                setFocusIndex(null);
              }}
            >
              <Check className="size-3" aria-hidden="true" />
              Done
            </Button>
          </div>
        ) : (
          <Button type="button" variant="default" size="xs" onClick={() => openStepsEditor(0)}>
            <Code2 className="size-3" aria-hidden="true" />
            Edit LaTeX
          </Button>
        )}
      </div>

      {!editing ? (
        nonEmptyEntries.length === 0 ? (
          <button
            type="button"
            onClick={() => openStepsEditor(0)}
            className="cursor-text rounded-lg border border-dashed border-border bg-card px-3 py-2 text-left text-xs italic text-muted-foreground transition-colors hover:border-primary/45 hover:text-foreground"
          >
            {emptyLabel}
          </button>
        ) : (
          <ol
            title="Click any step to edit"
            className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2 transition-colors hover:border-primary/45"
          >
            {nonEmptyEntries.map(({ step, originalIndex }, displayIdx) => (
              <li key={originalIndex}>
                <button
                  type="button"
                  onClick={() => openStepsEditor(originalIndex)}
                  className="flex w-full cursor-text items-start gap-2.5 rounded-md p-1 text-left text-[13px] transition-colors hover:bg-surface-subtle"
                >
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-bold text-primary">
                    {displayIdx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <MathContent text={step} className="text-[13px]" />
                  </div>
                </button>
              </li>
            ))}
          </ol>
        )
      ) : (
        <div className="flex flex-col gap-2.5 rounded-lg border border-primary/40 bg-card p-2.5">
          {steps.map((step, idx) => (
            <StepEditorRow
              key={idx}
              id={`${idPrefix}-step-${idx}`}
              index={idx}
              value={step}
              autoFocus={focusIndex === idx}
              onChange={(val) => updateStep(idx, val)}
              onRemove={() => removeStep(idx)}
              onEscape={() => {
                setEditing(false);
                setFocusIndex(null);
              }}
            />
          ))}
          <div className="flex justify-start">
            <Button type="button" variant="outline" size="xs" onClick={addStep}>
              <Plus className="size-3" aria-hidden="true" />
              Add step
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function StepEditorRow({
  id,
  index,
  value,
  autoFocus,
  onChange,
  onRemove,
  onEscape,
}: {
  id: string;
  index: number;
  value: string;
  autoFocus?: boolean;
  onChange: (next: string) => void;
  onRemove: () => void;
  onEscape: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useAutoHeight(ref, value, true);

  useEffect(() => {
    if (!autoFocus) return;
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [autoFocus]);

  function insert(snippet: MathSnippet) {
    const el = ref.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const result = insertMathSnippet(value, start, end, snippet.latex, { display: snippet.display });
    onChange(result.value);
    requestAnimationFrame(() => {
      if (!ref.current) return;
      ref.current.focus();
      ref.current.setSelectionRange(result.cursor, result.cursor);
    });
  }

  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-border bg-surface-subtle p-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-[11px] font-bold text-primary">Step {index + 1}</span>
        <div className="flex flex-wrap items-center gap-1">
          {QUICK_MATH.slice(0, 6).map((item) => (
            <button
              key={item.label}
              type="button"
              title={item.title}
              onClick={() => insert(item)}
              className="rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium text-foreground hover:border-primary/50 hover:bg-accent hover:text-primary"
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            title="2×2 matrix"
            onClick={() => insert(QUICK_MATH[9])}
            className="rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium text-foreground hover:border-primary/50 hover:bg-accent hover:text-primary"
          >
            2×2
          </button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={onRemove}
            aria-label={`Remove step ${index + 1}`}
            className="text-muted-foreground hover:text-destructive"
          >
            <X className="size-3" />
          </Button>
        </div>
      </div>

      <textarea
        ref={ref}
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onEscape();
          }
        }}
        placeholder="e.g. Factorise: $(x - 2)(x - 3) = 0$"
        rows={2}
        className="w-full resize-none overflow-hidden rounded border border-input bg-card px-2 py-1.5 font-mono text-xs leading-relaxed text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
      />

      {value.trim() ? (
        <div className="rounded border border-divider-soft bg-white px-2.5 py-1.5">
          <MathContent text={value} className="text-xs" />
        </div>
      ) : null}
    </div>
  );
}
