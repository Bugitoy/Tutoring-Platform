// Keyboard-only walkthrough: lists every Tab stop on a page, its accessible name, and whether focus is visible.
// Usage: node scripts/keyboard.mjs <url> [maxStops]
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright-core";

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

const [url, maxStops = "80"] = process.argv.slice(2);
if (!url) throw new Error("Pass a URL");

const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(url, { waitUntil: "networkidle" });
await page.evaluate(axeSource);

const seen = [];
for (let i = 0; i < Number(maxStops); i++) {
  await page.keyboard.press("Tab");
  const stop = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return null;
    if (el.dataset.kbStop) return { loop: true };
    el.dataset.kbStop = "1";
    const look = (node) => {
      const style = getComputedStyle(node);
      return `${style.outlineStyle}/${style.outlineWidth}/${style.boxShadow}/${style.borderColor}/${style.backgroundColor}`;
    };
    const focused = look(el);
    el.classList.add("__kb-probe");
    const sheet = document.createElement("style");
    sheet.textContent = ".__kb-probe { transition: none !important; }";
    document.head.append(sheet);
    el.blur();
    const blurred = look(el);
    el.focus();
    sheet.remove();
    el.classList.remove("__kb-probe");
    const rect = el.getBoundingClientRect();
    window.axe.setup(document);
    const name = window.axe.commons.text
      .accessibleTextVirtual(window.axe.utils.getNodeFromTree(el))
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 60);
    window.axe.teardown();
    return {
      key: `${el.tagName}|${name}|${Math.round(rect.top + window.scrollY)}|${Math.round(rect.left)}`,
      label: `${el.getAttribute("role") ?? el.tagName.toLowerCase()} "${name}"`,
      ring: focused !== blurred,
      visible: rect.width > 0 && rect.height > 0,
    };
  });
  if (!stop) continue;
  if (stop.loop) break;
  seen.push(stop);
  console.log(`${String(seen.length).padStart(2)} ${stop.ring ? "focus ok " : "NO FOCUS "}${stop.visible ? "" : "(hidden) "} ${stop.label}${stop.label.endsWith('""') ? "  <- NO NAME" : ""}`);
}

await browser.close();
