"use client";

import { useMemo, useState } from "react";
import { Tabs } from "@base-ui/react/tabs";
import { ArrowUpDown, Search, X } from "lucide-react";
import { PaginationBar } from "@/components/quizzes/PaginationBar";
import { EmptyState } from "@/components/shared/EmptyState";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { CURRICULA, getCurriculum } from "@/lib/curricula";
import { paginateItems } from "@/lib/syllabi";
import { QuestionCard, type FeedQuestion } from "./QuestionCard";

type CommunityFeedProps = {
  questions: FeedQuestion[];
  /** Initial curriculum filter (e.g. the user's curriculum like "bgcse"). Falls back to "bgcse". */
  defaultCurriculumId?: string;
  baseHref?: string;
};

type TabId = "all" | "mine";
type SortId = "newest" | "most-answers" | "unanswered-first";

const ALL = "all";
const QUESTIONS_PER_PAGE = 10;

const SORT_LABEL: Record<SortId, string> = {
  newest: "Newest",
  "most-answers": "Most answers",
  "unanswered-first": "Unanswered first",
};

export function CommunityFeed({
  questions,
  defaultCurriculumId = "bgcse",
  baseHref = "/student/community",
}: CommunityFeedProps) {
  const initialCurriculum =
    defaultCurriculumId && getCurriculum(defaultCurriculumId) ? defaultCurriculumId : ALL;

  const [tab, setTab] = useState<TabId>("all");
  const [query, setQuery] = useState("");
  const [curriculumFilter, setCurriculumFilter] = useState<string>(initialCurriculum);
  const [subjectFilter, setSubjectFilter] = useState<string>(ALL);
  const [topicFilter, setTopicFilter] = useState<string>(ALL);
  const [sortBy, setSortBy] = useState<SortId>("newest");
  const [page, setPage] = useState(1);

  const mineRows = useMemo(() => questions.filter((question) => question.isMine), [questions]);

  const tabs: { id: TabId; label: string; rows: FeedQuestion[]; empty: string }[] = [
    { id: "all", label: "All", rows: questions, empty: "Be the first to ask a question." },
    { id: "mine", label: "My questions", rows: mineRows, empty: "Questions you ask appear here." },
  ];

  const curriculumCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of questions) {
      map.set(q.curriculumId, (map.get(q.curriculumId) ?? 0) + 1);
    }
    return map;
  }, [questions]);

  const selectedCurriculum = curriculumFilter === ALL ? undefined : getCurriculum(curriculumFilter);

  const subjectOptions = useMemo(() => {
    const scopedQuestions =
      curriculumFilter === ALL ? questions : questions.filter((q) => q.curriculumId === curriculumFilter);
    const counts = new Map<string, number>();
    for (const q of scopedQuestions) {
      counts.set(q.subjectId, (counts.get(q.subjectId) ?? 0) + 1);
    }

    const seen = new Map<string, string>();
    const sourceCurricula = selectedCurriculum ? [selectedCurriculum] : CURRICULA;
    for (const cur of sourceCurricula) {
      for (const sub of cur.subjects) {
        if (!seen.has(sub.id)) seen.set(sub.id, sub.name);
      }
    }

    return [...seen.entries()]
      .map(([id, name]) => ({ id, name, count: counts.get(id) ?? 0 }))
      .sort((a, b) => (b.count > 0 ? 1 : 0) - (a.count > 0 ? 1 : 0) || a.name.localeCompare(b.name));
  }, [curriculumFilter, selectedCurriculum, questions]);

  const topicOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const q of questions) {
      if (curriculumFilter !== ALL && q.curriculumId !== curriculumFilter) continue;
      if (subjectFilter !== ALL && q.subjectId !== subjectFilter) continue;
      const topic = q.topic?.trim();
      if (!topic) continue;
      counts.set(topic, (counts.get(topic) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([topic, count]) => ({ topic, count }))
      .sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic));
  }, [questions, curriculumFilter, subjectFilter]);

  const needle = query.trim().toLowerCase();
  const hasAnyFilter =
    curriculumFilter !== ALL || subjectFilter !== ALL || topicFilter !== ALL || Boolean(needle);
  const showClearButton =
    curriculumFilter !== initialCurriculum || subjectFilter !== ALL || topicFilter !== ALL || Boolean(needle);

  function filterAndSort(rows: FeedQuestion[]): FeedQuestion[] {
    const matched = rows.filter(
      (question) =>
        (curriculumFilter === ALL || question.curriculumId === curriculumFilter) &&
        (subjectFilter === ALL || question.subjectId === subjectFilter) &&
        (topicFilter === ALL || (question.topic ?? "").trim() === topicFilter) &&
        (!needle || `${question.title} ${question.topic ?? ""} ${question.course}`.toLowerCase().includes(needle)),
    );

    if (sortBy === "most-answers") {
      return [...matched].sort((a, b) => b.answerCount - a.answerCount);
    }
    if (sortBy === "unanswered-first") {
      return [...matched].sort(
        (a, b) =>
          (a.status === "unanswered" ? 0 : 1) - (b.status === "unanswered" ? 0 : 1) ||
          a.answerCount - b.answerCount,
      );
    }
    return matched;
  }

  function handleCurriculumChange(next: string) {
    setCurriculumFilter(next);
    if (next !== ALL) {
      const nextCur = getCurriculum(next);
      if (nextCur && subjectFilter !== ALL && !nextCur.subjects.some((s) => s.id === subjectFilter)) {
        setSubjectFilter(ALL);
      }
    }
    setTopicFilter(ALL);
    setPage(1);
  }

  function handleSubjectChange(next: string) {
    setSubjectFilter(next);
    setTopicFilter(ALL);
    setPage(1);
  }

  function resetAllFilters() {
    setCurriculumFilter(ALL);
    setSubjectFilter(ALL);
    setTopicFilter(ALL);
    setQuery("");
    setPage(1);
  }

  const activeSubjectName = subjectOptions.find((s) => s.id === subjectFilter)?.name ?? "Subject";

  return (
    <Tabs.Root
      value={tab}
      onValueChange={(value) => {
        setTab(value as TabId);
        setPage(1);
      }}
      className="flex flex-col gap-4"
    >
      {/* Row 1: Feed tabs + Search */}
      <div className="flex flex-col gap-3 md:flex-row">
        <Tabs.List
          aria-label="Questions"
          className="flex shrink-0 gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1"
        >
          {tabs.map((item) => (
            <Tabs.Tab
              key={item.id}
              value={item.id}
              className="h-9 flex-1 rounded-lg px-3.5 text-[13px] font-medium whitespace-nowrap text-text-secondary transition-colors not-data-active:hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none data-active:bg-primary data-active:font-semibold data-active:text-primary-foreground md:flex-none"
            >
              {item.label}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        <div className="relative flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Search questions"
            placeholder="Search questions, topics, or papers"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            className="h-11 rounded-[10px] bg-card pl-9"
          />
        </div>
      </div>

      {/* Row 2: Compact Curriculum / Subject / Topic dropdowns + Sort */}
      <div role="group" aria-label="Filter questions" className="flex flex-wrap items-center gap-2">
        <Select value={curriculumFilter} onValueChange={(value) => handleCurriculumChange(String(value))}>
          <SelectTrigger
            aria-label="Filter by curriculum"
            className="h-9 w-auto rounded-full border-input bg-card px-3.5 text-[13px] font-medium text-text-secondary"
          >
            <span className="truncate">{selectedCurriculum ? selectedCurriculum.name : "Curriculum"}</span>
          </SelectTrigger>
          <SelectContent align="start" className="w-auto min-w-44 text-[13px]">
            <SelectItem value={ALL} className="whitespace-nowrap">
              Any curriculum ({questions.length})
            </SelectItem>
            {CURRICULA.map((curriculum) => {
              const count = curriculumCounts.get(curriculum.id) ?? 0;
              return (
                <SelectItem key={curriculum.id} value={curriculum.id} className="whitespace-nowrap">
                  {curriculum.name}
                  {count > 0 ? ` (${count})` : ""}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>

        <Select value={subjectFilter} onValueChange={(value) => handleSubjectChange(String(value))}>
          <SelectTrigger
            aria-label="Filter by subject"
            className={
              subjectFilter !== ALL
                ? "h-9 w-auto max-w-[200px] rounded-full border-2 border-primary bg-accent px-3.5 text-[13px] font-bold text-primary"
                : "h-9 w-auto max-w-[200px] rounded-full border-input bg-card px-3.5 text-[13px] font-medium text-text-secondary"
            }
          >
            <span className="truncate">{subjectFilter === ALL ? "Subject" : activeSubjectName}</span>
          </SelectTrigger>
          <SelectContent align="start" className="w-auto min-w-48 text-[13px]">
            <SelectItem value={ALL} className="whitespace-nowrap">
              Any subject
            </SelectItem>
            {subjectOptions.map((subject) => (
              <SelectItem key={subject.id} value={subject.id} className="whitespace-nowrap">
                {subject.name}
                {subject.count > 0 ? ` (${subject.count})` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {subjectFilter !== ALL && topicOptions.length > 0 ? (
          <Select
            value={topicFilter}
            onValueChange={(value) => {
              setTopicFilter(String(value));
              setPage(1);
            }}
          >
            <SelectTrigger
              aria-label="Filter by topic"
              className={
                topicFilter !== ALL
                  ? "h-9 w-auto max-w-[190px] rounded-full border-2 border-primary bg-accent px-3.5 text-[13px] font-bold text-primary"
                  : "h-9 w-auto max-w-[190px] rounded-full border-input bg-card px-3.5 text-[13px] font-medium text-text-secondary"
              }
            >
              <span className="truncate">{topicFilter === ALL ? "Topic" : topicFilter}</span>
            </SelectTrigger>
            <SelectContent align="start" className="w-auto min-w-44 text-[13px]">
              <SelectItem value={ALL} className="whitespace-nowrap">
                Any topic
              </SelectItem>
              {topicOptions.map(({ topic, count }) => (
                <SelectItem key={topic} value={topic} className="whitespace-nowrap">
                  {topic} ({count})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}

        {showClearButton ? (
          <button
            type="button"
            onClick={resetAllFilters}
            className="inline-flex h-9 items-center gap-1 rounded-full px-2.5 text-xs font-semibold text-primary hover:bg-accent"
          >
            <X className="size-3.5" aria-hidden="true" />
            Clear
          </button>
        ) : null}

        <div className="ml-auto">
          <Select
            value={sortBy}
            onValueChange={(value) => {
              setSortBy(value as SortId);
              setPage(1);
            }}
          >
            <SelectTrigger
              aria-label="Sort questions"
              className="h-9 w-auto rounded-full border-input bg-card px-3.5 text-[13px] font-medium text-text-secondary"
            >
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <ArrowUpDown className="size-3.5 text-muted-foreground" aria-hidden="true" />
                <span>{SORT_LABEL[sortBy]}</span>
              </span>
            </SelectTrigger>
            <SelectContent align="end" className="w-auto min-w-44 text-[13px]">
              <SelectItem value="newest" className="whitespace-nowrap">
                Newest
              </SelectItem>
              <SelectItem value="most-answers" className="whitespace-nowrap">
                Most answers
              </SelectItem>
              <SelectItem value="unanswered-first" className="whitespace-nowrap">
                Unanswered first
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Question feed panels */}
      {tabs.map((item) => {
        const filteredRows = filterAndSort(item.rows);
        const paged = paginateItems(filteredRows, page, QUESTIONS_PER_PAGE);
        const isFilteredEmpty = filteredRows.length === 0 && item.rows.length > 0 && hasAnyFilter;

        return (
          <Tabs.Panel key={item.id} value={item.id} className="outline-none">
            {filteredRows.length === 0 ? (
              <div className="rounded-xl border border-border bg-card p-5">
                <EmptyState
                  title={isFilteredEmpty ? "No questions match" : "Nothing here yet"}
                  description={isFilteredEmpty ? "Try switching curriculum or clearing your filters." : item.empty}
                  action={
                    isFilteredEmpty ? (
                      <button
                        type="button"
                        onClick={resetAllFilters}
                        className="text-sm font-semibold text-primary underline"
                      >
                        Show all curricula
                      </button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <ul className="flex flex-col gap-3">
                  {paged.items.map((question) => (
                    <li key={question.id}>
                      <QuestionCard question={question} baseHref={baseHref} />
                    </li>
                  ))}
                </ul>

                {paged.totalPages > 1 ? (
                  <div className="rounded-xl border border-border bg-card px-4 pb-3">
                    <PaginationBar
                      page={paged.page}
                      totalPages={paged.totalPages}
                      totalItems={paged.totalItems}
                      startIndex={paged.startIndex}
                      endIndex={paged.endIndex}
                      itemLabel="questions"
                      onPageChange={setPage}
                    />
                  </div>
                ) : null}
              </div>
            )}
          </Tabs.Panel>
        );
      })}
    </Tabs.Root>
  );
}
