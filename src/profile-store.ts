import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { normalizePhone } from "./phone.js";
import type { PluginConfig, ProfileRecord, StoredAttachment } from "./types.js";

type StoreFile = {
  profiles: ProfileRecord[];
};

async function readStore(path: string): Promise<StoreFile> {
  try {
    const raw = await readFile(path, "utf8");
    return JSON.parse(raw) as StoreFile;
  } catch {
    return { profiles: [] };
  }
}

async function writeStore(path: string, data: StoreFile): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(data, null, 2), "utf8");
}

export class LocalProfileStore {
  constructor(private readonly config: PluginConfig) {}

  async findByPhone(phone: string): Promise<ProfileRecord | null> {
    const store = await readStore(this.config.local_store.path);
    const key = normalizePhone(phone);
    return store.profiles.find((p) => normalizePhone(p.phone) === key) ?? null;
  }

  async upsertFields(input: {
    phone: string;
    fields: Record<string, unknown>;
    messageId?: string;
  }): Promise<{ action: "created" | "updated"; profile: ProfileRecord }> {
    const store = await readStore(this.config.local_store.path);
    const key = normalizePhone(input.phone);
    const existing = store.profiles.find((p) => normalizePhone(p.phone) === key);
    const now = new Date().toISOString();

    if (existing) {
      if (input.messageId && existing.lastMessageId === input.messageId) {
        return { action: "updated", profile: existing };
      }
      existing.fields = { ...existing.fields, ...input.fields };
      existing.updatedAt = now;
      existing.lastMessageId = input.messageId;
      await writeStore(this.config.local_store.path, store);
      return { action: "updated", profile: existing };
    }

    const profile: ProfileRecord = {
      id: randomUUID(),
      entity: this.config.entity,
      phone: key,
      fields: { ...input.fields },
      documents: {},
      source: "whatsapp",
      createdAt: now,
      updatedAt: now,
      lastMessageId: input.messageId,
    };
    store.profiles.push(profile);
    await writeStore(this.config.local_store.path, store);
    return { action: "created", profile };
  }

  async attachDocument(
    phone: string,
    attachment: StoredAttachment,
  ): Promise<ProfileRecord> {
    const store = await readStore(this.config.local_store.path);
    const key = normalizePhone(phone);
    let profile = store.profiles.find((p) => normalizePhone(p.phone) === key);

    if (!profile) {
      const now = new Date().toISOString();
      profile = {
        id: randomUUID(),
        entity: this.config.entity,
        phone: key,
        fields: {},
        documents: {},
        source: "whatsapp",
        createdAt: now,
        updatedAt: now,
      };
      store.profiles.push(profile);
    }

    profile.documents[attachment.slot] = attachment;
    // Mirror into fields using dotted path like documents.passport_photo
    setPath(profile.fields, attachment.profileField, {
      path: attachment.pathOrUrl,
      mimeType: attachment.mimeType,
      filename: attachment.filename,
      sha256: attachment.sha256,
      size: attachment.size,
    });
    profile.updatedAt = new Date().toISOString();
    await writeStore(this.config.local_store.path, store);
    return profile;
  }
}

function setPath(obj: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split(".");
  let cur: Record<string, unknown> = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    const next = cur[part];
    if (typeof next !== "object" || next === null || Array.isArray(next)) {
      cur[part] = {};
    }
    cur = cur[part] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]] = value;
}
