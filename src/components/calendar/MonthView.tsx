"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { Check, X } from "lucide-react";
import { cn } from "cn";
import { LessonRow, type TimelineLessonView } from "@/components/calendar/WeekTimeline";
import { CAT_CLASS } from "@/components/calendar/styles";
import { mondayIndex } from "@/lib/calendar";
import { addGaboroneDays, formatDayNumber, formatYmdLong } from "@/lib/format";

type MonthViewProps = {
  /** yyyy-MM */
  month: string;
  /** Monday-first weeks covering the month, with the adjacent months' days. */
  weeks: string[][];
  today: string;
  /** The day the panel opens on. */
  initialDate: string;
  /** Each day's lessons, earliest first, keyed by yyyy-MM-dd. */
  lessons: Record<string, TimelineLessonView[]>;
  /** The week view's URL for each week, keyed by its Monday. */
  weekHrefs: Record<string, string>;
  /** Offered on a day with no lessons, e.g. "+ Book a lesson". */
  emptyAction?: { label: string; href: string };
  /** Under the day panel: the month's summary. */
  children?: ReactNode;
};

/** Lines a day box shows before "+1 more". */
const LINES = 3;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function noon(date: string) {
  return `${date}T12:00:00+02:00`;
}

/** The timeline's dots, small enough for a line in a day box. */
function MiniMark({ row }: { row: TimelineLessonView }) {
  const colour = CAT_CLASS[row.cat];
  switch (row.mark) {
    case "upcoming":
      return <span className={cn("size-2 shrink-0 rounded-full border-2 bg-card", colour.border)} />;
    case "next":
      return <span className={cn("size-2 shrink-0 rounded-full border-2 bg-card ring-2", colour.border, colour.halo)} />;
    case "live":
      return <span className={cn("size-2 shrink-0 animate-pulse rounded-full", colour.solid)} />;
    case "done":
      return <Check strokeWidth={4} className="size-2.5 shrink-0 text-text-faint" />;
    case "missed":
      return <X strokeWidth={4} className="size-2.5 shrink-0 text-status-danger-fg" />;
    case "pending":
      return <span className="size-2 shrink-0 rounded-full border-[1.5px] border-dashed border-pending-dashed bg-card" />;
  }
}

function lineTone(row: TimelineLessonView) {
  if (row.mark === "done") return "text-muted-foreground";
  if (row.mark === "missed") return "text-status-danger-fg";
  if (row.mark === "pending") return "text-status-warning-fg";
  return "text-foreground";
}

/**
 * A month of lessons: each day lists its lessons as short lines with the timeline's dots. Choosing
 * a day shows its lessons in full beside the grid, with a link to that week.
 */
