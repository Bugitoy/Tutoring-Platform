// Keyboard-only flows: book a lesson as a parent, and send an after-class report as a tutor.
// Usage: node scripts/keyboard-flows.mjs [baseUrl]
// The mock store is in memory, so restart the server between runs.
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://localhost:3000";
const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
let failures = 0;

async function focusedName() {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return "";
    const labelled = el.getAttribute("aria-labelledby");
    return (
      el.getAttribute("aria-label") ||
      (labelled && document.getElementById(labelled)?.textContent) ||
      (el.labels && el.labels[0]?.textContent) ||
      el.textContent ||
      ""
    )
      .trim()
      .replace(/\s+/g, " ");
  });
}

async function tabTo(pattern, limit = 120) {
  for (let i = 0; i < limit; i++) {
    await page.keyboard.press("Tab");
    if (pattern.test(await focusedName())) return;
  }
  throw new Error(`Never reached ${pattern} with Tab`);
}

async function replaceText(text) {
  await page.keyboard.press("Control+A");
  await page.keyboard.type(text);
}

function check(label, ok, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} ${label}${detail ? ` (${detail})` : ""}`);
}

async function toastText() {
  await page.waitForSelector("[data-sonner-toast]", { timeout: 10000 }).catch(() => null);
  return page.evaluate(() => [...document.querySelectorAll("[data-sonner-toast]")].map((toast) => toast.textContent?.trim()).join(" | "));
}

// 1. Parent books a lesson with Molefe using only the keyboard.
await page.goto(`${base}/parent/tutors/tutor-molefe/book`, { waitUntil: "networkidle" });
await page.keyboard.press("Tab");
check("Skip link is the first Tab stop", /Skip to content/.test(await focusedName()));
await tabTo(/^Fri\s*23 Oct/);
await page.keyboard.press("Enter");
await tabTo(/^\d{2}:\d{2}/);
const slot = await focusedName();
await page.keyboard.press("Enter");
await tabTo(/^Name on card/);
await page.keyboard.type("Masego Seretse");
await page.keyboard.press("Tab");
await page.keyboard.type("4242424242424242");
await page.keyboard.press("Tab");
await page.keyboard.type("1228");
await page.keyboard.press("Tab");
await page.keyboard.type("123");
await tabTo(/^Pay P/);
await page.keyboard.press("Enter");
await page.waitForTimeout(2500);
const afterPay = `${page.url()} ${await toastText()}`;
check(`Booked ${slot} on Fri 23 Oct by keyboard`, /booked|Lesson booked/i.test(afterPay), afterPay.slice(0, 140));

// 2. Tutor sends the after-class report using only the keyboard.
await page.goto(`${base}/tutor`, { waitUntil: "networkidle" });
await tabTo(/^On time$/);
await page.keyboard.press("ArrowRight");
check("Arrow keys move Attendance to Late", /^Late$/.test(await focusedName()));
await page.keyboard.press("Tab");
check("Minutes late appears and takes focus next", /Minutes late/.test(await focusedName()), await focusedName());
await page.keyboard.type("10");
await page.keyboard.press("Tab");
await replaceText("Too short");
await tabTo(/^Send report to parent$/);
await page.keyboard.press("Enter");
await page.waitForTimeout(300);
const invalid = await page.evaluate(() => document.activeElement?.getAttribute("aria-invalid"));
check("A short comment moves focus back to the comment with an error", /Comment for parents/.test(await focusedName()) && invalid === "true");
await replaceText("Neo worked through completing the square and solved four exam questions on his own.");
await tabTo(/^Send report to parent$/);
await page.keyboard.press("Enter");
const sent = await toastText();
check("Report sends by keyboard", /Report sent to/.test(sent), sent);

await browser.close();
process.exitCode = failures ? 1 : 0;
