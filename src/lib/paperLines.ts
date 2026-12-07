export type DetectedPaperLine = {
  id: string;
  /** Left edge of the answer line as a fraction of sheet width (0..1). */
  xStart: number;
  /** Right edge of the answer line as a fraction of sheet width (0..1). */
  xEnd: number;
  /** Vertical baseline position in aspect-preserving coordinates (px / sheetWidth). */
  yBaseline: number;
  /** Estimated vertical pitch between consecutive answer lines (px / sheetWidth). */
  lineHeight: number;
  /** Detected RGB ink color of the paper's own line (subtly darkened for natural bold emphasis). */
  lineColor: string;
  /** Whether the detected paper line is dotted/dashed or solid. */
  lineStyle: "dotted" | "solid";
  source: "detected" | "extra";
};

export const DEFAULT_LINE_SPACING = 0.042;
export const DEFAULT_PAPER_LINE_COLOR = "rgb(51, 65, 85)";

const DARK_LUMA_THRESHOLD = 215;
const FAINT_LUMA_THRESHOLD = 246;
const MIN_FAINT_CONTRAST = 8;
const MIN_LINE_SPAN_RATIO = 0.34;
const MIN_INLINE_SPAN_RATIO = 0.065;
const BUCKET_COUNT = 12;
const MIN_COVERED_BUCKETS = 10;

