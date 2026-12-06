"use client";

/**
 * Reading uploads for the whiteboard in the browser: a PDF's pages drawn as pictures with pdf.js
 * (loaded only when a PDF is opened), and photos shrunk before they're sent.
 */

import type { PDFDocumentProxy } from "pdfjs-dist";
import { DOCUMENT_LONG_SIDE, DOCUMENT_RENDER_SCALE, photoSize } from "@/lib/boardDocuments";
import type { PageSize } from "@/lib/sections";

/** pdf.js's legacy build, which also runs in older phone browsers. */
async function pdfjs() {
  const lib = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (!lib.GlobalWorkerOptions.workerSrc) {
    lib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  }
  return lib;
}

/** Opens a PDF (its bytes are copied: pdf.js takes over the ones it's given). */
export async function openPdf(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  const lib = await pdfjs();
  return lib.getDocument({ data: bytes.slice() }).promise;
}

/** A PDF page's size, in PDF points. */
export async function pdfPageSize(pdf: PDFDocumentProxy, page: number): Promise<PageSize> {
  const viewport = (await pdf.getPage(page)).getViewport({ scale: 1 });
  return { width: viewport.width, height: viewport.height };
}

/**
 * A PDF page as a picture on white, its long side twice a board page's (1600 px), so writing over it
 * stays sharp. JPEG: a page of text is a fraction of the size as PNG and looks the same.
 */
export async function renderPdfPage(pdf: PDFDocumentProxy, page: number): Promise<{ dataURL: string } & PageSize> {
  const proxy = await pdf.getPage(page);
  const base = proxy.getViewport({ scale: 1 });
  const viewport = proxy.getViewport({
    scale: (DOCUMENT_LONG_SIDE * DOCUMENT_RENDER_SCALE) / Math.max(base.width, base.height),
  });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  // pdf.js paints the page white first (its `background`), then the page.
  await proxy.render({ canvas, viewport }).promise;
  proxy.cleanup();
  const dataURL = canvas.toDataURL("image/jpeg", 0.9);
  canvas.width = 0;
  canvas.height = 0;
  return { dataURL, width: base.width, height: base.height };
}

/** A photo shrunk to at most 1600 px on its long side, as a JPEG on white (it's sent over the call). */
export async function shrinkPhoto(file: Blob): Promise<{ dataURL: string; mimeType: "image/jpeg" } & PageSize> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const size = photoSize({ width: bitmap.width, height: bitmap.height });
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can’t read the photo.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, size.width, size.height);
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();
  const dataURL = canvas.toDataURL("image/jpeg", 0.85);
  return { dataURL, mimeType: "image/jpeg", ...size };
}

/** A page preview in the page picker: 120 px wide on screen, drawn at twice that for sharp screens. */
export const THUMBNAIL_WIDTH = 120;

/** A small picture of a PDF page for the page picker (on this device: no data). */
export async function renderThumbnail(pdf: PDFDocumentProxy, page: number): Promise<{ dataURL: string } & PageSize> {
  const proxy = await pdf.getPage(page);
  const base = proxy.getViewport({ scale: 1 });
  const viewport = proxy.getViewport({ scale: (THUMBNAIL_WIDTH * 2) / base.width });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await proxy.render({ canvas, viewport }).promise;
  const dataURL = canvas.toDataURL("image/jpeg", 0.8);
  canvas.width = 0;
  canvas.height = 0;
  return { dataURL, width: base.width, height: base.height };
}

/**
 * A PDF of only the chosen pages, in that order, to send instead of the whole file (a 3-page extract
 * of a revision pack is a fraction of its size). Null if pdf-lib can't read it (say, it's encrypted):
 * then the whole PDF goes.
 */
export async function extractPages(bytes: Uint8Array, pages: readonly number[]): Promise<Uint8Array | null> {
  try {
    const { PDFDocument } = await import("pdf-lib");
    const source = await PDFDocument.load(bytes, { updateMetadata: false });
    const extract = await PDFDocument.create();
    const copied = await extract.copyPages(
      source,
      pages.map((page) => page - 1),
    );
    for (const page of copied) extract.addPage(page);
    const out = await extract.save();
    // Only worth sending if it's smaller.
    return out.byteLength < bytes.byteLength ? out : null;
  } catch (error) {
    console.warn("[board] Couldn’t make a PDF of the chosen pages; sending the whole PDF", error);
    return null;
  }
}

/** A photo's preview for the Documents tab: 240 px wide, a JPEG on white. */
export async function photoThumbnail(file: Blob): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const width = Math.min(THUMBNAIL_WIDTH * 2, bitmap.width);
  const height = Math.max(1, Math.round((bitmap.height * width) / bitmap.width));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can’t draw the preview.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const dataURL = canvas.toDataURL("image/jpeg", 0.8);
  canvas.width = 0;
  canvas.height = 0;
  return dataURL;
}

const libraryPreviews = new Map<string, Promise<string | null>>();
let previewQueue: Promise<unknown> = Promise.resolve();

/**
 * A library PDF's first page, for the Documents tab: fetched and drawn once per visit, one PDF at a
 * time. Null if it can't be read.
 */
export function libraryThumbnail(url: string): Promise<string | null> {
  let preview = libraryPreviews.get(url);
  if (!preview) {
    preview = previewQueue.then(async () => {
      try {
        const response = await fetch(url);
        if (!response.ok) return null;
        const pdf = await openPdf(new Uint8Array(await response.arrayBuffer()));
        try {
          return (await renderThumbnail(pdf, 1)).dataURL;
        } finally {
          void pdf.destroy();
        }
      } catch {
        return null;
      }
    });
    previewQueue = preview;
    libraryPreviews.set(url, preview);
  }
  return preview;
}
