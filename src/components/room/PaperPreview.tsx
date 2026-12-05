import {
  GRAPH_BOLD_EVERY,
  LINED_PAPER,
  choiceLabel,
  choiceSize,
  paperSpacing,
  type SectionChoice,
} from "@/lib/sections";

/** The preview's size, in its own pixels (it scales to the panel's width). */
const BOX = { width: 320, height: 112, pad: 12 } as const;
/** An Endless section is shown at this scale, about a page's. */
const ENDLESS_SCALE = 0.2;

const PAPER_NAMES = { blank: "blank paper", lined: "lined paper", graph: "graph paper" } as const;
const DENSITY_NAMES = { small: "small", medium: "medium", large: "large" } as const;

/**
 * What a new section will look like, in the + chooser: its page on the grey desk, drawn to scale
 * with its paper, so a smaller spacing shows more lines or squares. An Endless section's paper
 * fills the whole preview, with no page edge.
 */
export function PaperPreview({ choice }: { choice: SectionChoice }) {
  const endless = choice.shape === "endless";
  const size = choiceSize(choice);
  const scale = endless
    ? ENDLESS_SCALE
    : Math.min((BOX.width - 2 * BOX.pad) / size.width, (BOX.height - 2 * BOX.pad) / size.height);
  const page = endless
    ? { x: 0, y: 0, width: BOX.width, height: BOX.height }
    : {
        width: size.width * scale,
        height: size.height * scale,
        x: (BOX.width - size.width * scale) / 2,
        y: (BOX.height - size.height * scale) / 2,
      };
  const right = page.x + page.width;
  const bottom = page.y + page.height;
  const spacing = paperSpacing(choice);
  const step = spacing === null ? 0 : spacing * scale;

  let minor = "";
  let bold = "";
  let lines = "";
  let margin = "";
  if (choice.paper === "graph" && step > 0) {
    for (let k = 1; page.x + k * step < right; k += 1) {
      const path = `M${page.x + k * step} ${page.y}V${bottom}`;
      if (k % GRAPH_BOLD_EVERY === 0) bold += path;
      else minor += path;
    }
    for (let k = 1; page.y + k * step < bottom; k += 1) {
      const path = `M${page.x} ${page.y + k * step}H${right}`;
      if (k % GRAPH_BOLD_EVERY === 0) bold += path;
      else minor += path;
    }
  } else if (choice.paper === "lined" && step > 0) {
    // An Endless board has no top: lines all the way up.
    for (let k = endless ? 1 : LINED_PAPER.headerLines; page.y + k * step < bottom; k += 1) {
      lines += `M${page.x} ${page.y + k * step}H${right}`;
    }
    margin = `M${page.x + LINED_PAPER.margin * scale} ${page.y}V${bottom}`;
  }

  const description =
    choice.paper === "blank"
      ? PAPER_NAMES.blank
      : `${PAPER_NAMES[choice.paper]}, ${DENSITY_NAMES[choice.density]} ${choice.paper === "graph" ? "squares" : "line spacing"}`;

  return (
    <svg
      role="img"
      aria-label={`Preview: ${endless ? "an endless section" : `${choiceLabel(choice)} page`} on ${description}`}
      viewBox={`0 0 ${BOX.width} ${BOX.height}`}
      className="block h-auto w-full overflow-hidden rounded-lg border border-border bg-[oklch(0.93_0.006_255)]"
    >
      {endless ? null : (
        // The page's soft shadow, as on the board.
        <rect x={page.x} y={page.y + 1.5} width={page.width} height={page.height} className="fill-black/10 blur-[2px]" />
      )}
      <rect x={page.x} y={page.y} width={page.width} height={page.height} className="fill-white" />
      <g fill="none" strokeWidth={0.75}>
        <path d={minor} className="stroke-[oklch(0.9_0_0)]" />
        <path d={bold} className="stroke-[oklch(0.8_0_0)]" />
        <path d={lines} className="stroke-[oklch(0.83_0.06_245)]" />
        <path d={margin} className="stroke-[oklch(0.72_0.14_20)]" />
      </g>
      {endless ? null : (
        <rect
          x={page.x - 0.5}
          y={page.y - 0.5}
          width={page.width + 1}
          height={page.height + 1}
          fill="none"
          className="stroke-[oklch(0.82_0.01_255)]"
        />
      )}
    </svg>
  );
}
