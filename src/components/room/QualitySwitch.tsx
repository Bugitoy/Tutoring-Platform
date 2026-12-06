"use client";

import { ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DATA_ESTIMATES, QUALITY_OPTIONS } from "@/config/room";
import type { VideoQuality } from "@/lib/types";

type QualitySwitchProps = {
  quality: VideoQuality;
  /** In voice-only mode no quality is active; picking one turns video back on. */
  voiceOnly: boolean;
  onChange: (quality: VideoQuality) => void;
};

export function QualitySwitch({ quality, voiceOnly, onChange }: QualitySwitchProps) {
  const pressed = voiceOnly ? [] : [quality];
  return (
    <ToggleGroup
      aria-label="Video quality"
      value={pressed}
      onValueChange={(next) => {
        const picked = next.find((item) => !pressed.includes(item as VideoQuality));
        if (picked) onChange(picked as VideoQuality);
      }}
      spacing={2}
      className="flex rounded-lg bg-room-panel p-1"
    >
      {QUALITY_OPTIONS.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          className="h-8 rounded-md border-0 bg-transparent px-3 text-xs font-semibold text-room-text hover:bg-room-control hover:text-room-text aria-pressed:bg-brand-sky aria-pressed:text-brand-sky-foreground"
        >
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/**
 * Phones: the video quality as a small chip in the header ("Auto ▾"), opening HD, Auto and Data
 * saver with the data each uses, and the size arriving now ("Receiving 360p now"). In voice only it says so, and picking a
 * quality turns video back on.
 */
export function QualityChip({
  quality,
  voiceOnly,
  receiving,
  onChange,
}: QualitySwitchProps & { receiving?: string }) {
  const label = voiceOnly ? "Voice only" : (QUALITY_OPTIONS.find((option) => option.value === quality)?.label ?? "Auto");
  // Small phones (under 380px) keep more of the title: "Saver" and "Voice".
  const short = voiceOnly ? "Voice" : quality === "data_saver" ? "Saver" : label;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Video quality: ${label}`}
        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-room-control pr-2 pl-2.5 text-xs font-semibold whitespace-nowrap text-room-text transition-colors hover:bg-room-self data-popup-open:bg-room-self"
      >
        <span className={short === label ? undefined : "max-[379px]:hidden"}>{label}</span>
        {short === label ? null : <span className="min-[380px]:hidden">{short}</span>}
        <ChevronDown aria-hidden="true" className="size-3.5 text-room-muted" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="end" className="w-40">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Video quality</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={voiceOnly ? "" : quality}
            onValueChange={(next: string) => {
              if (next) onChange(next as VideoQuality);
            }}
          >
            {QUALITY_OPTIONS.map((option) => (
              <DropdownMenuRadioItem key={option.value} value={option.value} closeOnClick className="items-start py-2 pr-2 [&>[data-slot=dropdown-menu-radio-item-indicator]]:top-2.5">
                <span className="flex flex-col">
                  <span className="font-medium">{option.label}</span>
                  <span className="text-xs text-muted-foreground">{DATA_ESTIMATES[option.value]}</span>
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        {/* Each option already shows its estimate, so the note only says what changes: the size
            arriving now, or that voice only is on. */}
        {voiceOnly || receiving ? (
          <p aria-live="polite" className="border-t border-border px-2 pt-2 pb-1.5 text-xs text-muted-foreground">
            {voiceOnly ? "Voice only is on: picking a quality turns video back on." : `Receiving ${receiving} now`}
          </p>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
