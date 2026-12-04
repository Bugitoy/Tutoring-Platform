// Renders each route next to its design screenshot: design on the left, the app on the right.
// Usage: node scripts/compare-designs.mjs [baseUrl] [name,name] — writes .design-compare/<name>.png
// Restart the server first so the in-memory mock data matches the designs.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import sharp from "sharp";

const base = process.argv[2] ?? "http://localhost:3000";
const only = process.argv[3]?.split(",");
const OUT = ".design-compare";
const SCREENS = {
  "lesson-room-desktop": "/lesson/lesson-neo-oct-22-pm?call=demo",
  "lesson-room-phone": "/lesson/lesson-neo-oct-22-pm?call=demo",
  "student-my-lessons": "/student/lessons",
  "student-lesson-summary": "/student/lessons/lesson-neo-oct-20",
  "student-find-tutors": "/student/tutors",
  "student-book-pay": "/student/tutors/tutor-molefe/book",
  "student-library": "/student/library",
  "student-community": "/student/community",
  "student-question": "/student/community/q-paper1-q5",
  "student-leaderboard": "/student/community/leaderboard",
  "student-messages": "/student/messages",
  "student-payments": "/student/payments",
  "student-profile": "/student/profile",
  "parent-home": "/parent",
  "parent-calendar": "/parent/calendar",
  "parent-find-tutors": "/parent/tutors",
  "parent-book-pay": "/parent/tutors/tutor-molefe/book",
  "parent-reports": "/parent/reports",
  "parent-messages": "/parent/messages",
  "parent-payments": "/parent/payments",
  "parent-profile": "/parent/profile",
  "tutor-today": "/tutor",
  "tutor-calendar": "/tutor/calendar",
  "tutor-students": "/tutor/students",
  "tutor-resources": "/tutor/resources",
  "tutor-messages": "/tutor/messages",
  "tutor-earnings": "/tutor/earnings",
  "tutor-profile": "/tutor/profile",
};

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "msedge" });
for (const [name, route] of Object.entries(SCREENS)) {
  if (only && !only.includes(name)) continue;
  const phone = name.endsWith("-phone");
  const width = phone ? 390 : 1440;
  const page = await browser.newPage({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone });
  await page.goto(base + route, { waitUntil: "networkidle", timeout: 90000 });
  await page.waitForTimeout(1500);
  const ours = await page.screenshot({ fullPage: !name.startsWith("lesson-room") });
  await page.close();

  const left = await sharp(`docs/design/screens/${name}.png`).resize({ width }).png().toBuffer();
  const leftMeta = await sharp(left).metadata();
  const rightMeta = await sharp(ours).metadata();
  const gap = 24;
  await sharp({
    create: { width: width * 2 + gap, height: Math.max(leftMeta.height, rightMeta.height), channels: 3, background: "#ff00ff" },
  })
    .composite([
      { input: left, left: 0, top: 0 },
      { input: ours, left: width + gap, top: 0 },
    ])
    .png()
    .toFile(`${OUT}/${name}.full.png`);
  await sharp(`${OUT}/${name}.full.png`).resize({ width: phone ? 804 : 1800 }).toFile(`${OUT}/${name}.png`);
  console.log(`${name.padEnd(24)} design ${leftMeta.height}px tall, app ${rightMeta.height}px tall`);
}
await browser.close();
