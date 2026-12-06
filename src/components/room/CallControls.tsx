"use client";

import {
  AudioLines,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Presentation,
  Sparkles,
  Video,
  VideoOff,
} from "lucide-react";
import { cn } from "cn";
import type { RoomLayout } from "@/lib/roomLayout";
import { LayoutPicker } from "./LayoutPicker";

type CallControlsProps = {
  muted: boolean;
  voiceOnly: boolean;
  cameraOff: boolean;
  sharing: boolean;
  /** Hidden where the browser can't share its screen. */
  canShare: boolean;
  showHelper: boolean;
  onToggleMute: () => void;
  onToggleVoiceOnly: () => void;
  onToggleCamera: () => void;
  onToggleShare: () => void;
  onOpenHelper: () => void;
  onOpenChat: () => void;
  /** New chat messages, shown on Chat (and on Whiteboard on phones, which have no Chat button). */
  unread: number;
  /** Video focus only: Whiteboard opens (or closes) the whiteboard and chat. */
  onToggleBoard?: () => void;
  boardOpen?: boolean;
  onLeave: () => void;
  /** Your layout of the room (also in the phone's row of buttons). */
  layout: RoomLayout;
  onLayoutChange: (layout: RoomLayout) => void;
};

const control =
  "inline-flex h-[52px] items-center justify-center gap-2 rounded-xl bg-room-control px-4 text-sm font-semibold text-room-text transition-colors hover:bg-room-self";
/** Below 1024px these show only their icon, so the controls fit one row on a tablet. */
const iconUntilLg = "w-[52px] px-0 lg:w-auto lg:px-4";
const labelFromLg = "sr-only lg:not-sr-only";
/** In video focus, with Whiteboard in the row too, below 1280px. */
const iconUntilXl = "w-[52px] px-0 xl:w-auto xl:px-4";
const labelFromXl = "sr-only xl:not-sr-only";
/**
 * Phones: square buttons with rounded corners, like the bigger screens' row. They share the row
 * evenly, up to 56px (48px on small phones like an iPhone SE, under 380px wide), so five, six or
 * (in a narrow computer window that can share its screen) seven always fit on one line. On a phone
 * on its side, a fixed size in the rail.
 */
const round =
  "inline-flex aspect-square min-w-0 flex-1 max-w-14 items-center justify-center rounded-xl bg-room-control text-room-text transition-colors hover:bg-room-self max-[379px]:max-w-12 phone-land:max-w-none phone-land:flex-none";

