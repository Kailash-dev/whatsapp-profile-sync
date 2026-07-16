import type { ParsedTemplate, PluginConfig, TemplateConfig } from "./types.js";

const KEY_VALUE = /^([a-zA-Z0-9_]+)\s*:\s*(.+)$/;

export function detectHelp(text: string): boolean {
  const t = text.trim().toLowerCase();
  return t === "help" || t === "?" || t === "hi" || t === "hello" || t === "start";
}

/**
 * Parse caption for attachment slot.
 * Accepts: "passport_photo", "slot:passport_photo", "document:trade_certificate"
 */
export function parseAttachmentSlot(caption: string | undefined, slots: string[]): string | null {
  if (!caption) return null;
  const lines = caption
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return null;

  const first = lines[0];
  const lowerSlots = new Map(slots.map((s) => [s.toLowerCase(), s]));

  const direct = lowerSlots.get(first.toLowerCase());
  if (direct) return direct;

  const m = first.match(/^(?:slot|document|doc|file|attach)\s*:\s*([a-zA-Z0-9_]+)$/i);
  if (m) {
    return lowerSlots.get(m[1].toLowerCase()) ?? null;
  }

  // Caption may be full WORKER template + slot line
  for (const line of lines) {
    const slot = lowerSlots.get(line.toLowerCase());
    if (slot) return slot;
    const sm = line.match(/^(?:slot|document|doc|file|attach)\s*:\s*([a-zA-Z0-9_]+)$/i);
    if (sm) {
      const found = lowerSlots.get(sm[1].toLowerCase());
      if (found) return found;
    }
  }

  return null;
}

export function parseTemplateMessage(text: string, config: PluginConfig): ParsedTemplate | null {
  const lines = text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return null;

  const templateKey = Object.keys(config.templates).find(
    (key) => key.toLowerCase() === lines[0].toLowerCase(),
  );
  if (!templateKey) return null;

  const template = config.templates[templateKey];
  const fields: Record<string, string> = {};

  for (const line of lines.slice(1)) {
    const match = line.match(KEY_VALUE);
    if (!match) continue;
    const key = match[1].toLowerCase();
    const value = match[2].trim();
    if (value) fields[key] = value;
  }

  return buildParsed(templateKey, template, fields);
}

function buildParsed(
  templateKey: string,
  template: TemplateConfig,
  fields: Record<string, string>,
): ParsedTemplate {
  const allowed = new Set([
    ...template.required.map((k) => k.toLowerCase()),
    ...template.optional.map((k) => k.toLowerCase()),
  ]);

  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (allowed.has(k)) clean[k] = v;
  }

  const missingRequired = template.required
    .map((k) => k.toLowerCase())
    .filter((k) => !clean[k]);

  const mapped: Record<string, string> = {};
  for (const [src, dest] of Object.entries(template.map)) {
    const value = clean[src.toLowerCase()];
    if (value !== undefined) mapped[dest] = value;
  }

  return { templateKey, fields: clean, missingRequired, mapped };
}

/** Format reply placeholders. */
export function formatReply(
  template: string,
  vars: Record<string, string | number | undefined>,
): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key: string) => {
    const value = vars[key];
    return value === undefined || value === null ? "" : String(value);
  });
}
