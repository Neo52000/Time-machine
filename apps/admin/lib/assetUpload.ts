/**
 * Validation of `POST /api/assets` uploads (defence in depth, audit
 * PATH TRAVERSAL SHIELD lot 3). The route has no authentication: the admin
 * must stay on a trusted network. These checks only bound what an upload
 * can write: size, extension, and a filename without any path separator.
 */

/** 20 MiB: enough for a scanned page or a short clip, bounds disk usage. */
export const MAX_ASSET_BYTES = 20 * 1024 * 1024;

/**
 * Closed list of extensions. SVG, HTML and scripts are excluded on purpose:
 * they can carry active content if the file is ever served.
 */
export const ALLOWED_ASSET_EXTENSIONS: ReadonlySet<string> = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "avif",
  "pdf",
  "mp4",
  "webm",
  "mp3",
  "ogg",
  "wav",
]);

export class AssetUploadError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 413 | 415,
  ) {
    super(message);
    this.name = "AssetUploadError";
  }
}

/** Same whitelist as before: no `/`, `\`, NUL or drive colon can survive. */
export function sanitizeAssetName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_") || "asset";
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/** Rejects a declared body larger than the limit before it is parsed. */
export function assertContentLength(header: string | null): void {
  if (header === null) return;
  const length = Number(header);
  // Multipart overhead is small: 1 MiB of margin over the file limit.
  if (Number.isFinite(length) && length > MAX_ASSET_BYTES + 1024 * 1024) {
    throw new AssetUploadError("File too large", 413);
  }
}

/** Validates the uploaded file and returns its sanitized name. */
export function validateAsset(file: { name: string; size: number }): string {
  if (file.size <= 0) throw new AssetUploadError("Empty file", 400);
  if (file.size > MAX_ASSET_BYTES) throw new AssetUploadError("File too large", 413);
  const safeName = sanitizeAssetName(file.name);
  if (!ALLOWED_ASSET_EXTENSIONS.has(extensionOf(safeName))) {
    throw new AssetUploadError("Unsupported file type", 415);
  }
  return safeName;
}
