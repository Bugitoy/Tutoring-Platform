# Thanodi — Frontend Specification

> **For the coding agent (Cursor).** This is the single source of truth for building Thanodi's frontend.
> Read sections 0–4 before writing any code. Each screen in section 7 has a written spec. Screenshots,
> where they exist, are an extra reference. **If a screenshot and this text disagree, follow this text.**

**Product:** Thanodi, a video-first tutoring web app for Botswana (students, parents, tutors)
**Scope of this document:** frontend only (UI, routing, components, client state, mock data)
**Screens designed:** 28 (2 live-lesson screens + 11 student + 8 parent + 7 tutor)
**Last updated:** 22 October 2026

---

## Contents

0. [How to use this document](#0-how-to-use-this-document)
1. [What Thanodi is](#1-what-thanodi-is)
2. [Tech stack and project conventions](#2-tech-stack-and-project-conventions)
3. [Design system](#3-design-system)
4. [App shell and navigation](#4-app-shell-and-navigation)
5. [Roles and permissions](#5-roles-and-permissions)
6. [Route map and screen index](#6-route-map-and-screen-index)
7. [Screen specifications](#7-screen-specifications)
8. [Key flows (diagrams)](#8-key-flows-diagrams)
9. [Shared component inventory](#9-shared-component-inventory)
10. [Data model and mock data](#10-data-model-and-mock-data)
11. [Formatting, copy and localisation](#11-formatting-copy-and-localisation)
12. [Responsive behaviour](#12-responsive-behaviour)
13. [Accessibility](#13-accessibility)
14. [Performance and low-data design](#14-performance-and-low-data-design)
15. [Build order and acceptance checklist](#15-build-order-and-acceptance-checklist)
16. [Placeholders and open decisions](#16-placeholders-and-open-decisions)

---

## 0. How to use this document

### 0.1 Rules for the agent

1. **Build the UI against mock data first.** Do not connect Supabase, LiveKit or a payment
   provider yet. Put every read and write behind the functions in `src/lib/data/` (section 10.3),
   so real services can replace the mocks later without touching components.
2. **Use the design tokens in section 3. Never hard-code colours** in components. Every colour comes
   from a CSS variable or Tailwind token.
3. **Use shadcn/ui components** (Base UI base, Vega style) wherever one exists. Build custom
   components only for the ones listed in section 9.
4. **Navigation comes from one config** (`src/config/nav.ts`, section 4.3). Every page of a role must
   show the same sidebar. This was a real problem in early designs, so don't hand-write menus.
5. **Do not invent features** that aren't in this document. If something is unclear, leave a
   `// TODO(spec):` comment and pick the simplest option.
6. **Keep placeholders visible.** Values like `[PRICE]`, `[RATE]`, `[AMOUNT]`, `[PAYMENT PROVIDER]` and
   `[LIMIT]` are undecided business values. Render them from constants in `src/config/placeholders.ts`
   so they're easy to find and replace.
7. **Curricula and subjects come only from `src/lib/curricula.ts`.** Never type subject lists by hand.

### 0.2 Screenshots

Screenshots of the designs go in `docs/design/screens/` using the filenames in section 6.2. Each screen
section in section 7 links its image like this:

```md
![Student · My lessons](./design/screens/student-my-lessons.png)
```

If an image is missing, build from the written spec, the layout sketch and the tokens. The text is
complete without the images.

Every Mermaid diagram in this file also has a rendered PNG copy in `docs/diagrams/`, numbered in the
order it appears (`01-sitemap-student.png` … `12-entities.png`).

### 0.3 Reading the layout sketches

The layout sketches in section 7 use these conventions:

```
┌───┐  a card or panel          [Button]   a button        (•) ( )  radio options
│   │                            [▾ Select]  a select       [x] [ ]  checkboxes
└───┘                            ‹ ›         prev / next     ●━━○     a switch (on)
━━━━  progress bar               ( chip )    a pill / chip   ▒▒▒      image / video area
```

---

## 1. What Thanodi is

Thanodi ("dictionary" in Setswana) connects students in Botswana with tutors for **live one-to-one
video lessons** with a shared whiteboard. Parents follow their children's progress and pay. Students
can also find and pay for tutors themselves.

### 1.1 Who uses it

| Role | Who | Main jobs |
| --- | --- | --- |
| **Student** | Primary to A Level / IB learners. Older students may earn their own money. | Join lessons, read lesson summaries, study in Resources, ask the Community, find and book tutors, pay or ask a parent to pay |
| **Parent** | Pays for and supervises one or more children | See children's calendar and reports, find and book tutors, pay (including children's payment requests), message tutors, manage children's permissions |
| **Tutor** | Teachers, university students, specialists | Teach lessons, write after-class reports, set availability and prices, choose what they teach, share resources, track earnings |

### 1.2 Product principles (these affect UI decisions)

- **Video is the core, voice is the fallback.** The live lesson defaults to video. Voice-only and
  data-saver modes are always one tap away, because mobile data in Botswana is expensive.
- **Parents can see everything for under-18s.** Messages between a child and a tutor stay on the
  platform and are visible to the linked parent. Chats don't hide phone numbers, emails or links
  (a tutor could say a number out loud or write it on the whiteboard anyway); the community still
  blocks contact details in public questions and answers.
- **Card payments only (Visa/Mastercard)** in v1. Mobile money comes later.
- **Web-first, phone-friendly.** Tutors mostly use laptops, while students and parents often use
  phones. Every screen must work at 360px wide.
- **Botswana curricula first:** PSLE, JCE, BGCSE, BSSE, plus international IGCSE, IB and A Levels.

### 1.3 The demo cast (use these in mock data)

| Person | Role | Details |
| --- | --- | --- |
| **Neo Seretse** | Student | Form 4 · Secondary · Public · BGCSE. Takes Maths, Physics, Chemistry, Biology, English, Setswana, Geography. Has his own Visa debit card •••• 7310. |
| **Lesego Seretse** | Student | Standard 6 · Primary · PSLE (entire curriculum). Cannot book or pay herself. |
| **Masego Seretse** | Parent | Mother of Neo and Lesego. Visa •••• 4821 (default), Mastercard •••• 0937. Thanodi Plus subscriber. |
| **Ms. Kagiso Molefe** | Tutor | Maths teacher, 6 years. BGCSE/BSSE/JCE/IGCSE Maths. P150 per hour. Rating 4.9, 310 lessons. |
| **Thato Sebego** | Tutor | University engineering student. Physics, Science, BGCSE Maths. P90 per hour. |
| Boitumelo Kgosi, Onalenna Mosweu, Lorato Dintwe, Gofaone Nkwe, Refilwe Kgari | Tutors | Other tutors in search results (section 10.4) |

**"Today" in all mock data is Wednesday 22 October 2026**, in the Africa/Gaborone time zone.

---

## 2. Tech stack and project conventions

### 2.1 Stack

| Concern | Choice | Notes |
| --- | --- | --- |
| Framework | **Next.js (App Router)**, TypeScript | Created with `create-next-app`: Tailwind, ESLint, `src/` directory, `@/*` alias |
| Styling | **Tailwind CSS v4** | Tokens as CSS variables (section 3.8) |
| UI kit | **shadcn/ui**, base **Base UI**, style **Vega** | Components copied into `src/components/ui/` |
| Icons | **lucide-react** | 18px in nav, 16–22px elsewhere, stroke width 2 |
| Font | **Plus Jakarta Sans** via `next/font/google` | Weights 400, 500, 600, 700 |
| Charts | shadcn `chart` (Recharts) | Only used on Tutor · Earnings |
| Whiteboard | **Excalidraw** (`@excalidraw/excalidraw`) | Loaded with `next/dynamic`, client-only, lesson page only |
| Video | **LiveKit** (`livekit-client`, `@livekit/components-react`, `livekit-server-sdk`) | Replaced Stream (decided 4 Dec 2026). Without LiveKit keys, or with `?call=demo`, `VideoStage` shows the designed placeholders (section 7.1) |
| Backend (later) | Supabase | Not connected in this phase |
| Toasts | shadcn `sonner` | |
| Dates | `date-fns` + `date-fns-tz` | Time zone `Africa/Gaborone` |

### 2.2 Folder structure

```
src/
  app/
    layout.tsx                 # fonts, <Toaster/>, html lang="en"
    globals.css                # tokens (section 3.8)
    (auth)/login/page.tsx      # not designed yet (section 16)
    lesson/[lessonId]/page.tsx # live lesson room, full screen, no sidebar
    student/
      layout.tsx               # <AppShell role="student">
      lessons/page.tsx
      lessons/[lessonId]/page.tsx
      tutors/page.tsx
      tutors/[tutorId]/book/page.tsx
      resources/page.tsx         # Resources (section 7.6); /student/library redirects here
      community/page.tsx
      community/[questionId]/page.tsx
      community/leaderboard/page.tsx
      messages/page.tsx
      payments/page.tsx
      profile/page.tsx
    parent/
      layout.tsx               # <AppShell role="parent">
      page.tsx                 # Home
      calendar/page.tsx
      tutors/page.tsx
      tutors/[tutorId]/book/page.tsx
      reports/page.tsx
      messages/page.tsx
      payments/page.tsx
      profile/page.tsx
    tutor/
      layout.tsx               # <AppShell role="tutor">
      page.tsx                 # Today
      calendar/page.tsx
      students/page.tsx
      resources/page.tsx
      messages/page.tsx
      earnings/page.tsx
      profile/page.tsx
  components/
    ui/                        # shadcn (generated)
    shell/                     # AppShell, RoleSidebar, MobileNav, AccountChip, PageHeader
    shared/                    # StatusPill, StatCard, EmptyState, Avatar, SectionCard…
    lessons/                   # NextLessonHero, JoinLessonButton, HomeworkCard…
    calendar/                  # WeekTimeline, MonthView, WeekPhone, ViewSwitch
    resources/                 # StudyHelper
    tutors/                    # CurriculumFilter, TutorCard, TeachingPicker…
    booking/                   # SlotPicker, WhoPaysPicker, CardForm, OrderSummary…
    lesson-room/               # VideoStage, CallControls, QualitySwitch, Whiteboard…
    messages/                  # ThreadList, ChatThread, MessageBubble, LessonOfferCard…
    community/                 # QuestionCard, AnswerCard, PointsCard…
    payments/                  # SavedCards, PaymentHistoryTable…
  config/
    nav.ts                     # role menus (section 4.3)
    placeholders.ts            # [PRICE], [RATE]… (section 16)
  lib/
    curricula.ts               # provided file: curricula → categories → subjects
    data/                      # data-access functions (mock now, Supabase later)
    mock/                      # mock fixtures (section 10.4)
    format.ts                  # currency, dates, times (section 11)
    types.ts                   # domain types (section 10.2)
docs/
  FRONTEND_SPEC.md             # this file
  design/screens/*.png         # exported design screenshots
```

### 2.3 Conventions

- **Server Components by default.** Add `"use client"` only to interactive pieces such as filters,
  calendars, the lesson room, forms and switches.
- Page components fetch from `src/lib/data/*` (mock now) and pass plain props to client components.
- Use one component per file, named in PascalCase, with props typed using `type XProps = {…}`.
- Use Tailwind classes that map to tokens (`bg-primary`, `text-muted-foreground`,
  `bg-status-success-bg`…), not arbitrary hex values.
- Every interactive element is a real `<button>`, `<a>` or `<input>` (section 13).

---

## 3. Design system

The look is **calm, trustworthy and school-friendly**: a white card UI on a cool grey background,
one confident blue for actions, a sky-blue brand accent, and dark navy panels for "hero" information
such as the next lesson, your plan or your payout. The live lesson room is the only dark screen.

### 3.1 Colour tokens

#### Core

| Token | Hex | Used for |
| --- | --- | --- |
| `--background` | `#F5F7FA` | App page background |
| `--card` | `#FFFFFF` | Cards, sidebar, inputs |
| `--foreground` | `#0F172A` | Primary text, headings |
| `--text-secondary` | `#334155` | Body text in cards, labels |
| `--muted-foreground` | `#475569` | Secondary text, captions, inactive nav |
| `--text-faint` | `#64748B` | Disabled text, other-month dates |
| `--border` | `#E2E8F0` | Card and sidebar borders, dividers |
| `--input` | `#CBD5E1` | Input, select and secondary-button borders |
| `--divider-soft` | `#F1F5F9` | Row dividers inside cards, neutral chip background |
| `--surface-subtle` | `#F8FAFC` | Table headers, inset boxes inside cards |

#### Brand and action

| Token | Hex | Used for |
| --- | --- | --- |
| `--primary` | `#1D5FA8` | Primary buttons, links, active nav text, selected chip border |
| `--primary-hover` | `#164A84` | Link and button hover |
| `--primary-foreground` | `#FFFFFF` | Text on primary |
| `--accent` | `#E6F0FA` | Active nav background, selected chip background, info boxes |
| `--accent-foreground` | `#1D5FA8` | Text on accent |
| `--brand-sky` | `#75AADB` | Logo mark background, accent buttons on dark panels, eyebrow text on navy |
| `--brand-sky-foreground` | `#0B1220` | Text on brand-sky |
| `--navy` | `#0F172A` | "Hero" panels (next lesson, plan, payout, points) |
| `--navy-raised` | `#141C2B` | Inset box inside a navy panel |
| `--navy-border` | `#33445F` | Outline buttons on navy |
| `--on-navy` | `#E6EAF2` | Text on navy |
| `--on-navy-muted` | `#C9D2E0` / `#9AA6B8` | Secondary text on navy (two levels) |
| `--link-on-navy` | `#8CC2F0` | Links on navy |

#### Status (always pair a background with its foreground)

| Status | Background | Foreground | Examples |
| --- | --- | --- | --- |
| `success` | `#E3F4EC` | `#157F4F` | Done, Attended, Paid, Verified, Working, Homework done |
| `info` | `#E6F0FA` | `#1D5FA8` | Booked, Starts in…, Answered, My students |
| `warning` | `#FDF0DC` | `#92400E` | Report due, Homework due, Waiting for payment, Unanswered, In review |
| `danger` | `#FDECEC` | `#9F1239` | Missed |
| `neutral` | `#F1F5F9` | `#334155` | Confirmed, Refunded, Cancelled, Private, None set |
| `live` | `#3B1219` | `#FFB4BE` (dot `#F87171`) | "Live · 24:13" badge in the lesson room |

Two related accents:

- `--highlight-border: #E8A33D` is a 2px border on cards that need action, such as the after-class
  report, homework due and payment requests. The star rating icon also uses this colour.
- `--pending-dashed: #B45309` is a 1px **dashed** border for lessons waiting for payment on calendars.

#### Destructive

| Token | Hex | Used for |
| --- | --- | --- |
| `--destructive` | `#DC2626` | "Leave lesson", muted-mic state |

#### Category colours (calendars, avatars)

| Token | Hex (solid / light) | Meaning |
| --- | --- | --- |
| `--cat-1` | `#1D5FA8` / `#E6F0FA` | Maths; first child (Neo) |
| `--cat-2` | `#C2410C` / `#FBEADF` | Physics; second subject |
| `--cat-3` | `#6D28D9` / `#EFEDFF` | Second child (Lesego) |
| `--cat-4` | `#157F4F` / `#E3F4EC` | Extra subject |
| `--cat-5` | `#B45309` / `#FDF0DC` | Extra subject |

Assign subject colours in a stable order by subject (hash the subject id onto the palette) so a
subject always has the same colour. Assign child colours by the order children were added.

Avatar tints, used behind initials: `#D6E6F5`, `#FBE3C4`, `#DCEFE3`, `#E9E3F7`, `#F6D9D9`. Pick one by
hashing the user id.

#### Lesson room (dark theme, only on `/lesson/*`)

| Token | Hex | Used for |
| --- | --- | --- |
| `--room-bg` | `#0B1220` | Page background |
| `--room-panel` | `#141C2B` | Video area, segmented-control track |
| `--room-video` | `#1A2436` | Remote video placeholder |
| `--room-self` | `#24324A` | Self-view tile |
| `--room-control` | `#1E293B` | Control buttons, header divider |
| `--room-text` | `#E6EAF2` | Text |
| `--room-muted` | `#9AA6B8` | Secondary text |
| `--room-good` | `#7DD3A8` | Good connection, speaking ring |
| `--room-fair` | `#F2C14E` | Weak connection, reconnecting |

### 3.2 Typography

Use one family: **Plus Jakarta Sans**, with `system-ui, sans-serif` as the fallback.

| Style | Size / weight | Use |
| --- | --- | --- |
| Page title (h1) | 28px / 700 | One per page |
| Room title | 24px / 700 | Hero panel titles |
| Section title (h2) | 17px / 700 (16px in narrow side panels) | Card titles |
| Item title | 15–16px / 600–700 | Tutor name, lesson title |
| Body | 14–15px / 400–500, line-height 1.5–1.6 | Paragraphs |
| Label | 13px / 600, colour `--text-secondary` | Form labels (above the field) |
| Caption | 12–13px / 400–500, colour `--muted-foreground` | Meta lines such as "Wed 22 Oct · 60 min" |
| Eyebrow | 12px / 700, uppercase, letter-spacing 0.06–0.08em | "NEXT LESSON", "LESSON SUMMARY", filter group labels |
| Big number | 26–34px / 700 | Stat cards, totals, payout |

### 3.3 Spacing, radius, elevation

- **Spacing scale:** 4, 6, 8, 10, 12, 14, 16, 20, 24, 28, 32, 40px.
- **Page padding:** 32px top/bottom and 40px left/right on desktop; 16px on mobile.
- **Gaps:** 24px between major columns, 16–20px between cards, 12–14px inside cards.
- **Radius:**

  | Radius | Use |
  | --- | --- |
  | 6px | Small tags |
  | 8px | Small buttons, segmented items |
  | 10px | Buttons, inputs, nav items |
  | 12px | Large inputs, inner boxes |
  | 14px | List items |
  | 16px | Cards |
  | 20px | Hero panel |
  | 999px | Pills, chips, avatars |

  Set shadcn `--radius: 0.75rem`.
- **Elevation:** almost flat. Cards use a 1px border and no shadow. The only shadow is the selected
  segmented-control item: `0 1px 2px rgba(15,23,42,0.15)`.

### 3.4 Buttons

| Variant | Look | Height |
| --- | --- | --- |
| Primary | bg `--primary`, white text, 600 | 44px (48–52px for page-level CTAs) |
| Secondary | white bg, 1px `--input` border, `--foreground` text, 600 | 40–44px |
| Accent-on-navy | bg `--brand-sky`, text `--brand-sky-foreground`, 700 | 44–48px |
| Outline-on-navy | transparent, 1px `--navy-border`, `--on-navy` text | 44–48px |
| Destructive | bg `--destructive`, white | 52px (lesson room) |
| Link | `--primary`, 600, no underline, underline on hover | — |

The minimum tap target is **44×44px** everywhere.

### 3.5 Form controls

- **Inputs and selects:** 44–48px tall, radius 10–12px, 1px `--input` border, label above in label style.
- **Checkbox and radio:** 20px, `accent-color: var(--primary)`.
- **Selectable "tile" radio** (e.g. Attendance, Who's paying?): a bordered box. When selected it has a
  2px `--primary` border and an `--accent` background.
- **Switch:** 44×26px track and 20px knob, `--primary` when on and `--input` when off. A locked
  switch is shown at 55% opacity, `disabled`, with a hint explaining why.

### 3.6 Chips, pills, segmented controls

- **Filter chip / subject chip:** 34–36px tall, pill shape.
  - Off: 1px `--input` border, white background, `--text-secondary` text at weight 500.
  - On: 2px `--primary` border, `--accent` background, `--primary` text at weight 700, with `aria-pressed="true"`.
- **Status pill:** padding 5px 10px, 12px text at weight 700, using the status colours above.
- **Tag** (e.g. "BGCSE · Mathematics" on tutor cards): radius 6px, 12px text at weight 600, `--divider-soft`
  background. A matched tag uses the `info` colours.
- **Segmented control:** a `--divider-soft` track with radius 12px and 4px padding.
  - Items are 36–40px tall with radius 8px.
  - The active item has a white background, `--primary` text at weight 700 and the shadow from section 3.3.
  - Use shadcn `ToggleGroup` with `type="single"`.

### 3.7 Logo and icons

- **Logo mark (placeholder until a real logo exists):** a 32×32px square with radius 8px, `--brand-sky`
  background, and a bold "T" in `--brand-sky-foreground`. Next to it is the wordmark **Thanodi** at
  18px / 700.
- **Icons:** lucide-react, stroke width 2. Nav icons are 18px.

| Concept | Lucide icon |
| --- | --- |
| My lessons / video | `Video` |
| Find tutors | `Search` |
| Community | `Users` |
| Messages | `MessageSquare` |
| Payments | `CreditCard` |
| Home | `Home` |
| Calendar | `Calendar` |
| Reports | `FileText` |
| Today | `Clock` |
| Students | `Users` |
| Resources | `Folder` |
| Earnings | `Wallet` |
| Profile | `User` |
| Mic / muted | `Mic` / `MicOff` |
| Camera off | `VideoOff` |
| Share screen | `MonitorUp` |
| Leave | `PhoneOff` |
| Rating | `Star` (filled `#E8A33D`) |
| Verified tick | `Check` |
| Secure | `Lock` |
| Attach | `Paperclip` |
| Upload | `Upload` |

### 3.8 `globals.css` tokens (paste into the project)

This keeps shadcn's standard variable names and adds Thanodi's extra tokens. It uses Tailwind v4
`@theme inline` so each token becomes a utility class, for example `bg-status-success-bg`.

```css
@import "tailwindcss";

:root {
  --radius: 0.75rem;

  /* shadcn core */
  --background: #F5F7FA;
  --foreground: #0F172A;
  --card: #FFFFFF;
  --card-foreground: #0F172A;
  --popover: #FFFFFF;
  --popover-foreground: #0F172A;
  --primary: #1D5FA8;
  --primary-foreground: #FFFFFF;
  --secondary: #FFFFFF;
  --secondary-foreground: #0F172A;
  --muted: #F1F5F9;
  --muted-foreground: #475569;
  --accent: #E6F0FA;
  --accent-foreground: #1D5FA8;
  --destructive: #DC2626;
  --border: #E2E8F0;
  --input: #CBD5E1;
  --ring: #1D5FA8;

  /* Thanodi extras */
  --primary-hover: #164A84;
  --text-secondary: #334155;
  --text-faint: #64748B;
  --divider-soft: #F1F5F9;
  --surface-subtle: #F8FAFC;
  --brand-sky: #75AADB;
  --brand-sky-foreground: #0B1220;
  --navy: #0F172A;
  --navy-raised: #141C2B;
  --navy-border: #33445F;
  --on-navy: #E6EAF2;
  --on-navy-muted: #C9D2E0;
  --on-navy-faint: #9AA6B8;
  --link-on-navy: #8CC2F0;
  --highlight-border: #E8A33D;
  --pending-dashed: #B45309;

  --status-success-bg: #E3F4EC;  --status-success-fg: #157F4F;
  --status-info-bg: #E6F0FA;     --status-info-fg: #1D5FA8;
  --status-warning-bg: #FDF0DC;  --status-warning-fg: #92400E;
  --status-danger-bg: #FDECEC;   --status-danger-fg: #9F1239;
  --status-neutral-bg: #F1F5F9;  --status-neutral-fg: #334155;
  --status-live-bg: #3B1219;     --status-live-fg: #FFB4BE;  --status-live-dot: #F87171;

  --cat-1: #1D5FA8; --cat-1-light: #E6F0FA;
  --cat-2: #C2410C; --cat-2-light: #FBEADF;
  --cat-3: #6D28D9; --cat-3-light: #EFEDFF;
  --cat-4: #157F4F; --cat-4-light: #E3F4EC;
  --cat-5: #B45309; --cat-5-light: #FDF0DC;

  --room-bg: #0B1220;
  --room-panel: #141C2B;
  --room-video: #1A2436;
  --room-self: #24324A;
  --room-control: #1E293B;
  --room-text: #E6EAF2;
  --room-muted: #9AA6B8;
  --room-good: #7DD3A8;
  --room-fair: #F2C14E;
}

@theme inline {
  --font-sans: var(--font-jakarta), system-ui, sans-serif;
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 12px;
  --radius-xl: 16px;
  --radius-2xl: 20px;

  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-primary-hover: var(--primary-hover);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);

  --color-text-secondary: var(--text-secondary);
  --color-text-faint: var(--text-faint);
  --color-divider-soft: var(--divider-soft);
  --color-surface-subtle: var(--surface-subtle);
  --color-brand-sky: var(--brand-sky);
  --color-brand-sky-foreground: var(--brand-sky-foreground);
  --color-navy: var(--navy);
  --color-navy-raised: var(--navy-raised);
  --color-navy-border: var(--navy-border);
  --color-on-navy: var(--on-navy);
  --color-on-navy-muted: var(--on-navy-muted);
  --color-on-navy-faint: var(--on-navy-faint);
  --color-link-on-navy: var(--link-on-navy);
  --color-highlight-border: var(--highlight-border);
  --color-pending-dashed: var(--pending-dashed);

  --color-status-success-bg: var(--status-success-bg);
  --color-status-success-fg: var(--status-success-fg);
  --color-status-info-bg: var(--status-info-bg);
  --color-status-info-fg: var(--status-info-fg);
  --color-status-warning-bg: var(--status-warning-bg);
  --color-status-warning-fg: var(--status-warning-fg);
  --color-status-danger-bg: var(--status-danger-bg);
  --color-status-danger-fg: var(--status-danger-fg);
  --color-status-neutral-bg: var(--status-neutral-bg);
  --color-status-neutral-fg: var(--status-neutral-fg);
  --color-status-live-bg: var(--status-live-bg);
  --color-status-live-fg: var(--status-live-fg);
  --color-status-live-dot: var(--status-live-dot);

  --color-cat-1: var(--cat-1); --color-cat-1-light: var(--cat-1-light);
  --color-cat-2: var(--cat-2); --color-cat-2-light: var(--cat-2-light);
  --color-cat-3: var(--cat-3); --color-cat-3-light: var(--cat-3-light);
  --color-cat-4: var(--cat-4); --color-cat-4-light: var(--cat-4-light);
  --color-cat-5: var(--cat-5); --color-cat-5-light: var(--cat-5-light);

  --color-room-bg: var(--room-bg);
  --color-room-panel: var(--room-panel);
  --color-room-video: var(--room-video);
  --color-room-self: var(--room-self);
  --color-room-control: var(--room-control);
  --color-room-text: var(--room-text);
  --color-room-muted: var(--room-muted);
  --color-room-good: var(--room-good);
  --color-room-fair: var(--room-fair);
}

body { background: var(--background); color: var(--foreground); }
```

Load the font in `src/app/layout.tsx`:

```tsx
import { Plus_Jakarta_Sans } from "next/font/google";
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["400","500","600","700"], variable: "--font-jakarta" });
// <html lang="en" className={jakarta.variable}> <body className="font-sans antialiased">…
```

The designs are **light mode only** in v1. Do not add a dark mode toggle. The lesson room is dark by
design and uses the `room-*` tokens.

---

## 4. App shell and navigation

### 4.1 Layout

Every page except the live lesson room uses the same shell: a **fixed 240px sidebar on the left** and
a **scrolling content area on the right**.

```
┌──────────────────────┬────────────────────────────────────────────────────────────┐
│ [T] Thanodi          │  Page title (h1, 28/700)                     [Primary CTA] │
│ STUDENT              │  Subtitle (15, muted)                                      │
│                      │                                                            │
│ ▸ My lessons  ◀active│  ┌───────────────────────────────┐  ┌──────────────────┐  │
│   Find tutors        │  │ Main column (flex 3)          │  │ Side column      │  │
│   Resources          │  │ cards, lists, tables          │  │ (flex 2, ≥300px) │  │
│   Community          │  │                               │  │ help, summaries  │  │
│   Messages           │  └───────────────────────────────┘  └──────────────────┘  │
│   Payments           │                                                            │
│                      │  (columns wrap to one column below ~900px of content)      │
│ ──────────────────── │                                                            │
│ (NS) Neo Seretse     │                                                            │
│      Form 4 · BGCSE  │  ← account chip, links to the role's profile page          │
└──────────────────────┴────────────────────────────────────────────────────────────┘
   240px, white, 1px right border          padding 32px 40px, bg --background
```

**Sidebar anatomy, top to bottom:**

1. **Logo row:** logo mark and wordmark. Padding `0 8px 8px`.
2. **Role label:** `STUDENT` / `PARENT` / `TUTOR`, eyebrow style, coloured `--primary`, 20px below.
3. **Nav items:**
   - Height 44px, padding `0 12px`, radius 10px, gap 12px between icon and label, 4px between items.
   - Inactive: `--muted-foreground` text at weight 500.
   - Active: `--accent` background, `--primary` text at weight 600, `aria-current="page"`.
4. **Account chip** (pushed to the bottom with `margin-top: auto`):
   - Contents: a 36px initials avatar on `--accent`, the name at 14/600, and a subline at 12px muted.
   - Top border 1px `--border`.
   - It is a link to the role's profile page and gets the active style while you're on that page.
   - The tutor's chip links to Profile & pricing, which is also a nav item.

### 4.2 Sitemap

One tree per role. The menu items are in sidebar order, and arrows show the sub-pages reached from
each one. Both students and tutors open the **live lesson room** (`/lesson/[id]`), which has no sidebar.

**Student**

```mermaid
flowchart LR
  S(["Student shell<br/>/student"]) --> S1["My lessons<br/>(calendar)"]
  S --> S2["Find tutors"]
  S --> S3["Resources"]
  S --> S4["Community"]
  S --> S5["Messages"]
  S --> S6["Payments"]
  S -.-> S7["Profile<br/>(account chip)"]
  S1 --> S1a["Lesson summary"]
  S1 --> LR1[["Live lesson room"]]
  S2 --> S2a["Book & pay<br/>(who pays?)"]
  S4 --> S4a["Question"]
  S4 --> S4b["Leaderboard"]
```

**Parent**

```mermaid
flowchart LR
  P(["Parent shell<br/>/parent"]) --> P1["Home"]
  P --> P2["Calendar"]
  P --> P3["Find tutors"]
  P --> P4["Reports"]
  P --> P5["Messages"]
  P --> P6["Payments"]
  P -.-> P7["Profile<br/>(account chip)"]
  P1 -->|"Payment request:<br/>Review and pay"| P3a["Book & pay"]
  P3 --> P3a
```

When a student picks **"Ask parent to pay"** on their Book & pay page, the request appears on Parent · Home.

**Tutor**

```mermaid
flowchart LR
  T(["Tutor shell<br/>/tutor"]) --> T1["Today"]
  T --> T2["Calendar"]
  T --> T3["Students"]
  T --> T4["Resources"]
  T --> T5["Messages"]
  T --> T6["Earnings"]
  T --> T7["Profile & pricing<br/>(also account chip)"]
  T1 --> LR2[["Live lesson room"]]
```

### 4.3 Navigation config (single source of truth)

```ts
// src/config/nav.ts
import { Video, Search, Users, MessageSquare, CreditCard, Home, Calendar,
         FileText, Clock, Folder, Wallet, User, type LucideIcon } from "lucide-react";

export type Role = "student" | "parent" | "tutor";
export type NavItem = { label: string; href: string; icon: LucideIcon; match?: string[] };

export const NAV: Record<Role, NavItem[]> = {
  student: [
    { label: "My lessons",  href: "/student/lessons",   icon: Video },
    { label: "Find tutors", href: "/student/tutors",    icon: Search },
    { label: "Resources",   href: "/student/resources", icon: Folder },
    { label: "Community",   href: "/student/community", icon: Users },
    { label: "Messages",    href: "/student/messages",  icon: MessageSquare },
    { label: "Payments",    href: "/student/payments",  icon: CreditCard },
  ],
  parent: [
    { label: "Home",        href: "/parent",            icon: Home, match: ["/parent"] },
    { label: "Calendar",    href: "/parent/calendar",   icon: Calendar },
    { label: "Find tutors", href: "/parent/tutors",     icon: Search },
    { label: "Reports",     href: "/parent/reports",    icon: FileText },
    { label: "Messages",    href: "/parent/messages",   icon: MessageSquare },
    { label: "Payments",    href: "/parent/payments",   icon: CreditCard },
  ],
  tutor: [
    { label: "Today",             href: "/tutor",           icon: Clock, match: ["/tutor"] },
    { label: "Calendar",          href: "/tutor/calendar",  icon: Calendar },
    { label: "Students",          href: "/tutor/students",  icon: Users },
    { label: "Resources",         href: "/tutor/resources", icon: Folder },
    { label: "Messages",          href: "/tutor/messages",  icon: MessageSquare },
    { label: "Earnings",          href: "/tutor/earnings",  icon: Wallet },
    { label: "Profile & pricing", href: "/tutor/profile",   icon: User },
  ],
};

export const PROFILE_HREF: Record<Role, string> = {
  student: "/student/profile", parent: "/parent/profile", tutor: "/tutor/profile",
};
export const ROLE_LABEL: Record<Role, string> = { student: "STUDENT", parent: "PARENT", tutor: "TUTOR" };
```

**Active-item rule:** an item is active when the pathname starts with its `href`. The exceptions are
items with `match`: role home pages such as `/parent` and `/tutor` are active only on an exact match.
Sub-pages highlight their parent item, so `/student/community/leaderboard` highlights **Community**
and `/parent/tutors/123/book` highlights **Find tutors**.

### 4.4 Back links

Sub-pages show a back link above the title: 14/600, `--primary`, no underline, for example
"← Back to tutors", "← Back to my lessons" or "← Back to community".

---

## 5. Roles and permissions

These rules change what the UI shows. Implement them as small helper functions in
`src/lib/permissions.ts`, not as scattered `if`s.

| Capability | Student (secondary, permitted) | Student (primary) | Parent | Tutor |
| --- | --- | --- | --- | --- |
| Find tutors | ✅ (if the parent allowed it) | ❌ menu item hidden | ✅ | — |
| Pay with own card | ✅ (if allowed) | ❌ | ✅ | — |
| Ask parent to pay | ✅ (only if a parent is linked) | — | Receives requests | — |
| See child's messages with tutors | — | — | ✅ **always** for under-18s (locked switch) | — |
| Join a lesson | ✅ | ✅ (PIN login set by parent) | ❌ | ✅ |
| Write after-class report | — | — | — | ✅ |
| Community | ✅ | ✅ | — | ✅ (answers and verifies) |
| Manage child permissions | — | — | ✅ in Parent · Profile | — |

```ts
// src/lib/permissions.ts
export const canBook = (s: Student) => s.permissions.canBook;
export const canPayOwnCard = (s: Student) => s.permissions.canPayOwnCard && s.learningProfile.level !== "primary";
export const canAskParentToPay = (s: Student) => !!s.linkedParentId && s.permissions.canRequestParentPayment;
export const parentSeesMessages = (s: Student) => s.isUnder18 || s.permissions.parentSeesMessages;
```

When a student can't book (for example Lesego), hide **Find tutors** from the sidebar. Their
"+ Book a lesson" buttons become "Ask a parent to book", which sends a request.

---

## 6. Route map and screen index

### 6.1 Routes

| Route | Screen | Layout |
| --- | --- | --- |
| `/lesson/[lessonId]` | Live lesson (desktop and phone are one responsive page) | Full screen, dark, no sidebar |
| `/student/lessons` | My lessons (calendar) | Student shell |
| `/student/lessons/[lessonId]` | Lesson summary | Student shell |
| `/student/tutors` | Find tutors | Student shell |
| `/student/tutors/[tutorId]/book` | Book & pay (who pays?) | Student shell |
| `/student/resources` | Resources (old `/student/library` links redirect here) | Student shell |
| `/student/community` | Community feed | Student shell |
| `/student/community/[questionId]` | Question and answers | Student shell |
| `/student/community/leaderboard` | Leaderboard | Student shell |
| `/student/messages` | Messages | Student shell |
| `/student/payments` | Payments | Student shell |
| `/student/profile` | Profile | Student shell |
| `/parent` | Home | Parent shell |
| `/parent/calendar` | Calendar | Parent shell |
| `/parent/tutors` | Find tutors | Parent shell |
| `/parent/tutors/[tutorId]/book` | Book & pay | Parent shell |
| `/parent/reports` | Reports | Parent shell |
| `/parent/messages` | Messages | Parent shell |
| `/parent/payments` | Payments | Parent shell |
| `/parent/profile` | Profile | Parent shell |
| `/tutor` | Today | Tutor shell |
| `/tutor/calendar` | Calendar & availability | Tutor shell |
| `/tutor/students` | Students | Tutor shell |
| `/tutor/resources` | Resources | Tutor shell |
| `/tutor/messages` | Messages | Tutor shell |
| `/tutor/earnings` | Earnings | Tutor shell |
| `/tutor/profile` | Profile & pricing | Tutor shell |

Use query parameters for selected state, so links can be shared and the back button works:

| Parameter | Used on |
| --- | --- |
| `?date=2026-10-22` | Calendars |
| `?child=neo` | Parent pages |
| `?level=secondary&system=national&curriculum=bgcse&subject=mathematics` | Find tutors |
| `?thread=…` | Messages |
| `?tab=past_papers` | Resources tabs (Library's old `past-papers` still works) |
| `?view=week`, `?month=2026-11`, `?week=2026-10-19` | Student · My lessons |
| `?from=/student/resources` | Lesson summary: where its back link returns |
| `?helper=Quadratics, part 1` | Resources: opens the study helper on that topic |
| `?student=…` | Tutor · Students |

### 6.2 Screen index and screenshot filenames

Export each canvas board as a PNG to `docs/design/screens/<file>`.

| # | Role | Screen | Canvas board title | Screenshot file | Interactive in design |
| --- | --- | --- | --- | --- | --- |
| 1 | Shared | Live lesson (desktop) | Live lesson · desktop (video + whiteboard) | `lesson-room-desktop.png` | ✅ |
| 2 | Shared | Live lesson (phone) | Live lesson · phone | `lesson-room-phone.png` | |
| 3 | Student | My lessons | Student · My lessons (calendar) | `student-my-lessons.png` | ✅ |
| 4 | Student | Lesson summary | Student · Lesson summary | `student-lesson-summary.png` | |
| 5 | Student | Find tutors | Student · Find tutors (new filters) | `student-find-tutors.png` | ✅ |
| 6 | Student | Book & pay | Student · Book & pay (who pays?) | `student-book-pay.png` | |
| 7 | Student | Library (merged into Resources, section 7.6) | Student · Library | `student-library.png` | |
| 8 | Student | Community feed | Student · Community feed | `student-community.png` | |
| 9 | Student | Question | Student · Community question | `student-question.png` | |
| 10 | Student | Leaderboard | Student · Community leaderboard | `student-leaderboard.png` | |
| 11 | Student | Messages | Student · Messages | `student-messages.png` | |
| 12 | Student | Payments | Student · Payments | `student-payments.png` | |
| 13 | Student | Profile | Student · Profile | `student-profile.png` | |
| 14 | Parent | Home | Parent · Home | `parent-home.png` | |
| 15 | Parent | Calendar | Parent · Calendar | `parent-calendar.png` | ✅ |
| 16 | Parent | Find tutors | Parent · Find tutors (new filters) | `parent-find-tutors.png` | ✅ |
| 17 | Parent | Book & pay | Parent · Book & pay | `parent-book-pay.png` | |
| 18 | Parent | Reports | Parent · Reports | `parent-reports.png` | |
| 19 | Parent | Messages | Parent · Messages | `parent-messages.png` | |
| 20 | Parent | Payments | Parent · Payments | `parent-payments.png` | |
| 21 | Parent | Profile | Parent · Profile | `parent-profile.png` | |
| 22 | Tutor | Today | Tutor · Today | `tutor-today.png` | |
| 23 | Tutor | Calendar | Tutor · Calendar | `tutor-calendar.png` | |
| 24 | Tutor | Students | Tutor · Students | `tutor-students.png` | |
| 25 | Tutor | Resources | Tutor · Resources | `tutor-resources.png` | |
| 26 | Tutor | Messages | Tutor · Messages | `tutor-messages.png` | |
| 27 | Tutor | Earnings | Tutor · Earnings | `tutor-earnings.png` | |
| 28 | Tutor | Profile & pricing | Tutor · Profile & pricing | `tutor-profile.png` | ✅ |

---

## 7. Screen specifications

Each screen lists its **purpose**, **layout**, **content and components**, **interactions** and
**states**. Sample copy is in quotes. Use it as written unless it's a placeholder.

### Common states for every page

| State | Behaviour |
| --- | --- |
| **Loading** | Skeletons that match the final layout: grey `--divider-soft` blocks with the same radius. Never a full-page spinner. |
| **Empty** | `EmptyState` component: a short headline, one sentence and one action, inside a dashed `--input` border card. Example: "No lessons on this day." |
| **Error** | Inline card with "Something went wrong" and [Try again]. Toast for failed actions. |
| **Success** | Toast via sonner, e.g. "Report sent to Masego", "Lesson booked". |

---

### 7.1 Live lesson room — `/lesson/[lessonId]`

![Live lesson desktop](./design/screens/lesson-room-desktop.png)
![Live lesson phone](./design/screens/lesson-room-phone.png)

**Purpose:** a one-to-one video lesson with a shared whiteboard. This is the heart of the product, so
it must feel fast, clear and calm.

**Who:** the student and the tutor. Parents cannot join.

**Desktop layout** (dark, `--room-bg`, no sidebar):

```
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ [T] Thanodi │ Mathematics · Quadratic equations           (● Live · 24:13)            │
│             │ BGCSE syllabus · 1:1 lesson with Ms. Kagiso   [HD|Auto|Data saver]      │
│             │ Molefe                                        Auto quality · adjusts…   │
├──────────────────────────────────────────────┬───────────────────────────────────────┤
│ ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒ ┌──────────┐   │ [Whiteboard] [Chat · 2] [Lesson notes]│
│ ▒▒▒▒▒▒▒ REMOTE VIDEO ▒▒▒▒▒▒▒▒ │ SELF VIEW│   │ ✎ T ◻ 📈 │ ● ● ●   Saved to notes │
│ ▒▒▒▒▒▒▒ (tutor or student) ▒▒ │ You (Neo)│   │ ┌───────────────────────────────────┐ │
│ ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒ └──────────┘   │ │  grid-paper whiteboard (Excalidraw)│ │
│ ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒   │ │  x² − 5x + 6 = 0 …                 │ │
│ [🎤 Ms. Kagiso Molefe]      [▮▮▮ Good connection]│ └───────────────────────────────────┘ │
├──────────────────────────────────────────────┴───────────────────────────────────────┤
│   [🎤]  [📹]  [〰 Voice only]  [Share screen]  [Layout]  [Chat]  [Leave]              │
└──────────────────────────────────────────────────────────────────────────────────────┘
   video column: flex 999 1 560px, min-height 560     tools column: flex 1 1 40%, light
```

**Your layout** (the **Layout** button in the call controls, on phones too, where it's a square
button in the bottom row; `LayoutPicker`, `src/lib/roomLayout.ts`). A popover titled "Layout" ("Only your
screen changes.") offers three, each with a small picture of the room. It's each person's own choice,
kept in this browser (`thanodi:room-layout`); the other person's room doesn't change.
- **Side by side only where it really is** (a wide, landscape window, the `room-wide` variant:
  1280px and 5:4; `useSideBySideFits`, `layoutsFor`, `layoutOn`). On phones, tablets and smaller
  windows it would stack the video above the board, which is what board focus does, with the board
  bigger, so the popover offers only board focus and video focus there, and side by side saved (it's
  the default) shows as board focus. A 13" iPad Pro on its side (1366×1024) still has it. Nor on
  wide, short windows under 1312px (3:2 or wider, like a Nest Hub Max at 1280×800 or a 1280×720
  laptop window): board focus there already has the call in a column beside the board
  (`board-side`), which looked the same as side by side.
- **Side by side** (the default): as described below, by window shape. On a wide window there's a
  **bar between the video and the tools**: drag it (the video gets 30% to 75% of the width; 60% to
  start, kept in `thanodi:room-video-share`), or focus it and use the arrow keys (5% a step; Home and
  End for the limits); double-click resets it. It's a `role="separator"` labelled "Resize the video
  and the whiteboard". Dragging doesn't refit the board: the page stays in view.
  The two cameras are in **tiles of the same size** (`VideoStage` `stacked`): the other person's on
  top and yours below on a wide window, next to each other (theirs first) where the video is above
  the tools. Their tile has their name, the connection tag and the stage buttons (pop out, ⛶; on a
  phone, the quality badge and ⛶ in its top right); yours has "You (name)". Whoever is speaking gets
  a green ring. A shared screen goes back to the big stage with the small tiles (it needs the room),
  and so do voice only, video focus and video fullscreen.
- **Board focus:** the tools fill the room (header and call controls stay). Choosing it opens the
  Whiteboard tab, even if Chat or Lesson notes was showing. The call is in small
  tiles over the whiteboard (`BoardCallDock`, `place="room"`): the other person (or their shared
  screen, never cropped) on top and you below, the same size; drag them anywhere on the board with ✥
  (or focus it and use the arrow keys, Shift for bigger steps; they stay inside the board) or shrink
  them to a chip; **Fullscreen video**; **Pop out video**; new chat messages. They start at the **top
  right, just below the board's toolbar**. Where you drag them, and whether they're shrunk, is kept in
  this browser (`thanodi:room-dock`, `thanodi:room-dock-small`) and shared with the fullscreen board's
  tiles, so changing layout, going fullscreen or coming back to the lesson doesn't move them. The
  place is kept as a share of the room they can move in (`dockShare`), not pixels: dragged to the
  bottom right, they're bottom right on a board of any size. That's on windows at least **1312px**
  wide (the `board-roomy` variant), where an A4 landscape page at 100% leaves room beside it.
  **Narrower** (phones, tablets, smaller computer windows), floating tiles would cover the page, so
  the tiles don't float: they sit side by side, the same size, above the Whiteboard / Chat / Notes tabs
  (`CallStrip`, with a ⛶ on the other person's tile), so nothing covers the board. On a phone
  they share the width. On bigger screens their size follows the window's height, two across and
  centred, each up to half the width: big on a tall tablet (iPad mini upright 184px tall, iPad Air
  219px, Surface Pro 245px, iPad Pro 13" 277px), smaller on a short laptop or landscape tablet
  window (108-115px) so the board keeps its height. **A bar under the tiles** (a thin 56×4px line in
  `--room-control`, brighter on hover and `--brand-sky` while dragged or focused, in a 24px-tall area
  to grab; a `role="separator"` labelled "Resize the video") makes them bigger or smaller: drag it down or up,
  or focus it and use the arrow keys (2% of the screen's height a step; Home and End for the limits);
  double-click goes back to their own size. The size is the tiles' height as a share of the window's
  height, 8% to 40% (`STRIP_TILE`, kept in `thanodi:room-strip`), so it suits a phone or tablet either
  way up; they're as wide as 16:9 allows, two across at most, and taller than that once they're at
  full width, the video filling them, cropped at the sides.
  **Wide, short windows** below 1312px (at least 1024px wide and 3:2, like a Nest Hub; the
  `board-side` variant) have the tiles **stacked in a column beside the tools** instead, filling its
  height (`CallStrip` `direction="column"`, 22% of the window, 160-288px, until resized), since there the strip would take most of
  the board's height and floating tiles would still cover the page (the board fits the page to its
  width). **A bar between the board and the column** (the same thin line, 4×56px, in the gap between
  them, which is 16px to grab; a vertical `role="separator"` labelled "Resize the video") makes the
  column wider or narrower: drag it left or right, or focus it and use the arrow keys (left wider,
  right narrower, 2% of the screen's width a step; Home and End for the limits); double-click goes
  back to its own width. The width is a share of the window's (12% to 40%), saved in this browser
  (`thanodi:room-column`; `CALL_COLUMN`, `parseCallColumn`, `callColumnAt`, `callColumnAfterKey`).
  A phone on its side has it too. While the call isn't
  running, their tile says so ("Waiting for Ms. Molefe to join…"), with Rejoin when it helps. Small
  tiles get smaller video from LiveKit (adaptive stream), which saves data.
- **Video focus:** the video fills the room, with nothing over it. **Whiteboard** in the call
  controls (on phones too) opens the tools on the Whiteboard tab: on a large screen (1024px and up)
  beside the video, which gets narrower (half the room each to start), and Whiteboard, pressed
  while they're open, closes them again. Between them, the same **bar** as side by side: drag it, or
  focus it and use the arrow keys (5% a step; Home and End for the limits), so the video takes 30%
  to 70% of the width; double-click goes back to half. Saved in this browser apart from side by
  side's (`thanodi:room-focus-share`, `FOCUS_SHARE`), and kept when the tools close and open again; on phones and tablets they slide in from the right
  and cover the whole screen, so the page gets the full width (no strip of video is left beside
  it). × or Esc closes them. The Chat button opens them on the chat.
- The whiteboard is never reloaded by changing layout (it keeps its place in the page), and its page
  is fitted again to its new size. Side by side lets a tablet or computer page grow and scroll; board
  and video focus fit the window exactly.

**Video fullscreen** (⛶ at the bottom right of the video, or double-click the video; in board focus,
**Fullscreen video** on the call tile): the video and the call controls fill the browser window, not
the whole screen; Esc or the button brings the room back. The whiteboard's fullscreen and the video's
are never on together.

**Pop out video** (beside ⛶ on the video, and on the call tile; computers only, where the browser
offers picture-in-picture: Chrome, Edge, Safari): the other person's video (or shared screen) in a
small window that stays on top of your other tabs and windows, for looking at something else while
still seeing them. Pressed again ("Put the video back"), or closed, it comes back; changing layout
closes it.

**Layout by window shape** (the `room-wide` variant in `globals.css`), side by side:
- **Side by side** only when the window is at least **1280px wide and landscape (5:4 or wider)**. The
  tools column takes the width the bar leaves it (40% to start) and always matches the video's height.
- **Otherwise (640px and up) the tools go below the video**, as on phones. The video keeps a 16:9 shape,
  at most 36% of the window height and never more than the window height minus 560px (at least
  240px), and the tools fill the rest of the screen (at least 320px; shorter windows scroll). So a
  narrow or tall window never gets a thin whiteboard or empty space under it, and tablets (iPad mini
  768×1024 either way up, iPad Air 820×1180) fit without scrolling.
- **Header below ~1000px:** the title keeps at least 12rem; the live badge, quality switch and data
  note drop to a second row instead of squeezing it to "Ma…".
- **Controls below 1024px:** Share screen, Layout and Chat show only their icon (the label
  stays for screen readers and as a tooltip), so the controls fit one row on a tablet.
- Whiteboard, chat and notes are always the same size; a long chat scrolls inside.

**Component tree:**

```mermaid
flowchart TD
  Room["LessonRoomPage (client)"] --> Header["RoomHeader<br/>logo · lesson title · LiveBadge · QualitySwitch · DataNote"]
  Room --> Body["RoomBody (flex-wrap)"]
  Body --> Stage["VideoStage<br/>RemoteVideo · SelfView · NameTag · ConnectionBadge<br/>or VoiceOnlyStage"]
  Body --> Tools["LessonTools (Tabs)"]
  Tools --> WB["Whiteboard (Excalidraw, dynamic import)"]
  Tools --> Chat["LessonChat"]
  Tools --> Notes["LessonNotes"]
  Room --> Controls["CallControls<br/>Mic · Camera/Voice-only · Share screen · Layout · Chat · Leave"]
```

**Header:**
- Logo, a vertical divider, then the lesson title "Mathematics · Quadratic equations" (15/600) and a
  subline "BGCSE syllabus · 1:1 lesson with Ms. Kagiso Molefe" (13px `--room-muted`).
- On the right:
  - `LiveBadge`, a pill with the `live` colours, a dot and the elapsed time "Live · 24:13".
  - `QualitySwitch`, a segmented control **HD | Auto | Data saver** on a `--room-panel` track. The
    active item has a `--brand-sky` background and dark text.
  - A data note that changes with the selection:

    | Selection | Note |
    | --- | --- |
    | HD | "HD video · up to 3.2 GB per hour" |
    | Auto | "Auto quality · up to 1.4 GB per hour" |
    | Data saver | "Data saver · up to 420 MB per hour" |
    | Voice only | "Voice only · about 55 MB per hour" |

    These figures are **estimates** and live in a config constant (`DATA_ESTIMATES` in
    `src/config/room.ts`). They're upper bounds for both ways together, as a data plan counts them,
    measured with the dev-only `[call-stats]` console readout. You upload every level up to the one the
    other person watches (LiveKit keeps the lower ones ready for a quick step down), so you use less
    when they choose a lower mode, go voice only or turn their video off.
  - The mic uses LiveKit's speech setting (24 kbps), not its default music setting (48 kbps): about
    half the audio data in every mode, and voices stay clear.
  - While video is arriving, the note also says the size you're receiving now, as YouTube does:
    "Auto quality · 480p now · up to 1.4 GB per hour". It's read from the other person's video
    every 2 seconds and rounded to the nearest ladder level.
  - **Phones** (under 640px, and phones on their side) have no room for the segmented control or the
    note, so the header shows a **quality chip** after the timer instead (`QualityChip`): a 28px pill
    on `--room-control` reading "Auto ▾", "HD ▾", "Data saver ▾" or "Voice only ▾" ("Saver" and
    "Voice" under 380px wide, so the title keeps more room; `aria-label` "Video quality: …"). It opens
    a menu titled "Video quality" with HD, Auto and Data saver, each with its estimate under it
    ("up to 1.4 GB per hour") and a tick on the one in use, in a 160px menu (the tick sits beside the name, so the estimate runs under it). Below them, only what
    changes: the size arriving now ("Receiving 360p now"; hidden until video arrives).
    Picking one closes the menu. In voice only nothing is ticked, the note says "Voice only is on:
    picking a quality turns video back on.", and picking one does.
  - **Each mode is a ceiling on one quality ladder** (`QUALITY_LADDER`: 1080p, 720p, 480p, 360p,
    240p). Below its ceiling, video slides down when the connection drops and back up when it
    recovers. Your mode caps both what you send and what you receive.

    | Mode | Ceiling | Levels sent |
    | --- | --- | --- |
    | HD | 1080p on computers (as far as the webcam goes), 720p on phones | ceiling plus the next two levels down |
    | Auto | 720p | 720p · 480p · 360p |
    | Data saver | 480p | 480p · 240p (LiveKit sends a third level only from 960 px wide) |
    | Voice only | no video | none; the other person's video is paused |

  - **Starting quality:** someone who hasn't chosen one starts on Data saver when the browser reports
    mobile data (Android Chrome), and on Auto otherwise. Choosing a quality in the room saves it to
    the student's profile. Tutors follow the same starting rule. HD is only used when picked.

**Video stage (video mode):**
- The remote participant fills the area. Use a placeholder silhouette while there's no video (demo mode, joining, camera off).
- **Self view:** a 220×140 tile in the top-right corner with a 2px `--room-bg` border, labelled "You (Neo)".
- **Bottom-left name tag:** a mic icon in `--room-good` and the name, on `rgba(11,18,32,0.8)`.
- **Bottom-right connection badge:** a signal icon and LiveKit's measured connection quality:
  "Excellent connection" or "Good connection" (icon in `--room-good`), "Weak connection" or
  "Reconnecting…" (icon in `--room-fair`). Demo mode guesses from the browser's network estimate.
- **Weak-connection prompt:** if the connection stays weak for 15 seconds while video is on, a toast
  says "Your connection is weak." and, on a second line, "Switch to voice only?", with a **Switch to voice only** action. It
  shows once per weak spell and never switches by itself.

**Voice-only stage** (shown when "Switch to voice only" is on):
- Two 140px avatar circles with initials. The person speaking has a 4px `--room-good` ring and the
  label "Speaking"; the other shows "Listening".
- Text below: **"Voice-only mode"** and "Video is paused to save data. The whiteboard and chat keep
  working. Turn your camera back on any time."
- Switching to voice only also shows the quality data note "Voice only · about 55 MB per hour".
- Choosing any quality option turns video back on.
- **Screen sharing:** the other person's shared screen fills the stage, never cropped, with the tag
  "Ms. Molefe is sharing their screen" top left. Their camera moves to a small tile above your self
  view; on a phone only their tile shows. Your own share isn't shown back to you; the tag "You’re
  sharing your screen" says it's on. Stopping from the browser's own "Stop sharing" bar works the
  same as the button. Closing the picker without a choice does nothing; a share blocked by the
  computer says "Your computer blocked screen sharing. Allow it for your browser in system
  settings." Screens are sent sharp (up to 1080p) at 5 frames a second, capped at 500 kbps; a still
  screen uses about 100 kbps (about 45 MB per hour). Voice only pauses a shared screen too and says
  "Ms. Molefe is sharing their screen. Turn your camera back on to see it."
- Voice only is personal and immediate: it never asks the other person and never switches them.
  Their video area shows "Neo switched to voice only" under the silhouette until you turn video back
  on. The app sends the state over the call's data channel (topic `call-mode`) and sends it again
  when they join or rejoin.

**Tools column** (light, `--card`, radius 16px):
- Tabs: **Whiteboard**, **Chat · 2** (unread count), **Lesson notes**.
- **The whiteboard is Excalidraw with its own interface**, restyled in Thanodi's colours and font
  (`whiteboard.css`: its `--color-primary` variables, `--card` panels, `--border` borders). It's
  loaded with `dynamic(() => import(...), { ssr: false })`. Its colour palette can't be changed, so
  its own inks are used.
  - **Toolbar** (top): lock tool, hand, select, rectangle, diamond, ellipse, arrow, line, pen,
    text, image, eraser, and **More tools** (frame, web embed, laser pointer, Mermaid to
    Excalidraw). Excalidraw's AI text-to-diagram is left out: it needs Excalidraw's paid server.
  - **Style panel**, shown by Excalidraw while a drawing tool is picked or something is selected.
    It drops down under the tool you're using (Select, when something is selected), below the
    toolbar and its hint line and kept inside the board, rather than down the left over the
    working. It closes when you tap the board, and stays closed while you draw (also after a shape,
    when Excalidraw selects it). Tapping the tool you're using closes or opens it. It opens again
    when you pick a tool (toolbar or keyboard), or select something after deselecting. A long panel scrolls without a scroll bar. Phones
    and narrow tablets keep Excalidraw's own
    palette button and pop-up. In it: stroke and fill colours,
    fill style, stroke width and style (solid, dashed, dotted), sloppiness, edges, arrowheads and
    arrow type (straight, curved, elbow), font and alignment for text, opacity, layers, align and
    distribute, duplicate, delete, group, link and lock.
  - **Menu** (☰): **Open file…** (Ctrl+O; opens a PDF, a photo or a saved board in a **new
    section**, below, instead of Excalidraw's Open, which replaced the board), **Save board** (the section you're
    in as a `.excalidraw` file, downloaded straight away, to open again in a later lesson; renamed so
    it isn't taken for the PDF), **Export section…** (Ctrl+Shift+E; the Export dialog, below, instead of Excalidraw's
    Export image), **Documents**, **Assets**, find on canvas, **Reset the canvas**, dark theme, and
    canvas background. (Graph paper is no longer a switch here: each section has its paper, below.)
    **Reset the canvas** asks first in the app's own dialog (Excalidraw's didn't match the theme):
    "Reset the canvas?" / "Everything drawn in “Maths Paper 2, Nov 2024” is deleted for both of you
    (left out for a private section). Uploaded pages stay, and Undo brings it back." with **Cancel**
    and **Reset canvas** (destructive). It clears only the section you're on and keeps its uploaded
    pages, its page count, size and paper; Excalidraw's own also deleted the uploaded pages. Hidden
    for a student whose board is locked or hidden, and taken out of Excalidraw's command palette.
    On every screen, a click or tap anywhere outside the menu closes it, as ☰ again does
    (Excalidraw's own stayed open on a click on the board with Select). A tap on the board only
    closes it: the pen doesn't leave a dot.
  - **Footer:** zoom out, zoom level, zoom in, undo and redo on the left; on the right, a small
    white pill, the ? button's height, with a cloud-and-tick icon and "Saved to lesson notes" (a
    spinner and "Saving…" while saving), then **?**, which opens Help (keyboard shortcuts) and isn't
    repeated in the menu. Phones get Excalidraw's compact layout, with no footer.
  - **Right-click menu** (long-press on touch): placed against the window like a normal
    right-click menu, so it can reach past the board's edges; it opens upwards when there's no room
    below and always fits on screen. (Excalidraw's own fitting assumes the board starts at the top
    of the page; with ours lower down, the menu ran off the bottom and scrolled the board out of
    place.) The board can't be scrolled inside its card (`overflow: clip`).
  - **The side panel** has three tabs, icons only (named in their tooltips and for screen readers):
    **Find on canvas**, **Assets** and **Documents** (Stage 5d.2, below). **Assets** is Excalidraw's
    Library, renamed so it isn't confused with Resources (or the old Library page): your own shapes, and
    "Browse libraries" for community ones. The menu's **Documents** and **Assets** open the panel on
    that tab; **Find on canvas** (also Ctrl+F) on its Search tab. Excalidraw's separate Library
    button is hidden: the menu has it.
  - **Pinning the panel:** its pin button keeps it beside the board, for people who use the panel
    a lot, with no extra buttons on the board. It can be pinned when the board is wider than 900 px
    (`PIN_PANEL_FROM_PX`; Excalidraw's own 1229 px would rule out most laptops inside the lesson
    card). The pin is remembered in this browser (`thanodi:whiteboard-pinned-panel`): next lesson
    the panel opens pinned on the tab you left it on, or, if you closed it, opens pinned from the
    menu. Unpinning forgets it. On a narrower board the pin is kept but the panel doesn't open by
    itself.
  - Phones and narrow tablets get Excalidraw's compact touch layout (toolbar at the top, menu,
    style and undo at the bottom).
- The board opens on the pen, showing its first page.
- **Sections and pages** (`src/lib/sections.ts`, `SectionBar`, `SheetOverlay`), like OneNote: the
  tabs under the board are **sections**, and **each section is its own board**. Only the section
  you're in is on Excalidraw's canvas; the others wait in the `BoardStore`, and going to a section
  swaps its elements in. Excalidraw's Frame tool is just a frame.
  - The lesson's starting board is section 1, one A4 landscape page, named after the lesson topic
    ("Quadratic equations"); a lesson without one starts with an empty "Section 1".
  - **Pages:** a section's pages are stacked downwards on a **plain grey desk**, 40 px apart, all
    the section's size. Each has a small **"Page 2 of 3 ⋯"** label under it (when the gap is tall
    enough on screen), whose menu has **Delete page**. **+ Add page** sits under the last page, and
    is also in the section's ⋯ menu (a phone's board is too short to show it often). Up to 50 pages.
  - **Cut off at the edge:** the desk is solid and lies over the drawing (an SVG with a hole per
    page, under Excalidraw's selection and toolbar), so anything past a page's edge, or in the gap
    between pages, is hidden but not deleted; while selected, its outline still shows, so it can be
    dragged back. The paper only shows on the pages. Each page has a thin edge and a soft shadow.
  - **Endless** sections have no pages, desk or edges: the open board, for brainstorming and big
    diagrams. Going to one shows its drawing (or its start, when empty). Excalidraw's "Scroll back
    to content" only shows in Endless sections.
  - **Section bar** under the board: a tab per section, in the order they were added; the one you're
    in is highlighted (`aria-current="page"`) and scrolled into sight, and the other person's
    section has a small dot in their pointer's colour ("Ms. Molefe is in this section"). A section
    you haven't renamed is "Section n" for its place in the bar.
  - Tapping a tab goes to that section's first page: its width fits the board, between 60% and 100%
    zoom, and you see its top just under the toolbar. On a narrow board, or for a very wide page,
    it's shown from its left edge.
  - **Which page you're on** is the one filling most of the board's height, updated as you scroll.
  - **Kept in view, like a document** (`clampScroll`): in a section with pages you can't scroll
    away from them, whether by wheel, the hand tool, zooming or resizing. Across, pages narrower than
    the board are centred and don't move; wider ones (zoomed in) scroll only until each edge is
    24 px from the board's side. Down, the first page's top stops just under the toolbar (96 px)
    and the last page's bottom 120 px above the board's bottom, leaving room for its label and
    **+ Add page** above the zoom and undo buttons. Zoomed out until every page fits, the pages stay
    put: centred, at the top. Endless sections scroll freely.
  - **+ Add section** (just **+** on phones) opens a small **New section** panel: **A4 landscape**
    (800 × 566, the default), **A4 portrait** (566 × 800), **Square** (700 × 700), **Custom** (each
    page's width × height, from 300 to 3000; out of range disables the button) or **Endless**; then
    its **Paper** (Blank, Lined, Graph) and, for lined or graph paper, **Line spacing** or **Square
    size** (Small, Medium, Large). Each group has a small visible heading. Above the Add button, a
    **preview** (`PaperPreview`): the page on the grey desk, to scale, with its paper, so a smaller
    spacing shows more lines or squares; an Endless section's paper fills it, with no page edge
    (`role="img"`, labelled "Preview: A4 landscape page on lined paper, large line spacing"). On a
    short screen the panel scrolls. It starts on the kind and
    paper you picked last (kept in this browser, `thanodi:whiteboard-section-choice`; changing a
    section's paper from its ⋯ counts too), so adding another is one more tap: "Add another A4
    landscape section". The new section goes at
    the end of the bar, with one empty page, and you go to it.
  - **⋯** on the current section: **Rename** (or double-click the tab; up to 40 characters), **Add
    page**, **Paper ›** (shows the current one, "Graph, medium"; a submenu of Blank / Lined / Graph
    and, unless blank, Small / Medium / Large with their sizes in px), **Export…** (below) and **Delete section**. Deleting a section with anything in it asks first ("Everything in
    this section, on all its pages, is deleted for both of you. You'll have 10 seconds to undo it.").
    Ctrl+Z can't bring a section back, so a toast ("“Question 2” deleted") has an **Undo** button for
    10 seconds. The last section can't be deleted. After deleting, you see the section before it.
  - **Deleting a page:** everything on it goes, and what's below moves up a page (an element belongs
    to the page its top is on; a label in a shape goes with its shape). It asks first if anything
    is on it ("Everything on this page is deleted for both of you, and the pages below move up"),
    and its toast ("Page 2 of “Quadratic equations” deleted") has **Undo** for 10 seconds. A
    section's last page can't be deleted.
  - **Undo is per visit:** Ctrl+Z works as usual in the section you're in, and starts afresh when you
    go to another section (Excalidraw's undo can't follow elements swapped in and out). Excalidraw's
    Undo button is refreshed then (clearing its history doesn't tell it).
  - **Save board, Reset the canvas and Find on canvas** work on the section you're in; Open file
    adds a section.
  - Not yet: small section previews in the bar.
- **The board's floating buttons** (☰ menu, zoom, undo and redo, ?) are white, without a border, with
  a soft shadow, like the main toolbar (Excalidraw's own lavender-grey looked washed out on the
  desk). Disabled undo and redo stay pale.
- **Fullscreen** (⛶ at the right end of the section bar; `useFullscreen`, `BoardCallDock`): the board
  and its section bar fill the **browser window** (the Thanodi tab), not the whole screen: no
  browser fullscreen, so your other tabs and windows stay where they are. Esc or the button brings
  the room back (Esc is left alone while you're typing, or when a menu or dialog uses it to close),
  and the page you're on is fitted to the new size each way. Your own choice: the other person's room doesn't change.
  - **The call stays with you:** a floating tile of the other person (their camera, or their shared
    screen; their initials with a green speaking ring when there's no video or in voice only) with
    one of you below it, the same size, starting at the top right below the toolbar (or where you last
    put them, in any layout); with **mic**, **camera off**
    (disabled in voice only), **pop out video**, **✥ move** (drag it anywhere on the board, or use
    the arrow keys; it stays inside the board, also when the window gets smaller) and **shrink** (to
    a chip with their initials and name). While the call isn't running, the tile says so.
  - **Chat:** new messages show a "Chat · n" badge above the tile; tapping it leaves fullscreen and
    opens the chat.
  - **Following:** the student's board goes to whichever section the tutor moves to, including one
    the tutor just added, and to the page the tutor is on within it (also one just added). If the
    student looks at another page or section, **Back to Ms. Molefe's page** ("Back" on phones)
    appears in the bar and following pauses until the student is on the tutor's page again. If the
    tutor deletes the section you're in, you go to the section before it; Undo brings you both back.
    The tutor's board never moves on its own. A student joining or rejoining lands on the tutor's
    page. With **Follow me** off (board controls, below) the student moves freely, with no Back
    button; turning it back on brings the student to the tutor's page.
- **Board controls** (the tutor's board only; Stage 5c.4). The student sees what's happening, never
  the controls.
  - **Board controls** in the tutor's section bar (`SlidersHorizontal`; "Board controls" from 768px,
    the icon only below) opens a menu headed "Neo's board" with three ticks, each with a line
    saying what it does: **Lock the board** ("They can look and scroll, but not draw"), **Hide the
    board from Neo** ("Their board is covered; what you draw waits") and **Follow me** ("Their
    board goes to the page you're on", on by default). The menu stays open while ticking. The
    button turns `--accent` with a lock and a crossed-out eye while those are on, so the tutor
    doesn't forget them. They're kept in the tutor's tab through a reload (`sessionStorage`,
    `thanodi:board-controls:<lesson id>`).
  - **Locked:** the student's board is in Excalidraw's view mode (look, scroll, zoom; no toolbar),
    with a pill at the top, "Ms. Molefe has locked the board" (`Lock`). The section bar loses +, the
    section's ⋯ keeps only **Export…**, pages lose + Add page and their ⋯; sections can still be
    visited.
  - **Hidden:** the student's board and section bar are covered (`--muted`, a crossed-out eye, "Ms.
    Molefe has hidden the board for a moment", "It'll be back when they show it again."), under
    the call tiles floating on the board. What was there is covered, not erased.
  - **Private sections:** + has a **Private** tick for the tutor ("Only you see it, until you show
    it to Neo. Good for a question or an answer."; the button reads "Add private … section"), and
    the section's ⋯ has **Make private** or **Show to Neo**. A private tab has a crossed-out eye
    (`EyeOff`) and its tooltip says only you can see it; unnamed ones are "Private 1", counted
    apart, so shared sections have the same names on both boards. In a private section, **Show to
    Neo** (primary) sits in the bar. Showing it sends the section and everything in it, and the
    student goes to it if following. While the tutor is in a private section, the student stays
    where they are and the bar says "Ms. Molefe is preparing a page" (`PencilLine`; "Preparing…" on
    phones). Making a shared section private takes it off the student's board until it's shown.
    The last section the student has can't be made private or deleted.
- **Export** (Stage 5c.5; `src/lib/boardExport.ts`, tested; `exportBoard.ts`, `ExportDialog`):
  - **A section's ⋯ → Export…** (or ☰ → Export section…, or Ctrl+Shift+E, which Excalidraw used for
    Export image) opens **Export "Quadratic equations"** (an Endless section's adds "Everything drawn in
    this section, with a small margin."). Three groups of compact tiles, each with a small heading:
    - **Pages** (sections with more than one page): **All n** (the default), **This page (2)**, or
      **Choose…**, which shows a tick per page (the page you're on ticked to start).
    - **As:** **PDF** (default; "One PDF page for each page. A4 pages print at real A4."), **PNG
      image** (one page: a PNG file; several: "An image for each page, together in one zip file",
      "Quadratic equations - Page 2.png" and so on, stored as they are since PNGs are already
      compressed), or **Copy image** ("Paste it into WhatsApp Web, a document or the chat"; only
      where the browser can put an image on the clipboard, which holds one image, so several pages
      come one under another on the desk's grey; a toast says "Copied").
    - **Background** (not on blank paper): **With graph paper** or **With lined paper** (the
      default), or **Plain white**.
    - The button says what it does: "Download PDF", "Download PNG", "Download 3 PNGs (zip)", "Copy
      pages 1–2"; it shows a spinner while working, and the dialog closes when it's done. If it fails it stays open with a
      message (for Copy: "Try Download PNG instead").
    - On phones the tiles wrap onto a second line; the dialog scrolls when it's taller than the screen.
  - **Sizes:** A4 pages become real A4 (841.89 × 595.28 pt), so they print properly; square and custom
    pages keep their size at the same scale, so writing is the same size on every page. An Endless
    section is one page fitted to its drawing, with a 32 px margin (an empty one is an A4 landscape
    page). Images are 2 pixels per board pixel, less for something very big (within 8192 px a side
    and 16 million pixels, Safari's limits).
  - **Stops at the page edge,** as the board does: each page is Excalidraw's own export of a frame the
    page's size, so anything past its edge is cut off. Paper is drawn under the drawing in the
    board's colours (graph paper's dashed squares and bolder line every 5, lined paper's lines and red
    margin), always light, even in the dark theme.
  - **Names:** "Mathematics · Quadratics, part 2 - Quadratic equations.pdf" (or .png, .zip); some
    pages add "- Page 2" or "- Pages 1, 3 and 4". The PDF's title matches.
  - The PDF is made with **pdf-lib** and the zip with **fflate**, each loaded only when needed.
  - No whole-lesson PDF (dropped 5 Dec 2026): export each section instead.
  - A document's pages (below) are part of each page, so exporting gives the paper with the working
    on it, to send to a parent as a marked paper.
- **Uploads: past papers, worksheets and photos** (Stage 5d.1; `src/lib/boardDocuments.ts`, tested;
  `boardUploads.ts`, `PagePickerDialog`). Both people can upload; a locked or hidden student can't.
  - **Where:** in the + panel, under the Add button, "or" and an outline **Upload PDF or photo**
    button (`Upload` icon), with "A past paper or a photo of a worksheet opens in its own section, to
    write on." under it. With the tutor's **Private** ticked it reads **Upload private PDF or photo**.
    A PDF or a saved board **dropped on the board** opens the same way (private if you're in a private
    section); a photo dropped on the board, or added with Excalidraw's image tool, still goes on the
    page you're on.
  - **Each upload opens in a new section,** at the end of the bar, named after the file without its
    extension ("Maths Paper 2, Nov 2024"; underscores become spaces), and you go to it; the student
    follows as usual. Nothing on the board is replaced. Its paper is blank.
  - **A PDF:** one board page per chosen PDF page, the section the shape of its first with its long
    side 800 (an A4 paper is A4 portrait, 566 × 800); a page of another shape is fitted to its page,
    centred. A toast says "Opening “Maths Paper 2, Nov 2024”…", then "page 2 of 12" as the pages are
    drawn; the first shows as soon as it's ready. A damaged or password-protected PDF: "Couldn't open
    “…”. It may be damaged or protected with a password."
  - **Choose pages** (any PDF of more than one page; a one-page PDF opens straight away;
    `PagePickerDialog`): "“Maths Paper 2, Nov 2024” has 12 pages. Tap a page to leave it out or bring
    it back."
    - The dialog is up to 896px wide (from 1024px) and at most 44rem (704px) tall; on a screen 56rem
      (896px) tall or more it grows with the screen, 6rem from the top and bottom, up to 58rem (928px).
      The pages scroll inside it, with no scrollbar showing.
    - A grid of page previews (3 across on phones, 4 from 640px, 5 from 768px, 6 from 1024px), each with its number
      under it and a round tick in its corner. All are ticked to start, the first 50 of a longer PDF
      (a section's limit). An unticked page is paler, with an empty circle. Tap a page to tick or untick it.
    - A **Pages** box shows the ticked pages ("1-3, 7") and takes typed ones the same way (numbers
      and ranges, by commas or spaces); **Select all** and **Clear** beside it.
    - The previews are drawn on this device (no data), about 120px wide, only as they scroll near
      the screen, one at a time; a PDF of 60 pages or more drops those scrolled away, so a 300-page
      pack never holds more than a screenful. Until drawn, a page shows its number on a white sheet.
    - Under the grid: "4 of 55 pages", "Tick the pages to open.", "A section holds up to 50 pages:
      leave out 5.", or "Type pages from 1 to 55, like 1-3, 7." for a typing mistake (in red).
    - **Cancel**, and **Open all 12 pages** / **Open 3 pages** (off with none ticked, or over 50).
  - **Only the chosen pages are sent:** for some of a PDF's pages, a smaller PDF of just those is
    made (pdf-lib) and sent instead (3 pages of a 15 MB pack might be under 1 MB); if that fails, the
    whole PDF goes. What's sent can be up to 20 MB ("The pages come to 34 MB, and up to 20 MB can be
    shared. Choose fewer pages."); a PDF up to 100 MB can be opened to choose from.
  - **A photo:** a one-page section the photo's shape (long side 800; its short side at least 300),
    the photo shrunk to at most 1600 px on its long side, as a JPEG, before it's sent.
  - **The page's background:** each page's picture is an image locked under the drawing, so it can't
    be selected, moved or rubbed out (Select all and the eraser pass over it); if someone uses
    Excalidraw's Unlock all, it's locked again. Both people write over it with the normal tools. It
    stays light in the dark theme. Deleting a page takes its picture with it.
  - **Sending:** a photo goes to the other person as a board image, as before. A PDF goes once, as a
    file over the call (LiveKit's `sendFile`, topic `board-document`), when its pages are first in a
    section the other person may see, and again to someone joining; each side draws its pages itself
    with **pdf.js** (legacy build, for older phones; loaded only when a PDF is opened) at twice the
    board's size, so writing over them stays sharp. A page's picture has the same id on both boards
    (`pdf-<document>-<page>`), so it's never sent as an image. Until the PDF arrives, a page shows
    Excalidraw's image placeholder.
  - **Private:** the tutor's private upload stays on the tutor's board, PDF included, until **Show
    to Neo**, which sends the section, its pages and the PDF.
  - **Open file** (☰, Ctrl+O, or a `.excalidraw` file dropped on the board) opens a saved
    board in a new section: as it was saved by Save board (its name, pages, size and paper are
    written into the file, `thanodiSection`), or an Endless section named after the file for one
    saved elsewhere. Its elements get new ids (labels, arrows and frames stay joined), so the same
    file opened twice makes two separate sections; a saved document's page pictures come back as
    ordinary images.
  - Until there's a backend, the PDFs on the board live only in the lesson (if both people leave,
    the board starts again); Documents, below, keeps your uploads to open again.
  - Later, with the backend: **Add to lesson notes**, and attach the PDF to the after-class report.
- **Documents** (Stage 5d.2; ☰ → Documents, or the panel's third tab; `DocumentsPanel`): the PDFs and
  photos you can bring onto the board, newest first.
  - **The tutor's:** their lesson uploads and their Resources ("My resources").
  - **The student's:** their own lesson uploads and the files their tutors shared with them, in
    Messages or during a lesson (as in Resources → My documents: "From Ms. Kagiso Molefe · 20
    questions with answers"). Lesson notes aren't listed.
  - **Each entry:** a preview of the first page (44×56, on white), the name (two lines at most), "3
    pages · 20 Oct" ("Photo" for a photo; the year only when it isn't this year's, in Botswana
    time), and where it's from ("My resources", "Uploaded on this device", or the tutor's line).
  - **Search documents** at the top: every word typed, in any order, in the name or that line,
    ignoring case and accents. "No documents match “zzz”" when nothing does; with nothing at all, "No
    documents yet: PDFs and photos you upload in lessons appear here, ready to open again."
  - **Tapping one** opens it in a new section, as an upload: a PDF of more than one page asks which
    pages. It opens private when you're in a private section (as a dropped file does). The panel
    closes, unless it's pinned. A student's board that's locked or hidden can't open them ("Documents
    open once your tutor unlocks the board.").
  - **Your uploads** (Open file, + → Upload, or a dropped file; PDFs and photos, not saved boards)
    are kept in this browser (IndexedDB, `thanodi-documents`), per person: the file as it was
    uploaded, so its pages can be chosen again, with its first page's preview and page count. The
    same file again (same name and size) is kept once; past 40 the oldest go. A bin (shown when you
    point at the entry on a computer, always on touch) takes one out ("Removed “Worksheet photo” from
    Documents. Sections it’s open in keep it." with **Undo**).
  - **Until there's a backend:** uploads stay on the device they were made on, and the library's
    documents open sample files (`public/samples`, made by `scripts/make-sample-documents.mjs`);
    documents with no sample file aren't listed. With the backend, uploads are stored with the lesson
    and every document has a file.
- **Paper** belongs to the section (`paper` and `density` on its record), so both people see the
  same, and either can change it; all its pages use it. New sections, and the lesson's first
  section, are on medium graph paper until you pick another.
  - **Graph:** Excalidraw's grid, 16, 24 or 32 px squares with a bolder line every 5; shapes snap to
    the squares. Excalidraw's own grid shortcut (Ctrl+') doesn't change it: the section's paper is
    put back. (The grid starts from the board's origin, so a page below the first may not start
    exactly on a square.)
  - **Lined:** a light blue line every 24, 32 or 40 px, two blank lines at each page's top, and a
    red margin line 64 px from its left edge, like an exercise book. Drawn by `SheetOverlay` over
    the drawing and blended into it (multiply; screen in the dark theme), so strokes keep their
    colour; moves with scrolling and zooming; left out when zoomed out so far that the lines would
    be under 5 px apart (the margin stays).
  - **Blank:** neither.
  - The paper only shows on the pages (the desk covers the rest), and across the whole board in an
    Endless section (its margin 64 px right of where its first page would be).
- **Shared with the other person:** every section and everything in it (images, embeds, frames,
  Mermaid diagrams, library shapes), adding, renaming and deleting sections and pages, the canvas
  background, opening a saved board, and clearing the board.
  Each section's paper too.
  **Your own:** dark theme, zoom and your library.
- **The other person's pointer** is drawn by Excalidraw as a collaborator: an arrow with their
  name ("Ms. Molefe"), and their **laser pointer trail** when they use it. It's hidden until they
  move over the board, when their pointer leaves it or they leave the lesson, and while they're in
  another section. Excalidraw picks a collaborator's colour from their id; the id used comes out a
  light Thanodi blue. (Demo mode:
  fixed beside the working.)
- **Web embeds:** Excalidraw's own list (YouTube, Vimeo, Figma and others), plus Desmos, GeoGebra
  and PhET simulations. Each person's embed runs on its own: moving it is shared, using it isn't.
- **Library:** kept in your browser (`localStorage`). "Browse libraries" opens
  libraries.excalidraw.com in a new tab, and "Add to Excalidraw" there sends that tab to
  `/whiteboard-library`. That page passes the library to your lesson tab, which asks you to confirm
  and adds it, so the lesson isn't opened twice.
- **No command palette:** its dialog isn't in Excalidraw's package (only on excalidraw.com), so
  its menu item did nothing and is left out.
- Not yet: lasso selection. It's only in Excalidraw's pre-release builds, not the stable 0.18.1.

**Live whiteboard** (`src/lib/board.ts`, `useBoardSync`):
- Both people draw on the same board. Changes are sent as they happen (at most every 60 ms) as
  LiveKit text streams on topic `board`: reliable, in order, compressed and chunked, so a long pen
  stroke is never cut off. Only elements whose version changed are sent, deletions included.
- **Each change says which section it's for** (`changes` carries `section`). Changes for the section
  you're in are merged onto the canvas; changes for another go into the `BoardStore`, for when you
  go there. Before another section is swapped in, what's on the canvas is copied into the store and
  sent.
- **Sections are versioned records** (id, name, place in the order, page size, endless, number of
  pages, deleted, version, nonce), sent as a `sections` message when added, renamed, deleted,
  brought back, or given a page more or less. Records are merged like elements: the higher version
  wins, and on a tie the lower nonce, so both sides agree. Section ids are random, so two people
  adding a section at the same moment get two (Section 3 and Section 4); two adding a page to the
  same section at once get one new page. Incoming records are checked (sizes from 300 to 3000, 1 to
  50 pages, names up to 40 characters).
- **Deleting a page** moves the elements below it up a page and deletes those on it, as ordinary
  element changes, sent before the section's smaller page count, so nothing jumps.
- The other side merges them with Excalidraw's `reconcileElements` (the newer version of each
  element wins). Incoming elements with a malformed drawing-order key (`index`) have it cleared
  first, so Excalidraw gives them a new one: Excalidraw only checks that keys are in order, and a
  malformed one crashes the board later. Their changes stay out of your undo history and don't show "Saving…".
- The lesson's starting board uses fixed element ids, so both sides start from the same elements.
- **Joining or rejoining** (or reconnecting): you ask the other person for the whole board (`full`:
  every section record and every section's elements), so you see everything drawn while you were
  away.
- **Images** go as their own `files` message (the picture as a data URL; only `image/*` files are
  accepted), before the element that shows them. **The background** goes as a `background` message.
- **The tutor's board decides what the student gets** (`forStudent`, `fromStudent` in `board.ts`):
  - Everything the tutor's board sends passes `forStudent`: no private section's record, elements or
    images, and no place in one (the student gets `where: null, preparing: true`); while the board
    is hidden, nothing on it goes, only the controls and where the tutor is. The tutor's pointer
    isn't sent while hidden or in a private section.
  - Everything the student's board sends passes `fromStudent` on the tutor's side: its changes,
    sections, images and background are ignored while the board is locked or hidden; only the
    tutor sets the controls; a whole board is taken only in answer to the tutor's own request (the
    tutor just joined), without the student's idea of the controls. So a student's browser can't
    get round them.
  - The controls go as a `controls` message when they change, to a student who joins (with the
    whole board, and on their own while it's hidden), and when the tutor joins. Showing the board
    again sends the whole board; showing a private section sends it as a `full` message with just
    that section.
  - Known limit (until the board is stored): private sections live only in the tutor's tab, so a
    tutor who reloads loses them.
- **Opening a saved board** replaces the section's elements without deleting them, so elements that
  vanish are sent as deletions (and kept in the store, so a newcomer's whole board removes them too).
- The pointer goes on the lossy data channel (topic `board-pointer`), about 10 times a second, or
  30 while the laser is drawing a trail.
- **Where you are** (section and page) goes as a `where` message when it changes (null when you
  leave), and with `sync-request` and the `full` reply, so following works straight after joining.
  If the tutor's section or page hasn't arrived yet (one just added), the student's board goes there
  when it does.
- TODO(spec): the board isn't stored yet. If both people leave, it starts again from the lesson's
  starting board; saving it, and the after-class PDF, need the backend.

**Lesson chat (live):**
- **Nothing is hidden here**, like the chat in Google Meet: phone numbers, emails and links arrive as
  typed. Web addresses and emails are clickable (see Messages).
- The server still saves every message. The other side never receives text over the call.
- Each bubble has the sender's name above it in small muted text: "You" for your own, the other
  person's short name ("Neo", "Ms. Molefe") for theirs.
- **Tutors can share documents** with a paperclip button (`aria-label` "Share a PDF or photo") to
  the left of the message box. Students don't see it. PDFs and photos up to 10 MB, as in Messages.
  The file shows as an attachment card (`AttachmentBubble`) with "Added to your Resources · 210 KB"
  for the student or "Added to Neo’s Resources · 210 KB" for the tutor, counts as unread like a
  message, and is added to the student's Resources under that lesson (My documents → From my
  lessons, "Shared by … during the lesson").
  TODO(spec): until there's file storage only the name and size are kept; the backend uploads the
  file so it can be opened.
- After a message is saved, the sender's app sends a "new message" ping over the call's data channel
  (topic `chat`). The other side then fetches the chat from the server, which only gives it to the
  lesson's own student and tutor.
- New messages from the other person count up on the tab ("Chat · 1 unread") while the chat tab is
  closed. With chat open they show straight away and are marked read.
- The chat is fetched again each time the call goes live, so messages sent while you were away show
  when you join or rejoin.

**Call controls (bottom, centred, wrapping):**

| Control | Look | Behaviour |
| --- | --- | --- |
| Mic | 52×52 square | `aria-label` "Mute microphone" / "Unmute microphone". Muted = `--destructive` background. |
| Camera | 52×52 square | Your camera only: `aria-label` "Turn camera off" / "Turn camera on" (`Video` / `VideoOff`). Off = `--destructive` background. The other person's video keeps coming; your tile shows a person silhouette (`User`), as it does while a camera is starting. Disabled in voice only (the camera is already off; its tooltip says to turn voice only off). |
| Voice only | 52px tall, with label (`AudioLines`) | A toggle (`aria-pressed`): pauses video both ways to save data, camera included (the voice-only stage). On = `--brand-sky` background. On phones only its icon (`aria-label` "Voice only"). |
| Share screen | 52px tall | Opens the browser's picker and shares the chosen tab, window or screen; reads "Stop sharing" (in `--brand-sky`) while sharing. Hidden where the browser can't share (phone browsers); shown in the phone row too when it can, as in a narrow computer window. |
| Layout | 52px tall, icon only below 1024px | Opens the Layout popover (side by side, board focus, video focus) |
| Whiteboard | 52px tall (`Presentation`), video focus only | A toggle (`aria-pressed`, `--brand-sky` while open): opens the whiteboard and chat on the Whiteboard tab (leaving video fullscreen), or closes them. On phones a button after voice only (and Share screen), with the number of new messages, since phones have no Chat button. |
| Chat | 52px tall | Switches the tools tab to Chat (leaving fullscreen; in video focus, opening the side drawer). The number of new messages on its corner. |

On phones the controls are one row of square, icon-only buttons with rounded corners (like the
larger screens' row): **mic, camera, voice only, Share screen (only where the browser can share),
Whiteboard (video focus), Layout, leave** (decided 6 Dec 2026, Stage 5c.6). They share the row
evenly, up to 56px with 24px icons (48px with 20px icons below 380px wide, like an iPhone SE).
With five buttons they're 16px apart (8px below 360px); with six or seven, 8px (6px below 360px)
with 20px icons, so they always fit on one line: six are 55px on a 393px phone and 44px on a 320px
one; seven, in a 320px computer window that can share, 37px. Layout used to sit in the phone header;
it moved here so the header has room for the quality chip.

Share screen, Layout, Whiteboard and Chat show only their icon below 1024px, and in
video focus (with Whiteboard in the row too) below 1280px, so the row stays on one line from an
iPad mini (744px) up; the buttons are 12px apart, 8px below 768px (an iPad mini). On phones they sit together in the centre, 16px apart (8px below 360px).
| Leave lesson | Destructive, 52px tall | Opens a confirm dialog that says what leaving will do, then goes to the role's lesson page. For the tutor it goes to the after-class report once the lesson has started. Before the booked end time, leaving never ends the lesson: either person can rejoin, and whoever stays keeps the call. After the end time, the last person to leave ends it (decided 5 Dec 2026). Demo mode without LiveKit keeps the original rule: the tutor leaving ends the lesson. |

**A phone on its side** (landscape, under 480px tall: the `phone-land` variant). The room is a grid:
the phone header across the top on one line (title, then who and what, the timer, the quality
chip), the room below it, and the phone's call controls in a **rail down the right** (the same
buttons as the phone row: 48px, or 44px when there are six or more), so the board keeps the phone's
height. Board focus puts the call tiles stacked in a column beside the board (`board-side`); fullscreen video keeps the rail beside it; the
fullscreen whiteboard's floating tiles are phone-sized (128px wide). The board's 320px minimum
height doesn't apply. It's tighter all round, with 12px kept at the bottom so nothing touches the
edge: the Whiteboard / Chat / Lesson notes tabs are 32px tall in 12px text, the section bar 36px
with 12px section names, and the chat (messages, message box, Send) and lesson notes use 12px text.

**The whiteboard's phone toolbar** (Excalidraw's phone layout, on phones either way up;
`whiteboard.css`): not Excalidraw's white strip across the bottom of the board but separate small
white buttons, with the board showing (and taking taps) between them: ☰ menu and the style palette
together on the left, then Duplicate and Delete while something is selected, and undo and redo in one
pill on the right. The palette's panel opens above them in a card of its own. Excalidraw's tool bar
along the top of the board is smaller and thinner there too: 28px buttons with 14px icons and 2px
gaps (341×34px instead of 445×44px), 26px on phones under 380px wide and 22px under 340px, so it
fits inside the board on every phone either way up, iPhone SE included. The lock and hand buttons
beside it match.
The **☰ menu on phones** opens upwards from its button but is placed against the window, not the
board (a small phone's board can be under 300px tall, and cut it off): above the button, over the
call if it must be, scrolling only if the screen above the button is too short (a phone on its side).
Only its white card shows (Excalidraw's holder for it, as wide as the board, is see-through).
Its rows are 28px with 13px text, 4px apart, and Excalidraw's Collaborators list is left out (the
call shows who's there). A tap anywhere outside it closes it (as on every screen, above). The style palette's panel stays inside the board and scrolls there, with 12px under its last row.

**Phone layout (< 640px)**, top to bottom:

```
┌──────────────────────────────┐
│ Quadratic eq…  (● 24:13)(Auto▾)│
│ Ms. Kagiso Molefe · BGCSE …  │
│ ┌──────────────────────────┐ │
│ │▒▒▒▒ remote video ▒ ┌───┐ │ │  300px tall (less on short phones)
│ │▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒ │You│ │ │  self view 96×128 (smaller on short phones)
│ │[Ms. Molefe] [Data saver on]│ │
│ └──────────────────────────┘ │
│ [Whiteboard][Chat][Notes]    │  36px tabs on --room-panel (44px bar)
│ ┌──────────────────────────┐ │
│ │ whiteboard (pinch zoom)  │ │  fills remaining height
│ └──────────────────────────┘ │
│  [🎤]  [📹]  [〰]  [▥]  [⏻]  │  56px square buttons (Layout ▥)
└──────────────────────────────┘
```

Short phones such as the iPhone SE (375×667) keep the whiteboard usable: the video is
`clamp(150px, 100dvh − 500px, 300px)` tall, and the self view shrinks with it (down to 72×96).

**Rules:**
- The **Join** button elsewhere in the app opens **10 minutes** before the start time. Before that it
  is disabled with the text "Opens at 16:50".
- Default quality is **Auto**. Remember the user's last choice from their profile preference.
- No recording. Live 1:1 sessions are **not recorded**, which matters for app-store payment rules.

---

### 7.2 Student · My lessons — `/student/lessons`

![Student · My lessons](./design/screens/student-my-lessons.png)

**Purpose:** see the next lesson, every lesson by month or by week, and jump to summaries. The design
image shows the old pill calendar; the page now uses the timeline's look (section 7.14).

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ My lessons                                                                  │
│ ┌─────────────────────────────── navy hero ──────────────────────────────┐  │
│ │ NEXT LESSON · STARTS IN 1 H 52 MIN          ┌── Check your setup ─────┐│  │
│ │ Quadratics, part 2                          │ Camera        Working   ││  │
│ │ Today, 17:00–18:00 · Ms. Kagiso Molefe · …  │ Microphone    Working   ││  │
│ │ Your goal: “Factorising quadratics …”       │ Connection  Fair · Auto ││  │
│ │ [Join video lesson] [Reschedule]            └─────────────────────────┘│  │
│ │ The join button opens 10 minutes before the lesson.                    │  │
│ └────────────────────────────────────────────────────────────────────────┘  │
│ ‹ [This month] › October         [Month | Week]   [+ Book a lesson]         │
│ ┌── Month view (MonthView) ───────────────────┐ ┌── Side (320px) ─────────┐ │
│ │ MON  TUE  WED  THU  FRI  SAT  SUN           │ │ TODAY                   │ │
│ │ 28   29   30   1    2    3    4             │ │ Thursday 22 October     │ │
│ │                               ✓ 10:00 Phys  │ │ 15:00–16:00   (Done)    │ │
│ │ …                                           │ │ Maths · Quadratics, p1  │ │
│ │ 19   20   21  (22)  23   24   25            │ │ View summary · Message  │ │
│ │      ✓17:00   ✓15:00 Maths  ○16:00 ○10:00   │ │ See this week →         │ │
│ │               ◎17:00 Maths                  │ ├─────────────────────────┤ │
│ │ 26   27   28   29   30   31   1             │ │ THIS MONTH · 13 lessons │ │
│ │           ○17:00                ◌10:00      │ │ Maths · 9 · Physics · 4 │ │
│ └─────────────────────────────────────────────┘ └─────────────────────────┘ │
└─────────────────────────────────────────────────────────────────────────────┘
```

**Next-lesson hero** (`NextLessonHero`, navy, radius 20px):
- An eyebrow countdown that updates every minute: "NEXT LESSON · STARTS IN 1 H 52 MIN" (or "· LIVE NOW").
- The title, the time and tutor line, and "Your goal: “…”", taken from the booking's "What do you want to cover?".
- Buttons: **Join video lesson** (accent-on-navy, video icon, disabled until 10 minutes before) and
  **Reschedule** (outline-on-navy, opens a dialog to pick another slot from the tutor's availability).
- **Check your setup** box (`--navy-raised`): Camera, Microphone and Connection, each with a status
  ("Working" in green `#7DD3A8`, "Fair · Auto quality" in amber `#F2C14E`). It checks devices with
  `navigator.mediaDevices`. Only request permission when the user opens this check; show "Check" until then.

**Bar:** ‹, **This month** (or **This week**), › and the title ("October", "October 2027" outside this
year, or "Week of 19–25 October"). On the right, a **Month | Week** switch (`ViewSwitch`: links that
look like a segmented control) and **+ Book a lesson** (Find tutors; only for students who can book).
- **Month is the default.** `?view=week` shows the week; `?month=2026-11` and `?week=2026-10-19` choose
  which; `?date=2026-10-20` opens either on that day (Reschedule and the summaries' back links use it).
- Switching views keeps the same stretch of time: from a week, Month opens that week's month; from a
  month, Week opens the chosen day's week, this week in this month, or else the week of the 1st.

**Month view** (`MonthView`, client component):
- A grid of 7 columns from **Monday**, with the adjacent months' days faded. Thin `--divider-soft` lines
  run between the days from the top of the card through the weekday row; there's no line under the
  last week.
- Today's number sits in a filled `--primary` circle; the chosen day gets `--accent` and a ring on its
  number.
- Each day lists up to 3 lessons as short lines ("○ 17:00 Maths"), then "+1 more", with the timeline's
  dots (section 8.2) in the subject's colour (Maths `--cat-1`, Physics `--cat-2`): a ring to come, with a
  halo on the next lesson; a grey ✓ done; a red ✕ missed or cancelled; a dashed amber ring waiting for
  payment; solid and pulsing when live. Below 640px a day shows just the dots.
- Each day is a `<button>` labelled like "Thursday 22 October, today: 2 lessons". The grid has one tab
  stop (the chosen day), and the arrow keys move by a day or a week.
- It opens on `?date=`, else today in this month, else the month's first lesson day, else the 1st.
- **Side column:** the chosen day ("TODAY" or "SELECTED DAY", "Thursday 22 October") with its lessons
  as rows (below) and **See this week →**; then **This month** ("13 lessons", "8 done · 1 missed · 4 to
  come", a line per subject with its tutors, busiest first, and "1 lesson waiting for Masego to pay"
  when there is one, linking to Payments) and the key, without the now line.

**Week view:** the week timeline from Parent · Calendar (section 7.14, `WeekTimeline`) for one student:
every day Monday to Sunday down a line, "No lessons" days, the red now line on today, and a side panel
(**This week** with the same counts and subject lines, and the key).

**Lesson rows** (both views): "17:00–18:00" and the status pill, "Maths · Quadratics, part 2" (the
subject in its colour), and "Ms. Kagiso Molefe · 60 min · homework done" (from the lesson's report:
"homework done", "homework due Sat" or "homework set"). Then the actions:

| Status | Pill | Actions |
| --- | --- | --- |
| Done | "Done" (success) | **View summary** (its back link returns to this view and day), **Message tutor** |
| Next | "Starts in 1 h 52 min" (info) | **Join** (primary; only once the room opens, 10 minutes before), **Message tutor** |
| Upcoming | "Booked · paid" (info) | **Message tutor** |
| Missed | "Missed" (danger) | **Rebook** → Find tutors with that tutor's filters, **Message tutor** |
| Cancelled | "Cancelled" (neutral) | **Message tutor** |
| Waiting for payment | "Waiting for Masego to pay" (warning) | **View payment** → `/student/payments`, **Message tutor** |

- When the room opens is `joinIsOpen()` in `src/lib/lessonStatus.ts`, shared with the hero's button.
- There are no Upcoming or Past lessons cards: the two views and their arrows cover both.
- Below 640px the page stacks; a phone layout like Parent · Calendar's is still to come.

**Mock data for October** (dates → lessons):

| Date | Lessons |
| --- | --- |
| 4 | Physics |
| 6 | Maths |
| 8 | Maths |
| 11 | Physics |
| 13 | Maths |
| 15 | Maths (**missed**) |
| 18 | Physics |
| 20 | Maths |
| 22 | Maths 15:00 done; Maths 17:00 next |
| 24 | Maths |
| 25 | Physics |
| 28 | Maths |
| 1 Nov | Physics (**waiting for payment**) |

---

### 7.3 Student · Lesson summary — `/student/lessons/[lessonId]`

![Student · Lesson summary](./design/screens/student-lesson-summary.png)

**Purpose:** what happened in a class, what to do next. It is produced from the tutor's after-class
report (section 8.3).

**Layout:** a back link, then a header with eyebrow "LESSON SUMMARY", the title
"Quadratics, part 1", the meta "Wed 22 Oct, 15:00–16:00 · Ms. Kagiso Molefe · BGCSE Maths · video
lesson" and an attendance pill on the right ("Attended on time").

**Back link:** it returns to where the summary was opened from, given in `?from=`: "← Back to
Resources" from Resources' Open lesson, or "← Back to my lessons" at the same month and day, or the
same week, from My lessons' View summary. Only those two pages are accepted; anything else (or nothing)
goes back to My lessons. The "Your summary isn’t ready yet" box offers the same link.

**Main column (flex 3), in order:**
1. **Key takeaways:** 3 bullets. Caption: "Drafted from the lesson by the study helper and checked by
   Ms. Molefe." Show this caption only if `aiDrafted && tutorApproved`. If the tutor wrote the
   takeaways, show no caption.
2. **What you covered:** a timeline of rows, each with a time in `--primary` and a title and detail.
   Example rows: 15:00 Warm-up · 15:10 Factorising x² − 5x + 6 · 15:30 Reading roots from the graph ·
   15:45 Negative constants · 15:55 Homework set.
3. **Whiteboard pages:** a 3-column grid of thumbnails on grid paper, each captioned ("Page 1 ·
   Factorising"), plus **Download all (PDF · 420 KB)**.
4. **Note from Ms. Molefe:** the tutor's comment as a quote.

**Side column (flex 2):**
1. **Homework card** (2px `--highlight-border`):
   - Eyebrow "HOMEWORK · DUE FRI 24 OCT", the task, and "About 30 minutes".
   - Buttons: **Open past paper** (links to Resources → Past papers) and **Mark as done**, which switches to a
     success pill "Homework done".
2. **Next lesson** (navy): title, time and **Join video lesson**.
3. **Still unsure about something?** Three links: "Ask the study helper about this lesson" (opens
   Resources with the study helper on this lesson), "Message Ms. Molefe" and "Ask the community".
4. **How was this lesson?** Five 44×44 star buttons, with aria-labels "Rate 1 out of 5" and so on.

---

### 7.4 Find tutors (student and parent) — `/student/tutors`, `/parent/tutors`

![Student · Find tutors](./design/screens/student-find-tutors.png)
![Parent · Find tutors](./design/screens/parent-find-tutors.png)

**Purpose:** find a tutor by curriculum and subject. The same page and component serve both roles;
only the context block at the top of the filters differs.

```
┌──────────── Filters (flex 1, ≥320px) ────────┐ ┌──────────── Results (flex 3) ──────────────────┐
│ CONTEXT BLOCK (role-specific, see below)     │ │ 2 tutors · Secondary · BGCSE · Mathematics      │
│ LEVEL         [Any|Primary|Secondary]        │ │                                [Clear filters] │
│ SCHOOL SYSTEM [Any|Public · national|        │ │ ┌──────────────┐ ┌──────────────┐               │
│                Private · international]      │ │ │(KM) Ms. Kagiso│ │(TS) Thato    │               │
│ CURRICULUM    (Any)(JCE)(BGCSE)(BSSE)        │ │ │Maths teacher… │ │University …  │               │
│ SUBJECT ┌──────────────────────────────────┐ │ │ │[BGCSE·Maths]  │ │[BGCSE·Maths] │  matched tag  │
│         │ (Any subject)                    │ │ │ │[BSSE·Gen…][+3]│ │…             │  first, info  │
│         │ Languages & Literature           │ │ │ │bio…           │ │bio…          │               │
│         │ (English Language)(Setswana)…    │ │ │ │★4.9·310·Next… │ │★4.8 …        │               │
│         │ Mathematics  (Mathematics)       │ │ │ │P150/hour [Book]│ │P90/hour [Book]│              │
│         │ Sciences (Chemistry)(Physics)…   │ │ │ └──────────────┘ └──────────────┘               │
│         └──────── scroll, max 260px ───────┘ │ └────────────────────────────────────────────────┘
│ ───────────────                              │
│ Available [▾ Any time]   Price [▾ Any price] │
│ [x] Verified tutors only                     │
│ [ ] Teaches in Setswana                      │
│ [ ] Offers a free trial lesson               │
└──────────────────────────────────────────────┘
```

**Context block:**

- **Parent: "SEARCHING FOR".** Three tiles:

  | Tile | Subline |
  | --- | --- |
  | Neo | Form 4 · BGCSE |
  | Lesego | Std 6 · PSLE |
  | Someone else | Set filters yourself |

  Picking a child fills the filters from that child's learning profile:
  - Neo → secondary / national / BGCSE / Mathematics (his first goal subject)
  - Lesego → primary / national / PSLE / any

  Caption: "Filters start from your child’s learning profile." Changing any filter manually switches
  the tile to "Someone else".
- **Student: an `--accent` box.**
  - While the filters equal their profile: "Matched to your learning profile" and "Form 4 · BGCSE · Mathematics".
  - After a manual change: "Custom search" and a **Back to my profile** button.
  - Always: an **Edit learning profile** link.

**Filter cascade:** the logic must match exactly. See the diagram in section 8.5.

| Control | Options | Behaviour |
| --- | --- | --- |
| Level | Any, Primary, Secondary | Segmented control |
| School system | Any, national, international | Labels when Level = Secondary: "Public · national" / "Private · international". Otherwise: "Botswana national" / "International". |
| Curriculum | "Any" plus the curricula matching the level and system | Chips, in the order of `CURRICULA` |
| Subject | "Any subject" plus the chosen curriculum's subjects, grouped by category | Shown only when a curriculum is chosen. Otherwise show "Choose a curriculum to pick a subject." |

**Reset rules:**
- If a level or system change makes the selected curriculum invalid, reset curriculum and subject to "any".
- Changing the curriculum resets the subject to "any".

**Matching rule:** a tutor is shown if **any** of their offerings matches. An offering
`{curriculumId, subjectId}` matches when all of the following hold:
- The level and system of its curriculum fit the filter (or the filter is Any).
- The curriculum equals the filter (or the filter is Any).
- The subject equals the filter, or the filter is Any, or the offering is `entireCurriculum`.

**Tutor card** (`TutorCard`):
- A 56px avatar with initials on a tint, the name (16/700) and the headline (13px muted).
- Up to 3 tags, with **matching offerings first** in info colours, the rest neutral, then "+N more".
- Tag text format: "BGCSE · Mathematics", or "PSLE · Entire curriculum".
- The bio, then a meta row: ★ rating (bold), "· 310 lessons · Next free: Today 17:00".
- Footer, divided by a top border: the price "P150 / hour" (18/700) and a **Book lesson** button
  linking to `…/tutors/[tutorId]/book`.

**Results header:** "**2 tutors** · Secondary · BGCSE · Mathematics" (or "All subjects"), plus a
**Clear filters** button that sets everything to Any.

**Empty results:** "No tutors match yet. Try “Any subject”, or ask the community while we find one."

The other filters (availability, price, verified, Setswana, free trial) are UI-only in v1. Wire them
into the mock filter function if it's easy.

---

### 7.5 Book & pay — `/parent/tutors/[id]/book`, `/student/tutors/[id]/book`

![Parent · Book & pay](./design/screens/parent-book-pay.png)
![Student · Book & pay](./design/screens/student-book-pay.png)

**Layout:** "← Back to tutors", the title "Book your lesson", a left column of numbered step cards
and a right column with the order summary.

**Step 1: Pick a time.**
- A row of 4+ date buttons (64px tall, showing the weekday and "23 Oct"). The selected one has a 2px
  `--primary` border and `--accent` background.
- A row of time-slot buttons: "15:00", "17:00", "18:00". A taken slot is disabled with a dashed
  border and the text "19:00 · booked".
- The input **"What do you want to cover?"**, e.g. "Factorising quadratics before Friday’s test".
  It becomes the "Your goal" line on My lessons.

**Step 2, student only: "Who’s paying?"** Two tile radios:

| Tile | Title | Description |
| --- | --- | --- |
| Default | **I’ll pay** | "Pay now with your own debit or credit card." |
| Second | **Ask Masego (parent) to pay** | "She gets a request. The time is held for 12 hours." |

- Caption: "Only shown if your account is linked to a parent. Students without a linked parent always
  pay themselves."
- Use the permission helpers to show or hide this step.
- If "Ask parent" is chosen, hide the card step and change the primary button to **Send request to
  Masego**. On success, toast "Request sent. We’ll hold this time for 12 hours." and create a
  lesson with `awaiting_payment`.

**Step 2 for parents (step 3 for students): Pay with your card.**
- Visa and Mastercard badges.
- Fields: Name on card, Card number, Expiry, Security code, and the checkbox "Save this card for
  future lessons".
- Secure note with a lock icon: "Card details are handled securely by `[PAYMENT PROVIDER]`. Thanodi
  never stores your full card number."
- **Important:** build this as a `CardForm` component with a clear interface. The real fields will be
  the payment provider's hosted fields or iframe, so do not build real card handling. Mock submit
  returns success after 800ms.

**Order summary (right):**
- The tutor's avatar, name and subject.
- A definition list: Date "Thu 23 Oct, 17:00", Length "60 minutes", Format "Live video + whiteboard",
  Lesson "P150.00".
- A divider, then **Total P150.00**.
- The primary button **Pay P150.00 and book**, full width, 52px.
- Policy text:
  - Parent: "Free cancellation up to 12 hours before the lesson. Your parent dashboard gets the
    tutor’s notes after class."
  - Student: "…You get a lesson summary after class. Because your account is linked, Masego sees it too."

**Thanodi Plus upsell** (navy card): "THANODI PLUS", "Past papers, saved lesson notes and the AI study
helper", "`[PRICE]` per month · cancel any time" and a **See what’s included** link to Payments.

**After a successful payment:** toast "Lesson booked", then redirect to the role's calendar with the
new lesson selected.

---

### 7.6 Student · Resources — `/student/resources`

![Student · Library (before the merge)](./design/screens/student-library.png)

Library and Resources were two places to study from, which confused students, so **Library was merged
into Resources** and taken out of the menu (on phones, Resources takes its bottom tab). `/student/library`
redirects here (`redirects` in `next.config.ts`), and its old `?tab=past-papers` opens the Past papers
tab. The design image is the old Library page.

The page is the Resources workspace (`QuizBuilderWorkspace`, shared with Parent · Resources and Tutor ·
Resources) with the student's own files and the study helper added:
- **Title:** "Resources", subtitle "Your lesson notes and tutors’ files, past papers and syllabi,
  flashcards and practice quizzes, all in one place."
- **Tabs:** My documents (with a count), Make a quiz, Question bank, Flashcards, Past papers and
  Syllabi, and a **Study helper** button on the right.

**My documents** (`MyDocumentsTab`):
- The header: "Notes from your lessons, files your tutors shared, past papers you added and your own
  uploads…", **Upload document**, and a success line "8 files saved for offline · 34.8 MB · open them
  without using data".
- **Search** ("Search your notes, tutor files, past papers or uploads…") and **filters** in section
  order, each with a count: All, Uploads, From my lessons, From my tutors, Past papers, Syllabi. A filter
  shows just its section.
- **Sections**, top to bottom, each with its own pages (6 files or 3 lessons a page; 12 or 6 when a
  filter shows one section; searching or changing filter goes back to page 1):
  1. **My uploads:** PDFs and photos the student uploaded, kept on the device.
  2. **From my lessons:** a block per lesson, newest first, with its title, "Thu 22 Oct · Ms. Kagiso
     Molefe · 2 files" and **Open lesson** (its summary, which then shows "← Back to Resources"). In
     it: the "Notes and whiteboard" written up after the lesson, and any file the tutor shared during it.
  3. **From my tutors:** files tutors shared in Messages.
  4. **Past papers:** papers added from the Past papers tab. They're kept on the device, so they open
     without using data. **Browse Past papers**.
  5. **Syllabi:** official syllabi saved from the Syllabi tab. **Browse Syllabi**.
- **Cards:** clicking one opens it in the reader. Then **Practice / Exam** and **Make a quiz** (not on
  syllabi), and **Read PDF** on saved documents, or **Save offline** / **✓ Saved offline** on lesson and
  tutor files (v1 flips the flag; a service worker and the Cache API do the saving later).
- **Lesson and tutor files open from their link**, so nothing is re-uploaded: Practice / Exam loads the
  file and splits it into questions on the device, and Make a quiz goes to that tab with the file chosen
  (unless a quiz is already being made: "You’re already working on a quiz. Save or close it…"). Make a
  quiz also lists them, under "Lessons & tutors". In the reader, Practice and quizzes they're named with
  their lesson: "Quadratics, part 1 · Notes and whiteboard".

**Past papers** opens on the curriculum in the student's learning profile (BGCSE for Neo), expanded.

**Study helper** (`StudyHelper`, in a side sheet):
- Opens from the **Study helper** button (about anything), from **Ask the study helper** on a question
  in Practice / Exam ("Working on: Quadratics, part 1 · Roots_check.pdf, Q1"), or from a lesson
  summary's "Ask the study helper about this lesson" (`?helper=Quadratics, part 1`).
- It greets with what it's working on and explains steps rather than giving answers. Then the warning
  box ("The helper can make mistakes…"), **Ask a question**, **Flag for my tutor** and **Ask the
  community**. v1 answers from a few canned replies.

**Question bank** (shared with Parent · Resources and Tutor · Resources; kept in this browser until
there's a backend):
- Questions get in three ways. **Add question** (`AddBankQuestionDialog`) writes one by hand: Curriculum
  and Subject (starting on the bank's chosen subject, or the student's curriculum), then the same
  question editor Make a quiz uses (words with LaTeX or a picture of the question, type, marks, topic,
  sub-parts, the answer as text or a picture, worked steps). **Save to question bank** or **Save and
  add another**; an empty question is refused ("Add the question’s words or a picture of it first.").
- **Add from a document** opens Make a quiz for the bank: a banner ("Adding questions to your question
  bank… No quiz is made.", with **Make a quiz instead**), step 2 called "Split settings", and after the
  split an editor headed "Questions from Quadratics, part 1 · Roots_check.pdf" with no quiz title, group
  or exam time. **Save 4 questions to question bank** saves the enabled questions and returns to the
  bank. A new quiz draft also offers **Save to question bank only**. (A lesson or tutor file keeps its
  own name; other papers take the title printed on them.)
- The third way is still saving a quiz, which adds its questions to the bank.
- A question's picture opens large (`QuestionImagePreview`): click it, or its corner enlarge icon. Every
  page of the question shows; a mark scheme or answer picture stays hidden behind **Show mark scheme**
  (or **Show answer**) so a preview doesn't give it away.
- Ticking questions shows a bar with **Make flashcards** and **Create quiz from selection**.

**Flashcards from the bank:**
- **Make flashcards** (`MakeFlashcardsDialog`): **Add to a deck** (decks for the same subject first,
  then the most recently used, each with its card count) or **New deck** (named after the subject, e.g.
  "BGCSE Maths revision"). Each question becomes a card: its words or picture on the front, its answer
  and working on the back. A question the deck already has is skipped (`bankCardsForDeck`). Then "Added
  3 cards to “…”." (or "Those questions are already in “…”.") with **Open deck**.
- Inside a deck, **Add from question bank** (next to **Add card**) only shows once the bank has
  questions; an empty deck's message only mentions the bank then.

**Where the files come from** (`StudentFile`, `getStudentFiles` in `src/lib/data/resources.ts`):
- **Lesson notes** (`source: "notes"`), written up after each lesson, belong to it.
- **Files a tutor shares during a lesson** (the lesson chat, section 7.1) are `source: "shared"` and
  belong to that lesson.
- **Files shared in Messages** (section 7.10) are `source: "shared"` with no lesson.

**Mock data:** notes for Neo's lessons on 8, 13, 15, 18, 20 and 22 Oct (all saved offline);
Roots_check.pdf, shared during the 22 Oct lesson; and from Messages, Forces_warmup.pdf, the
factorising practice set and the BGCSE Physics formula sheet (the last two saved offline). Their
sample PDFs are in `public/samples` (`scripts/make-sample-documents.mjs`).

---

### 7.7 Student · Community — `/student/community`

![Student · Community](./design/screens/student-community.png)

**Main column:**
- The title "Ask the community", the subtitle "Questions from students across Botswana and beyond.
  Verified answers are checked by a tutor." and the CTA **+ Ask a question**, which opens a dialog
  (see below).
- Tabs **For you · Unanswered · 18 · My questions**, with a search input.
- Tag filter chips: "BGCSE Maths" (on), "Physics", "Past papers", "Verified only".
- Question list. Each item is a link card:
  - An answers count tile ("3" over "answers").
  - The title (16/600).
  - A row with a status pill, curriculum and topic tags, and "· Neo S. · 2 h ago".

  | Status | Pill colours |
  | --- | --- |
  | Verified | success |
  | Answered | info |
  | Unanswered | warning |

**Side column:**
1. **Your points** (navy): "340", "Level 3 · Maths helper · rank 12 in Botswana" and a **See
   leaderboard** link.
2. **How points work:**

   | Action | Points |
   | --- | --- |
   | Answer marked helpful | +10 |
   | Answer verified by a tutor | +25 |
   | Clear, well-tagged question | +2 |

   Note: "Top helpers can be invited to tutor on Thanodi and earn from lessons."
3. **Community rules:** a bullet list:
   - "Explain the steps, don’t just post the answer"
   - "No phone numbers, social handles or emails"
   - "No live exam or test questions"
   - "Be kind. Report anything that isn’t"
4. **Stuck on a whole topic?** (`--accent`) with a **Find a tutor** link.

**Ask a question dialog** (not in the designs; build it simply), in order:
1. A title input.
2. A details textarea.
3. **Add photo** (camera or file).
4. Curriculum and subject selects from `curricula.ts`, defaulting to the student's profile.
5. Before posting, show "Similar questions" if any.
6. **Post question**.

---

### 7.8 Student · Question — `/student/community/[questionId]`

![Student · Question](./design/screens/student-question.png)

- "← Back to community".
- **Question card:**
  - Tags (status, curriculum, topic, and "2023 Paper 1 · Q5" when it's about a past paper).
  - The title (24/700), the body and an image of the student's working.
  - A footer with "Asked by Neo S. · 2 hours ago" and the buttons **Follow** and **Report**.
- "3 answers" heading.
- **Verified answer** (pinned first, 2px success border):
  - The author line "Thato Sebego · Student helper · Level 5" and the time.
  - A pill "✓ Verified by Ms. Kagiso Molefe, tutor".
  - A step-by-step explanation, which can include a math box on `--surface-subtle`.
  - **Helpful · 14** (pressed state) and a warning pill "+35 points earned".
- Other answers: plain cards with a **Helpful · N** button.
- **Your answer form:**
  - A textarea with the placeholder "Explain the steps so others can learn from it".
  - Caption: "Answers need a short explanation. No contact details."
  - Buttons **Add photo** and **Post answer**.
  - Validation: at least 40 characters. Block phone numbers, emails and URLs with an inline error.
- **Side column:**
  - Navy card "STILL STUCK ON QUADRATICS?" with "Book a 1:1 video lesson on this topic", "6 Maths
    tutors available this week" and **Find a tutor** (links to Find tutors pre-filtered).
  - **Similar questions** (3 links).
  - A warning note: "AI hints are labelled and never count as verified. Only a tutor can verify an answer."

---

### 7.9 Student · Leaderboard — `/student/community/leaderboard`

![Student · Leaderboard](./design/screens/student-leaderboard.png)

- "← Back to community", the title "Top helpers" and the subtitle "Ranked by points from helpful and
  tutor-verified answers."
- Filters: a scope segmented control **My school | Botswana | Global** (default Botswana), plus
  Subject and Period selects ("This month" / "All time").
- **Table:** RANK · HELPER · SCHOOL · VERIFIED ANSWERS · POINTS (scrolls horizontally on small screens).
  - Ranks 1–3 get medal circles: gold `#F2C14E`, silver `#D5DCE5`, bronze `#E7B98F`.
  - Each helper cell has an avatar, the name and the level ("Level 5 · Expert helper").
  - The current user's row is highlighted with `#FFFBEB` and labelled "You · Neo S.". If they're
    outside the top rows, it shows after a gap.
  - **Use sample school names** in mock data ("Sample Secondary A"…), never real schools with invented stats.
- **Side column:**
  - **Become a tutor** (navy): "Top 10 helpers each month can apply to tutor on Thanodi and earn from
    lessons." and an **Apply to tutor** button.
  - **Levels:** Level 1 Learner 0+, Level 3 Helper 250+, Level 5 Expert helper 1,000+, Level 7
    Community mentor 3,000+.
  - **School of the month** (`--accent`).

---

### 7.10 Messages (student, parent, tutor) — `/…/messages`

![Student · Messages](./design/screens/student-messages.png)
![Parent · Messages](./design/screens/parent-messages.png)
![Tutor · Messages](./design/screens/tutor-messages.png)

**One `MessagesLayout` component with three columns** inside the content area (padding 24px):

```
┌── Threads (flex 1, ≥260) ─┐ ┌────── Conversation (flex 3, ≥420) ──────┐ ┌─ Context (flex 1, ≥240) ┐
│ Messages                  │ │ Ms. Kagiso Molefe            [Book a    │ │ About this tutor        │
│ [Search…]                 │ │ Neo’s Maths tutor · replies… lesson]    │ │ Teaches Neo BGCSE Maths │
│▌(KM) Ms. Kagiso  15:42    │ │ ─────────────────────────────────────── │ │ Next lesson: today 17:00│
│▌ Neo did really well…     │ │              Today                      │ │ 11 lessons together     │
│ (TS) Thato Sebego   Mon   │ │ ┌─────────────┐                         │ ├─────────────────────────┤
│  Saturday at 10:00 works… │ │ │ them        │                         │ │ Kept on Thanodi. …      │
│ (T) Thanodi support 12 Oct│ │ └─────────────┘           ┌──────────┐  │ │ safety note (--accent)  │
│                           │ │ [PDF Whiteboard_…pdf]     │ me (blue)│  │ └─────────────────────────┘
│                           │ │                           └──────────┘  │
│                           │ │ [📎] [Write a message…]        [Send]   │
└───────────────────────────┘ └─────────────────────────────────────────┘
```

**Thread list:**
- Each row is a link with a 44px avatar, name, time, a "Parent of Neo" / "Physics tutor" line (tutor
  and student views) and a one-line preview with ellipsis.
- The selected row has an `--accent` background.

**Conversation header:** the name, a role line, and an action:

| Viewer | Action button |
| --- | --- |
| Parent / student | **Book a lesson** |
| Tutor | **View Neo’s progress** |

**Bubbles** (max 70% width):

| Sender | Alignment | Look |
| --- | --- | --- |
| Me | Right | `--primary` background, white text, radius `14 14 4 14` |
| Them | Left | White background, 1px border, radius `14 14 14 4` |

- Under each bubble: the time, plus "· Read" on my last message.
- Date separators ("Today") are centred and muted.

**Special message types:**
- **File attachment:** a PDF tile, name and size. Shared files are also added to the student's Resources
  (My documents → From my tutors).
- **Lesson offer** (tutor → parent or student): a card with a 2px `--primary` border, the eyebrow
  "LESSON OFFER", "Thu 23 Oct, 17:00–18:00 · BGCSE Maths" and "P150 · Masego can accept and pay by
  card in one tap".
  - The recipient sees **Accept and pay**, which opens checkout pre-filled.
  - The tutor composes offers with an **Offer a lesson time** button next to the input.

**Composer:** an attach button, a text input and **Send**. Messages are sent as typed: nothing is
hidden.

**Links:** web addresses (`https://…`, `www.…`, or a name ending in a common domain such as `.com` or
`.bw`) and emails are clickable in Messages and the lesson chat, like Google Meet. They're underlined
in the bubble's own text colour and open in a new tab (`rel="noopener noreferrer nofollow"`). Only
`https://`, `http://` and `mailto:` links are made; a full stop or bracket after a link stays text.

**Context aside, by viewer:**

| Viewer | Context card | Safety note |
| --- | --- | --- |
| Parent | About this tutor | "**Kept on Thanodi.** Messages between tutors and your child are visible to you." |
| Student | Your booking with Thato, including a "Waiting for Masego to pay" pill | Under 18: "…Because you’re under 18, your linked parent can see your messages with tutors." 18 or over: "…Lessons are booked and paid through Thanodi." |
| Tutor | About Neo | "…You message parents here, and all lessons are booked and paid through Thanodi." |

**Phone:** show the thread list first. Selecting a thread shows the conversation full screen with a
back button. The context aside goes into a sheet opened from an ⓘ button.

---

### 7.11 Student · Payments — `/student/payments`

![Student · Payments](./design/screens/student-payments.png)

- The title and the subtitle "Lessons you pay for yourself, and lessons your parent pays for, in one place."
- Three cards in a row:
  1. **October so far:** Paid by you **P90.00**, Paid by Masego **P1,605.00**, Waiting for Masego
     **P90.00** (in warning colour).
  2. **Your card:** "VISA •••• 7310 · Debit · expires 05/29" in a 2px primary box, plus **+ Add card**.
  3. **Linked parent** (`--accent`): an avatar, "Masego Seretse", "Can pay for your lessons and sees
     your reports", and "At checkout you choose “I’ll pay” or “Ask Masego to pay” for each lesson."
- **Payment history table:** DATE · LESSON (title and detail) · PAID BY · STATUS · AMOUNT · RECEIPT.

  | Paid by values | Status values |
  | --- | --- |
  | "You · Visa 7310", "Masego", "Masego (requested)" | Paid (success), Waiting (warning) |

  The receipt column shows "PDF" or "—".

---

### 7.12 Student · Profile — `/student/profile`

![Student · Profile](./design/screens/student-profile.png)

- **Header:** a 72px avatar, "Neo Seretse", "Student · Form 4 · BGCSE · Gaborone" and **Save changes**.
- **Main column cards:**
  1. **Personal details** (2-column grid): Full name, Email, School (`[School name]`), and Preferred
     lesson language (English / Setswana / Either).
  2. **Learning profile.** Subtitle: "Used to match you with tutors and to open Past papers on your curriculum."
     - Four selects: Level, School system, Curriculum, Year. The options cascade from `curricula.ts`,
       and Year depends on the curriculum: Form 1–3 for JCE, Form 4–5 for BGCSE/BSSE, Standard 1–7 for
       PSLE, and so on.
     - "Subjects I’m taking": the curriculum's subjects as toggle chips.
     - "My goals": rows of subject and target grade, plus **+ Add a goal**.
  3. **Lesson preferences:**
     - Default video quality as tile radios: HD / Auto / Data saver. Until the student picks one, no
       tile is selected and a note says "Not chosen yet: Data saver on mobile data, Auto on Wi-Fi."
     - Checkboxes: "Remind me 30 minutes before each lesson", "Tell me when homework is due", "Show my
       name on the community leaderboard" (off by default).
  4. **Account & security:** Password → **Change password**; "Signed in on 2 devices" → **Sign out everywhere**.
- **Side column:**
  1. **Linked parent** (2px primary border):
     - "Masego Seretse · Mother · linked since Feb".
     - "Masego can" with ticks: "See your lessons, reports and homework", "See your messages with
       tutors (you’re under 18)", "Pay for lessons you ask her to pay for".
     - Note: "Masego has allowed you to book lessons and pay with your own card. She manages these
       settings in her profile."
  2. **Payment:** "Visa debit •••• 7310" and **Manage cards and payments**.
  3. **Thanodi Plus** (`--accent`): "Included through your parent’s plan…".
- The learning profile drives the Find tutors defaults (section 7.4) and the curriculum Resources' Past
  papers opens on (section 7.6).

---

### 7.13 Parent · Home — `/parent`

![Parent · Home](./design/screens/parent-home.png)

- **Header:** eyebrow-ish "Term 3 · week 7" (the week is counted from the term's start date), the title "Neo’s progress", and on the right a child
  switcher segmented control **Neo · Form 4 | Lesego · Std 6** that writes `?child=`.
- **Payment request banner** (`PaymentRequestBanner`, 2px `--highlight-border`). Show it only when
  requests exist; if there are several, stack them.
  - Eyebrow "PAYMENT REQUEST FROM NEO".
  - "Physics with Thato Sebego · Sat 1 Nov, 10:00 · P90".
  - "Neo booked this lesson. The time is held for 12 hours." (No pronoun: the banner is the same for
    every child.)
  - **Review and pay** (opens checkout pre-filled) and **Decline**, which opens a confirm dialog
    with an optional message to Neo.
- **Stat cards** (2 columns), both for the current month. Every number is counted from the child's
  lessons and the tutors' reports (`countMonth` in `src/lib/childSummary.ts`), never stored, so they
  match the Calendar's "October so far". Money stays on Payments.

  | Card | Value | Extra |
  | --- | --- | --- |
  | Lessons attended this month | **8 of 9** (attended of held; a report marked absent counts as missed) | "4 more still to come"; progress bar |
  | Homework handed in this month | **2 of 2** (homework handed in or past its due date) | "1 more not due yet" when some isn't due; progress bar |

  Early in a month with nothing held yet, the cards read "None yet" and "None due yet".
- **Main: Latest tutor reports** (with an **All reports** link). The newest report is a full card:
  - The tutor's avatar and name, "Maths · today, 15:00 · 60 min" and an attendance pill.
  - The quoted comment.
  - Two inset boxes: HOMEWORK ("Past paper 2023, Paper 1, Q4–7 · due Fri") and LESSON NOTES (a file link).
  - Buttons **Message tutor** and **Rate this lesson**.

  Older reports are compact rows with **Read report**.
- **Side column, first: Neo's tutors.** One card listing every tutor teaching the child, most lessons first
  (`getTutorsForStudent`; lessons still waiting for payment don't count). Each row: avatar, full
  name, the subjects they teach the child ("Maths", "Maths and Physics"), one check line ("ID and
  qualification checked" or "ID checked", nothing while checks are open) and a **Message** button
  that opens the parent's thread with that tutor. A muted footer reads "Lessons happen only in the
  app." With no tutors, an empty state links to **Find tutors**.
  - There is no "Topics this term" card: nothing in the app records topic progress, so it could
    only show made-up numbers.
- **Side column, second: Coming up** (with an **Open calendar** link). The next 4 lessons that
  haven't ended, booked or waiting for payment. Each row: "Today, 17:00" / "Sat 24 Oct, 16:00",
  then "Maths · Ms. Molefe · 60 min"; a **Live now** or **Waiting for payment** pill when it
  applies. A row opens the calendar on that day. With nothing booked, an empty state links to
  **Find tutors**.

---

### 7.14 Parent · Calendar — `/parent/calendar`

![Parent · Calendar](./design/screens/parent-calendar.png)

One week at a time, as a list: a timeline (`WeekTimeline`, also used by Student · My lessons' week
view) on computers and tablets, and a phone layout (`WeekPhone`) under 640px. Lessons appear in order at their real times, so a
15:35 or 16:05 start needs no special handling, and overlapping lessons simply follow each other.

- **Header:** the title, "Every lesson your children have had and have coming up, in Botswana time
  (CAT)." and a filter segmented control **Both children | Neo | Lesego** that writes `?child=`. On
  phones the filter is full width.
- **Week:** `?week=` (any date; the page shows its Monday-to-Sunday week). `?date=` (from Home's
  Coming up, and after paying for a request) opens that day's week; links add `#day-<date>` so the
  page scrolls to the day.

#### Computers and tablets (640px and up)

- **Week bar:** **‹**, **This week**, **›** and the week title "Week of 19–25 October".
- **Up next card** (this week only): the next booked or live lesson for the children shown, even if
  it falls in a later week. "UP NEXT · STARTS IN 57 MIN" (today), "UP NEXT · TOMORROW AT 16:00" or
  "UP NEXT · SATURDAY 24 OCTOBER AT 16:00"; "HAPPENING NOW" once it has started. Then "Lesego ·
  Times tables check-in" (the name in the child's colour), "16:05–16:35 · Maths with Gofaone Nkwe ·
  30 min" and **Message tutor**. Lessons waiting for payment are never Up next.
- **Timeline** (`buildWeekTimeline` in `src/lib/weekTimeline.ts`): every day Monday to Sunday down
  a line, the day ("THU 22", today in the primary colour) on the left. A day with no lessons shows
  "No lessons". Today also gets a red **"Now · 15:08"** line, just before its first lesson still to
  start (only when today has lessons). Each lesson row:
  - "16:05–16:35" and its status pill (struck through when cancelled).
  - "Lesego · Times tables check-in"; with one child chosen, just the title.
  - "Maths with Gofaone Nkwe · 30 min · you paid". The payer is one of "you paid", "Neo paid",
    "refunded" or "Neo asked you to pay".
  - On the right, its actions: the status action and **Message tutor**, which opens the parent's
    thread with that tutor.

    | Status | Dot on the line | Pill | Actions |
    | --- | --- | --- | --- |
    | Attended | Grey with a ✓; time and title muted | success | **Read report**, **Message tutor** |
    | Missed | Red ✕ | danger | **Message tutor** |
    | Cancelled · refunded | Red ✕ | neutral | **Payments**, **Message tutor** |
    | Booked | Ring in the child's colour | info | **Message tutor** |
    | Booked, Up next | The ring with a halo | info | **Message tutor** |
    | Live now | Solid child colour, pulsing | live | **Message tutor** |
    | Needs your payment | Dashed `--pending-dashed` ring | warning | **Review and pay** (primary), **Message tutor** |

- **Side panel** (beside the timeline from 1024px, under it below that):
  - "THIS WEEK" ("THAT WEEK" for other weeks), "8 lessons" and "3 done · 5 to come" (also
    "1 missed"; parts that are 0 are left out). Lessons waiting for payment and cancelled lessons
    don't count (`lessonProgress`).
  - Each child shown: their initial in their colour, "Neo" and "5 lessons · Maths, Physics" (or
    "No lessons this week").
  - "Nothing waiting for your payment", or "1 lesson waiting for your payment" in the warning
    colour, linking to Parent · Payments.
  - A key: Done, Coming up (ringed in the child's colour), Needs your payment, Missed or cancelled,
    The time right now.

#### Phones (under 640px)

- **Week bar:** **‹** and **›** (44px) either side of the week title, with "8 lessons this week"
  (plus "· 1 waiting for your payment" in the warning colour) under it, and "Back to this week" on
  other weeks.
- **Day strip:** seven day boxes, each with a dot per lesson (up to three) in the child's colour,
  amber for a lesson waiting for payment and red for one missed or cancelled. Today is filled with
  the primary colour. A day with lessons is a button that scrolls to it; a day without is greyed
  out and does nothing.
- **List:** only days with lessons, each under "TODAY · THURSDAY 22 OCTOBER" or "SATURDAY 24
  OCTOBER". This week starts at today: earlier days wait behind "2 earlier lessons this week" (and
  open by themselves when `?date=` or a day box points at one). Other weeks show every day.
  - An attended lesson is one line: ✓ "15:00 Neo · Quadratics, part 1" and **Read report**.
  - Every other lesson is a card: time and pill, title, the payer line, then its actions. The Up next
    lesson's card has a primary outline and "UP NEXT · STARTS IN 57 MIN" on top; a card waiting for
    payment has a dashed amber outline. When Up next is in a later week, its card shows above the
    list instead.
  - The red "Now · 15:08" line sits in today's list as on computers.
  - "No lessons this week." or, when only earlier lessons are left, "No more lessons this week."

- There is no reminders checkbox (those settings live on Parent · Profile → Notifications) and no
  "October so far" card (Home shows the month's attendance).
- **Mock data must agree with the other screens:**
  - Neo's missed lesson on 15 Oct.
  - Lesego's cancelled lesson on 16 Oct, which also appears as a refund on Parent · Payments.
  - Neo's 11 Oct Physics lesson was paid by Neo.
  - Lesego's two off-the-hour lessons: Thu 22 Oct 16:05 (30 min, just after Neo's 15:00) and Sat
    24 Oct 16:30 (45 min, overlapping Neo's 16:00), so the week shows odd times and an overlap.

---

### 7.15 Parent · Reports — `/parent/reports`

![Parent · Reports](./design/screens/parent-reports.png)

- **Header:** the title, "Every tutor writes a short report after each lesson. They all collect
  here." and **Download term summary (PDF)**.
- **Filters:** a child segmented control (Both / Neo / Lesego), a Subject select and a Period select
  (This term / Last 30 days / All time).
- **Report cards:**
  - The tutor's avatar, the topic "Maths · Quadratics, part 1" and the meta "Ms. Kagiso Molefe · Wed
    22 Oct, 15:00 · 60 min".
  - An attendance pill: "On time" (success) or "Late · 10 min" (warning).
  - The comment, "**Homework:** …" and a whiteboard file link.
- **Side column:**
  - **Neo this term** stats.
  - **Questions about a report?** with **Open messages**.
  - A checkbox card: "Email me each new report as soon as the tutor sends it".

---

### 7.16 Parent · Payments — `/parent/payments`

![Parent · Payments](./design/screens/parent-payments.png)

- **Three cards:**
  1. **Thanodi Plus · Active** (navy): "`[PRICE]` / month", "Covers Neo and Lesego: past papers,
     saved lesson notes and the AI study helper.", "Renews 1 November on card ending 4821", and the
     buttons **Manage plan** and **Cancel**.
  2. **Saved cards:** the default card (2px primary border) "VISA •••• 4821 · Expires 08/28 ·
     default", a second card "MC •••• 0937", and **+ Add card**.
  3. **October so far:** "`[TOTAL]`", Lessons (11) **P1,605**, Thanodi Plus `[PRICE]`, and a checkbox
     "Email me a monthly statement".
- **Payment history table:** DATE · FOR · CARD · STATUS · AMOUNT · RECEIPT. Statuses are Paid
  (success) and Refunded (neutral). The refund row is Lesego's 16 Oct lesson, "cancelled 24 h before".

---

### 7.17 Parent · Profile — `/parent/profile`

![Parent · Profile](./design/screens/parent-profile.png)

- **Header:** "Masego Seretse", "Parent · 2 children linked" and **Save changes**.
- **Your children** card (**+ Add a child**). One card per child:
  - Avatar, name and "Form 4 · Secondary · Public · BGCSE", with **Edit learning profile**.
  - Subject tags.
  - "What Neo can do": permission switches (`PermissionSwitchRow`):

    | Child | Permission | Hint | State |
    | --- | --- | --- | --- |
    | Neo | Find and book tutors himself | "Bookings appear on your calendar" | On |
    | Neo | Pay with his own card | "Card ending 7310" | On |
    | Neo | Send payment requests to you | "Up to `[LIMIT]` per month" | On |
    | Neo | You can see his messages with tutors | "Always on while he is under 18" | On, **locked** |
    | Lesego | Find and book tutors herself | "Only you book lessons for Lesego" | Off |
    | Lesego | Pay with her own card | "Not available for primary learners" | Off, **locked** |
    | Lesego | Join lessons from her own login | "She signs in with a PIN you set" | On |
    | Lesego | You can see her messages with tutors | — | On, **locked** |

- **Personal details:** Full name, Email, Mobile number (+267…), Language.
- **Notifications matrix:** columns Email and SMS; rows:
  - "A lesson is about to start"
  - "A tutor sends a report"
  - "A child asks me to pay for a lesson"
  - "A lesson is missed or cancelled"
  - "A payment goes through or is refunded"
- **Account & security:** Change password; Two-step sign-in by SMS (On pill); **Request download** of my data.
- **Side column:**
  - Thanodi Plus (navy) with **Manage plan**.
  - **Default payment card**: "Used for lessons you book and for your children’s payment requests."
  - **Child safety** note (`--accent`): "For children under 18 you can always see their lessons,
    reports and messages with tutors. This can’t be switched off."

---

### 7.18 Tutor · Today — `/tutor`

![Tutor · Today](./design/screens/tutor-today.png)

- **Header:** the date "Wednesday, 22 October", the greeting **"Dumela, Kagiso"** and the primary CTA
  **Start next lesson · 17:00** with a video icon, linking to `/lesson/[id]`.
- **Four stat cards:**

  | Card | Value | Subline |
  | --- | --- | --- |
  | Earned this month | P2,340 | "Paid out every Friday" (success) |
  | Lessons this week | 9 | "3 still to teach" |
  | Active students | 14 | "2 new this week" |
  | Reports to write | 1 (amber) | "Parents see them after class" |

- **Today’s lessons list:** rows of a time (bold, 56px wide), student name, "IGCSE Maths ·
  Simultaneous equations" and a status pill:

  | Pill | Colour |
  | --- | --- |
  | Report sent | success |
  | Report due | warning |
  | Starts in 2 h | info |
  | Confirmed | neutral |

- **After-class report** card (2px `--highlight-border`). This is the most important tutor form:
  - The heading and "Lesson with Neo Seretse · 15:00 · Quadratics".
  - **Attendance:** tile radios On time / Late / Absent. Choosing Late reveals a "Minutes late" input.
  - **Comment for parents:** a textarea, at least 30 characters.
  - **Homework:** a text input. Add an optional due-date picker if it's simple.
  - An attachment row: "Whiteboard_Quadratics.pdf attached automatically".
  - **Optional, recommended:** "Key takeaways" with up to 3 short lines. The AI draft is pre-filled
    and must be checked by the tutor, which drives the caption on the student's Lesson summary.
  - **Send report to parent**. Success toast: "Report sent to Masego". The lesson row changes to
    "Report sent".
- **Teaching tip** strip (`--accent`, sparkles icon): "Students who solve one problem on the
  whiteboard themselves in the first 10 minutes stay more engaged. Try handing Neo the pen early."
  Includes a **More tips** link to Resources.

---

### 7.19 Tutor · Calendar — `/tutor/calendar`

![Tutor · Calendar](./design/screens/tutor-calendar.png)

**A week view** (not a month view):
- **Header:** the title, "Week of 20–26 October · Botswana time (CAT)", ‹ **This week** › and
  **+ Add open slots**.
- **Legend:** Booked lesson (solid primary), Open for booking (2px dashed `--status-success-fg`),
  Unavailable (`--divider-soft`).
- **Grid:**
  - A time column, then Mon–Sun columns. Today's column header uses `--accent`.
  - Hour rows 14:00–20:00, each 64px tall.
  - Booked cells show the student name in white on primary. Open cells read "Open" in a green
    dashed box. Unavailable cells are plain grey.
  - **Interaction:** clicking an empty cell toggles open/unavailable. Clicking a booked cell opens
    a popover with the lesson details and **Message**.
- **Side column:**
  - **Booking settings:** Lesson length (60/45/30), Break between lessons (15 min / None / 30 min),
    Students can book up to (2 weeks / 1 week / 1 month ahead), and a checkbox "Repeat my open slots
    every week".
  - **This week:** Booked **12 lessons**, Still open **9 slots**, Expected earnings **P1,800**. These
    must match the grid's counts, so compute them, don't hard-code.
  - **Sync with Google Calendar** (secondary button, UI only).

---

### 7.20 Tutor · Students — `/tutor/students`

![Tutor · Students](./design/screens/tutor-students.png)

- **Header:** the title, "14 active students · 2 new this week" and a search input "Search by
  student or parent".
- **Table:** STUDENT (avatar, name, "Parent: Masego Seretse") · SUBJECT · LESSONS · NEXT LESSON ·
  HOMEWORK (pill: Due Fri / Handed in / None set).
  - Clicking a row selects it (`?student=`), and the selected row gets an `--accent` background.
- **Selected student panel** (2px primary border):
  - Avatar, name and "Form 4 · BGCSE Maths · parent Masego Seretse".
  - An inset box "GOAL SET BY PARENT": "Pass BGCSE Maths with a B or better".
  - **Topic progress** bars.
  - **Private notes (only you see these)** textarea.
  - Actions: **Message parent**, **Offer a lesson time** and **Past reports**.

---

### 7.21 Tutor · Resources — `/tutor/resources`

![Tutor · Resources](./design/screens/tutor-resources.png)

- **Header:** the title, "Your teaching materials, syllabus documents and resources shared by other
  tutors, ready to open in any lesson." and **+ Upload resource**, which opens a dialog: file, title,
  curriculum and subject, visibility, and a price if "For sale".
- **Tabs:** **My resources · 23**, **Shared by tutors**, **Syllabus documents**.
- A search input and a syllabus select.
- **Resource rows:** a type tile (PDF/IMG), the title, meta ("BGCSE Maths · used in 6 lessons ·
  updated 20 Oct"), a visibility pill and **Use in a lesson**.

  | Visibility | Pill colour |
  | --- | --- |
  | Private | neutral |
  | My students | info |
  | For sale · `[PRICE]` | success |

- **Side column:**
  - **Who can see a resource:**
    - **Private**: only you, for use in your lessons.
    - **My students**: appears in your students’ Resources.
    - **For sale**: other tutors can buy it for a price you set, minus Thanodi’s fee.
  - A copyright warning in warning colours: "Only upload material you made yourself or have
    permission to share. Past papers come from the syllabus documents tab, so don’t re-upload them."
  - **Teaching tips** (`--accent`).

---

### 7.22 Tutor · Earnings — `/tutor/earnings`

![Tutor · Earnings](./design/screens/tutor-earnings.png)

- **Payout card** (navy):
  - "Ready to pay out", **P1,028.50** and "Next automatic payout: Friday 24 Oct to bank account ending 2210".
  - Buttons **Pay out now** (accent-on-navy) and **Change bank account** (outline-on-navy).
- **Chart card:** "Your earnings, last 8 weeks", subtitle "After Thanodi’s fee".
  - A **vertical bar chart** with 8 weeks (1 Sep – 20 Oct) and values P450 → P1,150.
  - Bars use `--cat-1-light`; the latest week is solid `--primary`. Label each bar with its value.
  - Use the shadcn chart component (Recharts) with no gridlines and no legend.
  - Give it an `aria-label` that summarises the data.
- **Recent lessons statement table:** DATE · STUDENT · LESSON · PAID BY PARENT · THANODI FEE
  (`[RATE]`%) · YOU EARN. Fee and net show `[FEE]` / `[AMOUNT]` until the rate is decided.
  - **Download statement** button.

---

### 7.23 Tutor · Profile & pricing — `/tutor/profile`

![Tutor · Profile & pricing](./design/screens/tutor-profile.png)

**Purpose:** what parents see in search, and what the tutor teaches.

**Main column cards:**
1. **About you:** photo with **Change photo**, a Headline input ("Maths teacher · 6 years") and an
   "About your teaching" textarea.
2. **What you teach** (`TeachingPicker`). This writes `TutorOffering[]`. See the flow in section 8.6.
   - **Step 1, Level:** segmented control Primary | Secondary.
   - **Step 2, School system:** **Secondary only**. Segmented control "Public · Botswana national" |
     "Private · international".
   - **Step 3 (or 2 for primary), Curricula you teach:** a 3-column grid of selectable cards. Each card
     has a checkbox tick, the name, a description (e.g. "Senior secondary · Form 4–5") and a status
     line: "Not selected" / "Pick subjects below" / "1 subject" / "Entire curriculum". Cards toggle.
     - Primary shows PSLE, IB PYP and Cambridge Primary.
     - Public secondary shows JCE, BGCSE and BSSE.
     - Private secondary shows IGCSE, IB MYP, IB Diploma and A Levels. Use `TREE` from `curricula.ts`.
   - **Per selected curriculum,** a panel (`--surface-subtle`):
     - "BGCSE subjects", an **Entire curriculum** switch, and subject chips grouped by category.
     - Turning the switch on selects all chips. Unticking a chip while "entire" is on turns entire off
       and keeps the others selected.
     - Show the curriculum's `note` if it has one, e.g. BSSE's "being phased in" note.
     - Only allow the Entire switch when `allowEntireCurriculum` is true.
   - **Your teaching list** (dashed border): pills for every offering across all levels, e.g.
     "BGCSE · Mathematics", "IGCSE · Additional Mathematics", "PSLE · entire curriculum". Show
     "Nothing chosen yet." when empty.
   - **Languages you teach in:** English and Setswana tile checkboxes.
   - For IB Diploma subjects, add an SL/HL choice per subject (a small segmented control on the chip
     row). It isn't designed yet, so keep it minimal.
3. **Pricing:**
   - Three inputs: 60 minutes (P150), 45 minutes (P115), 30 minutes (P80).
   - Caption: "You earn the lesson price minus Thanodi’s fee of `[RATE]`%. For a 60-minute lesson you
     receive `[AMOUNT]`."
   - A checkbox "Offer a free 20-minute trial lesson to new students".
4. **Verification:** rows National ID (Omang) **Verified**, Teaching qualification **Verified**,
   Background check **In review**.

**Side column, preview:** the eyebrow "PREVIEW · HOW PARENTS SEE YOU" and a live `TutorCard` using the
current form values. Its tags are the selected curricula plus "Verified" and "Setswana". Below it is
the link "Set when parents can book you →" to the tutor calendar.

**Save:** the header **Save changes** button. Show a "You have unsaved changes" sticky bar on mobile
when the form is dirty.

---

## 8. Key flows (diagrams)

### 8.1 Booking and payment, including "Ask my parent to pay"

```mermaid
sequenceDiagram
  autonumber
  actor S as Student (Neo)
  participant App as Thanodi web app
  actor P as Parent (Masego)
  participant Pay as Payment provider
  actor T as Tutor

  S->>App: Find tutors → pick tutor → Book lesson
  App->>S: Book & pay: pick date/time, "What do you want to cover?"
  alt Student pays
    S->>App: Who's paying? = "I'll pay"
    App->>Pay: Card payment (hosted fields)
    Pay-->>App: Success
    App->>S: Toast "Lesson booked" → My lessons (calendar)
    App->>T: Lesson appears on tutor calendar
    App->>P: Lesson appears on parent calendar ("Neo paid")
  else Ask parent to pay
    S->>App: Who's paying? = "Ask Masego to pay"
    App->>App: Create lesson status = awaiting_payment (hold 12 h)
    App->>P: Payment request banner on Parent · Home (+ email/SMS)
    App->>S: Calendar chip "waiting for payment" (dashed)
    alt Parent approves
      P->>App: Review and pay
      App->>Pay: Card payment
      Pay-->>App: Success
      App->>S: Status → booked
      App->>T: Lesson appears on tutor calendar
    else Parent declines or 12 h passes
      P->>App: Decline (optional message)
      App->>S: Status → cancelled, slot released
    end
  end
```

### 8.2 Lesson lifecycle (drives every status pill and timeline dot)

```mermaid
stateDiagram-v2
  [*] --> awaiting_payment: student asks parent to pay
  [*] --> booked: paid at checkout
  awaiting_payment --> booked: parent pays
  awaiting_payment --> cancelled: parent declines / 12 h hold expires
  booked --> cancelled: cancelled ≥ 12 h before (refunded)
  booked --> live: tutor or student joins (opens 10 min before)
  booked --> missed: student never joins
  live --> completed: last person leaves after the end time, or the end time passes with nobody in the call
  completed --> [*]
  missed --> [*]
  cancelled --> [*]

  state completed {
    [*] --> report_due
    report_due --> report_sent: tutor sends after-class report
  }
```

The tutor can write and send the after-class report once the lesson's start time has passed, even while the lesson is still on; sending it doesn't close the room. It counts as due ("Report due", Reports to write) from the end time. A `booked` lesson past its end time shows as done in lists until the backend marks it `completed`.

**Status to UI mapping (use one `lessonStatusView()` helper everywhere):**

| Lesson status | Student view | Parent view | Tutor view | Pill | Timeline dot |
| --- | --- | --- | --- | --- | --- |
| `awaiting_payment` | "Waiting for Masego to pay" | "Needs your payment" | (not shown until paid) | warning | dashed amber ring |
| `booked` (future) | "Booked · paid" | "Booked" | "Confirmed" | info / neutral | ring in the subject's or child's colour |
| `booked` (today, < 2 h away) | "Starts in 1 h 52 min" | "Booked" | "Starts in 2 h" | info | the ring, with a halo on the next lesson |
| `live` | "Live now · Join" | "Live now" | "Live now · Rejoin" | live | solid, pulsing |
| `completed` + `report_due` | "Done" | "Attended" | "Report due" | success / warning | grey ✓ |
| `completed` + `report_sent` | "Done · View summary" | "Attended · Read report" | "Report sent" | success | grey ✓ |
| `missed` | "Missed · Rebook" | "Missed" | "Absent" | danger | red ✕ |
| `cancelled` | "Cancelled" | "Cancelled · refunded" | "Cancelled" | neutral | red ✕ |

### 8.3 After the lesson: one report feeds three screens

```mermaid
flowchart LR
  Room["Live lesson ends"] --> TR["Tutor · Today<br/>After-class report<br/>(attendance, comment, homework,<br/>takeaways, whiteboard PDF)"]
  AI["AI draft of takeaways<br/>+ agenda (optional)"] -.-> TR
  TR -->|Send report| Rep[("Report")]
  Rep --> SS["Student · Lesson summary<br/>takeaways · covered · whiteboard · note · homework"]
  Rep --> PH["Parent · Home<br/>Latest tutor report"]
  Rep --> PR["Parent · Reports<br/>all reports, filterable"]
  Rep --> CAL["Calendars<br/>status → Done / Attended"]
  SS -->|Mark as done| HW[("Homework status")]
  HW --> PH
```

### 8.4 Joining a lesson

```mermaid
flowchart TD
  A["My lessons / Tutor Today"] --> B{"Now ≥ start − 10 min?"}
  B -- No --> C["Join disabled: 'Opens at 16:50'"]
  B -- Yes --> D["/lesson/[id]"]
  D --> E{"Camera + mic permission?"}
  E -- Granted --> F["Video mode, quality = profile default (Auto)"]
  E -- Denied camera --> G["Voice-only mode + banner 'Camera blocked — enable in browser settings'"]
  E -- Denied mic --> H["Banner: 'Microphone needed to talk' + retry"]
  F --> I["User can switch: HD / Auto / Data saver / Voice only"]
```

### 8.5 Find tutors filter cascade

```mermaid
flowchart TD
  L["Level: Any | Primary | Secondary"] --> S["School system: Any | national | international<br/>(labels change when Secondary)"]
  S --> C["Curriculum chips = CURRICULA filtered by level & system"]
  C --> Q{"Curriculum chosen?"}
  Q -- No --> N["Subject area shows 'Choose a curriculum to pick a subject.'"]
  Q -- Yes --> SUB["Subject chips grouped by category + 'Any subject'"]
  L -. "change makes curriculum invalid" .-> R["Reset curriculum + subject to Any"]
  S -. "change makes curriculum invalid" .-> R
  C -. "change" .-> RS["Reset subject to Any"]
  SUB --> M["Match: tutor has ANY offering where level/system/curriculum fit<br/>AND (subject = filter OR filter = Any OR offering = entire curriculum)"]
  N --> M
```

### 8.6 Tutor "What you teach"

```mermaid
flowchart TD
  A["Level"] -->|Primary| P["Curricula: PSLE · IB PYP · Cambridge Primary"]
  A -->|Secondary| B["School system"]
  B -->|Public · Botswana national| N["Curricula: JCE · BGCSE · BSSE"]
  B -->|Private · international| I["Curricula: IGCSE · IB MYP · IB Diploma · A Levels"]
  P --> X["Tick one or more curriculum cards"]
  N --> X
  I --> X
  X --> Y["Panel per ticked curriculum:<br/>Entire curriculum switch OR pick subjects (by category)"]
  Y --> Z["Teaching list (all levels) → TutorOffering[]"]
  Z --> PV["Live preview card + search tags"]
```

### 8.7 Community question to verified answer

```mermaid
flowchart LR
  Q["Student asks<br/>(title, details, photo, curriculum, subject)"] --> F["Feed · status Unanswered"]
  F --> A["Students/tutors answer<br/>(explanation required, contact details blocked)"]
  A --> H["Asker marks Helpful → +10 pts"]
  A --> V["Tutor verifies → +25 pts, pinned, status Verified"]
  F --> T["'Still stuck?' → Find a tutor (pre-filtered)"]
```

---

## 9. Shared component inventory

Build these once and reuse them. "shadcn" means the component is a thin wrapper over a shadcn
primitive.

### 9.1 Shell

| Component | Description |
| --- | --- |
| `AppShell` | Sidebar plus content area; takes `role`. On mobile it renders a `MobileTopBar` and `MobileTabBar` instead (section 12). |
| `RoleSidebar` | Built from `NAV[role]`, handles the active state and the account chip |
| `AccountChip` | Avatar, name and subline; links to `PROFILE_HREF[role]` |
| `PageHeader` | Optional eyebrow, title, subtitle, optional back link and right-side actions |
| `SectionCard` | White card with radius 16, 1px border, padding 20–24, optional title and action |

### 9.2 Display

| Component | Description |
| --- | --- |
| `StatusPill` | Props `tone: success \| info \| warning \| danger \| neutral \| live`, plus `children` |
| `Tag` | Small radius-6 label; `matched` makes it use info colours |
| `Avatar` | Initials on a hashed tint; sizes 36, 44, 48, 52, 56, 72, 140 (shadcn Avatar) |
| `StatCard` | Label, big number, subline, optional progress bar |
| `ProgressBar` | 8px track `--border` and fill `--primary` (shadcn Progress) |
| `NavyCard` | Hero or upsell card on `--navy`, with eyebrow in `--brand-sky` |
| `NoticeBox` | Info (`--accent`) or warning (warning colours) note with optional bold lead-in |
| `EmptyState` | Dashed card with text and an action |

### 9.3 Inputs

| Component | Description |
| --- | --- |
| `SegmentedControl` | shadcn ToggleGroup styled as in section 3.6 |
| `FilterChip` | Toggle chip with `aria-pressed` |
| `TileRadioGroup` | Big selectable radio tiles (Who's paying, Attendance, Video quality) |
| `PermissionSwitchRow` | Label, hint and switch, with a locked variant |
| `NotificationMatrix` | Rows × channels of checkboxes |

### 9.4 Domain

| Component | Description |
| --- | --- |
| `CurriculumFilter` | The full cascade from section 7.4, used by both Find tutors pages |
| `TeachingPicker` | Tutor "What you teach" (section 7.23) |
| `TutorCard` | Search result and preview card |
| `WeekTimeline` | A week as a list down a line, with `UpNextCard`, `WeekGlance` and `TimelineKey` (sections 7.2, 7.14) |
| `MonthView` | Month grid with lesson lines and the chosen day's panel (section 7.2) |
| `WeekPhone` | Parent · Calendar on phones (section 7.14) |
| `ViewSwitch` | Month and Week as links styled like a segmented control |
| `WeekAvailabilityGrid` | Tutor calendar grid |
| `LessonRow` | One lesson: time and pill, title, details and actions (timeline rows, the month's day panel) |
| `NextLessonHero` | Section 7.2 |
| `ReportCard` | Full and compact variants |
| `LessonSummaryView` | Section 7.3 sections |
| `PaymentRequestBanner` | Section 7.13 |
| `SlotPicker`, `WhoPaysPicker`, `CardForm`, `OrderSummary` | Booking |
| `SavedCards`, `PaymentHistoryTable` | Payments |
| `ThreadList`, `ChatThread`, `MessageBubble`, `AttachmentBubble`, `LessonOfferCard`, `Composer`, `SafetyNote` | Messages |
| `QuestionCard`, `AnswerCard`, `PointsCard`, `LeaderboardTable` | Community |
| `VideoStage`, `VoiceOnlyStage`, `SelfView`, `CallControls`, `QualitySwitch`, `LiveBadge`, `Whiteboard`, `LessonTools`, `DocumentsPanel` | Lesson room |
| `EarningsChart` | Tutor · Earnings |
| `ResourceRow`, `UploadResourceDialog` | Tutor · Resources |

---

## 10. Data model and mock data

### 10.1 Entity diagram

```mermaid
erDiagram
  PARENT ||--o{ STUDENT : "links (child)"
  STUDENT ||--|| LEARNING_PROFILE : has
  TUTOR ||--o{ TUTOR_OFFERING : teaches
  TUTOR_OFFERING }o--|| CURRICULUM : "from curricula.ts"
  STUDENT ||--o{ LESSON : attends
  TUTOR ||--o{ LESSON : teaches
  LESSON ||--o| PAYMENT : "paid by"
  LESSON ||--o| PAYMENT_REQUEST : "may have"
  LESSON ||--o| REPORT : "after class"
  REPORT ||--o| LESSON_SUMMARY : "feeds"
  THREAD ||--o{ MESSAGE : contains
  STUDENT ||--o{ QUESTION : asks
  QUESTION ||--o{ ANSWER : has
  TUTOR ||--o{ RESOURCE : owns
  TUTOR ||--o{ PAYOUT : receives
```

### 10.2 Types (`src/lib/types.ts`)

```ts
import type { Level, System } from "./curricula";

export type Role = "student" | "parent" | "tutor";
export type Money = number; // Pula, stored in thebe (P1 = 100 thebe) to avoid float errors

export interface UserBase {
  id: string; role: Role; fullName: string; firstName: string; initials: string;
  email: string; avatarUrl?: string;
}

export interface LearningProfile {
  level: Level; system: System; curriculumId: string;       // e.g. "bgcse"
  year: string;                                             // "Form 4", "Standard 6"
  subjectIds: string[];                                     // ids from curricula.ts
  goals: { subjectId: string; targetGrade: string }[];
  preferredLanguage: "English" | "Setswana" | "Either";
  school?: string;
}

export interface StudentPermissions {
  canBook: boolean; canPayOwnCard: boolean; canRequestParentPayment: boolean;
  monthlyRequestLimit?: Money; canJoinWithPin?: boolean;
}

export interface Student extends UserBase {
  role: "student"; isUnder18: boolean; linkedParentId?: string;
  learningProfile: LearningProfile; permissions: StudentPermissions;
  card?: SavedCard; points: number; communityLevel: number;
}

export interface Parent extends UserBase {
  role: "parent"; childIds: string[]; cards: SavedCard[]; plan?: Plan; phone?: string;
}

export interface TutorOffering {                       // matches curricula.ts
  curriculumId: string; subjectId?: string; entireCurriculum?: boolean; ibLevel?: "SL" | "HL";
}

export interface Tutor extends UserBase {
  role: "tutor"; headline: string; bio: string; offerings: TutorOffering[];
  languages: ("English" | "Setswana")[];
  prices: { min60: Money; min45: Money; min30: Money }; freeTrial: boolean;
  verification: { id: VerifyState; qualification: VerifyState; background: VerifyState };
  rating: number; lessonsTaught: number; nextFreeSlot?: string; // ISO
}
export type VerifyState = "verified" | "in_review" | "not_started";

export type LessonStatus = "awaiting_payment" | "booked" | "live" | "completed" | "missed" | "cancelled";
export interface Lesson {
  id: string; studentId: string; tutorId: string; curriculumId: string; subjectId: string;
  title: string; goal?: string; start: string; /* ISO, Africa/Gaborone */ durationMin: 30 | 45 | 60;
  status: LessonStatus; reportStatus?: "report_due" | "report_sent";
  payer: "student" | "parent"; paymentId?: string; paymentRequestId?: string;
  price: Money; refunded?: boolean;
}

export interface Report {
  id: string; lessonId: string; attendance: "on_time" | "late" | "absent"; lateMinutes?: number;
  comment: string; homework?: { text: string; due?: string; done: boolean };
  files: FileRef[]; takeaways?: string[]; aiDrafted?: boolean; tutorApproved?: boolean;
  agenda?: { time: string; title: string; detail: string }[]; sentAt: string;
}

export interface PaymentRequest {
  id: string; lessonId: string; fromStudentId: string; toParentId: string;
  amount: Money; expiresAt: string; status: "pending" | "paid" | "declined" | "expired";
}

export interface Payment {
  id: string; date: string; description: string; detail: string; payerLabel: string;
  cardLabel: string; status: "paid" | "refunded" | "waiting"; amount: Money | null; receiptUrl?: string;
}

export interface SavedCard { brand: "visa" | "mastercard"; last4: string; expiry: string; isDefault?: boolean; kind?: "debit" | "credit" }
export interface Plan { name: "Thanodi Plus"; price: Money | null; renewsOn: string; covers: string[] }
export interface FileRef { id: string; name: string; kind: "pdf" | "img"; sizeKb: number; url?: string }

export interface Thread { id: string; participantIds: string[]; aboutStudentId?: string; lastMessageAt: string; preview: string }
export interface Message {
  id: string; threadId: string; senderId: string; sentAt: string; readAt?: string;
  kind: "text" | "file" | "lesson_offer"; text?: string; file?: FileRef;
  offer?: { start: string; durationMin: number; curriculumId: string; subjectId: string; price: Money; status: "open" | "accepted" | "expired" };
}

export interface Question { id: string; authorId: string; title: string; body: string; imageUrl?: string;
  curriculumId: string; subjectId: string; topic?: string; pastPaperRef?: string;
  status: "unanswered" | "answered" | "verified"; createdAt: string; answerCount: number }
export interface Answer { id: string; questionId: string; authorId: string; body: string; helpfulCount: number;
  verifiedByTutorId?: string; createdAt: string }

export interface Resource { id: string; tutorId: string; title: string; kind: "pdf" | "img";
  curriculumId: string; subjectId?: string; visibility: "private" | "my_students" | "for_sale";
  price?: Money; usedInLessons: number; updatedAt: string }
```

### 10.3 Data-access layer (mock now, Supabase later)

Every page imports only from `src/lib/data/*`. Each function is `async` and returns typed data. In v1
they read from `src/lib/mock/*`.

```ts
// src/lib/data/lessons.ts
export async function getLessonsForStudent(studentId: string, month: string): Promise<Lesson[]>;
export async function getLessonsForParent(parentId: string, month: string, childId?: string): Promise<Lesson[]>;
export async function getTutorWeek(tutorId: string, weekStart: string): Promise<{ lessons: Lesson[]; open: Slot[] }>;
export async function getLessonSummary(lessonId: string): Promise<{ lesson: Lesson; report: Report }>;
// src/lib/data/tutors.ts
export async function searchTutors(filter: TutorFilter): Promise<Tutor[]>; // implements 7.4 matching
// src/lib/data/booking.ts
export async function createBooking(input: BookingInput): Promise<Lesson>;          // paid
export async function requestParentPayment(input: BookingInput): Promise<PaymentRequest>;
// …and similar for reports, messages, payments, community, resources, earnings, profiles.
```

Use server actions for mutations, e.g. `sendReport`, `markHomeworkDone` and `toggleSlot`, calling the
same data functions. Use `revalidatePath` after mutations.

### 10.4 Mock fixtures

Create `src/lib/mock/` with `users.ts`, `tutors.ts`, `lessons.ts`, `reports.ts`, `payments.ts`,
`messages.ts`, `community.ts` and `resources.ts`. Fill them from the screen specs above.

**The numbers must agree across screens:** attendance counts, payment totals, calendar dots, the
payment request and the refund. The key facts are listed below.

| Tutor | Offerings | Price | Rating · lessons · next free |
| --- | --- | --- | --- |
| Ms. Kagiso Molefe | BGCSE Mathematics; BSSE General & Scientific Mathematics; JCE Mathematics; IGCSE Mathematics & Additional Mathematics | P150 | 4.9 · 310 · Today 17:00 |
| Thato Sebego | BSSE Physics; BGCSE Physics, Mathematics, Science Double Award; JCE Integrated Science, Mathematics | P90 | 4.8 · 96 · Tomorrow 15:30 |
| Boitumelo Kgosi | IGCSE / A Level / IB Diploma / BGCSE Chemistry | P180 | 5.0 · 402 · Thu 18:00 |
| Onalenna Mosweu | BGCSE English Language & Literature; BSSE English; JCE English & Setswana; PSLE English & Setswana | P110 | 4.7 · 154 · Sat 10:00 |
| Lorato Dintwe | A Level Maths, Further Maths, Computer Science; IB DP Maths AA; IGCSE Computer Science | P200 | 4.9 · 88 · Fri 19:00 |
| Gofaone Nkwe | PSLE entire curriculum; Cambridge Primary Maths & Science; JCE Maths | P80 | 4.8 · 211 · Today 16:00 |
| Refilwe Kgari | IB PYP entire curriculum; Cambridge Primary English & Maths | P140 | 4.9 · 176 · Mon 15:00 |

**Other key facts:**
- Neo has a lesson today at 15:00 (done, report due → sent) and at 17:00 (next).
- Payment request: Physics with Thato, Sat 1 Nov 10:00, P90, pending, expires 12 h after creation.
- Lesego's 16 Oct lesson was cancelled and refunded P80.
- Neo's 11 Oct Physics lesson was paid by Neo with Visa 7310.

### 10.5 Curricula

`src/lib/curricula.ts` (provided) exports:
- `CURRICULA`: each curriculum with its categories and subjects.
- `TREE`: level → system → curriculum ids.
- `TutorOffering`.
- `getCurriculum(id)` and `subjectsByCategory(id)`.

Use it for every curriculum or subject UI: filters, the teaching picker, learning profiles, community
tags and resource tags. Display format is always **"<Curriculum short name> · <Subject name>"**, e.g.
"BGCSE · Mathematics".

---

## 11. Formatting, copy and localisation

Put all formatting in `src/lib/format.ts`.

| Thing | Format | Examples |
| --- | --- | --- |
| Money (lists, cards) | `P` + amount, thousands comma, no decimals if whole | P150, P2,340, P1,605 |
| Money (checkout, receipts, statements) | 2 decimals | P150.00, P1,028.50 |
| Price per hour | "P150 / hour" | |
| Date (short) | `EEE d MMM` | Wed 22 Oct |
| Date (long) | `EEEE d MMMM` | Wednesday 22 October |
| Time | 24-hour `HH:mm` | 17:00 |
| Time range | `HH:mm–HH:mm` (en dash) | 17:00–18:00 |
| Relative | "Today, 17:00", "Tomorrow 15:30", "2 h ago", "Yesterday" | |
| Countdown | "STARTS IN 1 H 52 MIN" (eyebrow), "Starts in 1 h 52 min" (pill) | |
| Time zone | Always **Africa/Gaborone (CAT, UTC+2)**. Label it "Botswana time (CAT)" where times are set. | |
| Phone | +267 7X XXX XXX | |
| Card | "Visa •••• 4821", "MC •••• 0937" | |

**Copy rules:**
- Use sentence case for buttons and headings ("Book lesson", not "Book Lesson"). Eyebrows are uppercase.
- Use curly quotes and apostrophes (’ “ ”) in UI text.
- Be short, warm and direct. Use Setswana greetings in welcomes ("Dumela, Kagiso").
- Placeholders in brackets (`[PRICE]`) must render visibly, styled as normal text.

**Localisation:** v1 is English. Setswana comes later, so keep user-facing strings out of deep logic
(component props or a `copy.ts` per feature), so you can add `next-intl` later without rewriting
components.

---

## 12. Responsive behaviour

| Breakpoint | Shell | Content |
| --- | --- | --- |
| **≥ 1024px** (`lg`) | Fixed 240px sidebar | Two-column layouts (main flex 3, side flex 2) |
| **640–1023px** | Sidebar hidden. Top bar with logo, page title and menu button that opens the sidebar in a shadcn `Sheet` from the left. | Columns stack; side column goes **below** main |
| **< 640px** | Top bar plus a **bottom tab bar** (64px, safe-area padding) with the role's first 4 nav items and **More**, which opens a sheet with the rest and the profile link | Single column, page padding 16px, tables scroll horizontally inside their card |

**Bottom tab bar items:**

| Role | Tabs |
| --- | --- |
| Student | My lessons, Find tutors, Resources, Messages, More (Community, Payments, Profile) |
| Parent | Home, Calendar, Find tutors, Messages, More (Reports, Payments, Profile) |
| Tutor | Today, Calendar, Students, Messages, More (Resources, Earnings, Profile & pricing) |

**Per-screen notes:**
- **Calendars:** below 640px, Parent · Calendar switches to its phone layout (section 7.14), and
  Student · My lessons' month grid shows a dot per lesson instead of lines, with the day panel under it.
- **Find tutors:** below 1024px the filters go into a "Filters (3)" button that opens a bottom sheet;
  results take the full width.
- **Messages:** the list ⇄ conversation pattern described in section 7.10.
- **Lesson room:** the phone layout from section 7.1.
- **Tables** (leaderboard, students, payments, earnings): keep the table but wrap it in
  `overflow-x-auto` with min-width 560–640px.

---

## 13. Accessibility

- Text contrast is at least **4.5:1**. All token pairs above pass. Don't put muted text on `--accent`.
- Every interactive element is a native `<button>`, `<a href>` or `<input>` with a visible label.
  Icon-only buttons need an `aria-label`.
- The current nav item has `aria-current="page"`. Toggle chips and segmented items have `aria-pressed`.
  Switches have `role="switch"` and `aria-checked`.
- Status is never shown by colour alone: pills always contain text, and calendar lines and timeline
  rows include the time and subject or child.
- Each calendar cell's aria-label includes the date and lesson count. Arrow keys move between days.
- Focus ring: 2px `--ring`, 2px offset, visible on all controls.
- Tap targets are at least 44×44px.
- Decorative SVGs have `aria-hidden="true"`. Informative ones (charts, whiteboard thumbnails) have
  `role="img"` and an `aria-label`.
- Forms: errors appear under the field and are linked with `aria-describedby`. Focus moves to the
  first error on submit.
- Respect `prefers-reduced-motion` and avoid decorative animation.

---

## 14. Performance and low-data design

Many users are on paid mobile data. Treat bytes as the user's money.

- **Only the lesson room loads heavy libraries.** Excalidraw uses `next/dynamic`
  with `ssr: false`, imported only under `/lesson/*`. The LiveKit SDK is imported only by the lesson
  room's components, so no other route loads it.
- Use Server Components by default to keep client JavaScript small.
- Images use `next/image` with explicit sizes. Avatars use initials, not photos, unless uploaded.
- One font family with 4 weights, loaded through `next/font` (self-hosted, no layout shift).
- Show data estimates wherever video quality is chosen.
- PWA: add `app/manifest.ts` (name "Thanodi", theme colour `#1D5FA8`, background `#F5F7FA`) so the app
  can be installed on a home screen. Add the offline service worker for Resources' saved files later.
- Don't show autoplaying video anywhere outside the lesson room.

---

## 15. Build order and acceptance checklist

Work in this order and finish each milestone before starting the next.

### M0: Foundations
- [ ] Next.js app with `src/`, Tailwind v4, shadcn (Base UI, Vega) initialised
- [ ] Tokens from section 3.8 in `globals.css`; Plus Jakarta Sans loaded
- [ ] shadcn components added: button, input, label, select, textarea, checkbox, radio-group, switch,
      tabs, toggle-group, badge, avatar, card, dialog, sheet, dropdown-menu, popover, table, progress,
      separator, scroll-area, tooltip, sonner, chart
- [ ] `src/lib/curricula.ts`, `types.ts`, `format.ts` and `permissions.ts` in place
- [ ] Mock fixtures and data-access functions (section 10)
- [ ] `src/config/nav.ts` and `placeholders.ts`
- **Accept when** a demo page shows every button, chip, pill and card variant using only tokens.

### M1: Shell
- [ ] `AppShell`, `RoleSidebar`, `AccountChip`, `PageHeader`; role layouts for student, parent and tutor
- [ ] Mobile top bar, sheet and bottom tab bar
- [ ] A role switcher in dev only (e.g. `?as=parent`) to preview roles without auth
- **Accept when** every route in section 6.1 renders a stub inside the correct shell with the correct
  active item, and every sidebar is identical within a role.

### M2: Find tutors and booking
- [ ] `CurriculumFilter` with exact cascade and matching (unit-test the matching function)
- [ ] `TutorCard`; parent context tiles; student profile-match box
- [ ] Book & pay for both roles, including Who's paying? and the payment request creation
- **Accept when** these checks pass:
  - Parent "Neo" shows 2 tutors (Molefe, Sebego) for BGCSE · Mathematics.
  - "Lesego" shows Mosweu and Nkwe for PSLE.
  - Switching Level to Primary clears an IB Diploma selection.

### M3: Lessons, calendars and reports
- [ ] `WeekTimeline`, `MonthView`, `NextLessonHero`; Student · My lessons; Parent · Calendar
- [ ] Student · Lesson summary; Parent · Home (with payment request banner); Parent · Reports
- [ ] One `lessonStatusView()` used by every pill and timeline dot
- **Accept when** the October mock data matches section 7.2 and section 7.14, and `?date=` opens a
  calendar on that day.

### M4: Tutor workspace
- [ ] Today (after-class report form sends and updates status); Calendar week grid; Students; Resources;
      Earnings (chart); Profile & pricing with `TeachingPicker` and live preview
- **Accept when** sending a report changes "Report due" to "Report sent", and the student's summary
  and parent's reports show the new report (mock store in memory is fine).

### M5: Messages, payments, community, resources, profiles
- [ ] `MessagesLayout` for all three roles, with lesson offers, attachments and clickable links
- [ ] Payments for student and parent; Resources with lesson notes, tutor files and the study helper;
      Community, Question, Leaderboard
- [ ] Student and Parent profiles, with permission switches (locked ones disabled with hints)

### M6: Live lesson room
- [ ] Room UI with a mock `VideoStage`, `QualitySwitch`, voice-only mode, mute, controls, leave dialog
- [ ] Excalidraw whiteboard (dynamic import) with grid background and tool mapping
- [ ] Phone layout
- **Accept when** the quality switch, voice-only, mute and leave all behave as in section 7.1, and
  Excalidraw is not in any other route's bundle.

### M7: Polish
- [ ] Loading skeletons, empty states, error states for every page
- [ ] Responsive pass at 360, 768, 1024 and 1440px
- [ ] Accessibility pass (keyboard-only walkthrough of booking and the report form; axe has no
      serious issues)
- [ ] Visual check against every screenshot in `docs/design/screens/`

---

## 16. Placeholders and open decisions

### 16.1 Placeholders (render visibly; replace later)

```ts
// src/config/placeholders.ts
export const PLACEHOLDERS = {
  PLUS_PRICE: "[PRICE]",              // Thanodi Plus monthly price
  RESOURCE_PRICE: "[PRICE]",          // tutor resource sale price default
  FEE_RATE: "[RATE]",                 // Thanodi commission %
  TUTOR_NET: "[AMOUNT]",              // tutor take-home for 60 min
  FEE_AMOUNT: "[FEE]",
  PAYMENT_PROVIDER: "[PAYMENT PROVIDER]",
  PARENT_REQUEST_LIMIT: "[LIMIT]",    // monthly cap on child payment requests
  MONTH_TOTAL: "[TOTAL]",
  SCHOOL_NAME: "[School name]",
} as const;
```

### 16.2 Not designed yet: build simply, in the same style

| Item | What to build |
| --- | --- |
| Sign-in and sign-up | Email and password; role choice (student / parent / tutor); parent can add children; child PIN login |
| Onboarding | Learning profile for students; tutor "What you teach" and verification upload |
| Tutor public profile page | Full bio, all offerings grouped by curriculum, reviews, availability, **Book lesson** |
| Ask-a-question dialog | Section 7.7 |
| Upload-resource dialog | Section 7.21 |
| Reschedule dialog | Pick from the tutor's open slots |
| Notifications bell | List of recent events: report sent, payment request, lesson starting |
| 404 and error pages | Use the shell and `EmptyState` |

### 16.3 Decisions already made (don't change without asking)

- Video is the default and voice-only is optional. Quality defaults to Auto.
- Payments are card-only in v1. Live 1:1 lessons are not recorded.
- Parents always see under-18s' messages with tutors (locked).
- Primary-school learners cannot pay or book; their parent does.
- Students with a linked parent choose per lesson: "I'll pay" or "Ask parent to pay" (12-hour hold).
- Join opens 10 minutes before the start. Free cancellation is allowed up to 12 hours before.
- AI-drafted lesson takeaways must be approved by the tutor before students see them.

### 16.4 Still open (ask the product owner)

- Thanodi Plus price, commission rate and child payment-request limit.
- Payment provider (DPO, PaySwitch or similar). This decides the `CardForm` implementation.
- Whether older or self-funded students can sign up without a linked parent (UI already supports it).
- Final logo (the "T" mark is a placeholder).
- The final BSSE subject list (see the notes in `curricula.ts`).
