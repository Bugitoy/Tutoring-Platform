/**
 * Pure parser for mixed prose + LaTeX math text (Stage 7a).
 * Splits `$...$`, `$$...$$`, `\(...\)` and `\[...\]` cleanly while preserving escaped `\$`
 * and ordinary currency amounts like `$5 and $10`. Kept DOM-free so it's easy to test.
 */

export type MathSegment =
  | { kind: "text"; value: string }
  | { kind: "inline"; value: string }
  | { kind: "display"; value: string };

export type InlineRun =
  | { kind: "text"; value: string }
  | { kind: "bold"; value: string };

/**
 * Splits a string containing prose and LaTeX math into ordered segments.
 * Supports `$$...$$`, `\[...\]`, `$...$`, `\(...\)`, and escaped `\$`.
 */
export function parseMathSegments(input: string): MathSegment[] {
  if (!input) return [];
  const out: MathSegment[] = [];
  let textBuf = "";

  const flushText = () => {
    if (!textBuf) return;
    const prev = out[out.length - 1];
    if (prev && prev.kind === "text") prev.value += textBuf;
    else out.push({ kind: "text", value: textBuf });
    textBuf = "";
  };

  let i = 0;
  const n = input.length;

  while (i < n) {
    // Escaped dollar: `\$` -> literal `$`
    if (input[i] === "\\" && input[i + 1] === "$") {
      textBuf += "$";
      i += 2;
      continue;
    }

    // Display math: `\[...\]`
    if (input[i] === "\\" && input[i + 1] === "[") {
      const end = input.indexOf("\\]", i + 2);
      if (end !== -1) {
        const expr = input.slice(i + 2, end).trim();
        if (expr) {
          flushText();
          out.push({ kind: "display", value: expr });
          i = end + 2;
          continue;
        }
      }
    }

    // Inline math: `\(...\)`
    if (input[i] === "\\" && input[i + 1] === "(") {
      const end = input.indexOf("\\)", i + 2);
      if (end !== -1) {
        const expr = input.slice(i + 2, end).trim();
        if (expr) {
          flushText();
          out.push({ kind: "inline", value: expr });
          i = end + 2;
          continue;
        }
      }
    }

    // Display math: `$$...$$`
    if (input[i] === "$" && input[i + 1] === "$") {
      const end = findUnescaped(input, "$$", i + 2);
      if (end !== -1) {
        const expr = input.slice(i + 2, end).trim();
        if (expr) {
          flushText();
          out.push({ kind: "display", value: expr });
          i = end + 2;
          continue;
        }
      }
    }

    // Inline math: `$...$` (Pandoc/KaTeX rule: opening `$` not followed by space,
    // closing `$` not preceded by space, and guard against `$5 and $10` currency pairs).
    if (input[i] === "$" && input[i + 1] !== "$") {
      const nextChar = input[i + 1];
      if (nextChar && !/\s/.test(nextChar)) {
        const end = findInlineDollarClose(input, i + 1);
        if (end !== -1) {
          const expr = input.slice(i + 1, end);
          if (!looksLikeCurrencySpan(expr, input[end + 1])) {
            flushText();
            out.push({ kind: "inline", value: expr.trim() });
            i = end + 1;
            continue;
          }
        }
      }
    }

    textBuf += input[i];
    i += 1;
  }

  flushText();
  return out;
}

function findUnescaped(text: string, needle: string, from: number): number {
  let pos = from;
  while (pos < text.length) {
    const idx = text.indexOf(needle, pos);
    if (idx === -1) return -1;
    if (idx > 0 && text[idx - 1] === "\\") {
      pos = idx + 1;
      continue;
    }
    return idx;
  }
  return -1;
}

function findInlineDollarClose(text: string, from: number): number {
  for (let i = from; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "\n" && text[i + 1] === "\n") return -1; // don't span blank paragraph breaks
    if (ch === "\\" && i + 1 < text.length) {
      i += 1;
      continue;
    }
    if (ch === "$") {
      if (text[i + 1] === "$") return -1;
      if (i > from && !/\s/.test(text[i - 1])) return i;
    }
  }
  return -1;
}

/** Rejects prose currency spans like `$5 and $10` (starts with digit + space + lowercase words). */
function looksLikeCurrencySpan(expr: string, afterClose: string | undefined): boolean {
  if (afterClose && /\d/.test(afterClose) && /^\d[\d,.]*\s+[a-z]/i.test(expr)) return true;
  return false;
}

/** Splits `**bold**` markers inside a plain text segment safely without HTML injection. */
export function parseInlineBold(text: string): InlineRun[] {
  if (!text.includes("**")) return [{ kind: "text", value: text }];
  const out: InlineRun[] = [];
  const regex = /\*\*([^*]+)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) out.push({ kind: "text", value: text.slice(last, match.index) });
    out.push({ kind: "bold", value: match[1] });
    last = regex.lastIndex;
  }
  if (last < text.length) out.push({ kind: "text", value: text.slice(last) });
  return out;
}

/**
 * Checks whether cursor position `offset` inside `text` is currently inside an open `$...$` or
 * `$$...$$` math span, so quick-insert math buttons know whether to wrap the snippet in `$...$`.
 */
export function isCursorInsideMath(text: string, offset: number): boolean {
  const before = text.slice(0, Math.max(0, Math.min(offset, text.length)));
  let inSingle = false;
  let inDouble = false;
  let inParen = false;
  let inBracket = false;

  for (let i = 0; i < before.length; i += 1) {
    if (before[i] === "\\" && i + 1 < before.length) {
      const next = before[i + 1];
      if (next === "(") inParen = true;
      else if (next === ")") inParen = false;
      else if (next === "[") inBracket = true;
      else if (next === "]") inBracket = false;
      i += 1;
      continue;
    }
    if (before[i] === "$") {
      if (before[i + 1] === "$") {
        inDouble = !inDouble;
        i += 1;
      } else if (!inDouble) {
        inSingle = !inSingle;
      }
    }
  }
  return inSingle || inDouble || inParen || inBracket;
}

/** Inserts a LaTeX snippet at a cursor selection, wrapping in `$...$` when outside math. */
export function insertMathSnippet(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  snippet: string,
  options: { display?: boolean } = {},
): { value: string; cursor: number } {
  const start = Math.max(0, Math.min(selectionStart, text.length));
  const end = Math.max(start, Math.min(selectionEnd, text.length));
  const inside = isCursorInsideMath(text, start);

  let inserted: string;
  if (options.display) {
    inserted = inside ? snippet : `\n$$\n${snippet}\n$$\n`;
  } else if (inside) {
    inserted = snippet;
  } else {
    const needLeadSpace = start > 0 && text[start - 1] === "$";
    const needTrailSpace = end < text.length && text[end] === "$";
    inserted = `${needLeadSpace ? " " : ""}$${snippet}$${needTrailSpace ? " " : ""}`;
  }

  const value = text.slice(0, start) + inserted + text.slice(end);
  // Place cursor inside the first `{}` placeholder if present, else right after the snippet.
  const emptyBraces = inserted.indexOf("{}");
  const cursor = emptyBraces !== -1 ? start + emptyBraces + 1 : start + inserted.length;
  return { value, cursor };
}
