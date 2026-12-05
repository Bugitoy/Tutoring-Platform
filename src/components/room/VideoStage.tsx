"use client";

import { useRef, type ReactNode } from "react";
import { useIsMuted, VideoTrack, type TrackReference } from "@livekit/components-react";
import {
  LoaderCircle,
  Maximize,
  Mic,
  MicOff,
  Minimize,
  MonitorUp,
  PictureInPicture2,
  Signal,
  User,
} from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CONNECTION_LABELS, dataNote, modeBadge, type ConnectionQuality } from "@/lib/room";
import type { VideoQuality } from "@/lib/types";
import { QualitySwitch } from "./QualitySwitch";
import type { CallStatus } from "./useLessonCall";
import { usePictureInPicture } from "./usePictureInPicture";

type Person = { name: string; shortName: string; initials: string };

type VideoStageProps = {
  remote: Person;
  self: Person & { label: string };
  status: CallStatus;
  /** Why the call stopped, for the error, ended and replaced states. */
  statusMessage?: string;
  partnerLeft: boolean;
  onRejoin: () => void;
  remoteVideo?: TrackReference;
  /** The other person's shared screen: it takes the main stage and their camera moves to a small tile. */
  remoteScreen?: TrackReference;
  selfVideo?: TrackReference;
  remoteMicMuted: boolean;
  /** The other person switched to voice only: say so instead of showing an unexplained silhouette. */
  remoteVoiceOnly?: boolean;
  remoteSpeaking: boolean;
  selfSpeaking: boolean;
  voiceOnly: boolean;
  muted: boolean;
  cameraOff: boolean;
  sharing: boolean;
  connection: ConnectionQuality;
  quality: VideoQuality;
  /** "480p", the size of the other person's video arriving now. */
  receiving?: string;
  onQualityChange: (quality: VideoQuality) => void;
  /** The video fills the browser window (the room puts it there); the ⛶ button and a double-click toggle it. */
  full?: boolean;
  onToggleFull?: () => void;
  /**
   * Side by side: the two cameras in tiles of the same size, one above the other (next to each other
   * on narrower screens, where the video is above the board), instead of theirs big with yours small
   * on top. A shared screen still takes the whole stage: it needs the room.
   */
  stacked?: boolean;
  className?: string;
};

const tag = "inline-flex items-center gap-1.5 rounded-md bg-room-bg/80 px-2.5 py-1 text-xs font-medium text-room-text";
/** The stage's own buttons (fullscreen, pop out), on the video's bottom right. */
const stageButton =
  "inline-flex size-8 items-center justify-center rounded-md bg-room-bg/80 text-room-text transition-colors hover:bg-room-control focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/**
 * A camera's video filling its tile, zoomed 2%: that trims a hair off each edge, so a line along the
 * edge of the picture (seen on some tablet sizes) never shows. Yours is mirrored, like a mirror.
 * Shared screens aren't zoomed: their edges matter.
 */
export const CAMERA_VIDEO = "size-full scale-[1.02] object-cover";
export const SELF_VIDEO = "size-full -scale-x-[1.02] scale-y-[1.02] object-cover";

/** A published video, or the fallback while there's no track or its camera is off. */
export function LiveVideo({
  trackRef,
  fallback,
  className,
}: {
  trackRef?: TrackReference;
  fallback: ReactNode;
  className: string;
}) {
  return trackRef ? <PublishedVideo trackRef={trackRef} fallback={fallback} className={className} /> : fallback;
}

function PublishedVideo({
  trackRef,
  fallback,
  className,
}: {
  trackRef: TrackReference;
  fallback: ReactNode;
  className: string;
}) {
  const cameraOff = useIsMuted(trackRef);
  return cameraOff ? fallback : <VideoTrack trackRef={trackRef} className={className} />;
}

function speakingLabel(speaking: boolean, muted: boolean): string {
  if (muted) return "Muted";
  return speaking ? "Speaking" : "Listening";
}

