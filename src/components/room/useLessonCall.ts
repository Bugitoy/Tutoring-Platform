"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  useAudioPlayback,
  useConnectionQualityIndicator,
  useConnectionState,
  useIsMuted,
  useIsSpeaking,
  useRemoteParticipants,
  useSequentialRoomConnectDisconnect,
  useTracks,
  type TrackReference,
} from "@livekit/components-react";
import {
  AudioPresets,
  ConnectionState,
  createLocalVideoTrack,
  DisconnectReason,
  MediaDeviceFailure,
  RemoteTrackPublication,
  Room,
  RoomEvent,
  Track,
  VideoPreset,
  type LocalParticipant,
} from "livekit-client";
import { toast } from "sonner";
import { joinLessonCall } from "@/lib/actions/room";
import { SCREEN_SHARE } from "@/config/room";
import { CALL_MODE_TOPIC, decodeCallMode, encodeCallMode, modeCeiling, sendLevels } from "@/lib/call";
import { callConnection, connectionQuality, type ConnectionQuality, type RoomRole } from "@/lib/room";
import type { VideoQuality } from "@/lib/types";
import { useCallStats } from "./useCallStats";

/** `demo` keeps the designed placeholders and never connects (no LiveKit keys, or `?call=demo`). */
export type CallMode = "live" | "demo";

export type CallStatus =
  | "demo"
  | "connecting"
  /** Connected, but the other person isn't in the room. */
  | "waiting"
  | "live"
  | "reconnecting"
  /** The lesson ended (after its end time) while you were still connected. */
  | "ended"
  /** The same person joined from another tab or device. */
  | "replaced"
  | "error";

export const CAMERA_BLOCKED = "Camera blocked — enable in browser settings";

type Failure = { kind: "error" | "ended" | "replaced"; message: string };
type Permission = PermissionState | "unsupported";

const CAMERA_SOURCES = [Track.Source.Camera];
const SCREEN_SOURCES = [Track.Source.ScreenShare];

/** Most phone browsers can't share their screen. */
function canShareScreen(): boolean {
  return typeof navigator.mediaDevices?.getDisplayMedia === "function";
}

/** The browser's picker closed without a choice: not an error worth a message. */
function pickerCancelled(error: unknown): boolean {
  return error instanceof DOMException && error.name === "NotAllowedError" && !/system/i.test(error.message);
}

/** How long a poor connection lasts before we suggest voice only. */
const WEAK_PROMPT_AFTER_MS = 15_000;

/** Phones (and tablets) cap HD at 720p. */
function isPhoneDevice(): boolean {
  const hints = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (hints?.mobile !== undefined) return hints.mobile;
  return window.matchMedia("(pointer: coarse)").matches;
}

/** The device type doesn't change while the page is open. */
function subscribeNothing(): () => void {
  return () => {};
}

/**
 * Publishes the camera at the mode's ceiling plus the next two ladder levels. Layers are picked from
 * what the camera really delivers, so a 720p webcam in HD sends 720p, 480p and 360p.
 */
async function publishCamera(local: LocalParticipant, quality: VideoQuality, phone: boolean) {
  const ceiling = modeCeiling(quality, phone);
  const track = await createLocalVideoTrack({
    resolution: { width: ceiling.width, height: ceiling.height, frameRate: ceiling.maxFramerate },
  });
  const { width, height } = track.mediaStreamTrack.getSettings();
  const [top, ...lower] = sendLevels(quality, phone, width && height ? Math.min(width, height) : undefined);
  try {
    await local.publishTrack(track, {
      source: Track.Source.Camera,
      simulcast: true,
      videoEncoding: { maxBitrate: top.maxBitrate, maxFramerate: top.maxFramerate },
      videoSimulcastLayers: lower.map((level) => new VideoPreset(level.width, level.height, level.maxBitrate, level.maxFramerate)),
    });
  } catch (error) {
    track.stop();
    throw error;
  }
}

async function permission(name: "camera" | "microphone"): Promise<Permission> {
  try {
    const status = await navigator.permissions.query({ name: name as PermissionName });
    return status.state;
  } catch {
    return "unsupported";
  }
}

