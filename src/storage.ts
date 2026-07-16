import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { PluginConfig, StoredAttachment } from "./types.js";

export type SaveMediaInput = {
  phone: string;
  slot: string;
  profileField: string;
  mimeType: string;
  filename: string;
  bytes: Buffer;
  whatsappMediaId: string;
};

export async function saveMediaLocal(
  config: PluginConfig,
  input: SaveMediaInput,
): Promise<StoredAttachment> {
  const ext = extensionFor(input.mimeType, input.filename);
  const safePhone = input.phone.replace(/\D/g, "") || "unknown";
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `${input.slot}-${stamp}${ext}`;
  const absDir = join(config.storage.local.dir, safePhone);
  const absPath = join(absDir, filename);

  await mkdir(dirname(absPath), { recursive: true });
  await writeFile(absPath, input.bytes);

  return {
    slot: input.slot,
    profileField: input.profileField,
    mimeType: input.mimeType,
    filename,
    pathOrUrl: absPath,
    size: input.bytes.length,
    sha256: createHash("sha256").update(input.bytes).digest("hex"),
    whatsappMediaId: input.whatsappMediaId,
    receivedAt: new Date().toISOString(),
  };
}

function extensionFor(mime: string, filename: string): string {
  const fromName = filename.includes(".") ? filename.slice(filename.lastIndexOf(".")) : "";
  if (fromName && fromName.length <= 8) return fromName.toLowerCase();
  switch (mime) {
    case "image/jpeg":
      return ".jpg";
    case "image/png":
      return ".png";
    case "image/webp":
      return ".webp";
    case "application/pdf":
      return ".pdf";
    default:
      return "";
  }
}
