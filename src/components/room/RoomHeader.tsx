"use client";

import type { ReactNode } from "react";
import { Logo } from "@/components/shell/Logo";
import { dataNote } from "@/lib/room";
import type { VideoQuality } from "@/lib/types";
import { QualitySwitch } from "./QualitySwitch";

type RoomHeaderProps = {
  /** "Mathematics · Quadratics, part 2" */
  title: string;
  /** "BGCSE syllabus · 1:1 lesson with Ms. Kagiso Molefe" */
  subline: string;
  phoneTitle: string;
  /** "Ms. Kagiso Molefe · BGCSE Maths" */
  phoneSubline: string;
  elapsed: string;
  quality: VideoQuality;
  voiceOnly: boolean;
  /** "480p", the size of the other person's video arriving now. */
  receiving?: string;
  onQualityChange: (quality: VideoQuality) => void;
  /**
   * Phones (also on their side): the layout button, next to the timer (wider screens have it in the
   * call controls).
   */
  phoneLayout?: ReactNode;
};

function LiveBadge({ elapsed, compact }: { elapsed: string; compact?: boolean }) {
  return (
    <span
      role="timer"
      aria-label={`Live, ${elapsed} elapsed`}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-status-live-bg px-2.5 py-[5px] text-xs font-bold text-status-live-fg tabular-nums"
    >
      <span className="size-1.5 rounded-full bg-status-live-dot" aria-hidden="true" />
      {compact ? elapsed : `Live · ${elapsed}`}
    </span>
  );
}

export function RoomHeader({
  title,
  subline,
  phoneTitle,
  phoneSubline,
  elapsed,
  quality,
  voiceOnly,
  receiving,
  onQualityChange,
  phoneLayout,
}: RoomHeaderProps) {
  return (
    <header className="border-room-control sm:border-b phone-land:col-span-2 phone-land:border-b-0">
      {/* Phones, and phones on their side (short: one line, so the board keeps its height). */}
      <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-1 sm:hidden phone-land:flex phone-land:items-center phone-land:pt-2">
        <div className="min-w-0 phone-land:flex phone-land:items-baseline phone-land:gap-3">
          <h1 className="truncate text-lg font-bold phone-land:shrink-0 phone-land:text-base">{phoneTitle}</h1>
          <p className="truncate text-[13px] text-room-muted">{phoneSubline}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <LiveBadge elapsed={elapsed} compact />
          {phoneLayout}
        </div>
      </div>

      <div className="hidden flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 sm:flex phone-land:hidden">
        <Logo wordmarkClassName="text-room-text" />
        <span aria-hidden="true" className="h-8 w-px bg-room-control" />
        {/* At least 12rem for the title: on narrower screens the quality controls drop to a second row instead. */}
        <div className="min-w-48 flex-1">
          <h1 className="truncate text-[15px] font-semibold">{title}</h1>
          <p className="truncate text-[13px] text-room-muted">{subline}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <LiveBadge elapsed={elapsed} />
          <QualitySwitch quality={quality} voiceOnly={voiceOnly} onChange={onQualityChange} />
          <p aria-live="polite" className="text-xs text-room-muted">
            {dataNote(quality, voiceOnly, receiving)}
          </p>
        </div>
      </div>
    </header>
  );
}
