import Link from "next/link";
import { AlertCircle, Check, CheckCircle2, X } from "lucide-react";
import { cn } from "cn";
import { CAT_CLASS } from "@/components/calendar/styles";
import { StatusPill, type StatusTone } from "@/components/shared/StatusPill";
import { buttonVariants } from "@/components/ui/button";
import type { CatIndex } from "@/lib/calendar";
import { formatDayNumber, formatWeekday, formatYmdLong } from "@/lib/format";

/** How a lesson's dot on the timeline looks. */
export type TimelineMark = "upcoming" | "next" | "live" | "done" | "missed" | "pending";

export type TimelineAction = { label: string; href: string; primary?: boolean };

/** One lesson on the timeline, ready to show. */
export type TimelineLessonView = {
  kind: "lesson";
  id: string;
  cat: CatIndex;
  mark: TimelineMark;
  /** "16:05" */
  start: string;
  /** "16:05–16:35" */
  range: string;
  /** Cancelled lessons strike their time through. */
  struck: boolean;
  /** "Lesego", shown in the child's colour when both children are shown. */
  name?: string;
  /** "Times tables check-in" */
  title: string;
  /** "Maths with Gofaone Nkwe · 30 min · you paid" */
  meta: string;
  status: { label: string; tone: StatusTone };
  actions: TimelineAction[];
};

export type TimelineRowView = TimelineLessonView | { kind: "now"; time: string };

export type TimelineDayView = {
  /** yyyy-MM-dd in Botswana time */
  date: string;
  isToday: boolean;
  rows: TimelineRowView[];
};

/** The first line of every row is this tall; the dot sits on its middle. */
const FIRST_LINE_PX = 26;

function noon(date: string) {
  return `${date}T12:00:00+02:00`;
}

export function TimelineMarker({ mark, cat }: { mark: TimelineMark | "empty" | "now"; cat?: CatIndex }) {
  const colour = CAT_CLASS[cat ?? 1];
  switch (mark) {
    case "upcoming":
      return <span className={cn("block size-3.5 rounded-full border-[3px] bg-card", colour.border)} />;
    case "next":
      return <span className={cn("block size-3.5 rounded-full border-[3px] bg-card ring-4", colour.border, colour.halo)} />;
    case "live":
      return (
        <span className={cn("flex size-3.5 items-center justify-center rounded-full ring-4", colour.solid, colour.halo)}>
          <span className="size-1.5 animate-pulse rounded-full bg-white" />
        </span>
      );
    case "done":
      return (
        <span className="flex size-3.5 items-center justify-center rounded-full bg-text-faint/70">
          <Check strokeWidth={4} className="size-2.5 text-white" />
        </span>
      );
    case "missed":
      return (
        <span className="flex size-3.5 items-center justify-center rounded-full bg-status-danger-bg ring-1 ring-status-danger-fg/40">
          <X strokeWidth={4} className="size-2.5 text-status-danger-fg" />
        </span>
      );
    case "pending":
      return <span className="block size-3.5 rounded-full border-2 border-dashed border-pending-dashed bg-card" />;
    case "empty":
      return <span className="block size-2 rounded-full bg-text-faint/40" />;
    case "now":
      return <span className="block size-2.5 rounded-full bg-destructive ring-[3px] ring-destructive/15" />;
  }
}

function ActionLinks({ actions, stacked }: { actions: TimelineAction[]; stacked?: boolean }) {
  if (actions.length === 0) return null;
  return (
    <div className={cn("flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2", !stacked && "sm:justify-end")}>
      {actions.map((action) =>
        action.primary ? (
          <Link key={action.label} href={action.href} className={buttonVariants({ size: "sm" })}>
            {action.label}
          </Link>
        ) : (
          <Link
            key={action.label}
            href={action.href}
            className="rounded-sm text-[13px] font-semibold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {action.label}
          </Link>
        ),
      )}
    </div>
  );
}

