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
  /** Your layout of the room (phones change it from the header). */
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
/** Phones: square buttons with rounded corners, like the bigger screens' row; smaller on small
 * phones (an iPhone SE, under 380px wide), so the board keeps more of the screen. */
const round =
  "inline-flex size-14 shrink-0 items-center justify-center rounded-xl bg-room-control text-room-text transition-colors hover:bg-room-self max-[379px]:size-12 phone-land:size-12";
const phoneIcon = "size-6 max-[379px]:size-5";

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
        // Phones; on their side, a rail down the right, so the board keeps the phone's height.
        className="flex items-center justify-center gap-4 px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] max-[379px]:pt-2 max-[379px]:pb-[calc(0.75rem+env(safe-area-inset-bottom))] max-[359px]:gap-2 max-[359px]:px-3 sm:hidden phone-land:flex phone-land:flex-col phone-land:gap-2 phone-land:py-3 phone-land:pr-3 phone-land:pl-0"
      >
        <button
          type="button"
          aria-label={micLabel}
          onClick={onToggleMute}
          className={cn(round, muted && "bg-destructive text-white hover:bg-destructive/90")}
        >
          <MicIcon aria-hidden="true" className={phoneIcon} />
        </button>
        <button
          type="button"
          aria-label={cameraLabel}
          title={cameraTitle}
          disabled={voiceOnly}
          onClick={onToggleCamera}
          className={cn(round, "disabled:opacity-50", cameraOff && "bg-destructive text-white hover:bg-destructive/90")}
        >
          <CameraIcon aria-hidden="true" className={phoneIcon} />
        </button>
        <button
          type="button"
          aria-pressed={voiceOnly}
          title="Voice only"
          onClick={onToggleVoiceOnly}
          className={cn(
            "inline-flex h-14 flex-1 items-center justify-center rounded-xl bg-room-control px-5 text-[15px] font-semibold text-room-text max-[379px]:h-12 max-[379px]:text-sm phone-land:size-12 phone-land:flex-none phone-land:px-0",
            // With Whiteboard in the row too, only the icon, so the row fits a small phone.
            onToggleBoard && "size-14 flex-none px-0 max-[379px]:size-12",
            voiceOnly && "bg-brand-sky text-brand-sky-foreground",
          )}
        >
          {/* In the rail of a phone on its side, only the icon. */}
          <AudioLines aria-hidden="true" className={cn(phoneIcon, onToggleBoard ? "block" : "hidden phone-land:block")} />
          <span className={onToggleBoard ? "sr-only" : "phone-land:sr-only"}>Voice only</span>
        </button>
        {onToggleBoard ? (
          <button type="button" aria-label={boardLabel} onClick={onToggleBoard} className={cn(round, "relative")}>
            <Presentation aria-hidden="true" className={phoneIcon} />
            <UnreadBadge count={unread} />
          </button>
        ) : null}
        <button
          type="button"
          aria-label="Leave lesson"
          onClick={onLeave}
          className={cn(round, "bg-destructive text-white hover:bg-destructive/90")}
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