function VoiceOnlyStage({
  remote,
  self,
  muted,
  remoteMicMuted,
  remoteSpeaking,
  selfSpeaking,
  remoteSharing,
}: Pick<VideoStageProps, "remote" | "self" | "muted" | "remoteMicMuted" | "remoteSpeaking" | "selfSpeaking"> & {
  remoteSharing: boolean;
}) {
  const people = [
    {
      person: remote,
      speaking: remoteSpeaking && !remoteMicMuted,
      label: speakingLabel(remoteSpeaking, remoteMicMuted),
    },
    {
      person: self,
      speaking: selfSpeaking && !muted,
      label: speakingLabel(selfSpeaking, muted),
    },
  ];
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-4 pt-4 pb-12 text-center sm:gap-6 sm:p-6">
      <ul className="flex items-start gap-6 sm:gap-10">
        {people.map(({ person, speaking, label }) => (
          <li key={person.name} className="flex flex-col items-center gap-2">
            <span
              aria-hidden="true"
              className={cn(
                "flex size-16 items-center justify-center rounded-full bg-room-self text-xl font-bold text-room-text sm:size-[140px] sm:text-4xl",
                speaking && "ring-4 ring-room-good",
              )}
            >
              {person.initials}
            </span>
            <span className="text-sm font-semibold">{person.shortName}</span>
            <span className={cn("-mt-1.5 text-xs", speaking ? "text-room-good" : "text-room-muted")}>{label}</span>
          </li>
        ))}
      </ul>
      <div className="max-w-sm">
        <p className="text-base font-bold">Voice-only mode</p>
        <p className="mt-1 text-[13px] text-room-muted sm:text-sm">
          Video is paused to save data. The whiteboard and chat keep working. Turn your camera back on any time.
        </p>
        {remoteSharing ? (
          <p className="mt-2 text-[13px] font-semibold text-room-text sm:text-sm">
            {remote.shortName} is sharing their screen. Turn your camera back on to see it.
          </p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * What the call says while it isn't simply running: null while it is (or reconnecting, which has its
 * own small notice). `stopped` when it won't come back by itself; `action` is the button that helps.
 */
export function callNotice({
  status,
  statusMessage,
  partnerLeft,
  remote,
}: Pick<VideoStageProps, "status" | "statusMessage" | "partnerLeft" | "remote">): {
  text: string;
  stopped: boolean;
  action?: string;
} | null {
  if (status === "demo" || status === "live" || status === "reconnecting") return null;
  const stopped = status === "error" || status === "ended" || status === "replaced";
  const text =
    status === "connecting"
      ? "Joining the lesson…"
      : status === "waiting"
        ? partnerLeft
          ? `${remote.shortName} left the lesson. Waiting for them to rejoin…`
          : `Waiting for ${remote.shortName} to join…`
        : (statusMessage ?? "The call stopped.");
  const action = status === "replaced" ? "Use this tab instead" : status === "error" ? "Rejoin lesson" : undefined;
  return { text, stopped, action };
}

/** What the stage says while the call isn't simply running. */
function StatusNotice({
  status,
  statusMessage,
  partnerLeft,
  remote,
  onRejoin,
}: Pick<VideoStageProps, "status" | "statusMessage" | "partnerLeft" | "remote" | "onRejoin">) {
  if (status === "demo" || status === "live") return null;

  if (status === "reconnecting") {
    return (
      <div role="status" className="absolute inset-x-0 top-3 flex justify-center">
        <span className={cn(tag, "gap-2 px-3 py-1.5 text-sm")}>
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-room-fair" />
          Reconnecting…
        </span>
      </div>
    );
  }

  const notice = callNotice({ status, statusMessage, partnerLeft, remote });
  if (!notice) return null;
  const { text, stopped, action } = notice;

  return (
    <div
      role="status"
      className={cn(
        "absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center",
        stopped && "bg-room-video",
      )}
    >
      {stopped ? null : <LoaderCircle aria-hidden="true" className="size-6 animate-spin text-room-muted" />}
      <p className="max-w-xs text-sm font-semibold text-room-text sm:text-base">{text}</p>
      {action ? (
        <Button variant="accent-navy" onClick={onRejoin}>
          {action}
        </Button>
      ) : null}
    </div>
  );
}

export function VideoStage({
  remote,
  self,
  status,
  statusMessage,
  partnerLeft,
  onRejoin,
  remoteVideo,
  remoteScreen,
  selfVideo,
  remoteMicMuted,
  remoteVoiceOnly,
  remoteSpeaking,
  selfSpeaking,
  voiceOnly,
  muted,
  cameraOff,
  sharing,
  connection,
  quality,
  receiving,
  onQualityChange,
  full = false,
  onToggleFull,
  stacked: stackedWanted = false,
  className,
}: VideoStageProps) {
  const mainRef = useRef<HTMLDivElement>(null);
  const pip = usePictureInPicture(mainRef);
  // Waiting and joining show their own notice where the other person's video would be.
  const remotePresent = status === "demo" || status === "live" || status === "reconnecting";
  const stacked = stackedWanted && !voiceOnly && !remoteScreen;
  const remoteFallback = remotePresent ? (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-2 text-center">
      <User
        aria-hidden="true"
        strokeWidth={1.5}
        className={cn("text-room-self", stacked ? "size-16 sm:size-24 room-wide:size-32" : "size-36 sm:size-44")}
      />
      {remoteVoiceOnly ? (
        <p role="status" className="text-sm font-semibold text-room-text">
          {remote.shortName} switched to voice only
        </p>
      ) : null}
    </div>
  ) : null;

  const remoteTag =
    voiceOnly || !remotePresent ? null : (
      <span className={cn(tag, "absolute bottom-3 left-3")}>
        {remoteMicMuted ? (
          <MicOff aria-hidden="true" className="size-3.5 text-status-live-dot" />
        ) : (
          <Mic aria-hidden="true" className="size-3.5 text-room-good" />
        )}
        <span className="hidden sm:inline">{remote.name}</span>
        <span className="sm:hidden">{remote.shortName}</span>
        {remoteMicMuted ? <span className="sr-only">, muted</span> : null}
      </span>
    );

  const statusNotice = (
    <StatusNotice
      status={status}
      statusMessage={statusMessage}
      partnerLeft={partnerLeft}
      remote={remote}
      onRejoin={onRejoin}
    />
  );

  const sharingTag = sharing ? (
    <span className={tag}>
      <MonitorUp aria-hidden="true" className="size-3.5 text-room-good" />
      You’re sharing your screen
    </span>
  ) : null;

  const stageButtons = (
    <div
      className={cn(
        "absolute right-3 bottom-3 flex items-center gap-2",
        // Next to each other on a phone, their tile is narrow: up out of the way of their name.
        stacked && "max-sm:top-2 max-sm:right-2 max-sm:bottom-auto",
      )}
    >
      <span className={cn(tag, "hidden sm:inline-flex")}>
        <Signal
          aria-hidden="true"
          className={cn(
            "size-3.5",
            connection === "excellent" || connection === "good" ? "text-room-good" : "text-room-fair",
          )}
        />
        {CONNECTION_LABELS[connection]}
      </span>

      {/* TODO(spec): the phone design has no quality switch; the corner badge opens it. */}
      <Popover>
        <PopoverTrigger className={cn(tag, "min-h-8 sm:hidden")}>
          {modeBadge(quality, voiceOnly)}
          <span className="sr-only">, change video quality</span>
        </PopoverTrigger>
        <PopoverContent side="top" align="end" className="w-auto gap-2 bg-room-panel text-room-text ring-room-control">
          <QualitySwitch quality={quality} voiceOnly={voiceOnly} onChange={onQualityChange} />
          <p className="text-xs text-room-muted">{dataNote(quality, voiceOnly, receiving)}</p>
        </PopoverContent>
      </Popover>

      {/* A small window of their video that stays on top of your other tabs and windows. Not on
          phones, which put videos in their own picture-in-picture. */}
      {pip.supported && remotePresent && !voiceOnly && (remoteScreen || remoteVideo) ? (
        <button
          type="button"
          aria-pressed={pip.active}
          aria-label={pip.active ? "Put the video back" : "Pop out video"}
          title={pip.active ? "Put the video back" : "Pop out video (stays on top of other windows)"}
          onClick={pip.toggle}
          className={cn(stageButton, "max-sm:hidden", pip.active && "bg-brand-sky text-brand-sky-foreground hover:bg-brand-sky/90")}
        >
          <PictureInPicture2 aria-hidden="true" className="size-4" />
        </button>
      ) : null}
      {onToggleFull ? (
        <button
          type="button"
          aria-label={full ? "Exit video fullscreen" : "Fullscreen video"}
          title={full ? "Exit fullscreen (Esc)" : "Fullscreen video"}
          onClick={onToggleFull}
          className={stageButton}
        >
          {full ? <Minimize aria-hidden="true" className="size-4" /> : <Maximize aria-hidden="true" className="size-4" />}
        </button>
      ) : null}
    </div>
  );

  const sectionClass =
    "relative h-[clamp(150px,calc(100dvh-500px),300px)] shrink-0 overflow-hidden rounded-2xl sm:aspect-video sm:h-auto sm:max-h-[min(36dvh,calc(100dvh-560px))] sm:min-h-[240px] room-wide:aspect-auto room-wide:max-h-none room-wide:min-h-[560px]";

  if (stacked) {
    const remoteSpeakingNow = remotePresent && remoteSpeaking && !remoteMicMuted;
    const selfSpeakingNow = selfSpeaking && !muted;
    const ring = "pointer-events-none absolute inset-0 rounded-2xl ring-2 ring-room-good ring-inset";
    return (
      <section
        aria-label={`Video call with ${remote.name}`}
        className={cn(sectionClass, "flex flex-row gap-2 room-wide:flex-col sm:gap-3", className)}
      >
        <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-2xl bg-room-video">
          <div
            ref={mainRef}
            className="absolute inset-0"
            onDoubleClick={onToggleFull}
            title={onToggleFull ? "Double-click for fullscreen" : undefined}
          >
            <LiveVideo trackRef={remoteVideo} fallback={remoteFallback} className={CAMERA_VIDEO} />
          </div>
          {remoteSpeakingNow ? <span aria-hidden="true" className={ring} /> : null}
          {sharingTag ? <div className="absolute top-3 left-3 max-sm:hidden">{sharingTag}</div> : null}
          {remoteTag}
          {statusNotice}
          {stageButtons}
        </div>
        <div
          className="relative flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden rounded-2xl bg-room-self"
          aria-label={`${self.label}${cameraOff ? ", camera off" : ""}${muted ? ", muted" : ""}`}
          role="img"
        >
          {/* Camera off (or not started yet): a person, as on their tile. */}
          <LiveVideo
            trackRef={cameraOff ? undefined : selfVideo}
            className={SELF_VIDEO}
            fallback={
              <User aria-hidden="true" strokeWidth={1.5} className="size-16 text-room-muted sm:size-24 room-wide:size-32" />
            }
          />
          {selfSpeakingNow ? <span aria-hidden="true" className={ring} /> : null}
          <span className={cn(tag, "absolute bottom-3 left-3")}>
            {muted ? <MicOff aria-hidden="true" className="size-3.5 text-status-live-dot" /> : null}
            <span className="sm:hidden">You</span>
            <span className="hidden sm:inline">{self.label}</span>
          </span>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label={voiceOnly ? "Voice call" : `Video call with ${remote.name}`}
      className={cn(sectionClass, "bg-room-video", className)}
    >
      {voiceOnly ? (
        remotePresent ? (
          <VoiceOnlyStage
            remote={remote}
            self={self}
            muted={muted}
            remoteMicMuted={remoteMicMuted}
            remoteSpeaking={remoteSpeaking}
            selfSpeaking={selfSpeaking}
            remoteSharing={Boolean(remoteScreen)}
          />
        ) : null
      ) : (
        <>
          <div
            ref={mainRef}
            className="absolute inset-0"
            onDoubleClick={onToggleFull}
            title={onToggleFull ? (full ? "Double-click to leave fullscreen" : "Double-click for fullscreen") : undefined}
          >
            {remoteScreen ? (
              // A screen is never cropped: text at the edges matters.
              <VideoTrack trackRef={remoteScreen} className="size-full bg-black object-contain" />
            ) : (
              <LiveVideo trackRef={remoteVideo} fallback={remoteFallback} className={CAMERA_VIDEO} />
            )}
          </div>

          {/* Phone tiles are 96×128, smaller on short phones (iPhone SE) so they don't cover the tags below. */}
          <div className="absolute top-3 right-3 flex flex-col items-end gap-2">
            {remoteScreen ? (
              <div
                className="flex aspect-[3/4] h-[clamp(72px,calc(100dvh-580px),128px)] items-center justify-center overflow-hidden rounded-xl border-2 border-room-bg bg-room-self sm:aspect-auto sm:h-[140px] sm:w-[220px]"
                aria-label={remote.name}
                role="img"
              >
                <LiveVideo
                  trackRef={remoteVideo}
                  className={CAMERA_VIDEO}
                  fallback={
                    <User aria-hidden="true" strokeWidth={1.5} className="size-10 text-room-muted sm:size-12" />
                  }
                />
              </div>
            ) : null}
            <div
              className={cn(
                "relative flex aspect-[3/4] h-[clamp(72px,calc(100dvh-580px),128px)] items-center justify-center overflow-hidden rounded-xl border-2 border-room-bg bg-room-self sm:aspect-auto sm:h-[140px] sm:w-[220px]",
                // On a phone the stage is too short for two tiles; the other person's camera wins.
                remoteScreen && "hidden sm:flex",
              )}
              aria-label={`${self.label}${cameraOff ? ", camera off" : ""}${muted ? ", muted" : ""}`}
              role="img"
            >
              <LiveVideo
                trackRef={cameraOff ? undefined : selfVideo}
                className={SELF_VIDEO}
                fallback={<User aria-hidden="true" strokeWidth={1.5} className="size-10 text-room-muted sm:size-12" />}
              />
              <span className={cn(tag, "absolute bottom-2 left-2 px-2 py-0.5 text-[11px]")}>
                {muted ? <MicOff aria-hidden="true" className="size-3 text-status-live-dot" /> : null}
                <span className="sm:hidden">You</span>
                <span className="hidden sm:inline">{self.label}</span>
              </span>
            </div>
          </div>

          <div className="absolute top-3 left-3 flex flex-col items-start gap-2">
            {remoteScreen ? (
              <span className={tag}>
                <MonitorUp aria-hidden="true" className="size-3.5 text-room-good" />
                {remote.shortName} is sharing their screen
              </span>
            ) : null}
            {sharingTag}
          </div>
        </>
      )}

      {remoteTag}
      {statusNotice}
      {stageButtons}
    </section>
  );
}