function median(values: number[]): number {
  if (values.length === 0) return DEFAULT_LINE_SPACING;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function darkFractionInRect(
  gray: Uint8Array,
  width: number,
  height: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  threshold = DARK_LUMA_THRESHOLD,
): number {
  const sx = Math.max(0, Math.min(width - 1, Math.floor(x0)));
  const ex = Math.max(sx, Math.min(width - 1, Math.ceil(x1)));
  const sy = Math.max(0, Math.min(height - 1, Math.floor(y0)));
  const ey = Math.max(sy, Math.min(height - 1, Math.ceil(y1)));
  const total = (ex - sx + 1) * (ey - sy + 1);
  if (total <= 0) return 0;

  let dark = 0;
  for (let y = sy; y <= ey; y += 1) {
    const rowOffset = y * width;
    for (let x = sx; x <= ex; x += 1) {
      if (gray[rowOffset + x] < threshold) dark += 1;
    }
  }
  return dark / total;
}

function meanLumaInRect(
  gray: Uint8Array,
  width: number,
  height: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
): number {
  const sx = Math.max(0, Math.min(width - 1, Math.floor(x0)));
  const ex = Math.max(sx, Math.min(width - 1, Math.ceil(x1)));
  const sy = Math.max(0, Math.min(height - 1, Math.floor(y0)));
  const ey = Math.max(sy, Math.min(height - 1, Math.ceil(y1)));
  const total = (ex - sx + 1) * (ey - sy + 1);
  if (total <= 0) return 255;

  let sum = 0;
  for (let y = sy; y <= ey; y += 1) {
    const rowOffset = y * width;
    for (let x = sx; x <= ex; x += 1) {
      sum += gray[rowOffset + x];
    }
  }
  return sum / total;
}

/**
 * Samples the RGB color of the core ink pixels along a detected line band and subtly deepens
 * it (~20%) so overlaying a gentle bold emphasis blends naturally with the paper's own line.
 */
function sampleLineColor(
  gray: Uint8Array,
  rgba: Uint8ClampedArray | undefined,
  width: number,
  xStartPx: number,
  xEndPx: number,
  yTop: number,
  yBottom: number,
  threshold = DARK_LUMA_THRESHOLD,
): string {
  const darkPixels: { luma: number; r: number; g: number; b: number }[] = [];
  for (let y = yTop; y <= yBottom; y += 1) {
    const rowOffset = y * width;
    for (let x = xStartPx; x <= xEndPx; x += 1) {
      const idx = rowOffset + x;
      const luma = gray[idx];
      if (luma >= threshold) continue;
      if (rgba) {
        const p = idx * 4;
        darkPixels.push({ luma, r: rgba[p], g: rgba[p + 1], b: rgba[p + 2] });
      } else {
        darkPixels.push({ luma, r: luma, g: luma, b: luma });
      }
    }
  }
  if (darkPixels.length === 0) return DEFAULT_PAPER_LINE_COLOR;

  // Use the darkest 40% of ink pixels (core of the dots/line, excluding white anti-aliased fringe)
  darkPixels.sort((a, b) => a.luma - b.luma);
  const sampleCount = Math.max(1, Math.ceil(darkPixels.length * 0.4));
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (let i = 0; i < sampleCount; i += 1) {
    sumR += darkPixels[i].r;
    sumG += darkPixels[i].g;
    sumB += darkPixels[i].b;
  }
  const deepen = threshold > DARK_LUMA_THRESHOLD ? 0.72 : 0.8;
  const r = Math.max(0, Math.min(255, Math.round((sumR / sampleCount) * deepen)));
  const g = Math.max(0, Math.min(255, Math.round((sumG / sampleCount) * deepen)));
  const b = Math.max(0, Math.min(255, Math.round((sumB / sampleCount) * deepen)));
  return `rgb(${r}, ${g}, ${b})`;
}

type RawDetectedBand = {
  xStart: number;
  xEnd: number;
  yBaseline: number;
  lineColor: string;
  lineStyle: "dotted" | "solid";
};

function scanLinesWithThreshold(
  gray: Uint8Array,
  rgba: Uint8ClampedArray | undefined,
  width: number,
  height: number,
  options: {
    threshold: number;
    minSpanRatio: number;
    maxThickness: number;
    minCoveredBuckets: number;
    minContrast?: number;
  },
): RawDetectedBand[] {
  const { threshold, minSpanRatio, maxThickness, minCoveredBuckets, minContrast = 0 } = options;
  const minSpanPx = Math.max(24, Math.round(width * minSpanRatio));
  const aboveGapPx = Math.max(7, Math.round(width * 0.017));
  const belowGapPx = Math.max(5, Math.round(width * 0.01));

  // Step 1: mark rows that contain a wide horizontal spread of ink pixels
  const candidateRows = new Uint8Array(height);
  for (let y = 2; y < height - 2; y += 1) {
    const rowOffset = y * width;
    let firstDark = -1;
    let lastDark = -1;
    let darkCount = 0;
    for (let x = 0; x < width; x += 1) {
      if (gray[rowOffset + x] < threshold) {
        if (firstDark === -1) firstDark = x;
        lastDark = x;
        darkCount += 1;
      }
    }
    if (firstDark !== -1 && lastDark - firstDark + 1 >= minSpanPx && darkCount >= Math.max(10, Math.round(width * 0.03))) {
      candidateRows[y] = 1;
    }
  }

  // Step 2: group contiguous candidate rows into thin horizontal bands
  const bands: { yTop: number; yBottom: number }[] = [];
  let y = 0;
  while (y < height) {
    if (!candidateRows[y]) {
      y += 1;
      continue;
    }
    const yTop = y;
    while (y + 1 < height && candidateRows[y + 1]) {
      y += 1;
    }
    const yBottom = y;
    bands.push({ yTop, yBottom });
    y += 1;
  }

  // Step 3: validate each thin horizontal band as a real dotted/dashed/solid answer line
  const rawLines: RawDetectedBand[] = [];
  const minLineGapPx = Math.max(10, Math.round(width * 0.018));

  for (const band of bands) {
    const thickness = band.yBottom - band.yTop + 1;
    if (thickness > maxThickness) continue;

    // Build merged 1D horizontal mask across [yTop, yBottom]
    const mask = new Uint8Array(width);
    const darkXs: number[] = [];
    let lineLumaSum = 0;
    for (let x = 0; x < width; x += 1) {
      let minColLuma = 255;
      for (let ry = band.yTop; ry <= band.yBottom; ry += 1) {
        const luma = gray[ry * width + x];
        if (luma < minColLuma) minColLuma = luma;
      }
      if (minColLuma < threshold) {
        mask[x] = 1;
        darkXs.push(x);
        lineLumaSum += minColLuma;
      }
    }
    if (darkXs.length < 10) continue;

    // Trim isolated margin specks (2% quantile on each end) to find the true line span
    const trim = Math.min(2, Math.floor(darkXs.length * 0.02));
    const xStartPx = darkXs[trim];
    const xEndPx = darkXs[darkXs.length - 1 - trim];
    const spanPx = xEndPx - xStartPx + 1;
    if (spanPx < minSpanPx) continue;

    // Verify dark ink is evenly distributed across the full span (no big paragraph gaps)
    let coveredBuckets = 0;
    for (let b = 0; b < BUCKET_COUNT; b += 1) {
      const bx0 = xStartPx + Math.floor((b * spanPx) / BUCKET_COUNT);
      const bx1 = xStartPx + Math.floor(((b + 1) * spanPx) / BUCKET_COUNT);
      let bucketHasDark = false;
      for (let x = bx0; x <= Math.min(xEndPx, bx1); x += 1) {
        if (mask[x]) {
          bucketHasDark = true;
          break;
        }
      }
      if (bucketHasDark) coveredBuckets += 1;
    }
    if (coveredBuckets < minCoveredBuckets) continue;

    // Verify line texture: either solid/long-dash OR dotted series
    let runs = 0;
    let longestRun = 0;
    let currentRun = 0;
    for (let x = xStartPx; x <= xEndPx; x += 1) {
      if (mask[x]) {
        currentRun += 1;
        if (currentRun > longestRun) longestRun = currentRun;
      } else if (currentRun > 0) {
        runs += 1;
        currentRun = 0;
      }
    }
    if (currentRun > 0) runs += 1;

    const isSolidOrLongDash = longestRun >= spanPx * 0.18;
    const isDottedLine = runs >= 10;
    if (!isSolidOrLongDash && !isDottedLine) continue;

    // Crucial text/barcode rejection: the writing zone right above the line must be clean white
    const aboveTop = band.yTop - aboveGapPx;
    const aboveBottom = band.yTop - 3;
    if (aboveBottom >= 0) {
      const aboveInk = darkFractionInRect(
        gray,
        width,
        height,
        xStartPx,
        xEndPx,
        Math.max(0, aboveTop),
        aboveBottom,
        DARK_LUMA_THRESHOLD,
      );
      if (aboveInk > 0.025) continue;

      if (minContrast > 0) {
        const bgLuma = meanLumaInRect(gray, width, height, xStartPx, xEndPx, Math.max(0, aboveTop), aboveBottom);
        const lineMeanLuma = lineLumaSum / darkXs.length;
        if (bgLuma - lineMeanLuma < minContrast) continue;
      }
    }

    const belowTop = band.yBottom + 3;
    const belowBottom = Math.min(height - 1, band.yBottom + belowGapPx);
    if (belowTop <= belowBottom) {
      const belowInk = darkFractionInRect(
        gray,
        width,
        height,
        xStartPx,
        xEndPx,
        belowTop,
        belowBottom,
        DARK_LUMA_THRESHOLD,
      );
      if (belowInk > 0.035) continue;
    }

    const yCenterPx = (band.yTop + band.yBottom) / 2;
    const prev = rawLines[rawLines.length - 1];
    if (prev && yCenterPx - prev.yBaseline * width < minLineGapPx) {
      continue;
    }

    rawLines.push({
      xStart: Math.max(0.02, Math.min(0.85, xStartPx / width)),
      xEnd: Math.max(0.2, Math.min(0.98, xEndPx / width)),
      yBaseline: yCenterPx / width,
      lineColor: sampleLineColor(gray, rgba, width, xStartPx, xEndPx, band.yTop, band.yBottom, threshold),
      lineStyle: isSolidOrLongDash ? "solid" : "dotted",
    });
  }

  return rawLines;
}

/**
 * Pass 3: detects short inline answer blanks (e.g. `Answer: x = ............ or x = ............`
 * or `y = ____________`) that share a row with printed text labels.
 *
 * Uses per-column baseline-only ink filtering: a column qualifies only when it has ink at the
 * thin baseline band AND clean white paper directly above and below it—automatically ignoring
 * adjacent printed letters (`Answer:`, `x =`, `cm²`) and fraction bars (which have ink above/below).
 */
function scanInlineBlanks(
  gray: Uint8Array,
  rgba: Uint8ClampedArray | undefined,
  width: number,
  height: number,
  existingLines: readonly RawDetectedBand[],
): RawDetectedBand[] {
  const minSpanPx = Math.max(26, Math.round(width * MIN_INLINE_SPAN_RATIO));
  const maxDotGapPx = Math.max(4, Math.round(width * 0.0085));
  const aboveGapPx = Math.max(8, Math.round(width * 0.017));
  const belowGapPx = Math.max(5, Math.round(width * 0.01));
  const bandSpan = 3; // Check [y, y + 2] for thin 1–3px baseline strokes/dots

  type CandidateSeg = {
    x0: number;
    x1: number;
    yCenter: number;
    yTop: number;
    yBottom: number;
    lineStyle: "dotted" | "solid";
    threshold: number;
  };

  const candidates: CandidateSeg[] = [];

  for (let y = aboveGapPx + 3; y < height - belowGapPx - 4; y += 1) {
    // Skip rows that already belong to a full-width detected line
    const yNorm = (y + 1) / width;
    if (existingLines.some((l) => Math.abs(l.yBaseline - yNorm) < Math.max(8 / width, 0.014))) {
      continue;
    }

    // Build per-column baseline-only mask on this thin 3px strip
    const colInk = new Uint8Array(width);
    let inkCols = 0;
    for (let x = 3; x < width - 3; x += 1) {
      let minBase = 255;
      for (let dy = 0; dy < bandSpan; dy += 1) {
        const l = gray[(y + dy) * width + x];
        if (l < minBase) minBase = l;
      }
      if (minBase >= FAINT_LUMA_THRESHOLD) continue;

      // Reject column if printed letter body (including curved sides like 'o' or 'x') sits above [x-2..x+2]
      let dirtyAbove = false;
      for (let ry = y - aboveGapPx; ry <= y - 3 && !dirtyAbove; ry += 1) {
        const rowOff = ry * width;
        for (let dx = -2; dx <= 2; dx += 1) {
          if (gray[rowOff + x + dx] < DARK_LUMA_THRESHOLD) {
            dirtyAbove = true;
            break;
          }
        }
      }
      if (dirtyAbove) continue;

      // Reject column if descender or denominator sits directly below
      let dirtyBelow = false;
      for (let ry = y + bandSpan + 2; ry <= y + bandSpan + belowGapPx; ry += 1) {
        if (gray[ry * width + x] < DARK_LUMA_THRESHOLD) {
          dirtyBelow = true;
          break;
        }
      }
      if (dirtyBelow) continue;

      colInk[x] = minBase < DARK_LUMA_THRESHOLD ? 2 : 1;
      inkCols += 1;
    }

    if (inkCols < 5) continue;

    // Group nearby baseline-only ink columns across small inter-dot gaps into inline segments
    let x = 2;
    while (x < width - 2) {
      if (!colInk[x]) {
        x += 1;
        continue;
      }
      const segStart = x;
      let segEnd = x;
      let gap = 0;
      let runs = 0;
      let currentRun = 0;
      let longestRun = 0;
      let darkCount = 0;
      let strongCount = 0;
      let lumaSum = 0;

      while (x < width - 2) {
        if (colInk[x]) {
          if (currentRun === 0) runs += 1;
          currentRun += 1;
          if (currentRun > longestRun) longestRun = currentRun;
          segEnd = x;
          gap = 0;
          darkCount += 1;
          if (colInk[x] === 2) strongCount += 1;
          let minBase = 255;
          for (let dy = 0; dy < bandSpan; dy += 1) {
            const l = gray[(y + dy) * width + x];
            if (l < minBase) minBase = l;
          }
          lumaSum += minBase;
        } else {
          currentRun = 0;
          gap += 1;
          if (gap > maxDotGapPx) break;
        }
        x += 1;
      }

      const spanPx = segEnd - segStart + 1;
      if (spanPx < minSpanPx) continue;

      // Must be either a clean solid/underline blank OR a dotted/dashed series (>= 5 dots)
      const isSolid = longestRun >= spanPx * 0.55;
      const isDotted = runs >= 5 && darkCount / spanPx >= 0.14;
      if (!isSolid && !isDotted) continue;

      // Verify clean white space across the full segment rect above & below (rejects stray letter feet)
      const aboveInk = darkFractionInRect(
        gray,
        width,
        height,
        segStart,
        segEnd,
        y - aboveGapPx,
        y - 3,
        DARK_LUMA_THRESHOLD,
      );
      if (aboveInk > 0.012) continue;

      const belowInk = darkFractionInRect(
        gray,
        width,
        height,
        segStart,
        segEnd,
        y + bandSpan + 2,
        y + bandSpan + belowGapPx,
        DARK_LUMA_THRESHOLD,
      );
      if (belowInk > 0.02) continue;

      // For faint inline lines, verify real local contrast against the paper above
      const thresholdUsed = strongCount >= Math.max(3, darkCount * 0.4) ? DARK_LUMA_THRESHOLD : FAINT_LUMA_THRESHOLD;
      if (thresholdUsed > DARK_LUMA_THRESHOLD) {
        const bgLuma = meanLumaInRect(gray, width, height, segStart, segEnd, y - aboveGapPx, y - 3);
        const lineMeanLuma = lumaSum / Math.max(1, darkCount);
        if (bgLuma - lineMeanLuma < MIN_FAINT_CONTRAST) continue;
      }

      // Compute tight y center inside [y, y + bandSpan - 1]
      let bestRow = y;
      let bestRowDark = -1;
      for (let ry = y; ry < y + bandSpan; ry += 1) {
        let count = 0;
        for (let cx = segStart; cx <= segEnd; cx += 1) {
          if (gray[ry * width + cx] < thresholdUsed) count += 1;
        }
        if (count > bestRowDark) {
          bestRowDark = count;
          bestRow = ry;
        }
      }

      candidates.push({
        x0: segStart,
        x1: segEnd,
        yCenter: bestRow,
        yTop: y,
        yBottom: y + bandSpan - 1,
        lineStyle: isSolid ? "solid" : "dotted",
        threshold: thresholdUsed,
      });
    }
  }

  // Merge vertically adjacent duplicate detections of the exact same inline blank
  const merged: CandidateSeg[] = [];
  const yMergeTol = Math.max(6, Math.round(width * 0.012));
  for (const cand of candidates) {
    const dup = merged.find(
      (m) =>
        Math.abs(m.yCenter - cand.yCenter) <= yMergeTol &&
        Math.min(m.x1, cand.x1) - Math.max(m.x0, cand.x0) > Math.min(m.x1 - m.x0, cand.x1 - cand.x0) * 0.5,
    );
    if (dup) {
      dup.x0 = Math.min(dup.x0, cand.x0);
      dup.x1 = Math.max(dup.x1, cand.x1);
      dup.yTop = Math.min(dup.yTop, cand.yTop);
      dup.yBottom = Math.max(dup.yBottom, cand.yBottom);
      dup.yCenter = (dup.yTop + dup.yBottom) / 2;
    } else {
      merged.push({ ...cand });
    }
  }

  return merged.map((seg) => ({
    xStart: Math.max(0.02, Math.min(0.92, seg.x0 / width)),
    xEnd: Math.max(0.08, Math.min(0.98, seg.x1 / width)),
    yBaseline: seg.yCenter / width,
    lineColor: sampleLineColor(gray, rgba, width, seg.x0, seg.x1, seg.yTop, seg.yBottom, seg.threshold),
    lineStyle: seg.lineStyle,
  }));
}

/**
 * Pure grayscale/RGBA answer-line detector: locates full-width dotted/dashed/solid lines
 * (including faint light-gray ruled lines) AND short inline answer blanks (such as
 * `Answer: x = ............ or x = ............`) while rejecting printed text, diagrams,
 * fraction bars, and barcodes.
 */
export function detectLinesFromGrayscale(
  gray: Uint8Array,
  width: number,
  height: number,
  yOffsetNormalized = 0,
  idPrefix = "line",
  rgba?: Uint8ClampedArray,
): DetectedPaperLine[] {
  if (width < 40 || height < 20 || gray.length < width * height) return [];

  const maxBandThickness = Math.max(5, Math.round(width * 0.01));

  // Pass 1: standard dark charcoal/black dotted & solid lines (Cambridge, IGCSE, A-Level, etc.)
  const darkLines = scanLinesWithThreshold(gray, rgba, width, height, {
    threshold: DARK_LUMA_THRESHOLD,
    minSpanRatio: MIN_LINE_SPAN_RATIO,
    maxThickness: maxBandThickness,
    minCoveredBuckets: MIN_COVERED_BUCKETS,
  });

  // Pass 2: faint light-gray ruled lines (e.g. thin 0.8pt #D9DEE6 lines on BGCSE / worksheet PDFs)
  const faintLines = scanLinesWithThreshold(gray, rgba, width, height, {
    threshold: FAINT_LUMA_THRESHOLD,
    minSpanRatio: 0.38,
    maxThickness: Math.max(4, Math.round(width * 0.008)),
    minCoveredBuckets: 11,
    minContrast: MIN_FAINT_CONTRAST,
  });

  // Merge full-width passes, preferring Pass 1 hits when both detect the same vertical band
  const minLineGapNorm = Math.max(10 / width, 0.018);
  const fullWidthLines: RawDetectedBand[] = [...darkLines];
  for (const candidate of faintLines) {
    const duplicate = fullWidthLines.some((existing) => Math.abs(existing.yBaseline - candidate.yBaseline) < minLineGapNorm);
    if (!duplicate) fullWidthLines.push(candidate);
  }
  fullWidthLines.sort((a, b) => a.yBaseline - b.yBaseline);

  // Pass 3: short inline answer blanks (e.g. `Answer: x = ............ or x = ............`)
  const inlineBlanks = scanInlineBlanks(gray, rgba, width, height, fullWidthLines);

  const combined: RawDetectedBand[] = [...fullWidthLines, ...inlineBlanks].sort(
    (a, b) => a.yBaseline - b.yBaseline || a.xStart - b.xStart,
  );

  if (combined.length === 0) return [];

  // Estimate uniform line pitch from consecutive full-width (or distinct-row) gaps
  const distinctRowYs: number[] = [];
  for (const line of combined) {
    const prevY = distinctRowYs[distinctRowYs.length - 1];
    if (prevY === undefined || line.yBaseline - prevY >= 0.015) {
      distinctRowYs.push(line.yBaseline);
    }
  }
  const localGaps: number[] = [];
  for (let i = 1; i < distinctRowYs.length; i += 1) {
    const gap = distinctRowYs[i] - distinctRowYs[i - 1];
    if (gap >= 0.02 && gap <= 0.085) {
      localGaps.push(gap);
    }
  }
  const pitch = Math.max(0.028, Math.min(0.068, median(localGaps)));

  return combined.map((line, index) => ({
    id: `${idPrefix}-${index}`,
    xStart: line.xStart,
    xEnd: line.xEnd,
    yBaseline: yOffsetNormalized + line.yBaseline,
    lineHeight: pitch,
    lineColor: line.lineColor,
    lineStyle: line.lineStyle,
    source: "detected",
  }));
}

/** Deterministically generates answer-line coordinates for extra ruled working blocks. */
export function buildExtraWorkingLines(
  startYNormalized: number,
  extraHeightNormalized: number,
  lineSpacing = DEFAULT_LINE_SPACING,
): DetectedPaperLine[] {
  if (extraHeightNormalized <= 0) return [];
  const lines: DetectedPaperLine[] = [];
  const endY = startYNormalized + extraHeightNormalized - 0.012;
  let index = 0;
  for (let y = startYNormalized + lineSpacing; y < endY; y += lineSpacing) {
    lines.push({
      id: `extra-line-${index}`,
      xStart: 0.04,
      xEnd: 0.96,
      yBaseline: y,
      lineHeight: lineSpacing,
      lineColor: "rgb(148, 163, 184)",
      lineStyle: "solid",
      source: "extra",
    });
    index += 1;
  }
  return lines;
}

/**
 * Finds the detected answer line whose writing zone contains `pt` (the area right above or
 * directly on the baseline). Returns `null` if the click is outside every answer line.
 */
export function findNearestPaperLine(
  lines: readonly DetectedPaperLine[],
  pt: { x: number; y: number },
): DetectedPaperLine | null {
  let best: DetectedPaperLine | null = null;
  let bestDist = Infinity;

  for (const line of lines) {
    const span = line.xEnd - line.xStart;
    const xPad = span < 0.32 ? 0.015 : 0.05;
    if (pt.x < line.xStart - xPad || pt.x > line.xEnd + xPad) continue;
    const zoneTop = line.yBaseline - line.lineHeight * 0.95;
    const zoneBottom = line.yBaseline + line.lineHeight * 0.35;
    if (pt.y < zoneTop || pt.y > zoneBottom) continue;

    // Prefer the line whose writing center (slightly above the baseline) is closest to pt.y
    const writingMid = line.yBaseline - line.lineHeight * 0.35;
    const dist = Math.abs(pt.y - writingMid);
    if (dist < bestDist) {
      bestDist = dist;
      best = line;
    }
  }
  return best;
}

/**
 * Browser helper: loads all question crop images in order, downscales each to ~600px width
 * on an offscreen canvas, and detects all dotted/ruled answer lines in aspect-preserving sheet coords.
 */
export async function detectAnswerLinesForImages(imageUrls: readonly string[]): Promise<DetectedPaperLine[]> {
  if (typeof window === "undefined" || typeof document === "undefined" || imageUrls.length === 0) {
    return [];
  }

  const analysisWidth = 600;
  const allLines: DetectedPaperLine[] = [];
  let yOffset = 0;

  for (let pageIdx = 0; pageIdx < imageUrls.length; pageIdx += 1) {
    const src = imageUrls[pageIdx];
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = "anonymous";
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Image load failed"));
        el.src = src;
      });
      const natW = Math.max(1, img.naturalWidth || img.width);
      const natH = Math.max(1, img.naturalHeight || img.height);
      const aspectH = natH / natW;
      const w = Math.min(analysisWidth, natW);
      const h = Math.max(1, Math.round(aspectH * w));

      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const pixels = ctx.getImageData(0, 0, w, h).data;
        const gray = new Uint8Array(w * h);
        for (let i = 0, p = 0; i < gray.length; i += 1, p += 4) {
          gray[i] = Math.round(pixels[p] * 0.299 + pixels[p + 1] * 0.587 + pixels[p + 2] * 0.114);
        }
        const pageLines = detectLinesFromGrayscale(gray, w, h, yOffset, `p${pageIdx}-line`, pixels);
        allLines.push(...pageLines);
      }
      yOffset += aspectH;
    } catch {
      // Skip unloadable image slice
    }
  }

  return allLines;
}
