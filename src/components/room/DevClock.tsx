"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Clock, GripVertical } from "lucide-react";
import { toast } from "sonner";
import { moveDemoClock, resetLessonForDemo } from "@/lib/actions/dev";
import { formatTime } from "@/lib/format";
import { useLocalSetting } from "./useLocalSetting";

const MINUTE = 60000;

/** Where you dragged it, kept in this browser: "left,top" in pixels. */
const PLACE_KEY = "thanodi:dev-clock";
/** Where it starts: top left, under the header. */
const START = { left: 12, top: 64 };
/** A press that moves less than this is a click (it opens and closes the clock). */
const DRAG_PX = 4;

function parsePlace(value: string | null): { left: number; top: number } {
  const [left, top] = (value ?? "").split(",").map(Number);
  return Number.isFinite(left) && Number.isFinite(top) && value ? { left, top } : START;
}

function shift(iso: string, minutes: number): string {
  return new Date(new Date(iso).getTime() + minutes * MINUTE).toISOString();
}

type DevClockProps = { lessonId: string; now: string; start: string; end: string };

/**
 * Development only: move the demo clock to try the lesson's rules (leaving, rejoining, the report)
 * during the lesson and after its end time. Every page follows the same clock. "Reset this lesson"
 * undoes ending it and puts the chat back to its starting messages, so you can try again without
 * restarting the server. Drag its header to move it out of the way (it stays where you put it, in
 * this browser, and always on screen).
 */
export function DevClock({ lessonId, now, start, end }: DevClockProps) {
  const router = useRouter();
  const [moving, startMoving] = useTransition();
  const [savedPlace, savePlace] = useLocalSetting(PLACE_KEY);
  const [dragPlace, setDragPlace] = useState<{ left: number; top: number } | null>(null);
  const place = dragPlace ?? parsePlace(savedPlace);
  const boxRef = useRef<HTMLDetailsElement>(null);
  /** Set when a press on the header moved it: the click that follows doesn't open or close it. */
  const dragged = useRef(false);

  function drag(event: React.PointerEvent<HTMLElement>) {
    const box = boxRef.current;
    if (!box || event.button !== 0) return;
    const handle = event.currentTarget;
    const from = { x: event.clientX, y: event.clientY, ...place };
    const size = box.getBoundingClientRect();
    let next = place;
    dragged.current = false;
    // Held from the press, so a quick drag that leaves the header still moves it.
    handle.setPointerCapture(event.pointerId);
    const move = (moved: PointerEvent) => {
      const dx = moved.clientX - from.x;
      const dy = moved.clientY - from.y;
      if (!dragged.current && Math.hypot(dx, dy) < DRAG_PX) return;
      dragged.current = true;
      // Kept on screen.
      next = {
        left: Math.round(Math.min(Math.max(0, from.left + dx), window.innerWidth - size.width)),
        top: Math.round(Math.min(Math.max(0, from.top + dy), window.innerHeight - size.height)),
      };
      setDragPlace(next);
    };
    const end = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      if (dragged.current) savePlace(`${next.left},${next.top}`);
      setDragPlace(null);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  }

  const presets: { label: string; iso: string | null }[] = [
    { label: "Demo time (15:08)", iso: null },
    { label: `Lesson started (${formatTime(shift(start, 10))})`, iso: shift(start, 10) },
    { label: `5 min left (${formatTime(shift(end, -5))})`, iso: shift(end, -5) },
    { label: `After the end (${formatTime(shift(end, 5))})`, iso: shift(end, 5) },
  ];

  function run(action: () => Promise<{ ok: true } | { ok: false; error: string }>, { reload = false } = {}) {
    startMoving(async () => {
      const result = await action();
      if (!result.ok) toast.error(result.error);
      // A reset reloads the page: the chat on screen only ever adds messages, so it wouldn't drop the old ones.
      else if (reload) window.location.reload();
      else router.refresh();
    });
  }

  return (
    <details
      ref={boxRef}
      // Saved further right or down than a smaller window has room for: still on screen.
      style={{
        left: `clamp(0px, ${place.left}px, calc(100vw - 9rem))`,
        top: `clamp(0px, ${place.top}px, calc(100dvh - 2.5rem))`,
      }}
      className="fixed z-50 rounded-lg border border-room-control bg-room-bg/95 text-xs text-room-text shadow-lg"
    >
      <summary
        title="Drag to move"
        onPointerDown={drag}
        onClick={(event) => {
          if (!dragged.current) return;
          event.preventDefault();
          dragged.current = false;
        }}
        className="flex cursor-pointer touch-none items-center gap-1.5 py-2 pr-3 pl-1.5 font-semibold select-none"
      >
        <GripVertical aria-hidden="true" className="size-3.5 cursor-move text-room-muted" />
        <Clock aria-hidden="true" className="size-3.5" />
        Dev clock · {formatTime(now)}
      </summary>
      <div className="flex flex-col gap-1 px-2 pb-2">
        {presets.map((preset) => (
          <button
            key={preset.label}
            type="button"
            disabled={moving}
            onClick={() => run(() => moveDemoClock(preset.iso))}
            className="rounded-md px-2 py-1.5 text-left hover:bg-room-control disabled:opacity-50"
          >
            {preset.label}
          </button>
        ))}
        <button
          type="button"
          disabled={moving}
          onClick={() => run(() => resetLessonForDemo(lessonId), { reload: true })}
          className="mt-1 rounded-md border-t border-room-control px-2 py-1.5 text-left hover:bg-room-control disabled:opacity-50"
        >
          Reset this lesson
        </button>
      </div>
    </details>
  );
}
