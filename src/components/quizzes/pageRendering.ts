"use client";

/**
 * Browser-side PDF/photo page rendering and question-region cropping for Stage 7a.
 * Renders crisp 1600 px pages for cropping and compact 1024 px JPEGs for sending to Gemini.
 */

import type { PDFDocumentProxy } from "pdfjs-dist";
import { openPdf, shrinkPhoto } from "@/components/room/boardUploads";
import type { PdfPageTextLayout, PdfTextItem } from "@/lib/pdfSplit";
import { cropPixels, type CropBox, type CropPageImage } from "@/lib/quizzes";

/** High-res page image held in memory during quiz building for crisp crops and manual adjustments. */
export type RenderedPaperPage = {
  pageNumber: number;
  /** 1600 px long-side JPEG used for final question crops. */
  cropSourceUrl: string;
  width: number;
  height: number;
  /** Compact 1024 px long-side JPEG sent to Gemini to keep uploads fast on mobile data. */
  aiDataUrl: string;
};

const CROP_LONG_SIDE = 1600;
const AI_LONG_SIDE = 1024;
const CROP_STACK_GAP = 14;

async function renderScaledPdfPage(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  longSide: number,
  quality: number,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const proxy = await pdf.getPage(pageNumber);
  const base = proxy.getViewport({ scale: 1 });
  const scale = longSide / Math.max(base.width, base.height);
  const viewport = proxy.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  await proxy.render({ canvas, viewport }).promise;
  proxy.cleanup();
  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  const width = canvas.width;
  const height = canvas.height;
  canvas.width = 0;
  canvas.height = 0;
  return { dataUrl, width, height };
}

/** Loads a PDF (bytes) and returns its total page count. */
export async function inspectPdfBytes(bytes: Uint8Array): Promise<{ pageCount: number }> {
  const pdf = await openPdf(bytes);
  try {
    return { pageCount: pdf.numPages };
  } finally {
    void pdf.destroy();
  }
}

/** Extracts normalized (0..1) text-item bounding coordinates from selected PDF pages for non-AI splitting. */
export async function extractPdfTextPages(
  bytes: Uint8Array,
  pages?: readonly number[],
): Promise<PdfPageTextLayout[]> {
  const pdf = await openPdf(bytes);
  try {
    const targetPages =
      pages && pages.length > 0
        ? pages
        : Array.from({ length: pdf.numPages }, (_, idx) => idx + 1);
    const out: PdfPageTextLayout[] = [];
    for (const pageNumber of targetPages) {
      if (pageNumber < 1 || pageNumber > pdf.numPages) continue;
      const proxy = await pdf.getPage(pageNumber);
      const vp = proxy.getViewport({ scale: 1 });
      const content = await proxy.getTextContent();
      const items: PdfTextItem[] = [];
      for (const raw of content.items) {
        if (!("str" in raw) || !raw.str.trim()) continue;
        const w = Math.max(1, vp.width);
        const h = Math.max(1, vp.height);
        const fontHeight = Math.hypot(raw.transform[2], raw.transform[3]) || raw.height || 10;
        const x = Math.max(0, Math.min(1, raw.transform[4] / w));
        // PDF y origin is bottom-left; convert to normalized top-left y
        const baselineY = (h - raw.transform[5]) / h;
        const normHeight = Math.max(0.008, Math.min(0.15, fontHeight / h));
        const y = Math.max(0, Math.min(1, baselineY - normHeight * 0.78));
        const width = Math.max(0.002, Math.min(1 - x, (raw.width || 0) / w));
        items.push({
          x,
          y,
          width,
          height: normHeight,
          text: raw.str,
          fontName: raw.fontName,
        });
      }
      proxy.cleanup();
      out.push({ pageNumber, width: vp.width, height: vp.height, items });
    }
    return out;
  } finally {
    void pdf.destroy();
  }
}