export function CallControls({
  muted,
  voiceOnly,
  cameraOff,
  sharing,
  canShare,
  showHelper,
  onToggleMute,
  onToggleVoiceOnly,
  onToggleCamera,
  onToggleShare,
  onOpenHelper,
  onOpenChat,
  unread,
  onToggleBoard,
  boardOpen = false,
  onLeave,
  layout,
  onLayoutChange,
}: CallControlsProps) {
  const MicIcon = muted ? MicOff : Mic;
  const micLabel = muted ? "Unmute microphone" : "Mute microphone";
  // Your camera on its own: the other person's video keeps coming. Voice only (below) pauses video
  // both ways to save data, and the camera with it, so this button waits until it's off.
  const CameraIcon = cameraOff || voiceOnly ? VideoOff : Video;
  const cameraLabel = cameraOff ? "Turn camera on" : "Turn camera off";
  const cameraTitle = voiceOnly ? "Voice only is on: turn it off to use your camera" : cameraLabel;
  const boardLabel = boardOpen ? "Hide whiteboard and chat" : "Whiteboard and chat";
  const iconOnly = onToggleBoard ? iconUntilXl : iconUntilLg;
  const label = onToggleBoard ? labelFromXl : labelFromLg;
  // The phone's row: Mic, Camera, Voice only, Layout and Leave, with Share screen where the browser
  // can, and Whiteboard in video focus.
  const phoneCount = 5 + (canShare ? 1 : 0) + (onToggleBoard ? 1 : 0);
  const crowded = phoneCount > 5;
  const phoneButton = cn(round, crowded ? "phone-land:size-11" : "phone-land:size-12");
  const phoneIcon = crowded ? "size-5" : "size-6 max-[379px]:size-5";

  return (
    <>
      <div
        role="group"
        aria-label="Call controls"
        // Closer together below 768px (an iPad mini), so a tablet's row stays on one line.
        className="hidden flex-wrap justify-center gap-2 px-3 py-4 sm:flex md:gap-3 lg:px-4 phone-land:hidden"
      >
        <button
          type="button"
          aria-label={micLabel}
          onClick={onToggleMute}
          className={cn(control, "w-[52px] px-0", muted && "bg-destructive text-white hover:bg-destructive/90")}
        >
          <MicIcon aria-hidden="true" className="size-5" />
        </button>
        <button
          type="button"
          aria-label={cameraLabel}
          title={cameraTitle}
          disabled={voiceOnly}
          onClick={onToggleCamera}
          className={cn(
            control,
            "w-[52px] px-0 disabled:opacity-50",
            cameraOff && "bg-destructive text-white hover:bg-destructive/90",
          )}
        >
          <CameraIcon aria-hidden="true" className="size-5" />
        </button>
        <button
          type="button"
          aria-pressed={voiceOnly}
          title={voiceOnly ? "Turn video back on" : "Voice only: pause video both ways to save data"}
          onClick={onToggleVoiceOnly}
          className={cn(control, "px-3 lg:px-4", voiceOnly && "bg-brand-sky text-brand-sky-foreground hover:bg-brand-sky/90")}
        >
          <AudioLines aria-hidden="true" className="size-5" />
          Voice only
        </button>
        {canShare ? (
          <button
            type="button"
            aria-pressed={sharing}
            onClick={onToggleShare}
            title={sharing ? "Stop sharing" : "Share screen"}
            className={cn(control, iconOnly, sharing && "bg-brand-sky text-brand-sky-foreground hover:bg-brand-sky/90")}
          >
            <MonitorUp aria-hidden="true" className="size-5" />
            <span className={label}>{sharing ? "Stop sharing" : "Share screen"}</span>
          </button>
        ) : null}
        {showHelper ? (
          <button type="button" onClick={onOpenHelper} title="Ask AI helper" className={cn(control, iconOnly)}>
            <Sparkles aria-hidden="true" className="size-5" />
            <span className={label}>Ask AI helper</span>
          </button>
        ) : null}
        <LayoutPicker
          layout={layout}
          onChange={onLayoutChange}
          trigger={<button type="button" className={cn(control, iconOnly)} />}
          labelClassName={label}
        />
        {onToggleBoard ? (
          <button
            type="button"
            aria-pressed={boardOpen}
            onClick={onToggleBoard}
            title="Whiteboard and chat"
            className={cn(control, iconOnly, boardOpen && "bg-brand-sky text-brand-sky-foreground hover:bg-brand-sky/90")}
          >
            <Presentation aria-hidden="true" className="size-5" />
            <span className={label}>Whiteboard</span>
          </button>
        ) : null}
        <button type="button" onClick={onOpenChat} title="Chat" className={cn(control, iconOnly, "relative")}>
          <MessageSquare aria-hidden="true" className="size-5" />
          <span className={label}>Chat</span>
          <UnreadBadge count={unread} />
        </button>
        <button type="button" onClick={onLeave} className={cn(control, "bg-destructive px-5 text-white lg:px-6 hover:bg-destructive/90")}>
          <PhoneOff aria-hidden="true" className="size-5" />
          Leave lesson
        </button>
      </div>

      <div
        role="group"
        aria-label="Call controls"
        // Phones; on their side, a rail down the right, so the board keeps the phone's height. Six or
        // more buttons sit closer together, so they still fit a 320px phone.
        className={cn(
          "flex items-center justify-center pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] max-[379px]:pt-2 max-[379px]:pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:hidden phone-land:flex phone-land:flex-col phone-land:gap-2 phone-land:py-3 phone-land:pr-3 phone-land:pl-0",
          crowded ? "gap-2 px-3 max-[359px]:gap-1.5" : "gap-4 px-4 max-[359px]:gap-2 max-[359px]:px-3",
        )}
      >
        <button
          type="button"
          aria-label={micLabel}
          onClick={onToggleMute}
          className={cn(phoneButton, muted && "bg-destructive text-white hover:bg-destructive/90")}
        >
          <MicIcon aria-hidden="true" className={phoneIcon} />
        </button>
        <button
          type="button"
          aria-label={cameraLabel}
          title={cameraTitle}
          disabled={voiceOnly}
          onClick={onToggleCamera}
          className={cn(phoneButton, "disabled:opacity-50", cameraOff && "bg-destructive text-white hover:bg-destructive/90")}
        >
          <CameraIcon aria-hidden="true" className={phoneIcon} />
        </button>
        <button
          type="button"
          aria-label="Voice only"
          aria-pressed={voiceOnly}
          title={voiceOnly ? "Turn video back on" : "Voice only: pause video both ways to save data"}
          onClick={onToggleVoiceOnly}
          className={cn(phoneButton, voiceOnly && "bg-brand-sky text-brand-sky-foreground hover:bg-brand-sky/90")}
        >
          <AudioLines aria-hidden="true" className={phoneIcon} />
        </button>
        {canShare ? (
          // Phone browsers can't share their screen: this shows in a narrow computer window.
          <button
            type="button"
            aria-label={sharing ? "Stop sharing" : "Share screen"}
            aria-pressed={sharing}
            title={sharing ? "Stop sharing" : "Share screen"}
            onClick={onToggleShare}
            className={cn(phoneButton, sharing && "bg-brand-sky text-brand-sky-foreground hover:bg-brand-sky/90")}
          >
            <MonitorUp aria-hidden="true" className={phoneIcon} />
          </button>
        ) : null}
        {onToggleBoard ? (
          <button type="button" aria-label={boardLabel} onClick={onToggleBoard} className={cn(phoneButton, "relative")}>
            <Presentation aria-hidden="true" className={phoneIcon} />
            <UnreadBadge count={unread} />
          </button>
        ) : null}
        <LayoutPicker
          layout={layout}
          onChange={onLayoutChange}
          trigger={<button type="button" className={phoneButton} />}
          labelClassName="sr-only"
          iconClassName={phoneIcon}
        />
        <button
          type="button"
          aria-label="Leave lesson"
          onClick={onLeave}
          className={cn(phoneButton, "bg-destructive text-white hover:bg-destructive/90")}
        >
          <PhoneOff aria-hidden="true" className={phoneIcon} />
        </button>
      </div>
    </>
  );
}

/** The number of new chat messages, on a button's corner. */
function UnreadBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="absolute -top-1 -right-1 min-w-5 rounded-full bg-primary px-1.5 text-center text-xs leading-5 font-semibold text-primary-foreground">
      {count}
      <span className="sr-only"> new {count === 1 ? "message" : "messages"}</span>
    </span>
  );
}