type UseLessonCallOptions = {
  mode: CallMode;
  lessonId: string;
  role: RoomRole;
  /** The chosen mode: a ceiling for what you send and what you receive. */
  videoQuality: VideoQuality;
};

/**
 * The live call behind the lesson room. In demo mode the same controls only change local state,
 * so the room looks and behaves as designed without a LiveKit project.
 */
export function useLessonCall({ mode, lessonId, role, videoQuality }: UseLessonCallOptions) {
  const live = mode === "live";
  // Speech, not LiveKit's default music setting: 24 instead of 48 kbps, about half the audio data in
  // every mode, and voices stay clear. RED (a spare copy of each sound packet) stays on for patchy networks.
  const [room] = useState(
    () => new Room({ adaptiveStream: true, dynacast: true, publishDefaults: { audioPreset: AudioPresets.speech } }),
  );
  const { connect, disconnect } = useSequentialRoomConnectDisconnect(room);
  const connectionState = useConnectionState(room);
  const connected = connectionState === ConnectionState.Connected;

  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [voiceOnly, setVoiceOnly] = useState(false);
  const [cameraBlocked, setCameraBlocked] = useState(false);
  const [micBlocked, setMicBlocked] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [partnerLeft, setPartnerLeft] = useState(false);
  const [joinAttempt, setJoinAttempt] = useState(0);
  const [browserConnection, setBrowserConnection] = useState<ConnectionQuality>("good");
  // Server render: not a phone; the camera only publishes after joining, by when this is the real answer.
  const phone = useSyncExternalStore(subscribeNothing, isPhoneDevice, () => false);
  const leavingRef = useRef(false);

  // Development only: `window.__lessonRoom` lets you inspect the call from the browser console.
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    const debug = window as Window & { __lessonRoom?: Room };
    debug.__lessonRoom = room;
    return () => {
      if (debug.__lessonRoom === room) delete debug.__lessonRoom;
    };
  }, [room]);

  // Don't ask for a device the browser has already blocked; start in the matching mode instead.
  useEffect(() => {
    let cancelled = false;
    async function check() {
      const [camera, microphone] = await Promise.all([permission("camera"), permission("microphone")]);
      if (cancelled) return;
      const network = (navigator as Navigator & { connection?: { effectiveType?: string } }).connection;
      setBrowserConnection(connectionQuality(network?.effectiveType));
      if (camera === "denied") {
        setCameraBlocked(true);
        setCameraOff(true);
        setVoiceOnly(true);
      }
      if (microphone === "denied") setMicBlocked(true);
    }
    void check();
    return () => {
      cancelled = true;
    };
  }, []);

  // Join: ask the server for a token (it checks this is your lesson), then connect.
  useEffect(() => {
    if (!live) return;
    let cancelled = false;
    async function join() {
      const result = await joinLessonCall(lessonId, role);
      if (cancelled) return;
      if (!result.ok) {
        setFailure({ kind: "error", message: result.error });
        return;
      }
      try {
        await connect(result.url, result.token);
      } catch {
        if (!cancelled) {
          setFailure({ kind: "error", message: "We couldn’t connect to the lesson. Check your internet, then try again." });
        }
      }
    }
    void join();
    return () => {
      cancelled = true;
      void disconnect();
    };
  }, [live, lessonId, role, joinAttempt, connect, disconnect]);

  // Why the call ended, when it wasn't you leaving.
  useEffect(() => {
    if (!live) return;
    function onDisconnected(reason?: DisconnectReason) {
      if (leavingRef.current || reason === DisconnectReason.CLIENT_INITIATED) return;
      if (reason === DisconnectReason.ROOM_DELETED) {
        setFailure({ kind: "ended", message: "The lesson has ended." });
      } else if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
        setFailure({ kind: "replaced", message: "You joined this lesson somewhere else, so it closed here." });
      } else {
        setFailure({ kind: "error", message: "The call dropped. Check your internet, then rejoin." });
      }
    }
    const onPartnerLeft = () => setPartnerLeft(true);
    const onPartnerJoined = () => setPartnerLeft(false);
    room.on(RoomEvent.Disconnected, onDisconnected);
    room.on(RoomEvent.ParticipantDisconnected, onPartnerLeft);
    room.on(RoomEvent.ParticipantConnected, onPartnerJoined);
    return () => {
      room.off(RoomEvent.Disconnected, onDisconnected);
      room.off(RoomEvent.ParticipantDisconnected, onPartnerLeft);
      room.off(RoomEvent.ParticipantConnected, onPartnerJoined);
    };
  }, [live, room]);

  // Publish the mic and camera to match the controls. Changes run one at a time and always apply the
  // latest wish, so quick taps can't leave the camera in the wrong state.
  const wantMic = !muted && !micBlocked;
  const wantCamera = !voiceOnly && !cameraOff && !cameraBlocked;
  const desired = useRef({ mic: wantMic, camera: wantCamera, quality: videoQuality, phone });
  /** The mode the camera was published with; a different mode means publishing it again. */
  const publishedQuality = useRef<VideoQuality | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    desired.current = { mic: wantMic, camera: wantCamera, quality: videoQuality, phone };
    if (!live || !connected) return;

    function cameraFailed(error: unknown) {
      const failure = MediaDeviceFailure.getFailure(error);
      if (failure === MediaDeviceFailure.PermissionDenied) {
        setCameraBlocked(true);
        setVoiceOnly(true);
      } else {
        toast.error(
          failure === MediaDeviceFailure.NotFound
            ? "We couldn’t find a camera. You can still see and hear each other’s video."
            : failure === MediaDeviceFailure.DeviceInUse
              ? "Another app is using your camera. Close it, then turn your camera on again."
              : "Your camera didn’t start. Try turning it on again.",
        );
      }
      setCameraOff(true);
    }

    async function syncCamera(local: LocalParticipant) {
      const want = desired.current;
      const published = local.getTrackPublication(Track.Source.Camera);
      // The encoder's layers are fixed when the camera is published (LiveKit has no way to change them
      // on a live track), so a new mode publishes the camera again.
      if (published?.track && publishedQuality.current !== want.quality) {
        await local.unpublishTrack(published.track);
        publishedQuality.current = null;
      }
      const camera = local.getTrackPublication(Track.Source.Camera);
      if (want.camera && !camera) {
        await publishCamera(local, want.quality, want.phone);
        publishedQuality.current = want.quality;
      } else if (camera && camera.isMuted === want.camera) {
        await local.setCameraEnabled(want.camera);
      }
    }

    async function sync() {
      const local = room.localParticipant;
      const firstTime =
        !local.getTrackPublication(Track.Source.Microphone) && !local.getTrackPublication(Track.Source.Camera);
      // Ask for both in one browser prompt the first time. When the mic is already allowed, start it on its
      // own so you can talk while the camera prompt is still open.
      const micAllowed = (await permission("microphone")) === "granted";
      if (firstTime && !micAllowed && desired.current.mic && desired.current.camera) {
        // If the joint request fails, each is asked for on its own below, to learn which one is blocked.
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
          stream.getTracks().forEach((track) => track.stop());
        } catch {}
      }
      if (local.isMicrophoneEnabled !== desired.current.mic) {
        try {
          await local.setMicrophoneEnabled(desired.current.mic);
        } catch {
          setMicBlocked(true);
        }
      }
      try {
        await syncCamera(local);
      } catch (error) {
        cameraFailed(error);
      }
    }
    queue.current = queue.current.then(sync, sync);
  }, [live, connected, wantMic, wantCamera, videoQuality, phone, room]);

  // The other person, and what they're sending.
  const remote = useRemoteParticipants({ room })[0];
  const cameras = useTracks(CAMERA_SOURCES, { room, onlySubscribed: true });
  const remoteCamera: TrackReference | undefined = cameras.find((track) => !track.participant.isLocal);
  const selfCamera: TrackReference | undefined = cameras.find((track) => track.participant.isLocal);
  const screens = useTracks(SCREEN_SOURCES, { room, onlySubscribed: true });
  const remoteScreen: TrackReference | undefined = screens.find((track) => !track.participant.isLocal);
  // Your own share, from the publication itself: it also ends when you stop from Chrome's own bar.
  const sharing = screens.some((track) => track.participant.isLocal);
  const shareSupported = useSyncExternalStore(subscribeNothing, canShareScreen, () => false);
  const [shareBusy, setShareBusy] = useState(false);
  const speaker = remote ?? room.localParticipant;
  const remoteMic = useMemo(() => ({ participant: speaker, source: Track.Source.Microphone }), [speaker]);
  const remoteMicMuted = useIsMuted(remoteMic);
  const remoteSpeaking = useIsSpeaking(speaker);
  const selfSpeaking = useIsSpeaking(room.localParticipant);
  const { quality: linkQuality } = useConnectionQualityIndicator({ participant: room.localParticipant });
  const { canPlayAudio, startAudio } = useAudioPlayback(room);

  // Voice only pauses the other person's video too, so it stops using data in both directions.
  const remoteCameraPublication = remoteCamera?.publication;
  // A shared screen pauses too: voice only is the fallback for connections that can't carry video.
  const remoteScreenPublication = remoteScreen?.publication;
  useEffect(() => {
    if (remoteCameraPublication instanceof RemoteTrackPublication) remoteCameraPublication.setEnabled(!voiceOnly);
    if (remoteScreenPublication instanceof RemoteTrackPublication) remoteScreenPublication.setEnabled(!voiceOnly);
  }, [remoteCameraPublication, remoteScreenPublication, voiceOnly]);

  // Your mode is also the most you receive. With adaptive stream on, LiveKit sends the smaller of this
  // and what the video tile needs, so a small tile never downloads more than it shows.
  useEffect(() => {
    if (!(remoteCameraPublication instanceof RemoteTrackPublication)) return;
    const ceiling = modeCeiling(videoQuality, phone);
    remoteCameraPublication.setVideoDimensions({ width: ceiling.width, height: ceiling.height });
  }, [remoteCameraPublication, videoQuality, phone]);

  // Tell the other person when you're on voice only, so their screen can say so. Sent again whenever
  // they join or rejoin, so it reaches someone who arrives late.
  const remoteIdentity = remote?.identity;
  useEffect(() => {
    if (!live || !connected || !remoteIdentity) return;
    void room.localParticipant
      .publishData(encodeCallMode(voiceOnly), { reliable: true, topic: CALL_MODE_TOPIC, destinationIdentities: [remoteIdentity] })
      .catch((error: unknown) => console.warn("[call] Couldn’t tell the other person about voice only", error));
  }, [live, connected, remoteIdentity, voiceOnly, room]);

  const [partnerMode, setPartnerMode] = useState<{ identity: string; voiceOnly: boolean } | null>(null);
  useEffect(() => {
    function onData(payload: Uint8Array, participant?: { identity: string }, _kind?: unknown, topic?: string) {
      if (topic !== CALL_MODE_TOPIC || !participant) return;
      const partnerVoiceOnly = decodeCallMode(payload);
      if (partnerVoiceOnly !== undefined) setPartnerMode({ identity: participant.identity, voiceOnly: partnerVoiceOnly });
    }
    room.on(RoomEvent.DataReceived, onData);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
    };
  }, [room]);
  // Only for the person in the call now: someone who left and came back says again.
  const remoteVoiceOnly = live && Boolean(remote) && partnerMode?.identity === remoteIdentity && partnerMode.voiceOnly;

  const reconnecting =
    connectionState === ConnectionState.Reconnecting || connectionState === ConnectionState.SignalReconnecting;
  let status: CallStatus;
  if (!live) status = "demo";
  else if (failure) status = failure.kind;
  else if (reconnecting) status = "reconnecting";
  else if (!connected) status = "connecting";
  else status = remote ? "live" : "waiting";

  const connection = live ? callConnection(linkQuality, reconnecting) : browserConnection;
  const { receiving } = useCallStats({ room, enabled: live && connected, videoQuality, voiceOnly });

  // A weak connection that lasts suggests voice only, once per weak spell. We never switch on our own.
  const videoOn = status === "live" && !voiceOnly;
  const weakSpellPrompted = useRef(false);
  useEffect(() => {
    if (connection === "good" || connection === "excellent") weakSpellPrompted.current = false;
    if (connection !== "weak" || !videoOn || weakSpellPrompted.current) return;
    const timer = window.setTimeout(() => {
      weakSpellPrompted.current = true;
      toast("Your connection is weak.\nSwitch to voice only?", {
        classNames: { title: "whitespace-pre-line" },
        duration: 20_000,
        action: { label: "Switch to voice only", onClick: () => setVoiceOnly(true) },
      });
    }, WEAK_PROMPT_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [connection, videoOn]);

  return {
    room,
    status,
    statusMessage: failure?.message,
    /** The partner was here and left (closed the tab, or lost signal). */
    partnerLeft: live && !remote && partnerLeft,
    muted,
    cameraOff,
    voiceOnly,
    cameraBlocked,
    micBlocked,
    connection,
    /** The size of the other person's video arriving now, for "Auto quality · 480p now". */
    receiving,
    remoteCamera: live ? remoteCamera : undefined,
    /** The other person's shared screen. */
    remoteScreen: live ? remoteScreen : undefined,
    sharing,
    /** Whether this browser can share its screen (most phone browsers can't). */
    shareSupported,
    selfCamera: live ? selfCamera : undefined,
    remoteMicMuted: live && Boolean(remote) && remoteMicMuted,
    /** The other person switched to voice only. */
    remoteVoiceOnly,
    /** The demo has the tutor talking, as in the design. */
    remoteSpeaking: live ? Boolean(remote) && remoteSpeaking : true,
    selfSpeaking: live && selfSpeaking,
    needsAudioStart: live && connected && !canPlayAudio,
    startAudio,
    setMuted,
    setVoiceOnly,
    toggleCamera() {
      if (cameraBlocked) {
        toast.error(CAMERA_BLOCKED);
        return;
      }
      setCameraOff((current) => !current);
    },
    async retryMicrophone() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((track) => track.stop());
        setMicBlocked(false);
      } catch {
        toast.error("The microphone is still blocked. Allow it in your browser settings, then try again.");
      }
    },
    /** Join again after an error, or take the lesson back from another tab. */
    rejoin() {
      leavingRef.current = false;
      setFailure(null);
      setPartnerLeft(false);
      setJoinAttempt((current) => current + 1);
    },
    /** Hang up before leaving the page, without treating it as a dropped call. */
    /** Start or stop sharing your screen. Closing the picker without a choice is fine. */
    async toggleShare() {
      if (!live || !connected || shareBusy) return;
      setShareBusy(true);
      try {
        await room.localParticipant.setScreenShareEnabled(
          !sharing,
          {
            audio: false,
            contentHint: "detail",
            resolution: { width: SCREEN_SHARE.width, height: SCREEN_SHARE.height, frameRate: SCREEN_SHARE.maxFramerate },
            selfBrowserSurface: "exclude",
          },
          {
            simulcast: false,
            degradationPreference: "maintain-resolution",
            screenShareEncoding: { maxBitrate: SCREEN_SHARE.maxBitrate, maxFramerate: SCREEN_SHARE.maxFramerate },
          },
        );
      } catch (error) {
        if (!pickerCancelled(error)) {
          console.warn("[call] Couldn’t share the screen", error);
          toast.error(
            error instanceof DOMException && error.name === "NotAllowedError"
              ? "Your computer blocked screen sharing. Allow it for your browser in system settings."
              : "Couldn’t share your screen. Try again.",
          );
        }
      } finally {
        setShareBusy(false);
      }
    },
    async hangUp() {
      leavingRef.current = true;
      await disconnect();
    },
  };
}

export type LessonCall = ReturnType<typeof useLessonCall>;
