"use client";

import { useEffect, useState } from "react";
import { Track, type Room } from "livekit-client";
import { ladderLabel } from "@/lib/call";
import type { VideoQuality } from "@/lib/types";

/** How often to read the size of the video you're receiving. */
const SIZE_EVERY_MS = 2000;
/** Development only: how often `[call-stats]` reports the data you use. */
const LOG_EVERY_MS = 30_000;
/** IPv4 and UDP headers on every packet. The browser's byte counts leave them out; data plans don't. */
const PACKET_HEADER_BYTES = 28;

type Size = { width: number; height: number };

function callTracks(room: Room) {
  const remote = [...room.remoteParticipants.values()][0];
  return {
    camera: room.localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack,
    mic: room.localParticipant.getTrackPublication(Track.Source.Microphone)?.audioTrack,
    remoteCamera: remote?.getTrackPublication(Track.Source.Camera)?.videoTrack,
    remoteMic: remote?.getTrackPublication(Track.Source.Microphone)?.audioTrack,
  };
}

/** The other person's video as it arrives: its size, and bytes so far (to tell whether it's still coming). */
async function readArriving(room: Room): Promise<(Size & { bytes: number }) | undefined> {
  const track = callTracks(room).remoteCamera;
  const stats = track && "getReceiverStats" in track ? await track.getReceiverStats() : undefined;
  return stats?.frameWidth && stats.frameHeight
    ? { width: stats.frameWidth, height: stats.frameHeight, bytes: stats.bytesReceived ?? 0 }
    : undefined;
}

/**
 * Everything the call has sent and received so far, as a data plan counts it: media, packet headers,
 * resends and control messages, plus the IP and UDP headers. Read from each connection's selected
 * route; LiveKit may use one connection for both directions or one for each.
 */
async function readWireTotals(room: Room): Promise<{ sent: number; received: number }> {
  const { camera, mic, remoteCamera, remoteMic } = callTracks(room);
  const seen = new Set<string>();
  let sent = 0;
  let received = 0;
  for (const track of [mic, camera, remoteMic, remoteCamera]) {
    const report = await track?.getRTCStatsReport();
    report?.forEach((stat) => {
      if (stat.type !== "transport" || !stat.selectedCandidatePairId || seen.has(stat.selectedCandidatePairId)) return;
      seen.add(stat.selectedCandidatePairId);
      const pair = report.get(stat.selectedCandidatePairId);
      if (!pair) return;
      sent += (pair.bytesSent ?? 0) + (pair.packetsSent ?? 0) * PACKET_HEADER_BYTES;
      received += (pair.bytesReceived ?? 0) + (pair.packetsReceived ?? 0) * PACKET_HEADER_BYTES;
    });
  }
  return { sent, received };
}

/** The sizes of your own video levels, with bytes so far, to tell which ones are being sent. */
async function readLayers(room: Room): Promise<(Size & { rid: string; bytes: number })[]> {
  const track = callTracks(room).camera;
  const stats = track && "getSenderStats" in track ? await track.getSenderStats() : undefined;
  return (Array.isArray(stats) ? stats : []).map((layer) => ({
    rid: String(layer.rid),
    width: layer.frameWidth ?? 0,
    height: layer.frameHeight ?? 0,
    bytes: layer.bytesSent ?? 0,
  }));
}

function mbPerHour(bytes: number, ms: number): number {
  return ms > 0 ? ((bytes / ms) * 3_600_000) / 1_000_000 : 0;
}

/**
 * What the call is really doing: the size of the other person's video as it arrives (for "480p now"),
 * and in development a `[call-stats]` line in the console every 30 seconds with the data used per
 * hour, to keep the data notes true.
 */
export function useCallStats({
  room,
  enabled,
  videoQuality,
  voiceOnly,
}: {
  room: Room;
  enabled: boolean;
  videoQuality: VideoQuality;
  voiceOnly: boolean;
}) {
  const [receiving, setReceiving] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let lastArriving = 0;

    // Only call it "now" while video is actually arriving (it stops in voice only or with the camera off).
    async function readSize() {
      const arriving = await readArriving(room);
      if (cancelled) return;
      const flowing = arriving !== undefined && arriving.bytes > lastArriving;
      lastArriving = arriving?.bytes ?? 0;
      setReceiving(flowing ? ladderLabel(arriving.width, arriving.height) : undefined);
    }
    const sizeTimer = window.setInterval(() => void readSize(), SIZE_EVERY_MS);
    void readSize();

    let logTimer: number | undefined;
    if (process.env.NODE_ENV === "development") {
      type Reading = { sent: number; received: number; arriving: number; layers: Map<string, number>; at: number };
      let last: Reading | undefined;
      const log = async () => {
        const [totals, layers, arriving] = await Promise.all([readWireTotals(room), readLayers(room), readArriving(room)]);
        if (cancelled) return;
        const now = performance.now();
        if (last) {
          const ms = now - last.at;
          // A reconnect starts the counters again; count from zero then.
          const up = mbPerHour(totals.sent >= last.sent ? totals.sent - last.sent : totals.sent, ms);
          const down = mbPerHour(totals.received >= last.received ? totals.received - last.received : totals.received, ms);
          const before = last.layers;
          const sending = layers
            .filter((layer) => layer.width && layer.bytes > (before.get(layer.rid) ?? 0))
            .map((layer) => `${layer.width}×${layer.height}`);
          const incoming = arriving && arriving.bytes > last.arriving ? `${arriving.width}×${arriving.height}` : "no video";
          console.info(
            `[call-stats] ${voiceOnly ? "voice only" : videoQuality} · up ${up.toFixed(0)} MB/h · down ${down.toFixed(0)} MB/h · ` +
              `both ways ≈ ${(up + down).toFixed(0)} MB/h · sending ${sending.join(", ") || "no video"} · receiving ${incoming}`,
          );
        }
        last = {
          sent: totals.sent,
          received: totals.received,
          arriving: arriving?.bytes ?? 0,
          layers: new Map(layers.map((layer) => [layer.rid, layer.bytes])),
          at: now,
        };
      };
      logTimer = window.setInterval(() => void log(), LOG_EVERY_MS);
      void log();
    }

    return () => {
      cancelled = true;
      window.clearInterval(sizeTimer);
      if (logTimer !== undefined) window.clearInterval(logTimer);
    };
  }, [room, enabled, videoQuality, voiceOnly]);

  // Not in a call: nothing is arriving, whatever the last reading said.
  return { receiving: enabled ? receiving : undefined };
}
