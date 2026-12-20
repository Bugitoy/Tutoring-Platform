"use client";

import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";
import { cn } from "cn";
import {
  UpNextCard,
  type TimelineAction,
  type TimelineDayView,
  type TimelineLessonView,
  type UpNextView,
} from "@/components/calendar/ParentTimeline";
import { CAT_CLASS } from "@/components/calendar/styles";
import { EmptyState } from "@/components/shared/EmptyState";
import { StatusPill } from "@/components/shared/StatusPill";
import { buttonVariants } from "@/components/ui/button";
import { formatDayNumber, formatWeekday, formatYmdLong } from "@/lib/format";

type ParentWeekPhoneProps = {
  days: TimelineDayView[];
  today: string;
  isThisWeek: boolean;
  /** "Week of 19–25 October" */
  weekTitle: string;
  /** "8 lessons this week" */
  summary: string;
  waiting: number;
  prevHref: string;
  nextHref: string;
  thisWeekHref: string;
  upNext?: UpNextView;
  /** A day to open on, from `?date=` (Home's Coming up, or after paying). */
  focusDate?: string;
  className?: string;
};

const PHONE_QUERY = "(max-width: 639.98px)";

function noon(date: string) {
  return `${date}T12:00:00+02:00`;
}

function scrollToDay(date: string, smooth: boolean) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document
    .getElementById(`phone-day-${date}`)
    ?.scrollIntoView({ block: "start", behavior: smooth && !reduce ? "smooth" : "auto" });
}

function lessonsOn(day: TimelineDayView): TimelineLessonView[] {
  return day.rows.filter((row): row is TimelineLessonView => row.kind === "lesson");
}

function dotClass(row: TimelineLessonView): string {
  if (row.mark === "pending") return "bg-pending-dashed";
  if (row.mark === "missed") return "bg-status-danger-fg";
  return CAT_CLASS[row.cat].solid;
}

/**
 * Parent · Calendar on a phone: a strip of the week's days, then the lessons from today on as
 * cards. This week's earlier lessons wait behind a button; finished lessons shrink to one line.
 */
