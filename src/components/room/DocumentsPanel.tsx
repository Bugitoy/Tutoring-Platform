"use client";

import { useEffect, useMemo, useState } from "react";
import { Bookmark, Check, ClipboardCheck, FileText, ImageIcon, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  listClassQuestions,
  onClassQueueChanged,
  updateClassQuestionStatus,
} from "@/components/quizzes/classQueueStore";
import {
  documentDateLabel,
  documentPagesLabel,
  searchDocuments,
  sortDocuments,
  type DocumentEntry,
} from "@/lib/boardDocuments";
import { pendingClassQuestions, primaryClassQuestionImage, type SavedClassQuestion } from "@/lib/classQueue";
import { libraryThumbnail } from "./boardUploads";
import { listUploads, onUploadsChanged, removeUpload, restoreUpload, type SavedUpload } from "./documentStore";

type ListedDocument = DocumentEntry & { thumbnail?: string | null };

/**
 * The whiteboard's Documents tab, beside Assets in the side panel: your lesson uploads (kept on this
 * device) and your library documents, newest first, with a search. Tapping one opens it in a new
 * section, like an upload.
 */
export function DocumentsPanel({
  viewerId,
  library,
  locked,
  canBuildQuiz = false,
  onOpen,
  onOpenClassQuestion,
  onShow,
}: {
  viewerId: string;
  library: readonly DocumentEntry[];
  /** The student's board is locked or hidden: documents can't be opened. */
  locked: boolean;
  /** Tutors can jump straight from any document into the Quiz Builder in a new tab (Stage 7a). */
  canBuildQuiz?: boolean;
  onOpen: (document: DocumentEntry) => void;
  /** Drops a "Saved for next class" question image straight onto the whiteboard in 1 click. */
  onOpenClassQuestion?: (item: SavedClassQuestion) => void;
  /** Opens the panel on this tab again (tapping the toast's Undo closes it, as any tap outside it does). */
  onShow: () => void;
}) {
  const [uploads, setUploads] = useState<SavedUpload[]>([]);
  const [classItems, setClassItems] = useState<SavedClassQuestion[]>([]);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let alive = true;
    const load = () =>
      void listUploads(viewerId).then((list) => {
        if (alive) setUploads(list);
      });
    const loadQueue = () =>
      void listClassQuestions().then((list) => {
        if (alive) setClassItems(list);
      });
    load();
    loadQueue();
    const stop = onUploadsChanged(load);
    const stopQueue = onClassQueueChanged(loadQueue);
    return () => {
      alive = false;
      stop();
      stopQueue();
    };
  }, [viewerId]);

  const pendingSaved = useMemo(() => {
    const pending = pendingClassQuestions(classItems);
    const needle = query.trim().toLowerCase();
    if (!needle) return pending;
    return pending.filter((item) =>
      `${item.title} ${item.topic ?? ""} ${item.studentNote ?? ""}`.toLowerCase().includes(needle),
    );
  }, [classItems, query]);

  const all = useMemo<ListedDocument[]>(() => sortDocuments([...uploads, ...library]), [uploads, library]);
  const shown = useMemo(() => searchDocuments(all, query), [all, query]);

  async function remove(document: SavedUpload) {
    try {
      const removed = await removeUpload(viewerId, document.id);
      toast(`Removed “${document.name}” from Documents`, {
        description: "Sections it’s open in keep it.",
        action: removed
          ? {
              label: "Undo",
              onClick: () => {
                void restoreUpload(removed);
                onShow();
              },
            }
          : undefined,
      });
    } catch {
      toast.error(`Couldn’t remove “${document.name}”`);
    }
  }

  return (
    <div className="thanodi-documents">
      <label className="thanodi-documents__search">
        <Search aria-hidden="true" className="size-4 shrink-0" />
        <span className="sr-only">Search documents</span>
        <input
          type="search"
          value={query}
          placeholder="Search documents"
          onChange={(event) => setQuery(event.currentTarget.value)}
          // Excalidraw's own shortcuts stay out of the box.
          onKeyDown={(event) => event.stopPropagation()}
        />
      </label>
      {locked ? (
        <p className="thanodi-documents__note">Documents open once your tutor unlocks the board.</p>
      ) : null}
      {pendingSaved.length > 0 && onOpenClassQuestion ? (
        <div className="mb-3 flex flex-col gap-1.5 border-b border-border pb-3">
          <p className="flex items-center gap-1.5 px-1 text-[11px] font-bold tracking-wide text-primary uppercase">
            <Bookmark className="size-3" aria-hidden="true" />
            Saved for this class ({pendingSaved.length})
          </p>
          <ul className="thanodi-documents__list" aria-label="Saved for this class">
            {pendingSaved.map((item) => {
              const thumb = primaryClassQuestionImage(item);
              return (
                <li key={item.id} className="thanodi-documents__item">
                  <button
                    type="button"
                    className="thanodi-documents__open"
                    disabled={locked}
                    onClick={() => onOpenClassQuestion(item)}
                    aria-label={`Open saved question “${item.title}” on whiteboard`}
                  >
                    <span className="thanodi-documents__thumb" aria-hidden="true">
                      {thumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={thumb} alt="" draggable={false} />
                      ) : (
                        <Bookmark className="size-4" />
                      )}
                    </span>
                    <span className="thanodi-documents__text" aria-hidden="true">
                      <span className="thanodi-documents__name">{item.title}</span>
                      {item.topic ? <span className="thanodi-documents__meta">{item.topic}</span> : null}
                      {item.studentNote ? (
                        <span className="thanodi-documents__meta">“{item.studentNote}”</span>
                      ) : null}
                    </span>
                  </button>
                  <div className="thanodi-documents__actions">
                    <button
                      type="button"
                      className="thanodi-documents__quiz"
                      aria-label={`Mark “${item.title}” covered`}
                      title="Mark covered in class"
                      onClick={() => {
                        void updateClassQuestionStatus(item.id, "covered");
                        toast.success(`Marked “${item.title}” as covered.`);
                      }}
                    >
                      <Check aria-hidden="true" className="size-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {shown.length > 0 ? (
        <ul className="thanodi-documents__list" aria-label="Documents">
          {shown.map((document) => (
            <li key={`${document.source}-${document.id}`} className="thanodi-documents__item">
              <button
                type="button"
                className="thanodi-documents__open"
                disabled={locked}
                onClick={() => onOpen(document)}
                aria-label={`Open “${document.name}”, ${documentPagesLabel(document)}, added ${documentDateLabel(document.addedAt)}`}
              >
                <Thumbnail document={document} />
                <span className="thanodi-documents__text" aria-hidden="true">
                  <span className="thanodi-documents__name">{document.name}</span>
                  <span className="thanodi-documents__meta">
                    {documentPagesLabel(document)} · {documentDateLabel(document.addedAt)}
                  </span>
                  {document.note ? <span className="thanodi-documents__meta">{document.note}</span> : null}
                </span>
              </button>
              {canBuildQuiz || document.source === "upload" ? (
                <div className="thanodi-documents__actions">
                  {canBuildQuiz ? (
                    <a
                      href={`/tutor/quizzes?doc=${encodeURIComponent(document.id)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="thanodi-documents__quiz"
                      aria-label={`Build quiz from “${document.name}”`}
                      title="Build quiz from this document"
                    >
                      <ClipboardCheck aria-hidden="true" className="size-4" />
                    </a>
                  ) : null}
                  {document.source === "upload" ? (
                    <button
                      type="button"
                      className="thanodi-documents__remove"
                      aria-label={`Remove “${document.name}” from Documents`}
                      title="Remove from Documents"
                      onClick={() => void remove(document as SavedUpload)}
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </button>
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <div className="thanodi-documents__empty" role="status">
          {all.length === 0 ? (
            <>
              <FileText aria-hidden="true" className="size-6" />
              <p>No documents yet</p>
              <span>PDFs and photos you upload in lessons appear here, ready to open again.</span>
            </>
          ) : (
            <>
              <Search aria-hidden="true" className="size-6" />
              <p>No documents match “{query.trim()}”</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** The first page, small: an upload's was drawn when it was uploaded; a library PDF's is drawn here. */
function Thumbnail({ document }: { document: ListedDocument }) {
  const known = document.thumbnail ?? (document.kind === "photo" && document.url ? document.url : null);
  const [drawn, setDrawn] = useState<string | null>(null);

  useEffect(() => {
    if (known || document.kind !== "pdf" || !document.url) return;
    let alive = true;
    void libraryThumbnail(document.url).then((src) => {
      if (alive) setDrawn(src);
    });
    return () => {
      alive = false;
    };
  }, [known, document.kind, document.url]);

  const src = known ?? drawn;
  return (
    <span className="thanodi-documents__thumb" aria-hidden="true">
      {src ? (
        // A preview drawn on this device, or a sample file: nothing for next/image to optimise.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" draggable={false} />
      ) : document.kind === "photo" ? (
        <ImageIcon className="size-4" />
      ) : (
        <FileText className="size-4" />
      )}
    </span>
  );
}
