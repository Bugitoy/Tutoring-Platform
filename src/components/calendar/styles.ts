import type { CatIndex, ChipStyle } from "@/lib/calendar";

export const CAT_CLASS: Record<
  CatIndex,
  { bar: string; light: string; solid: string; text: string; border: string; halo: string }
> = {
  1: { bar: "border-l-cat-1", light: "bg-cat-1-light", solid: "bg-cat-1", text: "text-cat-1", border: "border-cat-1", halo: "ring-cat-1/25" },
  2: { bar: "border-l-cat-2", light: "bg-cat-2-light", solid: "bg-cat-2", text: "text-cat-2", border: "border-cat-2", halo: "ring-cat-2/25" },
  3: { bar: "border-l-cat-3", light: "bg-cat-3-light", solid: "bg-cat-3", text: "text-cat-3", border: "border-cat-3", halo: "ring-cat-3/25" },
  4: { bar: "border-l-cat-4", light: "bg-cat-4-light", solid: "bg-cat-4", text: "text-cat-4", border: "border-cat-4", halo: "ring-cat-4/25" },
  5: { bar: "border-l-cat-5", light: "bg-cat-5-light", solid: "bg-cat-5", text: "text-cat-5", border: "border-cat-5", halo: "ring-cat-5/25" },
};

export function chipClass(chip: ChipStyle, cat: CatIndex): string {
  switch (chip) {
    case "subject":
      return `border-l-[3px] ${CAT_CLASS[cat].bar} ${CAT_CLASS[cat].light} text-foreground`;
    case "done":
      return `border-l-[3px] ${CAT_CLASS[cat].bar} bg-divider-soft text-muted-foreground`;
    case "missed":
      return "bg-status-danger-bg text-status-danger-fg line-through";
    case "pending":
      return "border border-dashed border-pending-dashed bg-card text-status-warning-fg";
  }
}

export function dotClass(chip: ChipStyle, cat: CatIndex): string {
  switch (chip) {
    case "subject":
      return CAT_CLASS[cat].solid;
    case "done":
      return `${CAT_CLASS[cat].solid} opacity-40`;
    case "missed":
      return "bg-status-danger-fg";
    case "pending":
      return "border border-dashed border-pending-dashed bg-card";
  }
}

export type LegendSwatch = { kind: "cat"; cat: CatIndex } | { kind: ChipStyle };

export function swatchClass(swatch: LegendSwatch): string {
  if (swatch.kind === "cat") return CAT_CLASS[swatch.cat].solid;
  if (swatch.kind === "done") return "border border-input bg-divider-soft";
  if (swatch.kind === "missed") return "bg-status-danger-bg";
  if (swatch.kind === "pending") return "border border-dashed border-pending-dashed bg-card";
  return "bg-accent";
}
