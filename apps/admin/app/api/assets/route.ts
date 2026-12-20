import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { AssetUploadError, assertContentLength, validateAsset } from "@/lib/assetUpload";
import { CONTENT_ROOT } from "@/lib/paths";

/**
 * Controlled asset import (master prompt §26/§27): copies an uploaded file
 * into `content/assets/` under a sanitized, collision-resistant name and
 * hands back the id to reference from a `SourceReference`/`assetIds` field.
 * No cloud storage, no scraping pipeline — just a safe local drop point.
 * Size and type are bounded by `lib/assetUpload.ts`; there is no
 * authentication, so the admin must stay on a trusted network.
 */
export async function POST(request: Request) {
  try {
    assertContentLength(request.headers.get("content-length"));
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Missing file" }, { status: 400 });
    }

    const safeName = validateAsset(file);
    const assetId = `${Date.now()}-${safeName}`;
    const assetsDir = path.join(CONTENT_ROOT, "assets");
    await fs.mkdir(assetsDir, { recursive: true });
    // nosemgrep: request-input-to-filesystem-path -- nom assaini par la liste blanche [a-zA-Z0-9._-] (aucun séparateur), extension en liste fermée, préfixé par Date.now() : aucune traversée possible
    await fs.writeFile(path.join(assetsDir, assetId), Buffer.from(await file.arrayBuffer()), {
      flag: "wx",
    });

    return NextResponse.json({ assetId }, { status: 201 });
  } catch (error) {
    if (error instanceof AssetUploadError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
