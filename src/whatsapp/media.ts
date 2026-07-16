export type DownloadedMedia = {
  bytes: Buffer;
  mimeType: string;
  filename: string;
};

export async function downloadWhatsAppMedia(
  mediaId: string,
  accessToken: string,
  fallbackMime: string,
  fallbackName?: string,
): Promise<DownloadedMedia> {
  const metaRes = await fetch(`https://graph.facebook.com/v21.0/${mediaId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!metaRes.ok) {
    throw new Error(`Media meta failed: ${metaRes.status} ${await metaRes.text()}`);
  }
  const meta = (await metaRes.json()) as { url?: string; mime_type?: string };
  if (!meta.url) throw new Error("Media URL missing from WhatsApp response");

  const fileRes = await fetch(meta.url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!fileRes.ok) {
    throw new Error(`Media download failed: ${fileRes.status} ${await fileRes.text()}`);
  }

  const bytes = Buffer.from(await fileRes.arrayBuffer());
  const mimeType = meta.mime_type || fallbackMime || "application/octet-stream";
  const filename = fallbackName || `${mediaId}${mimeToExt(mimeType)}`;
  return { bytes, mimeType, filename };
}

function mimeToExt(mime: string): string {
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
