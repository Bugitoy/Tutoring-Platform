"use client";

import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { StatusPill } from "@/components/shared/StatusPill";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { courseLabel } from "@/lib/lessonStatus";
import {
  OTHER_QUIZ_GROUP_ID,
  activeQuizQuestions,
  groupSavedQuizzes,
  totalMarks,
  unconfirmedCount,
  type QuizGroup,
  type QuizQuestion,
  type SavedQuiz,
} from "@/lib/quizzes";

const AUTO_GROUP = "__auto__";

export function SavedQuizzesSection({
  quizzes,
  bankById,
  customGroups,
  busy = false,
  onAddManually,
  onOpenQuiz,
  onPracticeQuiz,
  onDeleteQuiz,
  onMoveQuizToGroup,
  onCreateGroup,
  onRenameGroup,
  onDeleteGroup,
}: {
  quizzes: readonly SavedQuiz[];
  bankById: ReadonlyMap<string, QuizQuestion>;
  customGroups: readonly QuizGroup[];
  busy?: boolean;
  onAddManually: () => void;
  onOpenQuiz: (quiz: SavedQuiz) => void;
  onPracticeQuiz: (quiz: SavedQuiz) => void;
  onDeleteQuiz: (quiz: SavedQuiz) => void;
  onMoveQuizToGroup: (quiz: SavedQuiz, groupId: string | undefined) => void;
  onCreateGroup: (name: string) => QuizGroup | null;
  onRenameGroup: (groupId: string, name: string) => void;
  onDeleteGroup: (group: QuizGroup) => void;
}) {
  const [query, setQuery] = useState("");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [groupDialog, setGroupDialog] = useState<{ mode: "create" } | { mode: "rename"; group: QuizGroup } | null>(
    null,
  );
  const [groupNameInput, setGroupNameInput] = useState("");

  const allGroups = useMemo(
    () => groupSavedQuizzes(quizzes, customGroups, courseLabel),
    [quizzes, customGroups],
  );

  const visibleGroups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return allGroups;
    return allGroups
      .map((group) => {
        if (group.name.toLowerCase().includes(needle)) return group;
        const matching = group.quizzes.filter((quiz) => {
          const hay = `${quiz.title} ${quiz.syllabusCode ?? ""} ${quiz.componentName ?? ""} ${courseLabel(quiz.curriculumId, quiz.subjectId)}`.toLowerCase();
          return hay.includes(needle);
        });
        return { ...group, quizzes: matching };
      })
      .filter((group) => group.quizzes.length > 0 || group.name.toLowerCase().includes(needle));
  }, [allGroups, query]);

  const customById = useMemo(() => new Map(customGroups.map((g) => [g.id, g])), [customGroups]);

  function toggleGroup(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function openCreateDialog() {
    setGroupNameInput("");
    setGroupDialog({ mode: "create" });
  }

  function openRenameDialog(group: QuizGroup) {
    setGroupNameInput(group.name);
    setGroupDialog({ mode: "rename", group });
  }

  function submitGroupDialog() {
    if (!groupDialog) return;
    const clean = groupNameInput.trim().replace(/\s+/g, " ");
    if (!clean) {
      toast.error("Enter a group name.");
      return;
    }
    const duplicate = customGroups.some(
      (g) =>
        g.name.toLowerCase() === clean.toLowerCase() &&
        (groupDialog.mode === "create" || g.id !== groupDialog.group.id),
    );
    if (duplicate) {
      toast.error(`A group named “${clean}” already exists.`);
      return;
    }

    if (groupDialog.mode === "create") {
      const created = onCreateGroup(clean);
      if (created) {
        setExpandedIds((prev) => new Set(prev).add(created.id));
      }
    } else {
      onRenameGroup(groupDialog.group.id, clean);
    }
    setGroupDialog(null);
    setGroupNameInput("");
  }

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-foreground">Saved quizzes</h2>
            <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary ring-1 ring-border">
              {quizzes.length} {quizzes.length === 1 ? "quiz" : "quizzes"}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Open a group to review or edit a quiz, organize quizzes into your own groups, or create one from scratch.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={openCreateDialog}>
            <FolderPlus className="size-4" aria-hidden="true" />
            New group
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onAddManually}>
            <Plus className="size-4" aria-hidden="true" />
            Add manually
          </Button>
        </div>
      </div>

      {quizzes.length > 0 || customGroups.length > 0 ? (
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Search saved quizzes"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search saved quizzes or groups…"
            className="h-9 rounded-[10px] pl-9 text-xs"
          />
        </div>
      ) : null}

      {quizzes.length === 0 && customGroups.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-surface-subtle p-4 text-center text-xs text-muted-foreground">
          No saved quizzes yet — split a paper above, create a group, or click <strong>Add manually</strong> to build
          your first quiz.
        </div>
      ) : visibleGroups.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-surface-subtle p-4 text-center text-xs text-muted-foreground">
          No saved quizzes match “{query.trim()}”.
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {visibleGroups.map((group) => {
            const isExpanded = query.trim().length > 0 || expandedIds.has(group.id);
            const customRecord = group.kind === "custom" ? customById.get(group.id) : undefined;

            return (
              <div key={group.id} className="overflow-hidden rounded-xl border border-border bg-surface-subtle/30">
                <div className="flex items-center gap-2 px-3.5 py-2.5 transition-colors hover:bg-surface-subtle/70 sm:px-4">
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    aria-expanded={isExpanded}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                      {isExpanded ? (
                        <FolderOpen className="size-4" aria-hidden="true" />
                      ) : (
                        <Folder className="size-4" aria-hidden="true" />
                      )}
                    </span>
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <h3 className="truncate text-sm font-bold text-foreground">{group.name}</h3>
                      <span className="rounded-full bg-card px-2 py-0.5 text-[11px] font-semibold text-text-secondary ring-1 ring-border">
                        {group.quizzes.length} {group.quizzes.length === 1 ? "quiz" : "quizzes"}
                      </span>
                      {group.kind === "custom" ? (
                        <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-primary">
                          Custom
                        </span>
                      ) : null}
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    {customRecord ? (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Rename group ${customRecord.name}`}
                          title="Rename group"
                          onClick={() => openRenameDialog(customRecord)}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Delete group ${customRecord.name}`}
                          title="Delete group"
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() => onDeleteGroup(customRecord)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => toggleGroup(group.id)}
                      aria-label={isExpanded ? `Collapse ${group.name}` : `Expand ${group.name}`}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                    >
                      {isExpanded ? (
                        <>
                          <span className="hidden sm:inline">Hide</span>
                          <ChevronDown className="size-4" aria-hidden="true" />
                        </>
                      ) : (
                        <>
                          <span className="hidden sm:inline">Show</span>
                          <ChevronRight className="size-4" aria-hidden="true" />
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {isExpanded ? (
                  <div className="border-t border-divider-soft bg-card p-3 sm:p-4">
                    {group.quizzes.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-border bg-surface-subtle/60 px-3 py-4 text-center text-xs text-muted-foreground">
                        No quizzes in this group yet — move any saved quiz here using its group menu.
                      </p>
                    ) : (
                      <ul
                        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3"
                        aria-label={`${group.name} quizzes`}
                      >
                        {group.quizzes.map((quiz) => {
                          const resolved = quiz.questionIds
                            .map((id) => bankById.get(id))
                            .filter((q): q is QuizQuestion => Boolean(q));
                          const active = activeQuizQuestions(resolved, quiz.disabledQuestionIds);
                          const disabledCount = resolved.length - active.length;
                          const pending = unconfirmedCount(active);
                          const autoLabel = courseLabel(quiz.curriculumId, quiz.subjectId);
                          const currentSelectValue =
                            quiz.groupId === OTHER_QUIZ_GROUP_ID
                              ? OTHER_QUIZ_GROUP_ID
                              : quiz.groupId && customById.has(quiz.groupId)
                                ? quiz.groupId
                                : autoLabel
                                  ? AUTO_GROUP
                                  : OTHER_QUIZ_GROUP_ID;
                          const currentGroupLabel =
                            currentSelectValue === OTHER_QUIZ_GROUP_ID
                              ? "Other"
                              : currentSelectValue === AUTO_GROUP
                                ? autoLabel || "Other"
                                : (customById.get(currentSelectValue)?.name ?? "Other");

                          return (
                            <li
                              key={quiz.id}
                              className="group flex min-w-0 flex-col justify-between gap-2.5 rounded-xl border border-border bg-surface-subtle/40 p-3 transition-colors hover:border-primary/45 hover:bg-accent/25"
                            >
                              <button
                                type="button"
                                onClick={() => onOpenQuiz(quiz)}
                                className="flex min-w-0 flex-1 flex-col gap-1.5 text-left"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <h4 className="line-clamp-2 min-w-0 flex-1 text-[13px] font-bold leading-snug text-foreground group-hover:text-primary">
                                    {quiz.title}
                                  </h4>
                                  <span className="shrink-0">
                                    {pending > 0 ? (
                                      <StatusPill tone="warning">{pending} to check</StatusPill>
                                    ) : (
                                      <StatusPill tone="success">Ready</StatusPill>
                                    )}
                                  </span>
                                </div>

                                <p className="text-[11px] text-muted-foreground">
                                  {active.length} {active.length === 1 ? "Q" : "Qs"}
                                  {disabledCount > 0 ? ` (${disabledCount} off)` : ""} · {totalMarks(active)} marks ·{" "}
                                  {quiz.durationMinutes} min
                                </p>
                              </button>

                              <div className="flex items-center justify-between gap-1.5 border-t border-divider-soft pt-2">
                                <Button
                                  type="button"
                                  size="xs"
                                  disabled={active.length === 0}
                                  onClick={() => onPracticeQuiz(quiz)}
                                  className="shrink-0"
                                >
                                  <Play className="size-3" aria-hidden="true" />
                                  Practice
                                </Button>

                                <Select
                                  value={currentSelectValue}
                                  onValueChange={(value) => {
                                    const next = String(value);
                                    onMoveQuizToGroup(quiz, next === AUTO_GROUP ? undefined : next);
                                  }}
                                >
                                  <SelectTrigger
                                    aria-label={`Move ${quiz.title} to group`}
                                    size="sm"
                                    className="h-7 min-w-0 flex-1 bg-card px-2 text-[11px]"
                                  >
                                    <span className="inline-flex min-w-0 items-center gap-1 truncate">
                                      <FolderInput className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                                      <span className="truncate">{currentGroupLabel}</span>
                                    </span>
                                  </SelectTrigger>
                                  <SelectContent className="text-xs">
                                    {autoLabel ? (
                                      <SelectItem value={AUTO_GROUP}>Auto ({autoLabel})</SelectItem>
                                    ) : null}
                                    {customGroups.map((cg) => (
                                      <SelectItem key={cg.id} value={cg.id}>
                                        {cg.name}
                                      </SelectItem>
                                    ))}
                                    <SelectItem value={OTHER_QUIZ_GROUP_ID}>Other</SelectItem>
                                  </SelectContent>
                                </Select>

                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  aria-label={`Delete quiz ${quiz.title}`}
                                  title="Delete quiz"
                                  className="shrink-0 text-muted-foreground hover:text-destructive"
                                  onClick={() => onDeleteQuiz(quiz)}
                                >
                                  <Trash2 className="size-3.5" />
                                </Button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Rename custom group dialog */}
      <Dialog
        open={groupDialog !== null}
        onOpenChange={(open) => {
          if (!open) setGroupDialog(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{groupDialog?.mode === "rename" ? "Rename group" : "Create quiz group"}</DialogTitle>
            <DialogDescription>
              {groupDialog?.mode === "rename"
                ? "Give this group a new name. Its quizzes stay inside it."
                : "Group related quizzes together — e.g. Term 1 Revision, Mock Exams, or Homework."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="quiz-group-name">Group name</Label>
            <Input
              id="quiz-group-name"
              autoFocus
              value={groupNameInput}
              onChange={(event) => setGroupNameInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  submitGroupDialog();
                }
              }}
              placeholder="e.g. Term 1 Revision"
              maxLength={60}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setGroupDialog(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={submitGroupDialog}>
              {groupDialog?.mode === "rename" ? "Save name" : "Create group"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
