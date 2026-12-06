"use client";

import type { ReactElement } from "react";
import { LayoutPanelLeft } from "lucide-react";
import { cn } from "cn";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { layoutsFor, type RoomLayout } from "@/lib/roomLayout";
import { useSideBySideFits } from "./useSideBySideFits";

type LayoutPickerProps = {
  layout: RoomLayout;
  onChange: (layout: RoomLayout) => void;
  /** The button that opens it (it gets the icon and label as children). */
  trigger: ReactElement;
  /** Show "Layout" next to the icon, or only to screen readers. */
  labelClassName?: string;
  /** The icon's size (the phone's controls use a bigger one). */
  iconClassName?: string;
  side?: "top" | "bottom";
};

/**
 * "Layout" in the call controls (at the bottom on phones too): side by side, board focus or video focus,
 * each with a small picture of the room. Your own choice, kept in this browser; the other person's
 * room doesn't change.
 */
export function LayoutPicker({
  layout,
  onChange,
  trigger,
  labelClassName,
  iconClassName = "size-5",
  side = "top",
}: LayoutPickerProps) {
  // Side by side only where it fits beside the board (see `layoutsFor`).
  const sideFits = useSideBySideFits();
  return (
    <Popover>
      <PopoverTrigger render={trigger} title="Layout">
        <LayoutPanelLeft aria-hidden="true" className={iconClassName} />
        <span className={labelClassName}>Layout</span>
      </PopoverTrigger>
      <PopoverContent side={side} align="center" className="max-h-(--available-height) w-80 max-w-[calc(100vw-1rem)] gap-3 overflow-y-auto">
        <div>
          <p className="font-semibold text-foreground">Layout</p>
          <p className="text-xs text-muted-foreground">Only your screen changes.</p>
        </div>
        <RadioGroup
          aria-label="Layout"
          value={layout}
          onValueChange={(value) => onChange(value as RoomLayout)}
          className="gap-2"
        >
          {layoutsFor(sideFits).map((option) => {
            const selected = option.value === layout;
            return (
              <label
                key={option.value}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-xl p-2.5 has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                  selected ? "border-2 border-primary bg-accent" : "border border-input bg-card",
                )}
              >
                <RadioGroupItem value={option.value} className="sr-only" />
                <LayoutPicture layout={option.value} />
                <span className="min-w-0">
                  <span className={cn("block text-sm text-foreground", selected ? "font-semibold" : "font-medium")}>
                    {option.label}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{option.description}</span>
                </span>
              </label>
            );
          })}
        </RadioGroup>
      </PopoverContent>
    </Popover>
  );
}

/** A tiny room: the video dark, the whiteboard white, as each layout arranges them. */
function LayoutPicture({ layout }: { layout: RoomLayout }) {
  const video = "fill-[oklch(0.28_0.03_255)]";
  const board = "fill-white stroke-[oklch(0.82_0.01_255)]";
  return (
    <svg aria-hidden="true" viewBox="0 0 64 44" className="h-11 w-16 shrink-0 rounded-md bg-[oklch(0.2_0.03_255)]">
      {layout === "side" ? (
        <>
          <rect x="4" y="4" width="34" height="17" rx="3" className={video} />
          <rect x="4" y="23" width="34" height="17" rx="3" className={video} />
          <rect x="41" y="4" width="19" height="36" rx="3" className={board} strokeWidth="0.75" />
        </>
      ) : layout === "board" ? (
        <>
          <rect x="4" y="4" width="56" height="36" rx="3" className={board} strokeWidth="0.75" />
          <rect x="43" y="27" width="13" height="9" rx="1.5" className={video} />
          <rect x="35" y="30" width="6.5" height="6" rx="1.5" className={video} />
        </>
      ) : (
        <>
          <rect x="4" y="4" width="56" height="36" rx="3" className={video} />
          <rect x="54" y="14" width="6" height="16" rx="1.5" className={board} strokeWidth="0.75" />
        </>
      )}
    </svg>
  );
}
