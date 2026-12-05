import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_BOARD_CONTROLS,
  decodeBoardMessage,
  decodePointer,
  encodeBoardMessage,
  encodePointer,
  forStudent,
  fromStudent,
  isValidOrderKey,
  parseBoardControls,
  markSent,
  unsentElements,
  vanishedElements,
  withSafeOrderKeys,
  type BoardMessage,
} from "./board";
import { editSection, newSection } from "./sections";

describe("live whiteboard messages", () => {
  it("sends only what changed since it was last sent or received", () => {
    const sent = new Map<string, number>();
    const seed = [
      { id: "seed-line-0", version: 2 },
      { id: "seed-line-1", version: 2 },
    ];
    markSent(sent, seed);
    assert.deepEqual(unsentElements(seed, sent), []);

    const drawn = { id: "stroke-1", version: 5 };
    const edited = { id: "seed-line-1", version: 3 };
    const now = [seed[0], edited, drawn];
    assert.deepEqual(unsentElements(now, sent), [edited, drawn]);

    markSent(sent, [edited, drawn]);
    assert.deepEqual(unsentElements(now, sent), []);
    // A change received from the other person isn't echoed back, and an older one doesn't lower the mark.
    markSent(sent, [{ id: "stroke-1", version: 9 }]);
    markSent(sent, [{ id: "stroke-1", version: 4 }]);
    assert.deepEqual(unsentElements([{ id: "stroke-1", version: 9 }], sent), []);
    assert.deepEqual(unsentElements([{ id: "stroke-1", version: 10 }], sent), [{ id: "stroke-1", version: 10 }]);
  });

  it("encodes and decodes board messages, rejecting anything else", () => {
    const changes: BoardMessage = { type: "changes", section: "section-2", elements: [{ id: "a", version: 1 }] };
    assert.deepEqual(decodeBoardMessage(encodeBoardMessage(changes)), changes);
    assert.deepEqual(decodeBoardMessage(encodeBoardMessage({ type: "sync-request" })), { type: "sync-request" });
    const seed = newSection({ id: "seed-section-1", name: "Quadratic equations", order: 0, width: 800, height: 566 }, 0);
    const sections: BoardMessage = { type: "sections", sections: [seed, editSection(seed, { pageCount: 2 }, 1)] };
    assert.deepEqual(decodeBoardMessage(encodeBoardMessage(sections)), sections);
    const full: BoardMessage = {
      type: "full",
      sections: [seed],
      boards: [{ section: "seed-section-1", elements: [{ id: "a", version: 2 }] }],
      files: [],
      background: "#fff9db",
    };
    assert.deepEqual(decodeBoardMessage(encodeBoardMessage(full)), full);
    // A whole board without images still reads, with no files.
    assert.deepEqual(decodeBoardMessage('{"type":"full","sections":[],"boards":[]}'), {
      type: "full",
      sections: [],
      boards: [],
      files: [],
    });
    assert.deepEqual(decodeBoardMessage(encodeBoardMessage({ type: "background", color: "#ffffff" })), {
      type: "background",
      color: "#ffffff",
    });
    // Where you are (section and page): in its own message, and with joining and the whole board.
    const where = { section: "section-2", page: 1 };
    for (const message of [
      { type: "where", where },
      { type: "where", where: null },
      { type: "sync-request", where },
      { type: "full", sections: [], boards: [], files: [], where },
    ] as BoardMessage[]) {
      assert.deepEqual(decodeBoardMessage(encodeBoardMessage(message)), message);
    }
    assert.deepEqual(decodeBoardMessage('{"type":"sync-request","where":{"section":"a","page":-1}}'), {
      type: "sync-request",
    });
    for (const bad of [
      "",
      "not json",
      "null",
      '{"type":"other"}',
      '{"type":"full"}',
      // Boards from before sections.
      '{"type":"full","pages":[],"boards":[]}',
      '{"type":"full","sections":[],"boards":[{"page":"a","elements":[]}]}',
      '{"type":"full","sections":[{"id":"a"}],"boards":[]}',
      '{"type":"changes","page":"p","elements":[{"id":"a","version":1}]}',
      '{"type":"changes","section":"p","elements":[{"id":1}]}',
      '{"type":"sections","sections":[{"id":"a","name":"A"}]}',
      '{"type":"pages","pages":[]}',
      '{"type":"background"}',
      '{"type":"where"}',
      '{"type":"where","where":{"section":"a","page":1.5}}',
      '{"type":"page","page":"a"}',
    ]) {
      assert.equal(decodeBoardMessage(bad), undefined, bad);
    }
  });

  it("clears malformed drawing-order keys from the other person, so they can't crash the board", () => {
    for (const key of ["a0", "a1", "aV", "b00", "b0V", "Zz", "a0V"]) assert.equal(isValidOrderKey(key), true, key);
    for (const key of ["b0", "a", "", "a10", "a0-", `A${"0".repeat(26)}`, null, 3]) assert.equal(isValidOrderKey(key), false, String(key));
    const good = { id: "a", version: 1, index: "a1" };
    const unordered = { id: "b", version: 1 };
    assert.deepEqual(withSafeOrderKeys([good, { id: "c", version: 1, index: "b0" }, unordered]), [
      good,
      { id: "c", version: 1, index: null },
      unordered,
    ]);
  });

  it("accepts only pictures as board files", () => {
    const photo = { id: "f1", mimeType: "image/jpeg", dataURL: "data:image/jpeg;base64,AAAA", created: 1 };
    const script = { id: "f2", mimeType: "text/html", dataURL: "data:text/html,<script>", created: 1 };
    const mislabelled = { id: "f3", mimeType: "image/png", dataURL: "data:text/html,<script>", created: 1 };
    assert.deepEqual(decodeBoardMessage(JSON.stringify({ type: "files", files: [photo, script, mislabelled, null] })), {
      type: "files",
      files: [photo],
    });
  });

  it("sends elements that vanished (a saved board opened in place of this one) as deletions", () => {
    const previous = new Map([
      ["kept", { id: "kept", version: 3 }],
      ["gone", { id: "gone", version: 4 }],
      ["deleted", { id: "deleted", version: 2, isDeleted: true }],
    ]);
    assert.deepEqual(vanishedElements(previous, [{ id: "kept", version: 3 }, { id: "new", version: 1 }]), [
      { id: "gone", version: 5, isDeleted: true },
    ]);
  });

  it("encodes the pointer, the laser trail, and says when it leaves the board", () => {
    assert.deepEqual(decodePointer(encodePointer({ x: 12.6, y: -3.2 })), { x: 13, y: -3, tool: "pointer", down: false });
    assert.deepEqual(decodePointer(encodePointer({ x: 1, y: 2, tool: "laser", down: true })), { x: 1, y: 2, tool: "laser", down: true });
    assert.equal(decodePointer(encodePointer(null)), null);
    assert.equal(decodePointer(new TextEncoder().encode('{"x":"1","y":2}')), undefined);
    assert.equal(decodePointer(new TextEncoder().encode("nope")), undefined);
  });
});

