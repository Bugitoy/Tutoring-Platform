"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RoomEvent, type Room } from "livekit-client";
import { getLessonChatMessages, readLessonChat } from "@/lib/actions/room";
import { CHAT_TOPIC } from "@/lib/call";
import { mergeChat, unreadCount, type RoomRole } from "@/lib/room";
import type { LessonChatMessage } from "@/lib/types";

const PING = new TextEncoder().encode("new");

/**
 * The lesson chat, live. Sending still goes through the server, which saves the message and masks
 * contact details. The call's data channel only says "there's a new message"; the other side then
 * fetches the chat from the server. Messages are also fetched each time the call goes live, so
 * anything sent while you were away shows up when you rejoin.
 */
export function useLiveChat({
  room,
  live,
  lessonId,
  role,
  viewerId,
  chatOpen,
  initial,
}: {
  room: Room;
  /** The call is connected with the other person in it. */
  live: boolean;
  lessonId: string;
  role: RoomRole;
  viewerId: string;
  /** The chat tab is showing, so new messages are read straight away. */
  chatOpen: boolean;
  initial: LessonChatMessage[];
}) {
  const [messages, setMessages] = useState(initial);
  const [unread, setUnread] = useState(() => unreadCount(initial, viewerId));
  const shown = useRef(initial);
  const open = useRef(chatOpen);
  useEffect(() => {
    open.current = chatOpen;
  }, [chatOpen]);

  const take = useCallback(
    (incoming: LessonChatMessage[]) => {
      const { messages: merged, added } = mergeChat(shown.current, incoming);
      if (added.length === 0) return;
      shown.current = merged;
      setMessages(merged);
      const fromThem = added.filter((message) => message.senderId !== viewerId && !message.readAt).length;
      if (fromThem === 0) return;
      if (open.current) void readLessonChat(lessonId, role);
      else setUnread((count) => count + fromThem);
    },
    [lessonId, role, viewerId],
  );

  const refresh = useCallback(async () => {
    const result = await getLessonChatMessages(lessonId, role);
    if (result.ok) take(result.messages);
  }, [lessonId, role, take]);

  // A ping from the other person: fetch what's new.
  useEffect(() => {
    function onData(_payload: Uint8Array, participant?: { isLocal: boolean }, _kind?: unknown, topic?: string) {
      if (topic === CHAT_TOPIC && participant && !participant.isLocal) void refresh();
    }
    room.on(RoomEvent.DataReceived, onData);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
    };
  }, [room, refresh]);

  // Joining or rejoining: catch up on anything sent while you were away.
  useEffect(() => {
    if (live) void refresh();
  }, [live, refresh]);

  return {
    messages,
    unread,
    /** Your own message, saved by the server: show it and tell the other person. */
    sent(message: LessonChatMessage) {
      take([message]);
      if (!live) return;
      void room.localParticipant
        .publishData(PING, { reliable: true, topic: CHAT_TOPIC })
        .catch((error: unknown) => console.warn("[call] Couldn’t tell the other person about a new message", error));
    },
    /** The chat tab opened. */
    markRead() {
      if (unread === 0) return;
      setUnread(0);
      void readLessonChat(lessonId, role);
    },
  };
}