/** Renders the chosen 1-based pages of a PDF for both Gemini splitting and high-res cropping. */
export async function renderPaperPdfPages(
  bytes: Uint8Array,
  pages: readonly number[],
  onProgress?: (done: number, total: number) => void,
): Promise<RenderedPaperPage[]> {
  const pdf = await openPdf(bytes);
  try {
    const out: RenderedPaperPage[] = [];
    for (let index = 0; index < pages.length; index += 1) {
      const pageNumber = pages[index];
      const high = await renderScaledPdfPage(pdf, pageNumber, CROP_LONG_SIDE, 0.9);
      const compact = await renderScaledPdfPage(pdf, pageNumber, AI_LONG_SIDE, 0.78);
      out.push({
        pageNumber,
        cropSourceUrl: high.dataUrl,
        width: high.width,
        height: high.height,
        aiDataUrl: compact.dataUrl,
      });
      onProgress?.(index + 1, pages.length);
    }
    return out;
  } finally {
    void pdf.destroy();
  }
}

/** Renders compact JPEGs of a mark-scheme PDF (only needs AI-resolution images). */
export async function renderMarkSchemePages(
  bytes: Uint8Array,
  maxPages = 10,
): Promise<{ pageNumber: number; dataUrl: string }[]> {
  const pdf = await openPdf(bytes);
  try {
    const count = Math.min(pdf.numPages, maxPages);
    const out: { pageNumber: number; dataUrl: string }[] = [];
    for (let page = 1; page <= count; page += 1) {
      const compact = await renderScaledPdfPage(pdf, page, AI_LONG_SIDE, 0.78);
      out.push({ pageNumber: page, dataUrl: compact.dataUrl });
    }
    return out;
  } finally {
    void pdf.destroy();
  }
}

/** Prepares a single photographed/scanned worksheet image as page 1. */
export async function renderPaperPhoto(blob: Blob): Promise<RenderedPaperPage[]> {
  const full = await shrinkPhoto(blob);
  const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  const scale = Math.min(1, AI_LONG_SIDE / Math.max(bitmap.width, bitmap.height, 1));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("This browser can’t read the photo.");
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const aiDataUrl = canvas.toDataURL("image/jpeg", 0.8);
  canvas.width = 0;
  canvas.height = 0;
  return [
    {
      pageNumber: 1,
      cropSourceUrl: full.dataURL,
      width: full.width,
      height: full.height,
      aiDataUrl,
    },
  ];
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Couldn’t load page image for cropping."));
    img.src = src;
  });
}

async function renderCropSlices(
  slices: { img: HTMLImageElement; rect: { x: number; y: number; width: number; height: number } }[],
): Promise<string | undefined> {
  if (slices.length === 0) return undefined;
  const totalWidth = Math.max(...slices.map((slice) => slice.rect.width));
  const totalHeight =
    slices.reduce((sum, slice) => sum + slice.rect.height, 0) + CROP_STACK_GAP * Math.max(0, slices.length - 1);

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, totalWidth);
  canvas.height = Math.max(1, totalHeight);
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  let y = 0;
  for (let index = 0; index < slices.length; index += 1) {
    const { img, rect } = slices[index];
    ctx.drawImage(img, rect.x, rect.y, rect.width, rect.height, 0, y, rect.width, rect.height);
    y += rect.height;
    if (index < slices.length - 1) {
      ctx.save();
      ctx.strokeStyle = "#cbd5e1";
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(0, y + CROP_STACK_GAP / 2);
      ctx.lineTo(canvas.width, y + CROP_STACK_GAP / 2);
      ctx.stroke();
      ctx.restore();
      y += CROP_STACK_GAP;
    }
  }

  const out = canvas.toDataURL("image/jpeg", 0.9);
  canvas.width = 0;
  canvas.height = 0;
  return out;
}

/**
 * Cuts normalized crop boxes into per-page crisp JPEGs so multi-page questions display cleanly
 * at full width with page tabs (no shrunken unreadable 2-page strips and no scrollbars).
 */
