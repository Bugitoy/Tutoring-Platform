// Responsive + accessibility audit for every route.
// Usage: node scripts/audit.mjs [baseUrl] [--routes=/a,/b] [--widths=360,1440]
// Needs a running server (prefer `next build && next start`). Uses the installed Microsoft Edge.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright-core";

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

const args = process.argv.slice(2);
const base = args.find((arg) => !arg.startsWith("--")) ?? "http://localhost:3000";
const flag = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.split("=")[1];

const ROUTES = flag("routes")?.split(",") ?? [
  "/dev",
  "/student/lessons",
  "/student/lessons/lesson-neo-oct-20",
  "/student/tutors",
  "/student/tutors/tutor-molefe/book",
  "/student/messages",
  "/student/payments",
  "/student/library",
  "/student/community",
  "/student/community/q-paper1-q5",
  "/student/community/leaderboard",
  "/student/profile",
  "/parent",
  "/parent/calendar",
  "/parent/tutors",
  "/parent/tutors/tutor-molefe/book",
  "/parent/reports",
  "/parent/messages",
  "/parent/payments",
  "/parent/profile",
  "/tutor",
  "/tutor/calendar",
  "/tutor/students",
  "/tutor/messages",
  "/tutor/resources",
  "/tutor/earnings",
  "/tutor/profile",
  // Demo mode keeps the designed placeholders instead of joining a real call.
  "/lesson/lesson-neo-oct-22-pm?call=demo",
];
const WIDTHS = (flag("widths") ?? "360,768,1024,1440").split(",").map(Number);
const AXE_WIDTHS = new Set([360, 1440]);

function findOverflow() {
  const vw = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth <= vw + 1) return [];
  const clipped = (el) => {
    for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
      const overflowX = getComputedStyle(node).overflowX;
      if (overflowX !== "visible") return true;
    }
    return false;
  };
  const offenders = [];
  for (const el of document.body.querySelectorAll("*")) {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.right <= vw + 1 || clipped(el)) continue;
    if (offenders.some((parent) => parent.contains(el))) continue;
    offenders.push(el);
  }
  return offenders.slice(0, 5).map((el) => {
    const rect = el.getBoundingClientRect();
    const name = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}.${String(el.className).split(" ").slice(0, 4).join(".")}`;
    return `${name} right=${Math.round(rect.right)} vw=${vw} text="${(el.textContent ?? "").trim().slice(0, 40)}"`;
  });
}

const browser = await chromium.launch({ channel: "msedge" });
const results = [];

for (const width of WIDTHS) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    isMobile: width < 640,
    hasTouch: width < 640,
  });
  const page = await context.newPage();
  for (const route of ROUTES) {
    const entry = { route, width, overflow: [], axe: [], status: 0, errors: [] };
    page.removeAllListeners("pageerror");
    page.on("pageerror", (error) => entry.errors.push(error.message.slice(0, 120)));
    try {
      const response = await page.goto(base + route, { waitUntil: "networkidle", timeout: 60000 });
      entry.status = response?.status() ?? 0;
      await page.waitForTimeout(400);
      entry.overflow = await page.evaluate(findOverflow);
      if (AXE_WIDTHS.has(width)) {
        await page.evaluate(axeSource);
        const axe = await page.evaluate(async () => {
          const result = await window.axe.run(document, {
            resultTypes: ["violations"],
            runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] },
          });
          return result.violations
            .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
            .map((violation) => ({
              id: violation.id,
              impact: violation.impact,
              nodes: violation.nodes.slice(0, 4).map((node) => `${node.target.join(" ")} :: ${node.failureSummary?.split("\n")[1]?.trim() ?? ""}`),
              count: violation.nodes.length,
            }));
        });
        entry.axe = axe;
      }
    } catch (error) {
      entry.errors.push(String(error).slice(0, 160));
    }
    results.push(entry);
    const problems = entry.overflow.length + entry.axe.length + entry.errors.length + (entry.status >= 400 ? 1 : 0);
    console.log(`${problems ? "✗" : "✓"} ${String(width).padStart(4)} ${route}${entry.status >= 400 ? ` [${entry.status}]` : ""}`);
    for (const line of entry.overflow) console.log(`    overflow: ${line}`);
    for (const violation of entry.axe) {
      console.log(`    axe ${violation.impact} ${violation.id} (${violation.count})`);
      for (const node of violation.nodes) console.log(`      ${node}`);
    }
    for (const error of entry.errors) console.log(`    error: ${error}`);
  }
  await context.close();
}

await browser.close();
const failing = results.filter((entry) => entry.overflow.length || entry.axe.length || entry.errors.length || entry.status >= 400);
console.log(`\n${results.length - failing.length}/${results.length} checks clean`);
process.exitCode = failing.length ? 1 : 0;
