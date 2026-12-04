import { Suspense } from "react";
import Link from "next/link";
import { DevClock } from "@/components/room/DevClock";
import { LessonRoom } from "@/components/room/LessonRoom";
import { Logo } from "@/components/shell/Logo";
import { buttonVariants } from "@/components/ui/button";
import { ROLE_HOME } from "@/config/nav";
import { nowIso } from "@/lib/clock";
import { getCurriculum } from "@/lib/curricula";
import { getDemoSession } from "@/lib/data/profiles";
import { getLessonRoom } from "@/lib/data/room";
import { tutorShortName } from "@/lib/format";
import { isCallConfigured, lessonCallIdentities } from "@/lib/livekit";
import { courseLabel, subjectShort } from "@/lib/lessonStatus";
import { subjectName } from "@/lib/matching";
import { lessonEndIso, lessonPhase, roomAccess, roomRoleParam } from "@/lib/room";
import type { Role } from "@/lib/types";

const CLOSED: Record<"parent" | "not_participant" | "ended" | "not_paid" | "missing", { title: string; body: string }> = {
  parent: {
    title: "Parents can’t join lessons",
    body: "Lessons are one-to-one between your child and the tutor. You’ll get the tutor’s report after class.",
  },
  not_participant: { title: "This isn’t your lesson", body: "Only the student and tutor of a lesson can join it." },
  ended: { title: "This lesson has ended", body: "You’ll find the summary and the whiteboard with your lessons." },
  not_paid: { title: "This lesson isn’t paid yet", body: "The room opens once the lesson is paid for." },
  missing: { title: "We couldn’t find that lesson", body: "Check the link, or open the lesson from your lessons page." },
};

function RoomClosed({ reason, role }: { reason: keyof typeof CLOSED; role: Role }) {
  const copy = CLOSED[reason];
  const back = role === "student" ? "/student/lessons" : ROLE_HOME[role];
  return (
    <div className="flex min-h-dvh flex-col bg-room-bg text-room-text">
      <header className="border-b border-room-control px-4 py-3">
        <Logo wordmarkClassName="text-room-text" />
      </header>
      <main className="flex flex-1 items-center justify-center p-6">
        <div className="max-w-md text-center">
          <h1 className="text-lg font-semibold">{copy.title}</h1>
          <p className="mt-2 text-sm text-room-muted">{copy.body}</p>
          <Link href={back} className={buttonVariants({ variant: "accent-navy", className: "mt-6" })}>
            {role === "student" ? "Back to my lessons" : "Back home"}
          </Link>
        </div>
      </main>
    </div>
  );
}

type RoomSearchParams = {
  as?: string;
  /** `?call=demo` shows the designed placeholders without connecting (used by the screenshot scripts). */
  call?: string;
};

async function Room({
  params,
  searchParams,
}: {
  params: Promise<{ lessonId: string }>;
  searchParams: Promise<RoomSearchParams>;
}) {
  const [{ lessonId }, { as, call }] = await Promise.all([params, searchParams]);
  const role = roomRoleParam(as);
  const [room, session] = await Promise.all([getLessonRoom(lessonId), getDemoSession()]);
  if (!room) return <RoomClosed reason="missing" role={role} />;

  const now = nowIso();
  // Past the end time the room stays open only while someone is still in the call.
  const callInProgress =
    lessonPhase(room.lesson, now) === "after" && ((await lessonCallIdentities(lessonId))?.length ?? 0) > 0;
  const access = roomAccess(room.lesson, role, session[role].id, { now, callInProgress });
  const devClock =
    process.env.NODE_ENV === "development" ? (
      <DevClock lessonId={lessonId} now={now} start={room.lesson.start} end={lessonEndIso(room.lesson)} />
    ) : null;
  if (!access.ok) {
    return (
      <>
        {devClock}
        <RoomClosed reason={access.reason} role={role} />
      </>
    );
  }

  const { lesson, student, tutor, chat, board } = room;
  const tutorPerson = { name: tutor.fullName, shortName: tutorShortName(tutor.fullName), initials: tutor.initials };
  const studentPerson = { name: student.fullName, shortName: student.firstName, initials: student.initials };
  const isTutor = access.role === "tutor";
  const remote = isTutor ? studentPerson : tutorPerson;
  const me = isTutor ? tutorPerson : studentPerson;
  const curriculum = getCurriculum(lesson.curriculumId)?.name ?? lesson.curriculumId;
  const subject = subjectName(lesson.curriculumId, lesson.subjectId) ?? lesson.subjectId;
  const ends = lessonEndIso(lesson);

  return (
    <>
      {devClock}
      <LessonRoom
        lessonId={lesson.id}
        role={access.role}
        call={call === "demo" || !isCallConfigured() ? "demo" : "live"}
        viewerId={session[access.role].id}
        start={lesson.start}
        now={now}
        end={ends}
        title={`${subject} · ${lesson.title}`}
        subline={`${curriculum} syllabus · 1:1 lesson with ${remote.name}`}
        phoneTitle={lesson.title}
        phoneSubline={`${remote.name} · ${courseLabel(lesson.curriculumId, lesson.subjectId)}`}
        remote={remote}
        self={{ ...me, label: `You (${me.shortName})` }}
        names={{ [student.id]: student.firstName, [tutor.id]: tutorPerson.shortName }}
        chat={chat}
        savedQuality={isTutor ? undefined : student.preferences?.videoQuality}
        board={board}
        goal={lesson.goal}
        helper={
          isTutor
            ? undefined
            : {
                workingOn: `${subjectShort(lesson.curriculumId, lesson.subjectId)} · ${lesson.title}`,
                tutorName: tutor.fullName,
              }
        }
      />
    </>
  );
}

export default function LessonRoomPage({
  params,
  searchParams,
}: {
  params: Promise<{ lessonId: string }>;
  searchParams: Promise<RoomSearchParams>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh flex-col gap-3 bg-room-bg p-4" aria-busy="true" aria-label="Joining lesson">
          <div className="h-10 rounded-lg bg-room-panel" />
          <div className="flex flex-1 flex-col gap-3 sm:flex-row">
            <div className="h-[300px] rounded-2xl bg-room-panel sm:h-auto sm:flex-[3]" />
            <div className="h-64 rounded-2xl bg-room-panel sm:h-auto sm:flex-[2]" />
          </div>
          <div className="mx-auto h-14 w-full max-w-xl rounded-2xl bg-room-panel" />
        </div>
      }
    >
      <Room params={params} searchParams={searchParams} />
    </Suspense>
  );
}