export function ParentWeekPhone({
  days,
  today,
  isThisWeek,
  weekTitle,
  summary,
  waiting,
  prevHref,
  nextHref,
  thisWeekHref,
  upNext,
  focusDate,
  className,
}: ParentWeekPhoneProps) {
  const earlierCount = isThisWeek
    ? days.filter((day) => day.date < today).reduce((count, day) => count + lessonsOn(day).length, 0)
    : 0;
  const [showEarlier, setShowEarlier] = useState(
    earlierCount === 0 || (focusDate !== undefined && focusDate < today),
  );
  const hidesEarlier = isThisWeek && !showEarlier;
  const shown = days.filter((day) => day.rows.length > 0 && !(hidesEarlier && day.date < today));
  const upNextInList = upNext !== undefined && days.some((day) => day.rows.some((row) => row.kind === "lesson" && row.id === upNext.id));
  const weekLessons = days.reduce((count, day) => count + lessonsOn(day).length, 0);

  useEffect(() => {
    if (focusDate && window.matchMedia(PHONE_QUERY).matches) scrollToDay(focusDate, false);
  }, [focusDate]);

  function jumpTo(date: string) {
    if (hidesEarlier && date < today) flushSync(() => setShowEarlier(true));
    scrollToDay(date, true);
  }

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <div className="flex items-center justify-between gap-2">
        <Link href={prevHref} aria-label="Previous week" className={buttonVariants({ variant: "outline", size: "icon" })}>
          <ChevronLeft aria-hidden="true" />
        </Link>
        <div className="min-w-0 text-center">
          <h2 className="text-[15px] font-bold text-foreground" aria-live="polite">
            {weekTitle}
          </h2>
          <p className="text-xs text-muted-foreground">
            {summary}
            {waiting > 0 ? (
              <span className="font-semibold text-status-warning-fg"> · {waiting} waiting for your payment</span>
            ) : null}
          </p>
          {isThisWeek ? null : (
            <Link href={thisWeekHref} className="text-xs font-semibold text-primary hover:underline">
              Back to this week
            </Link>
          )}
        </div>
        <Link href={nextHref} aria-label="Next week" className={buttonVariants({ variant: "outline", size: "icon" })}>
          <ChevronRight aria-hidden="true" />
        </Link>
      </div>

      <ul className="grid grid-cols-7 gap-1" aria-label="Days this week">
        {days.map((day) => {
          const lessons = lessonsOn(day);
          const isToday = day.date === today;
          const label = `${formatYmdLong(day.date)}${isToday ? ", today" : ""}: ${
            lessons.length === 0 ? "no lessons" : `${lessons.length} ${lessons.length === 1 ? "lesson" : "lessons"}`
          }`;
          const face = (
            <>
              <span aria-hidden="true" className={cn("text-[10px] font-semibold tracking-[0.05em] uppercase", isToday ? "text-white/85" : "text-muted-foreground")}>
                {formatWeekday(noon(day.date))}
              </span>
              <span aria-hidden="true" className={cn("text-base leading-5 font-bold", isToday ? "text-white" : lessons.length === 0 ? "text-text-faint" : "text-foreground")}>
                {formatDayNumber(noon(day.date))}
              </span>
              <span aria-hidden="true" className="flex h-[5px] gap-[3px]">
                {lessons.slice(0, 3).map((row) => (
                  <span key={row.id} className={cn("size-[5px] rounded-full", isToday ? "bg-white" : dotClass(row))} />
                ))}
              </span>
            </>
          );
          const box = cn(
            "flex h-[60px] w-full flex-col items-center justify-center gap-0.5 rounded-xl border",
            isToday ? "border-primary bg-primary" : "border-border bg-card",
          );
          return (
            <li key={day.date}>
              {lessons.length > 0 ? (
                <button
                  type="button"
                  aria-label={label}
                  aria-current={isToday ? "date" : undefined}
                  onClick={() => jumpTo(day.date)}
                  className={cn(box, "outline-none focus-visible:ring-3 focus-visible:ring-ring/50", !isToday && "hover:bg-surface-subtle")}
                >
                  {face}
                </button>
              ) : (
                <div className={cn(box, !isToday && "bg-surface-subtle")}>
                  <span className="sr-only">{label}</span>
                  {face}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {upNext && !upNextInList ? <UpNextCard view={upNext} /> : null}

      {earlierCount > 0 ? (
        <button
          type="button"
          aria-expanded={showEarlier}
          onClick={() => setShowEarlier((open) => !open)}
          className="flex min-h-11 items-center gap-1.5 self-start rounded-md text-[13px] font-semibold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {showEarlier ? <ChevronDown aria-hidden="true" className="size-4" /> : <ChevronUp aria-hidden="true" className="size-4" />}
          {showEarlier
            ? "Hide earlier lessons"
            : `${earlierCount} earlier ${earlierCount === 1 ? "lesson" : "lessons"} this week`}
        </button>
      ) : null}

      {shown.length === 0 ? (
        <EmptyState
          className="p-6"
          title={weekLessons === 0 ? "No lessons this week." : "No more lessons this week."}
          description={weekLessons === 0 ? "Use the arrows to see other weeks." : "Earlier ones are just above."}
        />
      ) : (
        <ol aria-label="Lessons this week" className="flex flex-col gap-5">
          {shown.map((day) => (
            <li key={day.date} id={`phone-day-${day.date}`} className="flex scroll-mt-20 flex-col gap-2">
              <h3
                className={cn(
                  "text-[11px] font-bold tracking-[0.06em] uppercase",
                  day.isToday ? "text-primary" : "text-text-faint",
                )}
              >
                {day.isToday ? `Today · ${formatYmdLong(day.date)}` : formatYmdLong(day.date)}
              </h3>
              <ul className="flex flex-col gap-2">
                {day.rows.map((row, index) =>
                  row.kind === "now" ? (
                    <li key={`now-${index}`} className="flex items-center gap-2 px-0.5">
                      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-destructive" />
                      <span className="text-[11px] font-bold text-destructive">Now · {row.time}</span>
                      <span aria-hidden="true" className="h-0.5 flex-1 rounded-full bg-destructive/30" />
                    </li>
                  ) : row.mark === "done" ? (
                    <DoneRow key={row.id} row={row} />
                  ) : (
                    <LessonCard key={row.id} row={row} upNext={row.id === upNext?.id ? upNext : undefined} />
                  ),
                )}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** A finished lesson, on one line. */
function DoneRow({ row }: { row: TimelineLessonView }) {
  const report = row.actions.find((action) => action.label === "Read report");
  return (
    <li className="flex items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-[13px] text-muted-foreground">
      <Check aria-hidden="true" strokeWidth={3} className="size-3.5 shrink-0 text-status-success-fg" />
      <span className="shrink-0 font-bold">{row.start}</span>
      <span className="min-w-0 flex-1 truncate">
        {row.name ? (
          <>
            <span className={cn("font-semibold", CAT_CLASS[row.cat].text)}>{row.name}</span>
            {" · "}
          </>
        ) : null}
        {row.title}
        <span className="sr-only">, {row.status.label}</span>
      </span>
      {report ? (
        <Link href={report.href} className="shrink-0 text-xs font-semibold text-primary hover:underline">
          Read report
        </Link>
      ) : null}
    </li>
  );
}

function ActionRow({ actions }: { actions: TimelineAction[] }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
      {actions.map((action) =>
        action.primary ? (
          <Link key={action.label} href={action.href} className={buttonVariants({ size: "sm" })}>
            {action.label}
          </Link>
        ) : (
          <Link
            key={action.label}
            href={action.href}
            className="flex min-h-8 items-center text-[13px] font-semibold text-primary hover:underline"
          >
            {action.label}
          </Link>
        ),
      )}
    </div>
  );
}

/** A lesson still to come, live, missed, cancelled or waiting for payment. */
function LessonCard({ row, upNext }: { row: TimelineLessonView; upNext?: UpNextView }) {
  return (
    <li
      className={cn(
        "flex flex-col rounded-xl bg-card px-3.5 py-3",
        upNext || row.mark === "live" ? "border-[1.5px] border-primary" : row.mark === "pending" ? "border-2 border-dashed border-pending-dashed" : "border border-border",
      )}
    >
      {upNext ? (
        <p className="mb-1 text-[11px] font-bold tracking-[0.06em] text-primary uppercase">{upNext.eyebrow}</p>
      ) : null}
      <div className="flex items-center justify-between gap-2">
        <span className={cn("text-[13px] font-bold text-foreground", row.struck && "line-through")}>{row.range}</span>
        <StatusPill tone={row.status.tone} className="py-[3px] text-[11px]">
          {row.status.label}
        </StatusPill>
      </div>
      <p className="mt-1 text-[15px] font-bold text-foreground">
        {row.name ? (
          <>
            <span className={CAT_CLASS[row.cat].text}>{row.name}</span>
            {" · "}
          </>
        ) : null}
        {row.title}
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground">{row.meta}</p>
      <ActionRow actions={row.actions} />
    </li>
  );
}