export async function cropQuestionPages(
  crops: readonly CropBox[],
  pagesByNumber: ReadonlyMap<number, RenderedPaperPage>,
): Promise<{ cropPages: CropPageImage[]; cropDataUrl?: string }> {
  const valid = crops.filter((crop) => pagesByNumber.has(crop.page));
  if (valid.length === 0) return { cropPages: [], cropDataUrl: undefined };

  // Group boxes by page number while keeping page order.
  const grouped = new Map<number, CropBox[]>();
  for (const crop of valid) {
    const list = grouped.get(crop.page) ?? [];
    list.push(crop);
    grouped.set(crop.page, list);
  }

  const cropPages: CropPageImage[] = [];
  for (const [pageNumber, pageBoxes] of grouped.entries()) {
    const page = pagesByNumber.get(pageNumber);
    if (!page) continue;
    const img = await loadImage(page.cropSourceUrl);
    const slices = pageBoxes.map((box) => ({
      img,
      rect: cropPixels(box, img.naturalWidth || page.width, img.naturalHeight || page.height),
    }));
    const dataUrl = await renderCropSlices(slices);
    if (dataUrl) cropPages.push({ page: pageNumber, dataUrl });
  }

  return {
    cropPages,
    cropDataUrl: cropPages[0]?.dataUrl,
  };
}

/**
 * Extracts text from a syllabus PDF's relevant pages (cover, contents, overview & subject content),
 * falling back to compact page images only if the PDF is a scan with almost no selectable text.
 */
export async function extractSyllabusFromPdf(
  bytes: Uint8Array,
  onProgress?: (status: string) => void,
): Promise<{
  pagesText: { pageNumber: number; text: string }[];
  pageImages: { pageNumber: number; dataUrl: string }[];
  totalPages: number;
}> {
  const pdf = await openPdf(bytes);
  try {
    const totalPages = pdf.numPages;
    const allText: { pageNumber: number; text: string }[] = [];
    let totalChars = 0;

    for (let page = 1; page <= totalPages; page += 1) {
      if (page === 1 || page % 5 === 0) onProgress?.(`Reading page ${page} of ${totalPages}…`);
      const proxy = await pdf.getPage(page);
      const content = await proxy.getTextContent();
      const text = content.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      proxy.cleanup();
      if (text) {
        totalChars += text.length;
        allText.push({ pageNumber: page, text });
      }
    }

    // Scanned syllabus fallback (little/no selectable text): send compact images of first 8 pages.
    if (totalChars < 200) {
      const limit = Math.min(totalPages, 8);
      const pageImages: { pageNumber: number; dataUrl: string }[] = [];
      for (let page = 1; page <= limit; page += 1) {
        onProgress?.(`Rendering scanned page ${page} of ${limit}…`);
        const compact = await renderScaledPdfPage(pdf, page, AI_LONG_SIDE, 0.78);
        pageImages.push({ pageNumber: page, dataUrl: compact.dataUrl });
      }
      return { pagesText: [], pageImages, totalPages };
    }

    // Filter out formula/statistical tables & marketing boilerplate when syllabus is long (>25 pages)
    // so Gemini focuses sharply on Cover, Content overview, Assessment overview & Subject content.
    const relevant =
      allText.length <= 28
        ? allText
        : allText.filter((entry) => {
            if (entry.pageNumber <= 12) return true;
            const lower = entry.text.toLowerCase();
            if (
              lower.includes("normal distribution function") ||
              lower.includes("critical values for the") ||
              lower.includes("wilcoxon signed-rank") ||
              lower.includes("making entries") ||
              lower.includes("equality and inclusion")
            ) {
              return false;
            }
            return (
              lower.includes("subject content") ||
              lower.includes("content overview") ||
              lower.includes("assessment overview") ||
              lower.includes("candidates should be able to") ||
              lower.includes("topic") ||
              lower.includes("paper ") ||
              entry.pageNumber <= 32
            );
          });

    return { pagesText: relevant.slice(0, 32), pageImages: [], totalPages };
  } finally {
    void pdf.destroy();
  }
}
