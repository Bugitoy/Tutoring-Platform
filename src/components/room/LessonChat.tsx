"use client";

import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import { Paperclip } from "lucide-react";
import { toast } from "sonner";
import { cn } from "cn";
import { AttachmentBubble } from "@/components/messages/AttachmentBubble";
import { LinkedText } from "@/components/shared/LinkedText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { postLessonChat, shareLessonChatFile } from "@/lib/actions/room";
import { formatFileSize, formatTime } from "@/lib/format";
import type { RoomRole } from "@/lib/room";
import type { LessonChatMessage } from "@/lib/types";

type LessonChatProps = {
  lessonId: string;
  role: RoomRole;
  viewerId: string;
  messages: LessonChatMessage[];
  onSent: (message: LessonChatMessage) => void;
  names: Record<string, string>;
};

/** The same files and limit as sharing in Messages. */
const ACCEPT = "application/pdf,image/*";
const MAX_FILE_BYTES = 10 * 1024 * 1024;

export function LessonChat({ lessonId, role, viewerId, messages, onSent, names }: LessonChatProps) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const [pending, startTransition] = useTransition();
  const logRef = useRef<HTMLOListElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // Only tutors share documents here; they land in the student's Resources.
  const canShareFiles = role === "tutor";
  const studentName = Object.entries(names).find(([personId]) => personId !== viewerId)?.[1] ?? "the student";

  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages.length]);

  function send(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || pending) return;
    startTransition(async () => {
      const result = await postLessonChat(lessonId, role, text);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      onSent(result.message);
      setDraft("");
    });
  }

  function shareFile(file: File | undefined) {
    if (fileInput.current) fileInput.current.value = "";
    if (!file || pending) return;
    const kind = file.type === "application/pdf" ? "pdf" : file.type.startsWith("image/") ? "img" : undefined;
    if (!kind) {
      toast.error("Share a PDF or a photo.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      toast.error("Files can be up to 10 MB.");
      return;
    }
    startTransition(async () => {
      const result = await shareLessonChatFile(lessonId, role, { name: file.name, kind, sizeKb: file.size / 1024 });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      onSent(result.message);
    });
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ol ref={logRef} aria-label="Lesson chat" className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-4 phone-land:gap-2 phone-land:p-3">
        {messages.length === 0 ? (
          <li className="m-auto text-sm text-muted-foreground phone-land:text-xs">No messages yet. Questions you type here stay with this lesson.</li>
        ) : (
          messages.map((message) => {
            const mine = message.senderId === viewerId;
            return (
              <li key={message.id} className={cn("flex flex-col", mine ? "items-end" : "items-start")}>
                <span className="mb-0.5 px-1 text-xs font-medium text-muted-foreground">
                  {mine ? "You" : (names[message.senderId] ?? "They")}
                  <span className="sr-only">: </span>
                </span>
                {message.file ? (
                  <div className="max-w-[90%] min-w-0">
                    <AttachmentBubble
                      name={message.file.name}
                      kind={message.file.kind}
                      note={`${role === "student" ? "Added to your Resources" : `Added to ${studentName}’s Resources`} · ${formatFileSize(message.file.sizeKb)}`}
                    />
                  </div>
                ) : (
                  <p
                    className={cn(
                      "max-w-[90%] px-3 py-2 text-sm phone-land:py-1.5 phone-land:text-xs",
                      mine
                        ? "rounded-[14px_14px_4px_14px] bg-primary text-primary-foreground"
                        : "rounded-[14px_14px_14px_4px] bg-divider-soft text-foreground",
                    )}
                  >
                    <LinkedText text={message.text} />
                  </p>
                )}
                <span className="mt-0.5 text-[11px] text-muted-foreground">{formatTime(message.sentAt)}</span>
              </li>
            );
          })
        )}
      </ol>

      <form onSubmit={send} className="flex flex-col gap-1.5 border-t border-border p-3 phone-land:p-2">
        <label htmlFor={`${id}-chat`} className="sr-only">
          Message
        </label>
        <div className="flex gap-2">
          {canShareFiles ? (
            <>
              <input
                ref={fileInput}
                type="file"
                accept={ACCEPT}
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => shareFile(event.target.files?.[0])}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Share a PDF or photo"
                title="Share a PDF or photo"
                disabled={pending}
                onClick={() => fileInput.current?.click()}
                className="size-10 shrink-0 rounded-[10px] phone-land:size-8"
              >
                <Paperclip aria-hidden="true" />
              </Button>
            </>
          ) : null}
          <Input
            id={`${id}-chat`}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Type a message"
            maxLength={500}
            autoComplete="off"
            className="h-10 flex-1 rounded-[10px] phone-land:h-8 phone-land:text-xs"
          />
          <Button type="submit" disabled={!draft.trim() || pending} className="h-10 phone-land:h-8 phone-land:text-xs">
            Send
          </Button>
        </div>
      </form>
    </div>
  );
}
