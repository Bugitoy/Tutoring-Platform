"use client";

import { useEffect, useRef, useState, useSyncExternalStore, useTransition, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { RoomAudioRenderer, RoomContext } from "@livekit/components-react";
import { Volume2, X } from "lucide-react";
import { cn } from "cn";
import { toast } from "sonner";
import { StudyHelper } from "@/components/library/StudyHelper";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { leaveLessonRoom, saveRoomQuality } from "@/lib/actions/room";
import { startingQuality } from "@/lib/call";
import { formatTime } from "@/lib/format";
import {
  elapsedMs,
  formatElapsed,
  leaveDescription,
  leaveHref,
  lessonPhase,
  type RoomRole,
} from "@/lib/room";
import {
  CALL_COLUMN,
  CALL_COLUMN_KEY,
  FOCUS_SHARE,
  FOCUS_SHARE_KEY,
  LAYOUT_KEY,
  STRIP_KEY,
  STRIP_TILE,
  VIDEO_SHARE,
  VIDEO_SHARE_KEY,
  callColumnAfterKey,
  callColumnAt,
  clampVideoShare,
  layoutOn,
  parseCallColumn,
  parseLayout,
  parseStripTile,
  shareAfterKey,
  shareAt,
  stripAfterKey,
  stripTileAt,
  type RoomLayout,
} from "@/lib/roomLayout";
import type { LessonChatMessage, VideoQuality, WhiteboardPage } from "@/lib/types";
import { BoardCallDock, CallStrip } from "./BoardCallDock";
import { CallControls } from "./CallControls";
import { LessonChat } from "./LessonChat";
import { LessonTools, type ToolsTab } from "./LessonTools";
import { LayoutPicker } from "./LayoutPicker";
import { useSideBySideFits } from "./useSideBySideFits";
import { RoomHeader } from "./RoomHeader";
import { CAMERA_BLOCKED, useLessonCall, type CallMode } from "./useLessonCall";
import { useEscapeKey, useFullscreen } from "./useFullscreen";
import { useLocalSetting } from "./useLocalSetting";
import { useLiveChat } from "./useLiveChat";
import { VideoStage, callNotice } from "./VideoStage";
import { Whiteboard } from "./Whiteboard";

type Person = { name: string; shortName: string; initials: string };

export type LessonRoomProps = {
  lessonId: string;
  role: RoomRole;
  /** `demo` shows the designed placeholders without connecting to LiveKit. */
  call: CallMode;
  viewerId: string;
  start: string;
  /** The booked end time; leaving before it never ends the lesson. */
  end: string;
  now: string;
  title: string;
  subline: string;
  phoneTitle: string;
  phoneSubline: string;
  remote: Person;
  self: Person & { label: string };
  names: Record<string, string>;
  chat: LessonChatMessage[];
  /** The student's saved choice; tutors and students who haven't chosen start by `startingQuality`. */
  savedQuality?: VideoQuality;
  board?: WhiteboardPage;
  goal?: string;
  /** The study helper is a student tool (section 7.6). */
  helper?: { workingOn: string; tutorName: string };
};

type NetworkInfo = EventTarget & { type?: string };

/** Android Chrome's `navigator.connection`; other browsers don't have it. */
function networkInfo(): NetworkInfo | undefined {
  return (navigator as Navigator & { connection?: NetworkInfo }).connection;
}

function readNetworkType(): string | undefined {
  return networkInfo()?.type;
}

function subscribeNetwork(onChange: () => void): () => void {
  const info = networkInfo();
  info?.addEventListener("change", onChange);
  return () => info?.removeEventListener("change", onChange);
}

export function LessonRoom(props: LessonRoomProps) {
  const { lessonId, role, viewerId, start, end, now, remote, self, helper } = props;
  const router = useRouter();
  // Nothing chosen yet: Data saver while the browser says it's on mobile data, Auto otherwise.
  const [chosenQuality, setChosenQuality] = useState<VideoQuality | undefined>(props.savedQuality);
  const networkType = useSyncExternalStore(subscribeNetwork, readNetworkType, () => undefined);
  const quality = chosenQuality ?? startingQuality(undefined, networkType);
  const call = useLessonCall({ mode: props.call, lessonId, role, videoQuality: quality });
  const { voiceOnly, muted, cameraOff, cameraBlocked, micBlocked } = call;
  // Demo mode keeps the old pretend share, so the design screens still show the tag.
  const [demoSharing, setDemoSharing] = useState(false);
  const sharing = props.call === "live" ? call.sharing : demoSharing;
  const [tab, setTab] = useState<ToolsTab>("whiteboard");
  const chat = useLiveChat({
    room: call.room,
    live: props.call === "live" && call.status === "live",
    lessonId,
    role,
    viewerId,
    chatOpen: tab === "chat",
    initial: props.chat,
  });
  const board = useFullscreen();
  // The room's layout, each person's own (kept in this browser): see src/lib/roomLayout.ts.
  // Side by side only where it fits beside the board; elsewhere it's board focus (see `layoutOn`).
  const [savedLayout, saveLayout] = useLocalSetting(LAYOUT_KEY);
  const sideFits = useSideBySideFits();
  const layout = layoutOn(parseLayout(savedLayout), sideFits);
  const [savedShare, saveShare] = useLocalSetting(VIDEO_SHARE_KEY);
  /** While the bar is dragged, the share it's at (saved when it's let go). */
  const [dragShare, setDragShare] = useState<number | null>(null);
  const videoShare = dragShare ?? clampVideoShare(savedShare);
  // Video focus on a large screen with the whiteboard and chat open beside the video: the video's
  // share, from the bar between them (half to start), kept apart from side by side's.
  const [savedFocusShare, saveFocusShare] = useLocalSetting(FOCUS_SHARE_KEY);
  const [dragFocusShare, setDragFocusShare] = useState<number | null>(null);
  const focusShare = dragFocusShare ?? clampVideoShare(savedFocusShare, FOCUS_SHARE);
  // Board focus with the call above the tabs: the tiles' height, from the bar under them (null: their
  // own size). While it's dragged, the size it's at (saved when it's let go).
  const [savedStrip, saveStrip] = useLocalSetting(STRIP_KEY);
  const [dragStrip, setDragStrip] = useState<number | null>(null);
  const stripTile = dragStrip ?? parseStripTile(savedStrip);
  const stripRef = useRef<HTMLDivElement>(null);
  // Board focus with the call in a column beside the board (a Nest Hub): its width, from the bar
  // between them (null: its own width). While it's dragged, the width it's at.
  const [savedColumn, saveColumn] = useLocalSetting(CALL_COLUMN_KEY);
  const [dragColumn, setDragColumn] = useState<number | null>(null);
  const callColumn = dragColumn ?? parseCallColumn(savedColumn);
  const columnRef = useRef<HTMLElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  /** The video filling the browser window, from its ⛶ (or a double-click on it). */
  const video = useFullscreen();
  /** Video focus: the lesson tools slid in from the side. */
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerShown = layout === "video" && drawerOpen;
  // Esc closes the drawer, unless the whiteboard in it is fullscreen (Esc leaves that first).
  useEscapeKey(drawerShown && !board.full, () => setDrawerOpen(false));
  const [helperOpen, setHelperOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaving, startLeaving] = useTransition();
  const [sinceJoin, setSinceJoin] = useState(0);

  useEffect(() => {
    const joined = Date.now();
    const timer = window.setInterval(() => setSinceJoin(Date.now() - joined), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // The lesson ended while you were in it: say so, then go where leaving would have taken you.
  const ended = call.status === "ended";
  const endedMessage = call.statusMessage;
  useEffect(() => {
    if (!ended) return;
    toast(endedMessage ?? "The lesson has ended.");
    router.push(leaveHref(role, lessonId));
  }, [ended, endedMessage, router, role, lessonId]);

  const nowMs = new Date(now).getTime();
  const clock = new Date(nowMs + sinceJoin).toISOString();
  const elapsed = formatElapsed(elapsedMs(start, nowMs + sinceJoin, nowMs));
  const until = formatTime(end);
  const durationMin = (new Date(end).getTime() - new Date(start).getTime()) / 60000;
  const phase = lessonPhase({ start, durationMin }, clock);
  const leaveText = leaveDescription({
    role,
    live: props.call === "live",
    phase,
    partnerHere: call.status === "live",
    partner: remote.shortName,
    until,
  });

  function changeQuality(next: VideoQuality) {
    setChosenQuality(next);
    call.setVoiceOnly(false);
    void saveRoomQuality(role, next).then((result) => {
      if (!result.ok) toast.error(result.error);
    });
  }

  function changeTab(next: ToolsTab) {
    setTab(next);
    if (next === "chat") chat.markRead();
  }

  function changeLayout(next: RoomLayout) {
    saveLayout(next);
    setDrawerOpen(false);
    // Board focus is for the whiteboard: it opens there, even if chat or notes were showing.
    if (next === "board") changeTab("whiteboard");
  }

  // Only one part of the room fills the window at a time.
  function toggleBoardFull() {
    video.exit();
    board.toggle();
  }

  function toggleVideoFull() {
    board.exit();
    video.toggle();
  }

  /** The Chat button, and new messages in the call tile: out of fullscreen, to the chat. */
  function openChat() {
    board.exit();
    video.exit();
    changeTab("chat");
    if (layout === "video") setDrawerOpen(true);
  }

  /** Video focus: Whiteboard in the call controls opens the whiteboard and chat on the whiteboard, or closes them. */
  function toggleBoardDrawer() {
    if (drawerOpen) {
      setDrawerOpen(false);
      return;
    }
    video.exit();
    changeTab("whiteboard");
    setDrawerOpen(true);
  }

  /**
   * Dragging the bar between the video and the lesson tools: side by side on wide screens, and video
   * focus on large ones with the tools open (each with its own limits and saved share).
   */
  function dragBar(event: React.PointerEvent<HTMLDivElement>) {
    const main = mainRef.current;
    if (!main || event.button !== 0) return;
    event.preventDefault();
    const focus = layout === "video";
    const limits = focus ? FOCUS_SHARE : VIDEO_SHARE;
    const setDrag = focus ? setDragFocusShare : setDragShare;
    const save = focus ? saveFocusShare : saveShare;
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const box = main.getBoundingClientRect();
    let share = focus ? focusShare : videoShare;
    const move = (moved: PointerEvent) => {
      share = shareAt(moved.clientX, box.left, box.width, limits);
      setDrag(share);
    };
    const end = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      save(String(share));
      setDrag(null);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  }

  /** The strip's tiles' height now, in pixels. */
  function stripTileHeight() {
    return stripRef.current?.querySelector("[role='img']")?.getBoundingClientRect().height ?? null;
  }

  /** Dragging the bar under the call strip: down makes the tiles bigger, up smaller. */
  function dragStripBar(event: React.PointerEvent<HTMLDivElement>) {
    const height = stripTileHeight();
    if (height === null || event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const startY = event.clientY;
    let size = stripTileAt(height, window.innerHeight);
    const move = (moved: PointerEvent) => {
      size = stripTileAt(height + moved.clientY - startY, window.innerHeight);
      setDragStrip(size);
    };
    const end = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      saveStrip(String(size));
      setDragStrip(null);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  }

  /** Dragging the bar between the board and the call column: left makes the column wider. */
  function dragColumnBar(event: React.PointerEvent<HTMLDivElement>) {
    const width = columnRef.current?.getBoundingClientRect().width;
    if (width === undefined || event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    let size = callColumnAt(width, window.innerWidth);
    const move = (moved: PointerEvent) => {
      size = callColumnAt(width + startX - moved.clientX, window.innerWidth);
      setDragColumn(size);
    };
    const end = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      saveColumn(String(size));
      setDragColumn(null);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  }

  function toggleShare() {
    if (props.call === "live") void call.toggleShare();
    else setDemoSharing((current) => !current);
  }

  const notice = callNotice({
    status: call.status,
    statusMessage: call.statusMessage,
    partnerLeft: call.partnerLeft,
    remote,
  });
  const remotePresent = call.status === "demo" || call.status === "live" || call.status === "reconnecting";
  /** The call tiles over the whiteboard (fullscreen, or board focus), and what they show. */
  const dockProps = {
    remote,
    remoteVideo: call.remoteCamera,
    remoteScreen: call.remoteScreen,
    selfVideo: call.selfCamera,
    notice,
    reconnecting: call.status === "reconnecting",
    onRejoin: call.rejoin,
    remotePresent,
    remoteMicMuted: call.remoteMicMuted,
    remoteSpeaking: call.remoteSpeaking,
    voiceOnly,
    muted,
    cameraOff,
    unread: chat.unread,
    onToggleMute: () => call.setMuted(!muted),
    onToggleCamera: call.toggleCamera,
    onOpenChat: openChat,
  };
  const showStage = layout !== "board" || video.full;

  const controls = (
    <CallControls
      muted={muted}
      voiceOnly={voiceOnly}
      cameraOff={cameraOff}
      sharing={sharing}
      canShare={props.call !== "live" || call.shareSupported}
      showHelper={Boolean(helper)}
      onToggleMute={() => call.setMuted(!muted)}
      onToggleVoiceOnly={() => call.setVoiceOnly(!voiceOnly)}
      onToggleCamera={call.toggleCamera}
      onToggleShare={toggleShare}
      onOpenHelper={() => setHelperOpen(true)}
      onOpenChat={openChat}
      unread={chat.unread}
      onToggleBoard={layout === "video" ? toggleBoardDrawer : undefined}
      boardOpen={drawerShown}
      onLeave={() => setLeaveOpen(true)}
      layout={layout}
      onLayoutChange={changeLayout}
    />
  );

  function leave() {
    startLeaving(async () => {
      // Hang up first so the camera goes off straight away.
      await call.hangUp();
      const result = await leaveLessonRoom(lessonId, role);
      if (!result.ok) {
        toast.error(result.error);
        call.rejoin();
        return;
      }
      toast(
        result.ended
          ? "The lesson has ended."
          : phase === "after"
            ? `You can rejoin while ${remote.shortName} is still in the lesson.`
            : `You can rejoin until ${until}.`,
      );
      router.push(result.href);
    });
  }

  return (
    <RoomContext.Provider value={call.room}>
      <RoomAudioRenderer room={call.room} />
      {/* Side by side, on a tablet or computer, the page can grow past the window and scroll (the video
          keeps its size). Board and video focus fit the window exactly, the board or video filling it.
          A phone on its side: the header across the top, the room below, and the call controls in a
          rail down the right, so the board keeps the phone's height. */}
      <div
        className={cn(
          "flex h-dvh flex-col overflow-hidden bg-room-bg text-room-text phone-land:grid phone-land:grid-cols-[minmax(0,1fr)_auto] phone-land:grid-rows-[auto_minmax(0,1fr)]",
          layout === "side" && "sm:h-auto sm:min-h-dvh sm:overflow-visible",
        )}
      >
        <RoomHeader
          title={props.title}
          subline={props.subline}
          phoneTitle={props.phoneTitle}
          phoneSubline={props.phoneSubline}
          elapsed={elapsed}
          quality={quality}
          voiceOnly={voiceOnly}
          receiving={call.receiving}
          onQualityChange={changeQuality}
          phoneLayout={
            <LayoutPicker
              layout={layout}
              onChange={changeLayout}
              side="bottom"
              trigger={
                <button
                  type="button"
                  className="inline-flex size-9 items-center justify-center rounded-full bg-room-control text-room-text hover:bg-room-self"
                />
              }
              labelClassName="sr-only"
            />
          }
        />

        {/*
          Side by side (the default): on phones and tall or narrower windows, video on top and the tools
          filling the rest; on wide landscape windows (room-wide), side by side with a bar to drag.
          Board focus: the tools fill the room, the call in small tiles over them. Video focus: the
          video fills the room, the tools slide in from the side. The tools (and the whiteboard in
          them) stay in the same place in the page whatever the layout, so the board is never reloaded.
        */}
        <main
          ref={mainRef}
          className={cn(
            // A phone on its side: tighter, with room at the bottom so nothing touches the edge.
            "relative flex min-h-0 flex-1 flex-col gap-3 px-4 pt-3 sm:gap-4 sm:pt-4 phone-land:gap-2 phone-land:pt-1 phone-land:pb-3",
            layout === "side" && "room-wide:flex-row room-wide:gap-0",
            // Video focus on a large screen: the tools open beside the video, which gets narrower, with
            // the bar between them (it's the gap).
            layout === "video" && cn("lg:flex-row", drawerShown && !video.full && "lg:gap-0"),
          )}
          style={
            layout === "side"
              ? ({ "--video-share": `${videoShare}%` } as CSSProperties)
              : layout === "video"
                ? ({ "--focus-share": `${focusShare}%` } as CSSProperties)
                : undefined
          }
        >
          <div
            className={cn(
              "flex flex-col gap-3",
              video.full
                ? "fixed inset-0 z-50 bg-room-bg px-3 pt-3 sm:px-4 sm:pt-4 phone-land:flex-row phone-land:pb-3"
                : layout === "video"
                  ? "min-h-0 flex-1 lg:min-w-0"
                  : layout === "board"
                    ? "shrink-0 empty:hidden"
                    : "shrink-0 room-wide:min-w-0 room-wide:shrink-0 room-wide:grow-0 room-wide:basis-[calc(var(--video-share)-0.5rem)]",
            )}
          >
            {cameraBlocked || micBlocked || call.needsAudioStart ? (
              <div role="status" className="flex flex-col gap-2">
                {call.needsAudioStart ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-room-panel px-4 py-2 text-sm">
                    <span>Your browser paused the sound</span>
                    <Button variant="accent-navy" size="sm" onClick={() => void call.startAudio()}>
                      <Volume2 aria-hidden="true" />
                      Turn on sound
                    </Button>
                  </div>
                ) : null}
                {cameraBlocked ? (
                  <p className="rounded-xl bg-room-panel px-4 py-2.5 text-sm text-room-text">{CAMERA_BLOCKED}</p>
                ) : null}
                {micBlocked ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-room-panel px-4 py-2 text-sm">
                    <span>Microphone needed to talk</span>
                    <Button variant="outline-navy" size="sm" onClick={() => void call.retryMicrophone()}>
                      Retry
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}
            {showStage ? (
              <VideoStage
                className={
                  video.full || layout === "video"
                    ? "h-auto min-h-0 flex-1 sm:aspect-auto sm:h-auto sm:max-h-none sm:min-h-0 room-wide:min-h-0"
                    : "room-wide:flex-1"
                }
                remote={remote}
                self={self}
                status={call.status}
                statusMessage={call.statusMessage}
                partnerLeft={call.partnerLeft}
                onRejoin={call.rejoin}
                remoteVideo={call.remoteCamera}
                remoteScreen={call.remoteScreen}
                selfVideo={call.selfCamera}
                remoteMicMuted={call.remoteMicMuted}
                remoteVoiceOnly={call.remoteVoiceOnly}
                remoteSpeaking={call.remoteSpeaking}
                selfSpeaking={call.selfSpeaking}
                voiceOnly={voiceOnly}
                muted={muted}
                cameraOff={cameraOff}
                sharing={sharing}
                connection={call.connection}
                quality={quality}
                receiving={call.receiving}
                onQualityChange={changeQuality}
                full={video.full}
                onToggleFull={toggleVideoFull}
                stacked={layout === "side" && !video.full}
              />
            ) : null}
            {/* Fullscreen video keeps the call controls with it. */}
            {video.full ? controls : null}
          </div>

          {layout === "side" ? (
            // The bar between the video and the tools, on wide screens: drag it, or use the arrow keys.
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize the video and the whiteboard"
              aria-valuemin={VIDEO_SHARE.min}
              aria-valuemax={VIDEO_SHARE.max}
              aria-valuenow={videoShare}
              aria-valuetext={`Video ${videoShare}% of the width`}
              tabIndex={0}
              title="Drag to resize (double-click to reset)"
              onPointerDown={dragBar}
              onDoubleClick={() => saveShare(String(VIDEO_SHARE.default))}
              onKeyDown={(event) => {
                const next = shareAfterKey(videoShare, event.key);
                if (next === null) return;
                event.preventDefault();
                saveShare(String(next));
              }}
              className="group hidden w-4 shrink-0 cursor-col-resize touch-none items-center justify-center outline-none room-wide:flex"
            >
              <span
                aria-hidden="true"
                className="h-14 w-1 rounded-full bg-room-control transition-colors group-hover:bg-room-muted group-focus-visible:bg-brand-sky group-active:bg-brand-sky"
              />
            </div>
          ) : null}
          {drawerShown && !video.full ? (
            // Video focus on a large screen, with the whiteboard and chat open beside the video: the
            // same bar. (On phones and tablets they cover the screen, so there's nothing to resize.)
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize the video and the whiteboard"
              aria-valuemin={FOCUS_SHARE.min}
              aria-valuemax={FOCUS_SHARE.max}
              aria-valuenow={focusShare}
              aria-valuetext={`Video ${focusShare}% of the width`}
              tabIndex={0}
              title="Drag to resize (double-click to reset)"
              onPointerDown={dragBar}
              onDoubleClick={() => saveFocusShare(String(FOCUS_SHARE.default))}
              onKeyDown={(event) => {
                const next = shareAfterKey(focusShare, event.key, FOCUS_SHARE);
                if (next === null) return;
                event.preventDefault();
                saveFocusShare(String(next));
              }}
              className="group hidden w-4 shrink-0 cursor-col-resize touch-none items-center justify-center outline-none lg:flex"
            >
              <span
                aria-hidden="true"
                className="h-14 w-1 rounded-full bg-room-control transition-colors group-hover:bg-room-muted group-focus-visible:bg-brand-sky group-active:bg-brand-sky"
              />
            </div>
          ) : null}

          <div
            aria-label={layout === "video" ? "Whiteboard and chat" : undefined}
            role={layout === "video" ? "region" : undefined}
            className={cn(
              "relative flex min-h-0 flex-col",
              layout === "side" &&
                "flex-1 sm:min-h-[320px] sm:flex-[1_1_0px] room-wide:min-w-0 room-wide:[contain:size]",
              // Board focus on a wide, short window (a Nest Hub): the call in a column beside the tools.
              layout === "board" && "flex-1 gap-3 sm:min-h-[320px] board-side:flex-row phone-land:min-h-0 phone-land:gap-2",
              // Not `translate-x-0` when open: any translate would trap the fullscreen whiteboard inside.
              // On a phone or tablet it slides over the video and covers the whole screen (a strip of
              // video left beside it only cut the page); on a large screen (lg) it opens beside it, and
              // the video gets narrower: half the room each to start, then as the bar sets it.
              layout === "video" &&
                cn(
                  "fixed inset-0 z-40 w-full gap-3 bg-room-bg p-3 transition-[translate,visibility] duration-200 sm:p-4",
                  drawerOpen
                    ? "translate-none lg:relative lg:inset-auto lg:z-auto lg:w-[calc(100%-var(--focus-share)-0.5rem)] lg:shrink-0 lg:bg-transparent lg:p-0 lg:shadow-none"
                    : "invisible translate-x-full",
                ),
            )}
          >
            {layout === "video" ? (
              <div className="flex shrink-0 items-center justify-between gap-3">
                <p className="text-sm font-semibold text-room-text">Whiteboard and chat</p>
                <button
                  type="button"
                  aria-label="Close whiteboard and chat"
                  title="Close (Esc)"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex size-9 items-center justify-center rounded-full bg-room-control text-room-text hover:bg-room-self"
                >
                  <X aria-hidden="true" className="size-4" />
                </button>
              </div>
            ) : null}
            {layout === "board" && !video.full ? (
              // Phones, tablets and narrower computer windows: the call above the tabs, side by side,
              // not over the whiteboard (floating tiles would cover the page).
              <div ref={stripRef} className="flex flex-col board-side:hidden board-roomy:hidden">
                <CallStrip
                  tileHeight={stripTile}
                  remote={remote}
                  remoteVideo={call.remoteCamera}
                  remoteScreen={call.remoteScreen}
                  selfVideo={call.selfCamera}
                  notice={notice}
                  reconnecting={call.status === "reconnecting"}
                  remotePresent={remotePresent}
                  remoteMicMuted={call.remoteMicMuted}
                  remoteSpeaking={call.remoteSpeaking}
                  voiceOnly={voiceOnly}
                  muted={muted}
                  cameraOff={cameraOff}
                  onRejoin={call.rejoin}
                  onFullVideo={toggleVideoFull}
                />
                {/* The bar under the tiles: drag it down for bigger tiles, up for smaller, or use the
                    arrow keys; double-click goes back to their own size. */}
                <div
                  role="separator"
                  aria-orientation="horizontal"
                  aria-label="Resize the video"
                  aria-valuemin={STRIP_TILE.min}
                  aria-valuemax={STRIP_TILE.max}
                  aria-valuenow={stripTile ?? undefined}
                  aria-valuetext={
                    stripTile === null ? "Video at its own size" : `Video ${Math.round(stripTile)}% of the screen's height`
                  }
                  tabIndex={0}
                  title="Drag to resize the video (double-click to reset)"
                  onPointerDown={dragStripBar}
                  onDoubleClick={() => saveStrip("")}
                  onKeyDown={(event) => {
                    const height = stripTileHeight();
                    const now = stripTile ?? (height === null ? null : stripTileAt(height, window.innerHeight));
                    const next = now === null ? null : stripAfterKey(now, event.key);
                    if (next === null) return;
                    event.preventDefault();
                    saveStrip(String(next));
                  }}
                  className="group -mb-2 flex h-6 shrink-0 cursor-row-resize touch-none items-center justify-center outline-none"
                >
                  {/* A thin line, like the bar between video and board in side by side; the area
                      you can grab is the full 24px. */}
                  <span
                    aria-hidden="true"
                    className="h-1 w-14 rounded-full bg-room-control transition-colors group-hover:bg-room-muted group-focus-visible:bg-brand-sky group-active:bg-brand-sky"
                  />
                </div>
              </div>
            ) : null}
            <LessonTools
              className="min-w-0 flex-1"
              tab={tab}
              onTabChange={changeTab}
              unread={chat.unread}
              goal={props.goal}
              whiteboard={
                <Whiteboard
                  board={props.board}
                  lessonId={lessonId}
                  room={props.call === "live" ? call.room : undefined}
                  partnerLabel={remote.shortName}
                  followsPartner={role === "student"}
                  full={board.full}
                  onToggleFull={toggleBoardFull}
                  fitKey={`${layout}:${drawerShown}`}
                  dock={<BoardCallDock {...dockProps} />}
                />
              }
              chat={
                <LessonChat
                  lessonId={lessonId}
                  role={role}
                  viewerId={viewerId}
                  messages={chat.messages}
                  names={props.names}
                  onSent={chat.sent}
                />
              }
            />
            {layout === "board" && !board.full && !video.full ? (
              // The bar between the board and the call column: drag it left for a wider column, right
              // for a narrower one, or use the arrow keys; double-click goes back to its own width.
              // A thin line, like the one under the call strip; the area you can grab is 16px wide,
              // in the gap between them.
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize the video"
                aria-valuemin={CALL_COLUMN.min}
                aria-valuemax={CALL_COLUMN.max}
                aria-valuenow={callColumn ?? undefined}
                aria-valuetext={
                  callColumn === null ? "Video at its own width" : `Video ${Math.round(callColumn)}% of the screen's width`
                }
                tabIndex={0}
                title="Drag to resize the video (double-click to reset)"
                onPointerDown={dragColumnBar}
                onDoubleClick={() => saveColumn("")}
                onKeyDown={(event) => {
                  const width = columnRef.current?.getBoundingClientRect().width;
                  const now = callColumn ?? (width === undefined ? null : callColumnAt(width, window.innerWidth));
                  const next = now === null ? null : callColumnAfterKey(now, event.key);
                  if (next === null) return;
                  event.preventDefault();
                  saveColumn(String(next));
                }}
                className="group -mx-3 hidden w-4 shrink-0 cursor-col-resize touch-none items-center justify-center outline-none board-side:flex phone-land:-mx-2.5"
              >
                <span
                  aria-hidden="true"
                  className="h-14 w-1 rounded-full bg-room-control transition-colors group-hover:bg-room-muted group-focus-visible:bg-brand-sky group-active:bg-brand-sky"
                />
              </div>
            ) : null}
            {layout === "board" && !board.full && !video.full ? (
              // Wide, short windows (a Nest Hub): one above the other beside the tools, filling its height.
              <CallStrip
                ref={columnRef}
                direction="column"
                width={callColumn}
                className="hidden board-side:flex"
                remote={remote}
                remoteVideo={call.remoteCamera}
                remoteScreen={call.remoteScreen}
                selfVideo={call.selfCamera}
                notice={notice}
                reconnecting={call.status === "reconnecting"}
                remotePresent={remotePresent}
                remoteMicMuted={call.remoteMicMuted}
                remoteSpeaking={call.remoteSpeaking}
                voiceOnly={voiceOnly}
                muted={muted}
                cameraOff={cameraOff}
                onRejoin={call.rejoin}
                onFullVideo={toggleVideoFull}
              />
            ) : null}
            {layout === "board" && !board.full && !video.full ? (
              // Wide windows: floating over the whiteboard, beside the page (narrower ones have the strip above).
              <div className="hidden board-roomy:block">
                <BoardCallDock {...dockProps} place="room" onFullVideo={toggleVideoFull} />
              </div>
            ) : null}
          </div>
        </main>

        {video.full ? null : controls}

        {helper ? (
          <Sheet open={helperOpen} onOpenChange={setHelperOpen}>
            <SheetContent side="right" className="w-full overflow-y-auto p-4 pt-12 sm:max-w-md">
              <SheetTitle className="sr-only">Ask AI helper</SheetTitle>
              <StudyHelper workingOn={helper.workingOn} tutorName={helper.tutorName} />
            </SheetContent>
          </Sheet>
        ) : null}

        <Dialog open={leaveOpen} onOpenChange={setLeaveOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Leave the lesson?</DialogTitle>
              <DialogDescription>{leaveText}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>Stay in lesson</DialogClose>
              <Button variant="destructive" disabled={leaving} onClick={leave}>
                {leaving ? "Leaving…" : "Leave lesson"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </RoomContext.Provider>
  );
}
