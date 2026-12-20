import { describe, expect, it } from "vitest";
import {
  AssetUploadError,
  MAX_ASSET_BYTES,
  assertContentLength,
  sanitizeAssetName,
  validateAsset,
} from "./assetUpload";

function statusOf(fn: () => unknown): number | undefined {
  try {
    fn();
  } catch (error) {
    if (error instanceof AssetUploadError) return error.status;
    throw error;
  }
  return undefined;
}

describe("sanitizeAssetName", () => {
  it.each([
    "../../etc/passwd.png",
    "..\\..\\windows\\win.ini.png",
    "C:\\boot.png",
    "a\u0000b.png",
    "%2e%2e%2fsecret.png",
    "／etc／passwd.png",
  ])("leaves no path separator, NUL or drive colon in %j", (name) => {
    const safe = sanitizeAssetName(name);
    expect(safe).toMatch(/^[a-zA-Z0-9._-]+$/);
    expect(safe).not.toMatch(/[/\\:]/);
    expect(safe.includes("\u0000")).toBe(false);
  });

  it("falls back to a fixed name when nothing survives", () => {
    expect(sanitizeAssetName("")).toBe("asset");
  });
});

describe("validateAsset", () => {
  it("accepts an allowed image and returns the sanitized name", () => {
    expect(validateAsset({ name: "Une photo.JPG", size: 10 })).toBe("Une_photo.JPG");
  });

  it.each(["page.svg", "index.html", "run.js", "noext", ".png", "a.png.exe"])(
    "rejects %j with 415",
    (name) => {
      expect(statusOf(() => validateAsset({ name, size: 10 }))).toBe(415);
    },
  );

  it("rejects an empty file with 400", () => {
    expect(statusOf(() => validateAsset({ name: "a.png", size: 0 }))).toBe(400);
  });

  it("accepts the size limit and rejects one byte more with 413", () => {
    expect(validateAsset({ name: "a.pdf", size: MAX_ASSET_BYTES })).toBe("a.pdf");
    expect(statusOf(() => validateAsset({ name: "a.pdf", size: MAX_ASSET_BYTES + 1 }))).toBe(413);
  });
});

describe("assertContentLength", () => {
  it("lets an absent or small header through", () => {
    expect(statusOf(() => assertContentLength(null))).toBeUndefined();
    expect(statusOf(() => assertContentLength("1024"))).toBeUndefined();
  });

  it("rejects a declared body far above the limit with 413", () => {
    expect(statusOf(() => assertContentLength(String(MAX_ASSET_BYTES * 2)))).toBe(413);
  });
});