export function MonthView({ month, weeks, today, initialDate, lessons, weekHrefs, emptyAction, children }: MonthViewProps) {
  const [selected, setSelected] = useState(initialDate);
  const rows = lessons[selected] ?? [];
  // One tab stop in the grid (the chosen day); the arrow keys move between days, as in a date picker.
  const days = weeks.flat();
  const cells = useRef(new Map<string, HTMLButtonElement>());
  const [focusDate, setFocusDate] = useState<string | null>(null);
  const tabStop = focusDate && days.includes(focusDate) ? focusDate : days.includes(selected) ? selected : days[0];

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, date: string) {
    const step = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[event.key];
    if (!step) return;
    event.preventDefault();
    const next = addGaboroneDays(date, step);
    if (!days.includes(next)) return;
    setFocusDate(next);
    cells.current.get(next)?.focus();
  }
  const weekHref = weekHrefs[addGaboroneDays(selected, -mondayIndex(selected))];

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      {/* Column lines run from the weekday row to the bottom; each week draws the line above it. */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div aria-hidden="true" className="grid grid-cols-7">
          {WEEKDAYS.map((day, index) => (
            <span
              key={day}
              className={cn(
                "py-2.5 text-center text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase",
                index > 0 && "border-l border-divider-soft",
              )}
            >
              {day}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((date, index) => {
            const dayRows = lessons[date] ?? [];
            const inMonth = date.startsWith(month);
            const isToday = date === today;
            const isSelected = date === selected;
            const hidden = dayRows.length - LINES;
            const label = `${formatYmdLong(date)}${isToday ? ", today" : ""}: ${
              dayRows.length === 0 ? "no lessons" : `${dayRows.length} ${dayRows.length === 1 ? "lesson" : "lessons"}`
            }`;
            return (
              <button
                key={date}
                ref={(node) => {
                  if (node) cells.current.set(date, node);
                  else cells.current.delete(date);
                }}
                type="button"
                tabIndex={date === tabStop ? 0 : -1}
                aria-label={label}
                aria-pressed={isSelected}
                aria-current={isToday ? "date" : undefined}
                onClick={() => {
                  setFocusDate(date);
                  setSelected(date);
                }}
                onKeyDown={(event) => moveFocus(event, date)}
                className={cn(
                  "flex min-h-16 flex-col gap-1 border-t border-divider-soft p-1 text-left outline-none focus-visible:z-10 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset sm:min-h-[104px] sm:p-2",
                  index % 7 !== 0 && "border-l",
                  isSelected ? "bg-accent/60" : "hover:bg-surface-subtle",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex size-7 items-center justify-center self-center rounded-full text-[13px] font-semibold sm:self-start",
                    isToday ? "bg-primary text-white" : inMonth ? "text-foreground" : "text-text-faint",
                    isSelected && !isToday && "ring-2 ring-primary",
                  )}
                >
                  {formatDayNumber(noon(date))}
                </span>
                {dayRows.length > 0 ? (
                  <>
                    <span aria-hidden="true" className="flex flex-wrap justify-center gap-[3px] sm:hidden">
                      {dayRows.slice(0, LINES).map((row) => (
                        <MiniMark key={row.id} row={row} />
                      ))}
                    </span>
                    <ul aria-hidden="true" className={cn("hidden min-w-0 flex-col gap-0.5 sm:flex", !inMonth && "opacity-60")}>
                      {dayRows.slice(0, LINES).map((row) => (
                        <li key={row.id} className={cn("flex min-w-0 items-center gap-1.5 text-[11px] leading-4", lineTone(row))}>
                          <MiniMark row={row} />
                          <span className={cn("shrink-0 font-semibold", row.struck && "line-through")}>{row.start}</span>
                          <span className="truncate">{row.name ?? row.title}</span>
                        </li>
                      ))}
                      {hidden > 0 ? <li className="pl-3.5 text-[11px] font-semibold text-muted-foreground">+{hidden} more</li> : null}
                    </ul>
                  </>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <section aria-live="polite" className="rounded-2xl border border-border bg-card p-5">
          <p className="text-[11px] font-bold tracking-[0.07em] text-primary uppercase">
            {selected === today ? "Today" : "Selected day"}
          </p>
          <h2 className="mt-1 text-[17px] font-bold text-foreground">{formatYmdLong(selected)}</h2>
          {rows.length === 0 ? (
            <div className="mt-3">
              <p className="text-sm text-muted-foreground">No lessons on this day.</p>
              {emptyAction ? (
                <Link href={emptyAction.href} className="mt-2 inline-flex text-[13px] font-semibold text-primary hover:underline">
                  {emptyAction.label}
                </Link>
              ) : null}
            </div>
          ) : (
            <ul className="mt-2 flex flex-col divide-y divide-divider-soft">
              {rows.map((row) => (
                <li key={row.id} className="py-3 last:pb-0">
                  <LessonRow row={row} stacked />
                </li>
              ))}
            </ul>
          )}
          {weekHref ? (
            <Link
              href={weekHref}
              className="mt-4 flex border-t border-border pt-3 text-[13px] font-semibold text-primary hover:underline"
            >
              See this week →
            </Link>
          ) : null}
        </section>
        {children}
      </div>
    </div>
  );
}
