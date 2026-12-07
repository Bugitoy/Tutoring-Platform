/** Normalized crop rectangle with all values in [0, 1] relative to the source image. */
export type NormalizedCropRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type CropHandle = "move" | "n" | "s" | "e" | "w" | "nw" | "ne" | "sw" | "se";

export const FULL_CROP_RECT: NormalizedCropRect = { x: 0, y: 0, width: 1, height: 1 };

/** Minimum crop width/height as a fraction of the image (8%). */
export const MIN_CROP_FRACTION = 0.08;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function isFullCrop(rect: NormalizedCropRect, epsilon = 0.002): boolean {
  return (
    Math.abs(rect.x) <= epsilon &&
    Math.abs(rect.y) <= epsilon &&
    Math.abs(rect.width - 1) <= epsilon &&
    Math.abs(rect.height - 1) <= epsilon
  );
}

/** Clamps a normalized crop rectangle safely inside [0, 1] while honoring minimum size. */
export function clampCropRect(rect: NormalizedCropRect, minSize = MIN_CROP_FRACTION): NormalizedCropRect {
  const safeMin = clamp(minSize, 0.01, 1);
  const width = clamp(rect.width, safeMin, 1);
  const height = clamp(rect.height, safeMin, 1);
  const x = clamp(rect.x, 0, 1 - width);
  const y = clamp(rect.y, 0, 1 - height);
  return { x, y, width, height };
}

/**
 * Applies a normalized pointer delta `(dx, dy)` to a starting crop rectangle
 * for any drag handle (`move`, edges `n/s/e/w`, or corners `nw/ne/sw/se`).
 */
export function resizeCropRect(
  start: NormalizedCropRect,
  handle: CropHandle,
  dx: number,
  dy: number,
  minSize = MIN_CROP_FRACTION,
): NormalizedCropRect {
  const base = clampCropRect(start, minSize);
  const safeMin = clamp(minSize, 0.01, 1);

  if (handle === "move") {
    return {
      x: clamp(base.x + dx, 0, 1 - base.width),
      y: clamp(base.y + dy, 0, 1 - base.height),
      width: base.width,
      height: base.height,
    };
  }

  let left = base.x;
  let right = base.x + base.width;
  let top = base.y;
  let bottom = base.y + base.height;

  if (handle.includes("w")) {
    left = clamp(base.x + dx, 0, right - safeMin);
  }
  if (handle.includes("e")) {
    right = clamp(base.x + base.width + dx, left + safeMin, 1);
  }
  if (handle.includes("n")) {
    top = clamp(base.y + dy, 0, bottom - safeMin);
  }
  if (handle.includes("s")) {
    bottom = clamp(base.y + base.height + dy, top + safeMin, 1);
  }

  return clampCropRect(
    {
      x: left,
      y: top,
      width: right - left,
      height: bottom - top,
    },
    safeMin,
  );
}

/** Converts a normalized crop rectangle into clamped source pixel coordinates. */
export function cropRectToPixels(
  rect: NormalizedCropRect,
  naturalWidth: number,
  naturalHeight: number,
): { sx: number; sy: number; sw: number; sh: number } {
  const safeW = Math.max(1, Math.round(naturalWidth));
  const safeH = Math.max(1, Math.round(naturalHeight));
  const clamped = clampCropRect(rect, 0.01);

  const sx = clamp(Math.round(clamped.x * safeW), 0, safeW - 1);
  const sy = clamp(Math.round(clamped.y * safeH), 0, safeH - 1);
  const sw = clamp(Math.round(clamped.width * safeW), 1, safeW - sx);
  const sh = clamp(Math.round(clamped.height * safeH), 1, safeH - sy);

  return { sx, sy, sw, sh };
}

/**
 * Browser helper: renders the cropped portion of `sourceDataUrl` onto an offscreen
 * canvas (scaling down to `maxSide` px if larger) and returns a lightweight data URL.
 */
export async function renderCroppedImageDataUrl(
  sourceDataUrl: string,
  rect: NormalizedCropRect,
  options?: { maxSide?: number; mimeType?: "image/jpeg" | "image/png"; quality?: number },
): Promise<string> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return sourceDataUrl;
  }

  const maxSide = options?.maxSide ?? 1400;
  const mimeType = options?.mimeType ?? "image/jpeg";
  const quality = options?.quality ?? 0.86;

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Could not load image for cropping."));
    el.src = sourceDataUrl;
  });

  const naturalWidth = img.naturalWidth || img.width || 1;
  const naturalHeight = img.naturalHeight || img.height || 1;
  const { sx, sy, sw, sh } = cropRectToPixels(rect, naturalWidth, naturalHeight);

  const longSide = Math.max(sw, sh);
  const scale = longSide > maxSide ? maxSide / longSide : 1;
  const outW = Math.max(1, Math.round(sw * scale));
  const outH = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return sourceDataUrl;

  // Fill white behind image so transparent PNGs stay crisp on exam paper backgrounds.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, outW, outH);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

  return canvas.toDataURL(mimeType, quality);
}

/** Browser helper: reads an uploaded File into a data URL string. */
export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read image file."));
    };
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });
}