/** One lesson: time and pill, title, details, and its actions (beside it, or under it when `stacked`). */
export function LessonRow({ row, stacked }: { row: TimelineLessonView; stacked?: boolean }) {
  const quiet = row.mark === "done";
  return (
    <div className={cn("flex flex-col gap-2", !stacked && "sm:flex-row sm:items-start sm:justify-between sm:gap-4")}>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1" style={{ minHeight: FIRST_LINE_PX }}>
          <span
            className={cn(
              "text-[13px] font-bold",
              quiet ? "text-muted-foreground" : "text-foreground",
              row.struck && "line-through",
            )}
          >
            {row.range}
          </span>
          <StatusPill tone={row.status.tone} className="py-[3px] text-[11px]">
            {row.status.label}
          </StatusPill>
        </p>
        <p className={cn("mt-0.5 text-[15px] font-bold", quiet ? "text-muted-foreground" : "text-foreground")}>
          {row.name ? (
            <>
              <span className={CAT_CLASS[row.cat].text}>{row.name}</span>
              {" · "}
            </>
          ) : null}
          {row.title}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">{row.meta}</p>
      </div>
      <ActionLinks actions={row.actions} stacked={stacked} />
    </div>
  );
}

/** The week as a list down a line: one row per lesson, days on the left, a dot per lesson. */
export function WeekTimeline({ days }: { days: TimelineDayView[] }) {
  const lastDay = days.length - 1;
  return (
    <ol aria-label="Lessons this week" className="rounded-2xl border border-border bg-card px-4 pt-1 pb-2 sm:px-6">
      {days.map((day, dayIndex) => {
        const rows: (TimelineRowView | { kind: "empty" })[] = day.rows.length > 0 ? day.rows : [{ kind: "empty" }];
        const divider = dayIndex > 0 && "border-t border-divider-soft";
        return (
          <li key={day.date} id={`day-${day.date}`} className="grid scroll-mt-20 grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3">
            <h3 className={cn("pt-4", divider)}>
              <span className="sr-only">
                {formatYmdLong(day.date)}
                {day.isToday ? ", today" : ""}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "block text-[11px] font-semibold tracking-[0.06em] uppercase",
                  day.isToday ? "text-primary" : "text-muted-foreground",
                )}
              >
                {formatWeekday(noon(day.date))}
              </span>
              <span
                aria-hidden="true"
                className={cn("block text-xl leading-6 font-bold", day.isToday ? "text-primary" : "text-foreground")}
              >
                {formatDayNumber(noon(day.date))}
              </span>
            </h3>
            <ol>
              {rows.map((row, rowIndex) => {
                const padTop = rowIndex === 0 ? 16 : 6;
                const dotAt = padTop + FIRST_LINE_PX / 2;
                const first = dayIndex === 0 && rowIndex === 0;
                const last = dayIndex === lastDay && rowIndex === rows.length - 1;
                const key = row.kind === "lesson" ? row.id : `${row.kind}-${rowIndex}`;
                return (
                  <li key={key} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3">
                    <div aria-hidden="true" className="relative">
                      <span
                        className="absolute left-1/2 w-0.5 -translate-x-1/2 bg-border"
                        style={first && last ? { display: "none" } : first ? { top: dotAt, bottom: 0 } : last ? { top: 0, height: dotAt } : { top: 0, bottom: 0 }}
                      />
                      <span className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2" style={{ top: dotAt }}>
                        <TimelineMarker mark={row.kind === "lesson" ? row.mark : row.kind} cat={row.kind === "lesson" ? row.cat : undefined} />
                      </span>
                    </div>
                    <div className={cn("pb-3", rowIndex === 0 && divider)} style={{ paddingTop: padTop }}>
                      {row.kind === "lesson" ? (
                        <LessonRow row={row} />
                      ) : row.kind === "now" ? (
                        <p className="flex items-center gap-2.5" style={{ height: FIRST_LINE_PX }}>
                          <span className="text-[11px] font-bold text-destructive">Now · {row.time}</span>
                          <span aria-hidden="true" className="h-0.5 flex-1 rounded-full bg-destructive/30" />
                        </p>
                      ) : (
                        <p className="flex items-center text-[13px] text-muted-foreground" style={{ height: FIRST_LINE_PX }}>
                          No lessons
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </li>
        );
      })}
    </ol>
  );
}

export type UpNextView = {
  /** The lesson's id. */
  id: string;
  /** "Up next · Starts in 57 min" or "Happening now" */
  eyebrow: string;
  live: boolean;
  cat: CatIndex;
  name: string;
  title: string;
  /** "16:05–16:35 · Maths with Gofaone Nkwe · 30 min" */
  meta: string;
  messageHref: string;
};

/** The lesson coming up next, above the timeline on the current week. */
export function UpNextCard({ view }: { view: UpNextView }) {
  return (
    <section
      aria-labelledby="up-next"
      className="flex flex-col gap-4 rounded-2xl bg-accent px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6"
    >
      <div className="min-w-0">
        <h2 id="up-next" className="flex items-center gap-2 text-[11px] font-bold tracking-[0.07em] text-primary uppercase">
          {view.live ? <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-status-live-dot" /> : null}
          {view.eyebrow}
        </h2>
        <p className="mt-1 text-xl font-bold text-foreground">
          <span className={CAT_CLASS[view.cat].text}>{view.name}</span> · {view.title}
        </p>
        <p className="mt-0.5 text-[13px] text-muted-foreground">{view.meta}</p>
      </div>
      <Link href={view.messageHref} className={cn(buttonVariants(), "shrink-0 self-start sm:self-auto")}>
        Message tutor
      </Link>
    </section>
  );
}

/** One line of the side panel: a child (parents) or a subject (students). */
export type GlanceRow = { id: string; name: string; cat: CatIndex; line: string };

/** The side panel's payment line: a warning that links to Payments, or an all-clear. */
export type GlancePayment = { tone: "warning"; text: string; href: string } | { tone: "success"; text: string };

/** The side panel: the week's counts, a line per child or subject, and whether anything needs paying. */
export function WeekGlance({
  eyebrow,
  total,
  breakdown,
  rows,
  payment,
}: {
  eyebrow: string;
  /** "8 lessons" */
  total: string;
  /** "3 done · 5 to come" */
  breakdown?: string;
  rows: GlanceRow[];
  payment?: GlancePayment;
}) {
  return (
    <section aria-labelledby="week-glance" className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
      <div>
        <h2 id="week-glance" className="text-[11px] font-bold tracking-[0.07em] text-text-faint uppercase">
          {eyebrow}
        </h2>
        <p className="mt-1 text-[28px] leading-9 font-bold text-foreground">{total}</p>
        {breakdown ? <p className="text-[13px] text-muted-foreground">{breakdown}</p> : null}
      </div>
      {rows.length > 0 ? (
        <ul className="flex flex-col gap-3 border-t border-border pt-4">
          {rows.map((row) => (
            <li key={row.id} className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white",
                  CAT_CLASS[row.cat].solid,
                )}
              >
                {row.name.charAt(0)}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold text-foreground">{row.name}</span>
                <span className="block text-xs text-muted-foreground">{row.line}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {payment ? (
        <div className="border-t border-border pt-4">
          {payment.tone === "warning" ? (
            <Link
              href={payment.href}
              className="flex items-center gap-2 rounded-sm text-[13px] font-semibold text-status-warning-fg outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <AlertCircle aria-hidden="true" className="size-4 shrink-0" />
              {payment.text}
            </Link>
          ) : (
            <p className="flex items-center gap-2 text-[13px] font-semibold text-status-success-fg">
              <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
              {payment.text}
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** What the timeline's dots mean. `colourOf` finishes "ringed in the …": "child’s colour". */
export function TimelineKey({
  cat,
  colourOf,
  pendingLabel,
  showNow = true,
}: {
  cat: CatIndex;
  colourOf: string;
  pendingLabel: string;
  /** The now line is only on the week timeline. */
  showNow?: boolean;
}) {
  const all: { mark: TimelineMark | "now"; label: string }[] = [
    { mark: "done", label: "Done" },
    { mark: "upcoming", label: `Coming up, ringed in the ${colourOf}` },
    { mark: "pending", label: pendingLabel },
    { mark: "missed", label: "Missed or cancelled" },
    { mark: "now", label: "The time right now" },
  ];
  const key = showNow ? all : all.filter((item) => item.mark !== "now");
  return (
    <section aria-labelledby="timeline-key" className="rounded-2xl border border-border bg-card px-5 py-4">
      <h2 id="timeline-key" className="sr-only">
        Key
      </h2>
      <ul className="flex flex-col gap-2.5 text-xs text-muted-foreground">
        {key.map((item) => (
          <li key={item.mark} className="flex items-center gap-2.5">
            <span aria-hidden="true" className="flex w-3.5 shrink-0 justify-center">
              <TimelineMarker mark={item.mark} cat={cat} />
            </span>
            {item.label}
          </li>
        ))}
      </ul>
    </section>
  );
}
