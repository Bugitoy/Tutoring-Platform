"use client";

import { Fragment, useMemo } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import { cn } from "cn";
import { parseInlineBold, parseMathSegments } from "@/lib/mathText";

function renderLatex(expr: string, displayMode: boolean): string {
  try {
    return katex.renderToString(expr, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
      output: "htmlAndMathml",
    });
  } catch {
    return expr;
  }
}

/**
 * Renders mixed prose and LaTeX maths (`$...$`, `$$...$$`, `\(...\)`, `\[...\]`) with KaTeX.
 * Prose is rendered as safe React text nodes (with `**bold**` support); only KaTeX output uses HTML.
 */
export function MathContent({
  text,
  placeholder,
  className,
  inline = false,
}: {
  text: string;
  placeholder?: string;
  className?: string;
  /** Compact inline layout (e.g. for MCQ option labels or summary lines). */
  inline?: boolean;
}) {
  const segments = useMemo(() => parseMathSegments(text), [text]);

  if (!text.trim()) {
    return placeholder ? <span className={cn("italic text-muted-foreground", className)}>{placeholder}</span> : null;
  }

  const Wrapper = inline ? "span" : "div";

  return (
    <Wrapper
      className={cn(
        "thanodi-math leading-relaxed break-words text-foreground",
        !inline && "whitespace-pre-wrap",
        className,
      )}
    >
      {segments.map((segment, index) => {
        if (segment.kind === "text") {
          const runs = parseInlineBold(segment.value);
          return (
            <Fragment key={index}>
              {runs.map((run, runIdx) =>
                run.kind === "bold" ? (
                  <strong key={runIdx} className="font-semibold text-foreground">
                    {run.value}
                  </strong>
                ) : (
                  <Fragment key={runIdx}>{run.value}</Fragment>
                ),
              )}
            </Fragment>
          );
        }

        if (segment.kind === "display") {
          const html = renderLatex(segment.value, !inline);
          return inline ? (
            <span
              key={index}
              className="mx-0.5 inline-block align-middle"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          ) : (
            <div
              key={index}
              className="my-2 max-w-full overflow-x-auto py-0.5 text-center [&_.katex-display]:my-0"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }

        const html = renderLatex(segment.value, false);
        return (
          <span
            key={index}
            className="inline-block max-w-full align-baseline [&_.katex]:text-[1.03em]"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </Wrapper>
  );
}
