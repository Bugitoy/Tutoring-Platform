import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { insertMathSnippet, isCursorInsideMath, parseInlineBold, parseMathSegments } from "./mathText";

describe("mathText parser", () => {
  it("parses inline $...$, display $$...$$, \\(...\\) and \\[...\\]", () => {
    assert.deepEqual(
      parseMathSegments("Solve $x^2 - 9 = 0$ to get $$x = \\pm 3$$."),
      [
        { kind: "text", value: "Solve " },
        { kind: "inline", value: "x^2 - 9 = 0" },
        { kind: "text", value: " to get " },
        { kind: "display", value: "x = \\pm 3" },
        { kind: "text", value: "." },
      ],
    );

    assert.deepEqual(
      parseMathSegments("Matrix \\(\\mathbf{M}\\) satisfies \\[\\det(\\mathbf{M}) = k\\]"),
      [
        { kind: "text", value: "Matrix " },
        { kind: "inline", value: "\\mathbf{M}" },
        { kind: "text", value: " satisfies " },
        { kind: "display", value: "\\det(\\mathbf{M}) = k" },
      ],
    );
  });

  it("preserves escaped dollars and prose currency pairs", () => {
    assert.deepEqual(parseMathSegments("Costs \\$5 and \\$10."), [
      { kind: "text", value: "Costs $5 and $10." },
    ]);
    assert.deepEqual(parseMathSegments("Costs $5 and $10 total."), [
      { kind: "text", value: "Costs $5 and $10 total." },
    ]);
  });

  it("parses bold markers safely inside prose", () => {
    assert.deepEqual(parseInlineBold("**M1:** factorise then **A1:** roots"), [
      { kind: "bold", value: "M1:" },
      { kind: "text", value: " factorise then " },
      { kind: "bold", value: "A1:" },
      { kind: "text", value: " roots" },
    ]);
  });

  it("detects cursor inside math and wraps quick-insert snippets cleanly", () => {
    assert.equal(isCursorInsideMath("Find $x + 1$", 8), true);
    assert.equal(isCursorInsideMath("Find $x + 1$", 12), false);

    // Outside math -> wraps in $...$ and puts cursor inside `{}`
    const outside = insertMathSnippet("Area is ", 8, 8, "\\frac{}{}");
    assert.equal(outside.value, "Area is $\\frac{}{}$");
    assert.equal(outside.cursor, 15);

    // Inside math -> inserts bare LaTeX without double `$`
    const inside = insertMathSnippet("$x = $", 5, 5, "\\frac{}{}");
    assert.equal(inside.value, "$x = \\frac{}{}$");
    assert.equal(inside.cursor, 11);

    // Adjacent to an existing `$` -> pads with space so closing/opening `$` never merge into `$$`
    const beforeDollar = insertMathSnippet("$x = 2$", 0, 0, "\\pm");
    assert.equal(beforeDollar.value, "$\\pm$ $x = 2$");
    const afterDollar = insertMathSnippet("$x = 2$", 7, 7, "\\pm");
    assert.equal(afterDollar.value, "$x = 2$ $\\pm$");
  });
});