describe("the tutor's board controls", () => {
  const page = { width: 800, height: 566 };
  const shared = newSection({ id: "shared", order: 0, ...page });
  const prepared = newSection({ id: "prepared", order: 1, private: true, ...page });
  const sharing = (hidden = false) => ({ hidden, isPrivate: (id: string) => id === "prepared" });

  it("never sends a private section, or anything in it, to the student", () => {
    const stroke = { id: "stroke", version: 3 };
    assert.equal(forStudent({ type: "changes", section: "prepared", elements: [stroke] }, sharing()), null);
    assert.deepEqual(forStudent({ type: "changes", section: "shared", elements: [stroke] }, sharing()), {
      type: "changes",
      section: "shared",
      elements: [stroke],
    });
    // Only a private section's record: nothing to send.
    assert.equal(forStudent({ type: "sections", sections: [prepared] }, sharing()), null);
    assert.deepEqual(forStudent({ type: "sections", sections: [shared, prepared] }, sharing()), {
      type: "sections",
      sections: [shared],
    });
    // The whole board, as a student who joins gets it.
    const full = forStudent(
      {
        type: "full",
        sections: [shared, prepared],
        boards: [
          { section: "shared", elements: [stroke] },
          { section: "prepared", elements: [{ id: "answer", version: 1 }] },
        ],
        files: [],
        where: { section: "shared", page: 0 },
        controls: DEFAULT_BOARD_CONTROLS,
      },
      sharing(),
    );
    assert.deepEqual(full && full.type === "full" && [full.sections, full.boards], [
      [shared],
      [{ section: "shared", elements: [stroke] }],
    ]);
  });

  it("tells the student only that the tutor is preparing a page, not where", () => {
    assert.deepEqual(forStudent({ type: "where", where: { section: "prepared", page: 2 } }, sharing()), {
      type: "where",
      where: null,
      preparing: true,
    });
    assert.deepEqual(forStudent({ type: "where", where: { section: "shared", page: 1 } }, sharing()), {
      type: "where",
      where: { section: "shared", page: 1 },
    });
    assert.deepEqual(forStudent({ type: "sync-request", where: { section: "prepared", page: 0 } }, sharing()), {
      type: "sync-request",
      where: null,
      preparing: true,
    });
    // The student's board reads it back as preparing.
    const decoded = decodeBoardMessage(encodeBoardMessage({ type: "where", where: null, preparing: true }));
    assert.deepEqual(decoded, { type: "where", where: null, preparing: true });
    // "Preparing" with a place isn't a thing: just the place.
    assert.deepEqual(decodeBoardMessage('{"type":"where","where":{"section":"s","page":0},"preparing":true}'), {
      type: "where",
      where: { section: "s", page: 0 },
    });
  });

  it("sends nothing on the board while it's hidden, only the controls and where the tutor is", () => {
    const hidden = sharing(true);
    assert.equal(forStudent({ type: "changes", section: "shared", elements: [{ id: "a", version: 1 }] }, hidden), null);
    assert.equal(forStudent({ type: "sections", sections: [shared] }, hidden), null);
    assert.equal(forStudent({ type: "files", files: [] }, hidden), null);
    assert.equal(forStudent({ type: "background", color: "#000000" }, hidden), null);
    assert.equal(
      forStudent({ type: "full", sections: [shared], boards: [], files: [] }, hidden),
      null,
    );
    const controls = { type: "controls" as const, controls: { ...DEFAULT_BOARD_CONTROLS, hidden: true } };
    assert.deepEqual(forStudent(controls, hidden), controls);
    assert.deepEqual(forStudent({ type: "where", where: { section: "shared", page: 0 } }, hidden), {
      type: "where",
      where: { section: "shared", page: 0 },
    });
  });

  it("ignores the student's changes while the board is locked or hidden", () => {
    const change: BoardMessage = { type: "changes", section: "shared", elements: [{ id: "a", version: 1 }] };
    const open = { controls: DEFAULT_BOARD_CONTROLS, expectingBoard: false };
    const locked = { controls: { ...DEFAULT_BOARD_CONTROLS, locked: true }, expectingBoard: false };
    const hidden = { controls: { ...DEFAULT_BOARD_CONTROLS, hidden: true }, expectingBoard: false };
    assert.deepEqual(fromStudent(change, open), change);
    assert.equal(fromStudent(change, locked), null);
    assert.equal(fromStudent(change, hidden), null);
    assert.equal(fromStudent({ type: "sections", sections: [shared] }, locked), null);
    assert.equal(fromStudent({ type: "files", files: [] }, locked), null);
    assert.equal(fromStudent({ type: "background", color: "#000000" }, locked), null);
    // Where the student is, and asking for the board, still go.
    const where: BoardMessage = { type: "where", where: { section: "shared", page: 0 } };
    assert.deepEqual(fromStudent(where, locked), where);
    assert.deepEqual(fromStudent({ type: "sync-request" }, locked), { type: "sync-request" });
  });

  it("only lets the tutor set the controls, and takes the whole board only when it asked", () => {
    const open = { controls: DEFAULT_BOARD_CONTROLS, expectingBoard: false };
    assert.equal(fromStudent({ type: "controls", controls: DEFAULT_BOARD_CONTROLS }, open), null);
    const full: BoardMessage = {
      type: "full",
      sections: [shared],
      boards: [],
      files: [],
      controls: { locked: false, hidden: false, follow: false },
    };
    assert.equal(fromStudent(full, open), null);
    const taken = fromStudent(full, { controls: { ...DEFAULT_BOARD_CONTROLS, locked: true }, expectingBoard: true });
    assert.deepEqual(taken, { type: "full", sections: [shared], boards: [], files: [] });
  });

  it("keeps the controls as saved, or the defaults", () => {
    assert.deepEqual(parseBoardControls(null), DEFAULT_BOARD_CONTROLS);
    assert.deepEqual(parseBoardControls("nope"), DEFAULT_BOARD_CONTROLS);
    assert.deepEqual(parseBoardControls('{"locked":true}'), DEFAULT_BOARD_CONTROLS);
    assert.deepEqual(parseBoardControls('{"locked":true,"hidden":false,"follow":false,"extra":1}'), {
      locked: true,
      hidden: false,
      follow: false,
    });
    const message = { type: "controls" as const, controls: { locked: true, hidden: true, follow: true } };
    assert.deepEqual(decodeBoardMessage(encodeBoardMessage(message)), message);
    assert.equal(decodeBoardMessage('{"type":"controls","controls":{"locked":"yes"}}'), undefined);
  });

  it("keeps a section's private flag, and accepts records from before it", () => {
    const decoded = decodeBoardMessage(encodeBoardMessage({ type: "sections", sections: [prepared, shared] }));
    assert.deepEqual(decoded, { type: "sections", sections: [prepared, shared] });
    const shown = editSection(prepared, { private: false });
    assert.equal(shown.private, false);
    assert.equal(shown.version, prepared.version + 1);
    assert.equal(decodeBoardMessage('{"type":"sections","sections":[{"private":"yes"}]}'), undefined);
  });
});
