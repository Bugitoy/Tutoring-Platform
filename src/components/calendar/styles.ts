import type { CatIndex } from "@/lib/calendar";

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
