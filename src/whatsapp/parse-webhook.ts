import type { IncomingMessage } from "../types.js";

type WaChange = {
  value?: {
    messages?: Array<Record<string, unknown>>;
  };
};

/**
 * Extract inbound user messages from Meta WhatsApp Cloud API webhook payload.
 */
export function extractIncomingMessages(payload: unknown): IncomingMessage[] {
  const root = payload as {
    entry?: Array<{ changes?: WaChange[] }>;
  };
  const out: IncomingMessage[] = [];

  for (const entry of root.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const msg of change.value?.messages ?? []) {
        const parsed = parseOne(msg);
        if (parsed) out.push(parsed);
      }
    }
  }
  return out;
}

function parseOne(msg: Record<string, unknown>): IncomingMessage | null {
  const messageId = String(msg.id ?? "");
  const from = String(msg.from ?? "");
  const timestamp = String(msg.timestamp ?? "");
  if (!messageId || !from) return null;

  const type = String(msg.type ?? "");

  if (type === "text") {
    const text = (msg.text as { body?: string } | undefined)?.body ?? "";
    return { kind: "text", messageId, from, timestamp, text };
  }

  if (type === "image") {
    const image = msg.image as { id?: string; mime_type?: string; caption?: string };
    if (!image?.id) return null;
    return {
      kind: "media",
      messageId,
      from,
      timestamp,
      mediaId: image.id,
      mimeType: image.mime_type ?? "image/jpeg",
      caption: image.caption,
      mediaKind: "image",
    };
  }

  if (type === "document") {
    const document = msg.document as {
      id?: string;
      mime_type?: string;
      caption?: string;
      filename?: string;
    };
    if (!document?.id) return null;
    return {
      kind: "media",
      messageId,
      from,
      timestamp,
      mediaId: document.id,
      mimeType: document.mime_type ?? "application/octet-stream",
      filename: document.filename,
      caption: document.caption,
      mediaKind: "document",
    };
  }

  return null;
}
