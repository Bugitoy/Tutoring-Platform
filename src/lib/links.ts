/** A piece of chat text: plain, or a link to open. */
export type TextPart = { text: string; href?: string };

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/i.source;
const WEB_ADDRESS =
  /(?:https?:\/\/|www\.)[^\s<>"]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|co|bw|za|io|me|ly|app|info|biz|link|gg)(?:\/[^\s<>"]*)?\b/i
    .source;
const LINKS = new RegExp(`(${EMAIL})|(${WEB_ADDRESS})`, "gi");
/** Full stops, commas and closing brackets at the end usually belong to the sentence, not the link. */
const TRAILING = /[.,;:!?'")\]]+$/;

/**
 * Splits chat text so web addresses and emails can be shown as links, as in Google Meet's chat.
 * Only ever builds https://, http:// or mailto: links, so a message can't sneak in another kind.
 */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let from = 0;
  for (const match of text.matchAll(LINKS)) {
    const [whole, email] = match;
    const start = match.index;
    const found = email ? whole : whole.replace(TRAILING, "");
    if (!found) continue;
    if (start > from) parts.push({ text: text.slice(from, start) });
    const href = email ? `mailto:${found}` : /^https?:\/\//i.test(found) ? found : `https://${found}`;
    parts.push({ text: found, href });
    from = start + found.length;
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}
