"use client";

import { useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import type { TrackReference } from "@livekit/components-react";
import { cn } from "cn";
import {
  LoaderCircle,
  Maximize,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  Move,
  PictureInPicture2,
  User,
  Video,
  VideoOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DOCK_KEY,
  DOCK_MARGIN,
  DOCK_SMALL_KEY,
  dockNudge,
  dockShare,
  parseDockShare,
  type DockPosition,
} from "@/lib/roomLayout";
import { usePictureInPicture } from "./usePictureInPicture";
import { useLocalSetting } from "./useLocalSetting";
import { CAMERA_VIDEO, LiveVideo, SELF_VIDEO } from "./VideoStage";

type Person = { name: string; shortName: string; initials: string };

/**
 * Where the tiles start, until you drag them: top right, just below Excalidraw's toolbar (and, in
 * board focus, the Whiteboard / Chat / Notes tabs above the board).
 */
const START_CLASS = { board: "right-3 top-[5.5rem] phone-land:top-16", room: "right-3 top-[8.5rem]" } as const;

/** The tiles at a saved place: `DOCK_MARGIN` in from the edges, then that share of the room left. */
function placeStyle(share: DockPosition): CSSProperties {
  const along = (value: number) => `calc(${DOCK_MARGIN}px + (100% - ${2 * DOCK_MARGIN}px) * ${value})`;
  return { left: along(share.x), top: along(share.y), translate: `${-share.x * 100}% ${-share.y * 100}%` };
}

type BoardCallDockProps = {
  /**
   * board: over the fullscreen whiteboard, with your mic and camera buttons (the call controls are
   * hidden). room: over the lesson tools in board focus, where the call controls are still below.
   */
  place?: "board" | "room";
  remote: Person;
  remoteVideo?: TrackReference;
  /** Their shared screen: shown in their tile instead of their camera. */
  remoteScreen?: TrackReference;
  /** Your camera, in a smaller tile beside theirs. */
  selfVideo?: TrackReference;
  /** What the call says while it isn't running ("Waiting for Neo to join…"), and its button. */
  notice?: { text: string; stopped: boolean; action?: string } | null;
  reconnecting?: boolean;
  onRejoin?: () => void;
  /** Opens the video fullscreen (board focus). */
  onFullVideo?: () => void;
  /** The other person is in the call (or demo mode): otherwise there's no one to show. */
  remotePresent: boolean;
  remoteMicMuted: boolean;
  remoteSpeaking: boolean;
  voiceOnly: boolean;
  muted: boolean;
  cameraOff: boolean;
  unread: number;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  /** Leaves fullscreen and opens the chat. */
  onOpenChat: () => void;
};

const round =
  "flex size-8 items-center justify-center rounded-full bg-room-panel text-room-text transition-colors hover:bg-room-self focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50";

/**
 * The call in small tiles over the whiteboard, while it's fullscreen or in board focus: the other
 * person (or their shared screen) and you, which you can drag anywhere on the board or shrink to a chip,
 * new chat messages, and what the call says while it isn't running. Fullscreen adds your mic and
 * camera buttons; board focus, a button to make the video fullscreen.
 */
export function BoardCallDock({
  place = "board",
  remote,
  remoteVideo,
  remoteScreen,
  selfVideo,
  notice,
  reconnecting = false,
  onRejoin,
  onFullVideo,
  remotePresent,
  remoteMicMuted,
  remoteSpeaking,
  voiceOnly,
  muted,
  cameraOff,
  unread,
  onToggleMute,
  onToggleCamera,
  onOpenChat,
}: BoardCallDockProps) {
  /**
   * Where you dragged the tiles (see `dockShare`), or null for where they start. Kept in this browser,
   * so they stay put when you change layout, go fullscreen or come back to the lesson.
   */
  const [saved, save] = useLocalSetting(DOCK_KEY);
  const [dragging, setDragging] = useState<DockPosition | null>(null);
  const spot = dragging ?? parseDockShare(saved);
  const [smallSetting, saveSmall] = useLocalSetting(DOCK_SMALL_KEY);
  const small = smallSetting === "1";
  const dockRef = useRef<HTMLElement>(null);
  const speaking = remoteSpeaking && !remoteMicMuted;
  /** In the board's right half: the chat badge and chip line up on the right. */
  const rightHalf = spot === null || spot.x > 0.5;
  const remoteTile = useRef<HTMLDivElement>(null);
  const pip = usePictureInPicture(remoteTile);
  const hasVideo = remotePresent && !voiceOnly && Boolean(remoteScreen ?? remoteVideo);

  /** The tiles' size and the board's (the tiles' offset parent). */
  function sizes() {
    const dock = dockRef.current;
    const board = dock?.offsetParent;
    if (!dock || !(board instanceof HTMLElement)) return null;
    return { dock: dock.getBoundingClientRect(), board: board.getBoundingClientRect() };
  }

  /** The share for the tiles' top left at `next` (pixels from the board's), kept inside the board. */
  function shareAt(next: DockPosition): DockPosition | null {
    const measured = sizes();
    return measured ? dockShare(next, measured.dock, measured.board) : null;
  }

  /** Dragging the ✥ handle moves the tiles anywhere on the board. */
  function startDrag(event: React.PointerEvent<HTMLButtonElement>) {
    const measured = sizes();
    if (!measured || event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const from = { x: measured.dock.left - measured.board.left, y: measured.dock.top - measured.board.top };
    const start = { x: event.clientX, y: event.clientY };
    let last: DockPosition | null = null;
    const move = (moved: PointerEvent) => {
      last = shareAt({ x: from.x + moved.clientX - start.x, y: from.y + moved.clientY - start.y }) ?? last;
      setDragging(last);
    };
    // Saved once, where you let go.
    const end = () => {
      if (last) save(JSON.stringify(last));
      setDragging(null);
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  }

  const tileProps = {
    remote,
    remoteVideo,
    remoteScreen,
    selfVideo,
    notice,
    reconnecting,
    remotePresent,
    remoteMicMuted,
    remoteSpeaking,
    voiceOnly,
    muted,
    cameraOff,
  };

  const face = (
    <span
      aria-hidden="true"
      className={cn(
        "flex items-center justify-center rounded-full bg-room-self font-bold text-room-text",
        small ? "size-7 text-[11px]" : "size-12 text-base",
        speaking && "ring-2 ring-room-good",
      )}
    >
      {remote.initials}
    </span>
  );

  const chat =
    unread > 0 ? (
      <button
        type="button"
        onClick={onOpenChat}
        className="flex items-center gap-1.5 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground shadow-md hover:bg-primary-hover"
      >
        <MessageSquare aria-hidden="true" className="size-3.5" />
        Chat · {unread}
        <span className="sr-only"> new {unread === 1 ? "message" : "messages"}, opens the chat</span>
      </button>
    ) : null;

  const controls = (
    <div className="flex items-center gap-1.5">
      {place === "board" ? (
        <>
      <button
        type="button"
        aria-label={muted ? "Unmute" : "Mute"}
        aria-pressed={muted}
        onClick={onToggleMute}
        className={cn(round, muted && "bg-status-live-dot/90 text-white hover:bg-status-live-dot")}
      >
        {muted ? <MicOff aria-hidden="true" className="size-4" /> : <Mic aria-hidden="true" className="size-4" />}
      </button>
      <button
        type="button"
        aria-label={cameraOff ? "Turn camera on" : "Turn camera off"}
        disabled={voiceOnly}
        title={voiceOnly ? "Voice only is on: turn it off to use your camera" : undefined}
        onClick={onToggleCamera}
        className={cn(round, cameraOff && "bg-status-live-dot/90 text-white hover:bg-status-live-dot")}
      >
        {cameraOff || voiceOnly ? (
          <VideoOff aria-hidden="true" className="size-4" />
        ) : (
          <Video aria-hidden="true" className="size-4" />
        )}
      </button>
        </>
      ) : null}
      {onFullVideo ? (
        <button type="button" aria-label="Fullscreen video" title="Fullscreen video" onClick={onFullVideo} className={round}>
          <Maximize aria-hidden="true" className="size-4" />
        </button>
      ) : null}
      {pip.supported && hasVideo && !small ? (
        <button
          type="button"
          aria-pressed={pip.active}
          aria-label={pip.active ? "Put the video back" : "Pop out video"}
          title={pip.active ? "Put the video back" : "Pop out video (stays on top of other windows)"}
          onClick={pip.toggle}
          className={cn(round, "max-sm:hidden", pip.active && "bg-brand-sky text-brand-sky-foreground hover:bg-brand-sky/90")}
        >
          <PictureInPicture2 aria-hidden="true" className="size-4" />
        </button>
      ) : null}
      <button
        type="button"
        aria-label="Move the video: drag it, or use the arrow keys"
        title="Drag to move"
        onPointerDown={startDrag}
        onKeyDown={(event) => {
          const step = dockNudge(event.key, event.shiftKey);
          const measured = sizes();
          if (!step || !measured) return;
          event.preventDefault();
          const here = { x: measured.dock.left - measured.board.left, y: measured.dock.top - measured.board.top };
          const next = shareAt({ x: here.x + step.x, y: here.y + step.y });
          if (next) save(JSON.stringify(next));
        }}
        className={cn(round, "cursor-grab touch-none active:cursor-grabbing")}
      >
        <Move aria-hidden="true" className="size-4" />
      </button>
      <button
        type="button"
        aria-label={small ? `Show ${remote.shortName}’s video` : `Shrink ${remote.shortName}’s video`}
        title={small ? "Show video" : "Shrink"}
        onClick={() => saveSmall(small ? "0" : "1")}
        className={round}
      >
        {small ? <Maximize2 aria-hidden="true" className="size-4" /> : <Minimize2 aria-hidden="true" className="size-4" />}
      </button>
    </div>
  );

  return (
    <aside
      ref={dockRef}
      aria-label={`Call with ${remote.name}`}
      className={cn(
        "absolute z-10 flex flex-col gap-2 text-room-text",
        rightHalf ? "items-end" : "items-start",
        spot === null && START_CLASS[place],
      )}
      style={spot === null ? undefined : placeStyle(spot)}
    >
      {chat}
      <div className="flex flex-col gap-2 rounded-2xl bg-room-bg/90 p-2 shadow-lg backdrop-blur-sm">
        {small ? (
          <div className="flex items-center gap-2 pr-1">
            {face}
            <span className="text-xs font-semibold">{remote.shortName}</span>
            {remoteMicMuted ? <MicOff aria-label="muted" className="size-3.5 text-status-live-dot" /> : null}
          </div>
        ) : (
          <CallTiles
            {...tileProps}
            remoteTileRef={remoteTile}
            className="flex-col"
            // Small on a phone, and on a phone on its side (only 400px or so tall).
            tileClassName="w-32 sm:w-52 phone-land:w-32"
          />
        )}
        {notice?.action && onRejoin ? (
          <Button variant="accent-navy" size="sm" onClick={onRejoin}>
            {notice.action}
          </Button>
        ) : null}
        {controls}
      </div>
    </aside>
  );
}

type CallTilesProps = Pick<
  BoardCallDockProps,
  | "remote"
  | "remoteVideo"
  | "remoteScreen"
  | "selfVideo"
  | "notice"
  | "reconnecting"
  | "remotePresent"
  | "remoteMicMuted"
  | "remoteSpeaking"
  | "voiceOnly"
  | "muted"
  | "cameraOff"
> & {
  /** "flex-col" (one above the other) or "flex-row" (side by side), and the tiles' width. */
  className: string;
  tileClassName: string;
  remoteTileRef?: Ref<HTMLDivElement>;
  /** On the other person's tile's top right (the phone strip's fullscreen button). */
  remoteCorner?: ReactNode;
};

/**
 * The other person (or their shared screen, never cropped) and you, the same size: their tile says
 * what the call is doing while it isn't running, and has their name, muted and sharing marks.
 */
function CallTiles({
  remote,
  remoteVideo,
  remoteScreen,
  selfVideo,
  notice,
  reconnecting = false,
  remotePresent,
  remoteMicMuted,
  remoteSpeaking,
  voiceOnly,
  muted,
  cameraOff,
  className,
  tileClassName,
  remoteTileRef,
  remoteCorner,
}: CallTilesProps) {
  const speaking = remoteSpeaking && !remoteMicMuted;
  const face = (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-12 items-center justify-center rounded-full bg-room-self text-base font-bold text-room-text",
        speaking && "ring-2 ring-room-good",
      )}
    >
      {remote.initials}
    </span>
  );
  const tile = "relative flex aspect-video items-center justify-center overflow-hidden rounded-xl";
  const tag =
    "absolute bottom-1 left-1 inline-flex items-center gap-1 rounded-md bg-room-bg/80 px-1.5 py-0.5 text-[11px] font-medium";
  return (
    <div className={cn("flex gap-2", className)}>
      <div
        ref={remoteTileRef}
        role="img"
        aria-label={`${remote.name}${remoteScreen ? ", sharing their screen" : ""}${remoteMicMuted ? ", muted" : ""}${speaking ? ", speaking" : ""}`}
        className={cn(tile, "bg-room-video", tileClassName, speaking && "ring-2 ring-room-good")}
      >
        {notice ? (
          <span className="px-2 text-center text-[11px] leading-snug font-medium text-room-text">
            {notice.stopped ? null : (
              <LoaderCircle aria-hidden="true" className="mx-auto mb-1 size-4 animate-spin text-room-muted" />
            )}
            {notice.text}
          </span>
        ) : remotePresent && !voiceOnly ? (
          remoteScreen ? (
            <LiveVideo trackRef={remoteScreen} className="size-full bg-black object-contain" fallback={face} />
          ) : (
            <LiveVideo trackRef={remoteVideo} className={CAMERA_VIDEO} fallback={face} />
          )
        ) : (
          face
        )}
        {notice ? null : (
          <span className={tag}>
            {remoteMicMuted ? <MicOff aria-hidden="true" className="size-3 text-status-live-dot" /> : null}
            {remoteScreen ? <MonitorUp aria-hidden="true" className="size-3 text-room-good" /> : null}
            {remote.shortName}
          </span>
        )}
        {reconnecting ? (
          <span className="absolute top-1 left-1 inline-flex items-center gap-1 rounded-md bg-room-bg/80 px-1.5 py-0.5 text-[11px] font-medium">
            <LoaderCircle aria-hidden="true" className="size-3 animate-spin text-room-fair" />
            Reconnecting…
          </span>
        ) : null}
        {remoteCorner}
      </div>
      <div
        role="img"
        aria-label={`You${cameraOff ? ", camera off" : ""}${muted ? ", muted" : ""}`}
        className={cn(tile, "bg-room-self", tileClassName)}
      >
        {/* Camera off, voice only, or not started yet: a person. */}
        <LiveVideo
          trackRef={cameraOff || voiceOnly ? undefined : selfVideo}
          className={SELF_VIDEO}
          fallback={<User aria-hidden="true" strokeWidth={1.5} className="size-8 text-room-muted" />}
        />
        <span className={tag}>
          {muted ? <MicOff aria-hidden="true" className="size-3 text-status-live-dot" /> : null}
          You
        </span>
      </div>
    </div>
  );
}

/**
 * Board focus where floating tiles would cover the page: the call as two tiles of the same size in
 * a place of their own, so nothing covers the whiteboard.
 * - `row` (phones, tablets, squarer computer windows): side by side above the lesson tools' tabs.
 *   On a phone they share the width; on bigger screens their size follows the window's height: big
 *   on a tall tablet (iPad, Surface Pro upright), small on a short laptop window to leave the board
 *   its height, always two across, and centred.
 *   `tileHeight` (the bar under them, dragged: a percent of the window's height) sets their height
 *   instead; they're as wide as 16:9 allows, still two across at most, and taller than that once
 *   they're at full width, the video cropped at the sides.
 * - `column` (wide, short windows, like a Nest Hub): one above the other beside the tools, filling
 *   the column's height. `width` (the bar beside it, dragged: a percent of the window's width) sets
 *   how wide; otherwise 22% of the window, 160-288px.
 * The call controls below have the mic and camera.
 */
export function CallStrip({
  ref,
  onRejoin,
  onFullVideo,
  direction = "row",
  tileHeight = null,
  width = null,
  className,
  ...tiles
}: Omit<CallTilesProps, "className" | "tileClassName" | "remoteTileRef" | "remoteCorner"> & {
  ref?: Ref<HTMLElement>;
  onRejoin?: () => void;
  onFullVideo?: () => void;
  direction?: "row" | "column";
  /** `row`: the tiles' height as a percent of the window's, or null for their own size. */
  tileHeight?: number | null;
  /** `column`: its width as a percent of the window's (the bar beside it), or null for its own width. */
  width?: number | null;
  className?: string;
}) {
  const sized = direction === "row" && tileHeight !== null;
  const column = direction === "column";
  return (
    <section
      ref={ref}
      aria-label={`Call with ${tiles.remote.name}`}
      className={cn(
        "flex shrink-0 flex-col items-center gap-2 text-room-text",
        column && (width === null ? "w-[clamp(10rem,22vw,18rem)]" : "w-(--call-column)"),
        className,
      )}
      style={
        sized
          ? ({ "--strip-tile": `${tileHeight}dvh` } as CSSProperties)
          : column && width !== null
            ? ({ "--call-column": `${width}vw` } as CSSProperties)
            : undefined
      }
    >
      <CallTiles
        {...tiles}
        className={
          direction === "row"
            ? cn("w-full flex-row sm:justify-center", sized && "justify-center")
            : "min-h-0 w-full flex-1 flex-col"
        }
        tileClassName={
          direction === "column"
            ? "aspect-auto min-h-0 w-full flex-1"
            : sized
              ? // That tall; as wide as 16:9 allows, at most half the strip. Taller than that, the
                // video fills them, cropped at the sides.
                "aspect-auto h-(--strip-tile) w-[min(calc(var(--strip-tile)*16/9),calc(50%-0.25rem))] min-w-0 flex-none"
              : "min-w-0 flex-1 sm:w-[clamp(10rem,calc(60dvh-18rem),36rem)] sm:max-w-[calc(50%-0.25rem)] sm:flex-none"
        }
        remoteCorner={
          onFullVideo ? (
            <button
              type="button"
              aria-label="Fullscreen video"
              onClick={onFullVideo}
              className="absolute top-1 right-1 inline-flex size-7 items-center justify-center rounded-md bg-room-bg/80 text-room-text"
            >
              <Maximize aria-hidden="true" className="size-3.5" />
            </button>
          ) : null
        }
      />
      {tiles.notice?.action && onRejoin ? (
        <Button variant="accent-navy" size="sm" onClick={onRejoin}>
          {tiles.notice.action}
        </Button>
      ) : null}
    </section>
  );
}
