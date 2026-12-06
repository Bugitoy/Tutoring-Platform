"use client";

import { useCallback, useEffect, useRef } from "react";
import { CaptureUpdateAction, reconcileElements, restoreElements } from "@excalidraw/excalidraw";
import type { RemoteExcalidrawElement } from "@excalidraw/excalidraw/data/reconcile";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { BinaryFileData, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { ConnectionState, RoomEvent, type Room } from "livekit-client";
import {
  BOARD_POINTER_TOPIC,
  BOARD_SEND_EVERY_MS,
  BOARD_TOPIC,
  LASER_SEND_EVERY_MS,
  POINTER_SEND_EVERY_MS,
  decodeBoardMessage,
  decodePointer,
  encodeBoardMessage,
  encodePointer,
  forStudent,
  fromStudent,
  markSent,
  unsentElements,
  vanishedElements,
  withSafeOrderKeys,
  type BoardControls,
  type BoardFile,
  type BoardMessage,
  type BoardPlace,
  type BoardPointer,
} from "@/lib/board";
import { MAX_DOCUMENT_BYTES, documentsInUse, isDocumentFileId, isDocumentId } from "@/lib/boardDocuments";
import type { BoardStore, SectionRecord } from "@/lib/sections";

/** PDFs brought onto the board go as LiveKit files on their own topic; each side draws the pages. */
export const BOARD_DOCUMENT_TOPIC = "board-document";

type Options = {
  /** The lesson call; undefined in demo mode, where nothing is sent. */
  room?: Room;
  /** This is the tutor's board: it decides what the student gets (see `forStudent`, `fromStudent`). */
  tutor: boolean;
  /** The tutor's board controls now. */
  controls: () => BoardControls;
  /** Whether a section is one of the tutor's private ones. */
  isPrivate: (section: string) => boolean;
  /** The student's board: the tutor changed the controls. */
  onControls: (controls: BoardControls) => void;
  api: ExcalidrawImperativeAPI | null;
  /** Every section and what's in it; the section you're on is live in Excalidraw. */
  store: BoardStore<ExcalidrawElement>;
  /** The section on Excalidraw's canvas now. */
  currentSection: () => string;
  /** Sections from the other person changed the store (added, renamed, deleted, pages changed). */
  onSectionsChanged: (changed: SectionRecord[]) => void;
  /** The other person moved their pointer (null: it left the board or they left the lesson). */
  onPartnerPointer: (pointer: BoardPointer | null) => void;
  /** Called just before a change from the other person is applied, so it isn't counted as yours. */
  onRemoteChange: () => void;
  /**
   * Where the other person is: their section and page (null: they left the lesson, or, with
   * `preparing`, the tutor is in a private section).
   */
  onPartnerPlace: (place: BoardPlace | null, preparing?: boolean) => void;
  /** The PDFs you have, by document id (yours and theirs), for pages on the board. */
  documents: () => ReadonlyMap<string, Uint8Array>;
  /** A PDF arrived from the other person. */
  onDocument: (id: string, bytes: Uint8Array) => void;
};

/**
 * The images that elements in any section use, of the files Excalidraw holds. Not pictures of a PDF's
 * pages: the PDF goes instead, and each side draws them.
 */
function filesInUse(api: ExcalidrawImperativeAPI, elements: Iterable<ExcalidrawElement>): BoardFile[] {
  const files = api.getFiles();
  const used = new Set<string>();
  for (const element of elements) {
    if (element.type === "image" && element.fileId && !element.isDeleted && !isDocumentFileId(element.fileId)) {
      used.add(element.fileId);
    }
  }
  return [...used].flatMap((id) => {
    const file = files[id];
    return file ? [{ id: file.id, mimeType: file.mimeType, dataURL: file.dataURL, created: file.created }] : [];
  });
}

/**
 * Keeps the whiteboard the same on both sides of the call.
 * - Your changes are sent as they happen (at most every 60 ms); theirs are merged in with Excalidraw's
 *   `reconcileElements`, which keeps the newer version of each element. Their changes stay out of your
 *   undo history.
 * - Images, the canvas background, and opening a saved board (which replaces this one) reach them too.
 * - A PDF on the board goes once, as a file (LiveKit's `sendFile`), when its pages are first in a
 *   section you share, and again to someone joining; each side draws its pages (Stage 5d.1).
 * - Joining or rejoining: you ask the other person for the whole board, so you see everything drawn
 *   while you were away.
 * - Your pointer is sent about 10 times a second (30 while the laser draws), so they see where
 *   you're pointing and your laser trail.
 * - Sections: each change says which section it's in. Changes to a section you're not on go into the
 *   store, for when you go there. Added, renamed and deleted sections, and pages added to or deleted
 *   from one, are sent as section records.
 * - Where you are (section and page) is sent when it changes, and with joining, so the student can
 *   follow the tutor.
 * - The tutor's board controls: the tutor's board sends them when they change, to a student who
 *   joins, and with the whole board. Everything it sends passes `forStudent`: a private section and
 *   what's in it stay on the tutor's board, and nothing on the board goes while it's hidden (showing
 *   it again sends the whole board). Everything it gets passes `fromStudent`: the student's changes
 *   are ignored while it's locked or hidden.
 */
export function useBoardSync({
  room,
  tutor,
  controls,
  isPrivate,
  onControls,
  api,
  store,
  currentSection,
  onSectionsChanged,
  onPartnerPointer,
  onRemoteChange,
  onPartnerPlace,
  documents,
  onDocument,
}: Options) {
  /** The last version of each element sent or received: anything newer is yours to send. */
  const sent = useRef(new Map<string, number>());
  /**
   * The section on the canvas as last seen, to notice elements that vanish (a saved board was opened
   * instead). Their deletions go into the store, so a newcomer's whole board removes them too.
   */
  const lastSeen = useRef(new Map<string, ExcalidrawElement>());
  const sentFiles = useRef(new Set<string>());
  /** PDFs sent to the other person (by document id). */
  const sentDocuments = useRef(new Set<string>());
  const background = useRef<string | undefined>(undefined);
  const sendTimer = useRef<number | undefined>(undefined);
  const lastPointerAt = useRef(0);
  const pointerTimer = useRef<number | undefined>(undefined);
  /** Where you are, sent with joining and with the whole board. */
  const myPlace = useRef<BoardPlace | null>(null);
  /** The tutor asked for the whole board (just joined): the student's answer is taken once. */
  const expectingBoard = useRef(false);
  const callbacks = useRef({
    onPartnerPointer,
    onRemoteChange,
    onPartnerPlace,
    onSectionsChanged,
    currentSection,
    controls,
    isPrivate,
    onControls,
    documents,
    onDocument,
  });
  useEffect(() => {
    callbacks.current = {
      onPartnerPointer,
      onRemoteChange,
      onPartnerPlace,
      onSectionsChanged,
      currentSection,
      controls,
      isPrivate,
      onControls,
      documents,
      onDocument,
    };
  }, [onPartnerPointer, onRemoteChange, onPartnerPlace, onSectionsChanged, currentSection, controls, isPrivate, onControls, documents, onDocument]);

  /** What the tutor's board shares now (the student's board shares everything it has). */
  const sharing = useCallback(
    () => ({
      hidden: tutor && callbacks.current.controls().hidden,
      isPrivate: (section: string) => tutor && callbacks.current.isPrivate(section),
    }),
    [tutor],
  );

  const remember = useCallback((elements: readonly ExcalidrawElement[]) => {
    lastSeen.current = new Map(elements.map((element) => [element.id, element]));
  }, []);

  // The board as it opens (the lesson's seed) is the same on both sides, so it never needs sending.
  useEffect(() => {
    if (!api) return;
    const onCanvas = api.getSceneElementsIncludingDeleted();
    markSent(sent.current, [...store.allElements(), ...onCanvas]);
    remember(onCanvas);
    background.current = api.getAppState().viewBackgroundColor;
  }, [api, store, remember]);

  // Development only: `window.__lessonBoard` lets you inspect the board from the browser console.
  useEffect(() => {
    if (process.env.NODE_ENV !== "development" || !api) return;
    const debug = window as Window & { __lessonBoard?: ExcalidrawImperativeAPI };
    debug.__lessonBoard = api;
    return () => {
      if (debug.__lessonBoard === api) delete debug.__lessonBoard;
    };
  }, [api]);

  const partnerHere = useCallback(
    () => room !== undefined && room.state === ConnectionState.Connected && room.remoteParticipants.size > 0,
    [room],
  );

  /** Sends a message to the other person; false if it wasn't sent (no one there, or not to be shared now). */
  const send = useCallback(
    (message: BoardMessage, to?: string) => {
      if (!room || !partnerHere()) return false;
      const out = tutor ? forStudent(message, sharing()) : message;
      if (!out) return false;
      void room.localParticipant
        .sendText(encodeBoardMessage(out), { topic: BOARD_TOPIC, destinationIdentities: to ? [to] : undefined })
        .catch((error: unknown) => console.warn("[board] Couldn’t send the whiteboard", error));
      return true;
    },
    [room, partnerHere, tutor, sharing],
  );

  /**
   * Sends the PDFs whose pages are in these elements (from sections the other person may see), unless
   * they have them already (`again`: someone just joined). Not while the tutor's board is hidden.
   */
  const sendDocuments = useCallback(
    (elements: Iterable<object>, { to, again = false }: { to?: string; again?: boolean } = {}) => {
      if (!room || !partnerHere() || sharing().hidden) return;
      for (const id of documentsInUse(elements as Iterable<ExcalidrawElement>)) {
        if (!again && sentDocuments.current.has(id)) continue;
        const bytes = callbacks.current.documents().get(id);
        if (!bytes) continue;
        sentDocuments.current.add(id);
        const file = new File([bytes as Uint8Array<ArrayBuffer>], `${id}.pdf`, { type: "application/pdf" });
        void room.localParticipant
          .sendFile(file, { topic: BOARD_DOCUMENT_TOPIC, mimeType: "application/pdf", destinationIdentities: to ? [to] : undefined })
          .catch((error: unknown) => {
            sentDocuments.current.delete(id);
            console.warn("[board] Couldn’t send the document", error);
          });
      }
    },
    [room, partnerHere, sharing],
  );

  /** Copies the canvas into the store and sends what changed on it. */
  const sendChanges = useCallback(() => {
    window.clearTimeout(sendTimer.current);
    sendTimer.current = undefined;
    if (!api) return;
    const section = callbacks.current.currentSection();
    const elements = api.getSceneElementsIncludingDeleted();
    store.mergeElements(section, [...elements, ...vanishedElements(lastSeen.current, elements)]);
    remember(elements);

    // Images first, so the picture is there when its element arrives. Not a private section's.
    const shared = !sharing().isPrivate(section);
    const files = shared ? filesInUse(api, elements).filter((file) => !sentFiles.current.has(file.id)) : [];
    if (files.length > 0 && send({ type: "files", files })) {
      for (const file of files) sentFiles.current.add(file.id);
    }
    if (shared) sendDocuments(elements);
    const changes = unsentElements(store.elements(section), sent.current);
    if (changes.length > 0 && send({ type: "changes", section, elements: changes })) markSent(sent.current, changes);
    const color = api.getAppState().viewBackgroundColor;
    if (color !== background.current && send({ type: "background", color })) background.current = color;
  }, [api, store, send, remember, sharing, sendDocuments]);

  /**
   * The whole board, for a newcomer (or the student, once the tutor shows the board again): with the
   * images the shared sections use, and the tutor's controls. `send` leaves out what's private.
   */
  const fullBoard = useCallback((): BoardMessage | null => {
    if (!api) return null;
    const share = sharing();
    const shared = store.allBoards().filter((board) => !share.isPrivate(board.section));
    return {
      type: "full",
      sections: store.allSections(),
      boards: store.allBoards(),
      files: filesInUse(api, shared.flatMap((board) => board.elements)),
      background: api.getAppState().viewBackgroundColor,
      where: myPlace.current,
      ...(tutor ? { controls: callbacks.current.controls() } : {}),
    };
  }, [api, store, sharing, tutor]);

  /** Call on every board change: sends what changed, a few times a second at most. */
  const boardChanged = useCallback(() => {
    if (sendTimer.current === undefined) sendTimer.current = window.setTimeout(sendChanges, BOARD_SEND_EVERY_MS);
  }, [sendChanges]);

  /**
   * Call just before another section's elements replace the canvas: what's on the canvas goes into the
   * store and is sent, so nothing waits on a timer meant for the old section.
   */
  const flush = sendChanges;

  /** Call once another section's elements are on the canvas, so they aren't taken for new or vanished. */
  const sectionLoaded = useCallback(() => {
    if (api) remember(api.getSceneElementsIncludingDeleted());
  }, [api, remember]);

  /** Call with sections you've changed (already in the store). */
  const sectionsEdited = useCallback(
    (sections: SectionRecord[]) => {
      send({ type: "sections", sections });
    },
    [send],
  );

  /**
   * Call when the section or page you're on changes (`force`: the same place, but whether it's
   * private changed, so the student hears it).
   */
  const placeChanged = useCallback(
    (place: BoardPlace, force = false) => {
      const last = myPlace.current;
      if (!force && last && last.section === place.section && last.page === place.page) return;
      myPlace.current = place;
      send({ type: "where", where: place });
    },
    [send],
  );

  /**
   * The tutor's board: call with the controls just changed (`controls()` already gives them). Showing
   * the board again sends the whole board, with everything drawn while it was hidden.
   */
  const controlsChanged = useCallback(
    (next: BoardControls, before: BoardControls) => {
      if (!tutor) return;
      send({ type: "controls", controls: next });
      if (before.hidden && !next.hidden) {
        sendChanges();
        const board = fullBoard();
        if (board && send(board) && board.type === "full") {
          for (const { section, elements } of board.boards) if (!sharing().isPrivate(section)) markSent(sent.current, elements);
          for (const file of board.files) sentFiles.current.add(file.id);
          sendDocuments(board.boards.filter(({ section }) => !sharing().isPrivate(section)).flatMap(({ elements }) => elements));
        }
      }
    },
    [tutor, send, sendChanges, fullBoard, sharing, sendDocuments],
  );

  /**
   * The tutor's board: call once a private section is shown to the student (its record is no longer
   * private in the store). It's sent with everything in it, and the student goes to it if following.
   */
  const sectionShown = useCallback(
    (id: string) => {
      const section = store.section(id);
      if (!api || !tutor || !section) return;
      sendChanges();
      const elements = store.elements(id);
      const files = filesInUse(api, elements);
      if (send({ type: "full", sections: [section], boards: [{ section: id, elements }], files, where: myPlace.current })) {
        markSent(sent.current, elements);
        for (const file of files) sentFiles.current.add(file.id);
        sendDocuments(elements);
      }
    },
    [api, tutor, store, send, sendChanges, sendDocuments],
  );

  /** Call as your pointer moves over the board (board coordinates), or with null when it leaves. */
  const pointerMoved = useCallback(
    (pointer: BoardPointer | null) => {
      if (!room || !partnerHere()) return;
      // The tutor's pointer stays on the tutor's board while it's hidden, or in a private section.
      const share = sharing();
      if (pointer !== null && (share.hidden || share.isPrivate(callbacks.current.currentSection()))) return;
      const publish = (value: BoardPointer | null) => {
        lastPointerAt.current = performance.now();
        void room.localParticipant
          .publishData(encodePointer(value), { reliable: false, topic: BOARD_POINTER_TOPIC })
          .catch(() => {});
      };
      window.clearTimeout(pointerTimer.current);
      const every = pointer?.tool === "laser" && pointer.down ? LASER_SEND_EVERY_MS : POINTER_SEND_EVERY_MS;
      const wait = every - (performance.now() - lastPointerAt.current);
      // Leaving the board is sent at once; moves at most every 100 ms (33 with the laser), always
      // ending with the latest one.
      if (pointer === null || wait <= 0) publish(pointer);
      else pointerTimer.current = window.setTimeout(() => publish(pointer), wait);
    },
    [room, partnerHere, sharing],
  );

  useEffect(() => {
    if (!room || !api) return;

    /** Their elements for a section: onto the canvas if you're in it, otherwise into the store. */
    function applyElements(section: string, elements: readonly unknown[]) {
      if (!api || elements.length === 0) return;
      const remote = restoreElements(withSafeOrderKeys(elements as object[]) as Parameters<typeof restoreElements>[0], null);
      markSent(sent.current, remote);
      if (section !== callbacks.current.currentSection()) {
        store.mergeElements(section, remote);
        return;
      }
      const merged = reconcileElements(
        api.getSceneElementsIncludingDeleted(),
        remote as RemoteExcalidrawElement[],
        api.getAppState(),
      );
      callbacks.current.onRemoteChange();
      api.updateScene({ elements: merged, captureUpdate: CaptureUpdateAction.NEVER });
      const now = api.getSceneElementsIncludingDeleted();
      store.mergeElements(section, now);
      remember(now);
    }
    function applySections(sections: readonly SectionRecord[]) {
      const changed = store.mergeSections(sections);
      if (changed.length > 0) callbacks.current.onSectionsChanged(changed);
    }
    function applyFiles(files: readonly BoardFile[]) {
      if (!api || files.length === 0) return;
      api.addFiles(files as BinaryFileData[]);
      for (const file of files) sentFiles.current.add(file.id);
    }
    function applyBackground(color: string) {
      if (!api || color === api.getAppState().viewBackgroundColor) return;
      background.current = color;
      api.updateScene({ appState: { viewBackgroundColor: color }, captureUpdate: CaptureUpdateAction.NEVER });
    }

    room.registerTextStreamHandler(BOARD_TOPIC, (reader, { identity }) => {
      void reader.readAll().then((text) => {
        const received = decodeBoardMessage(text);
        if (!received) return;
        // The tutor's board takes from the student only what the controls allow.
        const message = tutor
          ? fromStudent(received, { controls: callbacks.current.controls(), expectingBoard: expectingBoard.current })
          : received;
        if (!message) return;
        switch (message.type) {
          case "sync-request": {
            if (message.where !== undefined) callbacks.current.onPartnerPlace(message.where, message.preparing === true);
            // The tutor's controls first (they go even while the board is hidden).
            if (tutor) send({ type: "controls", controls: callbacks.current.controls() }, identity);
            // The canvas into the store first, so the whole board is up to date.
            sendChanges();
            const board = fullBoard();
            if (board && send(board, identity) && board.type === "full") {
              // And the PDFs on the pages they may see, after the pages, which wait for them.
              const shared = board.boards.filter(({ section }) => !sharing().isPrivate(section));
              sendDocuments(shared.flatMap(({ elements }) => elements), { to: identity, again: true });
            }
            break;
          }
          case "changes":
            applyElements(message.section, message.elements);
            break;
          case "sections":
            applySections(message.sections);
            break;
          case "files":
            applyFiles(message.files);
            break;
          case "background":
            applyBackground(message.color);
            break;
          case "controls":
            if (!tutor) callbacks.current.onControls(message.controls);
            break;
          case "full":
            if (tutor) expectingBoard.current = false;
            // The controls before the place, so following goes by the new ones.
            if (!tutor && message.controls) callbacks.current.onControls(message.controls);
            applyFiles(message.files);
            for (const board of message.boards) applyElements(board.section, board.elements);
            // After the elements, so a section you go to (a deleted one's neighbour) has them already.
            applySections(message.sections);
            if (message.background) applyBackground(message.background);
            if (message.where !== undefined) callbacks.current.onPartnerPlace(message.where, message.preparing === true);
            break;
          case "where":
            callbacks.current.onPartnerPlace(message.where, message.preparing === true);
            break;
        }
      });
    });

    // A PDF from the other person, named by its document id.
    room.registerByteStreamHandler(BOARD_DOCUMENT_TOPIC, (reader) => {
      const id = reader.info.name.replace(/\.pdf$/, "");
      if (!isDocumentId(id) || (reader.info.size ?? 0) > MAX_DOCUMENT_BYTES) return;
      void reader.readAll().then((chunks) => {
        const size = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
        if (size === 0 || size > MAX_DOCUMENT_BYTES) return;
        const bytes = new Uint8Array(size);
        let at = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, at);
          at += chunk.byteLength;
        }
        // They have it now: it needn't go back to them.
        sentDocuments.current.add(id);
        callbacks.current.onDocument(id, bytes);
      });
    });

    function onData(payload: Uint8Array, participant?: { isLocal: boolean }, _kind?: unknown, topic?: string) {
      if (topic !== BOARD_POINTER_TOPIC || !participant || participant.isLocal) return;
      const pointer = decodePointer(payload);
      if (pointer !== undefined) callbacks.current.onPartnerPointer(pointer);
    }
    const requestBoard = () => {
      if (send({ type: "sync-request", where: myPlace.current }) && tutor) {
        expectingBoard.current = true;
        send({ type: "controls", controls: callbacks.current.controls() });
      }
    };
    const partnerLeft = () => {
      callbacks.current.onPartnerPointer(null);
      callbacks.current.onPartnerPlace(null);
    };

    room.on(RoomEvent.DataReceived, onData);
    // Joining or rejoining, or after the connection drops and comes back: catch up on the board.
    room.on(RoomEvent.Connected, requestBoard);
    room.on(RoomEvent.Reconnected, requestBoard);
    room.on(RoomEvent.ParticipantDisconnected, partnerLeft);
    // Already in the call with the other person when the whiteboard opened.
    requestBoard();

    return () => {
      room.unregisterTextStreamHandler(BOARD_TOPIC);
      room.unregisterByteStreamHandler(BOARD_DOCUMENT_TOPIC);
      room.off(RoomEvent.DataReceived, onData);
      room.off(RoomEvent.Connected, requestBoard);
      room.off(RoomEvent.Reconnected, requestBoard);
      room.off(RoomEvent.ParticipantDisconnected, partnerLeft);
    };
  }, [room, api, store, send, sendChanges, remember, tutor, fullBoard, sharing, sendDocuments]);

  useEffect(
    () => () => {
      window.clearTimeout(sendTimer.current);
      window.clearTimeout(pointerTimer.current);
    },
    [],
  );

  return { boardChanged, pointerMoved, placeChanged, sectionsEdited, flush, sectionLoaded, controlsChanged, sectionShown };
}
