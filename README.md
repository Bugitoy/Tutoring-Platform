# Thanodi

**A video-first tutoring app for Botswana.** Students, parents and tutors meet in a live lesson room with video, chat and a shared whiteboard, built to hold up on slow and expensive mobile data.

<p align="center">
  <img src="docs/screenshots/lesson-room.png" alt="The Thanodi lesson room: two video tiles beside a shared whiteboard, with chat, voice-only, screen share and a data-saver quality control" width="900">
</p>

> **Status:** the frontend and the live lesson room are built. Live video, chat and the whiteboard run on LiveKit. Everything else (lessons, tutors, payments, community) uses mock data. Accounts, the database (Supabase), payments and email (Resend) are planned, not built. See [thanodi-plan.md](thanodi-plan.md).

## What it does

- **Live lessons.** One-to-one video with a shared whiteboard, chat and lesson notes. Voice-only is always one tap away. If the connection stays weak, the app offers to switch to voice.
- **Built for data costs.** Quality modes (HD, Auto, Data saver) with a running estimate of data used per hour. Phones on mobile data start on Data saver.
- **A full whiteboard.** Excalidraw with pages, sections, lined and graph paper, math, photo uploads, and past papers you can write on directly. Export when the lesson ends.
- **Three portals.** Students book and join lessons. Parents book, pay and read reports for their children. Tutors manage their day, students, earnings and teaching resources.
- **Find a tutor.** Search and filter by subject, syllabus (BGCSE and others) and price, then book and pay.
- **Community Q&A.** Ask and answer exam questions with math rendering, tutor-verified answers, points and a leaderboard.
- **Study resources.** Past papers, syllabi, flashcards and a question bank. Tutors can turn past papers into quizzes with Gemini.

## Screenshots

| Student: My lessons | Student: Find tutors |
| --- | --- |
| ![My lessons](docs/screenshots/student-lessons.png) | ![Find tutors](docs/screenshots/student-find-tutors.png) |

| Student: Community | Student: Library |
| --- | --- |
| ![Community](docs/screenshots/student-community.png) | ![Library](docs/screenshots/student-library.png) |

| Parent: Home | Parent: Reports |
| --- | --- |
| ![Parent home](docs/screenshots/parent-home.png) | ![Parent reports](docs/screenshots/parent-reports.png) |

| Tutor: Today | Tutor: Resources |
| --- | --- |
| ![Tutor today](docs/screenshots/tutor-today.png) | ![Tutor resources](docs/screenshots/tutor-quizzes.png) |

<p align="center">
  <img src="docs/screenshots/lesson-room-phone.png" alt="The lesson room on a phone" width="300"><br>
  <sub>The lesson room on a phone</sub>
</p>

## Tech stack

| Area | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router), React 19, TypeScript |
| Styling | Tailwind CSS 4, shadcn/ui, Base UI, lucide icons |
| Video, audio, chat | LiveKit (`livekit-client`, `livekit-server-sdk`) |
| Whiteboard | Excalidraw, with KaTeX for math |
| Documents | `pdf-lib`, `pdfjs-dist` |
| AI | Google Gemini (`@google/genai`), used server-side for quizzes |
| Planned backend | Supabase (database, auth, storage), Resend (email), Vercel (hosting) |

## Getting started

You need Node.js 20 or later (24 recommended).

```bash
npm install
cp .env.example .env.local   # optional, see below
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). It redirects to the student portal.

**Try the three roles.** Use the Student / Parent / Tutor switcher at the bottom right, or open a lesson as someone else with `?as=tutor`. Open `/lesson/lesson-neo-oct-22-pm` as the student in one tab and with `?as=tutor` in another to talk to yourself.

### Environment variables

Without any keys the app still runs. The lesson room falls back to a demo mode with placeholder video (you can also force it with `?call=demo`).

| Variable | Needed for |
| --- | --- |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Real video calls. From LiveKit Cloud, Settings, API keys. |
| `GEMINI_API_KEY` | Splitting past papers into quiz questions. From Google AI Studio. |

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` | ESLint |
| `npm test` | Unit tests for matching, lessons, the board, quizzes and more |
| `node scripts/audit.mjs` | Responsive and accessibility audit of every route (needs a running server) |

## Project layout

```
src/app/            Routes: /student, /parent, /tutor, /lesson/[lessonId]
src/components/     UI, including the lesson room, whiteboard and quizzes
src/lib/            Pure logic with tests: matching, lessons, board, call, quizzes
src/lib/mock/       Mock data used until the backend exists
docs/               Frontend spec, flow diagrams, design screens, README screenshots
scripts/            Audit, design comparison and sample-document tools
thanodi-plan.md     Build plan, stage by stage
```

## How it works

The flow diagrams in [docs/diagrams](docs/diagrams) cover booking and payment, the lesson lifecycle, joining a lesson and the community. The full written spec is [docs/FRONTEND_SPEC.md](docs/FRONTEND_SPEC.md).

<p align="center">
  <img src="docs/diagrams/06-lesson-lifecycle.png" alt="Lesson lifecycle diagram" width="800">
</p>

## Roadmap

Built so far: the lesson room with live call, data controls, screen share, chat, the full whiteboard (pages, sections, paper, export, past papers) and the student, parent and tutor portals.

Next: quizzes, a progress tracker, rescheduling requests, more board tools, then the backend and launch track (accounts, payments, email). Details are in [thanodi-plan.md](thanodi-plan.md).

## A note on Next.js

This project uses a Next.js version with breaking changes from older releases. Check the guides in `node_modules/next/dist/docs/` before changing framework-level code.
