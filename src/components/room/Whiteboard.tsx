"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "cn";
import dynamic from "next/dynamic";
import type { Room } from "livekit-client";
import type { DocumentEntry } from "@/lib/boardDocuments";
import type { WhiteboardPage } from "@/lib/types";

const WhiteboardCanvas = dynamic(() => import("./WhiteboardCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Loading whiteboard…</div>
  ),
});

type WhiteboardProps = {
  board?: WhiteboardPage;
  /** The lesson, so the tutor's board controls are kept through a reload. */
  lessonId?: string;
  /** The lesson call, to share the board live. Undefined in demo mode. */
  room?: Room;
  /** "Maths · Quadratic equations": exported files are named after it. */
  title?: string;
  partnerLabel: string;
  /** The student: their board follows the tutor from page to page. */
  followsPartner: boolean;
  /** Fullscreen: the board covers the room, with `dock` (the call) on top of it. */
  full?: boolean;
  onToggleFull?: () => void;
  dock?: ReactNode;
  /** Changes with the room's layout, so the page is fitted again. */
  fitKey?: string;
  /** You, and your library documents, for the Documents tab. */
  viewerId?: string;
  documents?: readonly DocumentEntry[];
};

/**
 * The shared whiteboard: Excalidraw with its own toolbar, menus and panels, in Thanodi's colours.
 * TODO(spec): the whiteboard isn't stored yet; "Saved to lesson notes" reflects local edits until it is.
 */
export function Whiteboard({
  board,
  lessonId,
  room,
  title,
  partnerLabel,
  followsPartner,
  full,
  onToggleFull,
  dock,
  fitKey,
  viewerId,
  documents,
}: WhiteboardProps) {
  const [saving, setSaving] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function edited() {
    setSaving(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setSaving(false), 800);
  }

  const description = board
    ? `${board.lines.map((line) => line.text).join(", ")}${board.graph ? ", and a parabola crossing the x-axis at 2 and 3" : ""}.`
    : "The whiteboard is empty.";

  return (
    <div
      role="region"
      aria-label="Shared whiteboard"
      className={cn(
        full
          ? "fixed inset-0 z-50 bg-card pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
          : "relative h-full min-h-0",
      )}
    >
      <p className="sr-only">On the whiteboard: {description}</p>
      <WhiteboardCanvas
        board={board}
        lessonId={lessonId}
        room={room}
        title={title}
        partnerLabel={partnerLabel}
        followsPartner={followsPartner}
        full={full}
        onToggleFull={onToggleFull}
        fitKey={fitKey}
        viewerId={viewerId}
        documents={documents}
        saving={saving}
        onEdit={edited}
      />
      {full ? dock : null}
    </div>
  );
}
