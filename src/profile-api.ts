import { normalizePhone } from "./phone.js";
import type { PluginConfig, ProfileRecord, StoredAttachment } from "./types.js";

type ApiProfile = {
  id: string;
  phone?: string;
  mobile?: string;
  [key: string]: unknown;
};

function isApiProfile(value: unknown): value is ApiProfile {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    (typeof (value as ApiProfile).id === "string" || typeof (value as ApiProfile).id === "number")
  );
}

export class HttpProfileClient {
  constructor(private readonly config: PluginConfig) {}

  private headers(json = true): Record<string, string> {
    const headers: Record<string, string> = {};
    if (json) headers["Content-Type"] = "application/json";
    if (this.config.api.token) {
      const value = this.config.api.auth_scheme
        ? `${this.config.api.auth_scheme} ${this.config.api.token}`
        : this.config.api.token;
      headers[this.config.api.auth_header] = value;
    }
    return headers;
  }

  private url(pathTemplate: string, vars: Record<string, string>): string {
    let path = pathTemplate;
    for (const [k, v] of Object.entries(vars)) {
      path = path.replaceAll(`{${k}}`, encodeURIComponent(v));
    }
    return new URL(path, this.config.api.base_url).toString();
  }

  async findByPhone(phone: string): Promise<ApiProfile | null> {
    const url = this.url(this.config.api.find_path, { phone: normalizePhone(phone) });
    const res = await fetch(url, { headers: this.headers() });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Profile find failed: ${res.status} ${await res.text()}`);
    const data: unknown = await res.json();
    if (Array.isArray(data)) {
      return isApiProfile(data[0]) ? data[0] : null;
    }
    if (data && typeof data === "object" && "data" in data) {
      const inner = (data as { data?: unknown }).data;
      if (Array.isArray(inner)) return isApiProfile(inner[0]) ? inner[0] : null;
      return isApiProfile(inner) ? inner : null;
    }
    return isApiProfile(data) ? data : null;
  }

  async create(fields: Record<string, unknown>, phone: string): Promise<ApiProfile> {
    const url = this.url(this.config.api.create_path, {});
    const body = { entity: this.config.entity, phone: normalizePhone(phone), source: "whatsapp", ...fields };
    const res = await fetch(url, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Profile create failed: ${res.status} ${await res.text()}`);
    return (await res.json()) as ApiProfile;
  }

  async update(id: string, fields: Record<string, unknown>): Promise<ApiProfile> {
    const url = this.url(this.config.api.update_path, { id });
    const res = await fetch(url, {
      method: "PATCH",
      headers: this.headers(),
      body: JSON.stringify(fields),
    });
    if (!res.ok) throw new Error(`Profile update failed: ${res.status} ${await res.text()}`);
    return (await res.json()) as ApiProfile;
  }

  async uploadDocument(
    id: string,
    attachment: StoredAttachment,
    bytes: Buffer,
  ): Promise<void> {
    if (this.config.storage.driver !== "http") return;
    const url = this.url(this.config.api.upload_path, { id });
    const form = new FormData();
    form.set("slot", attachment.slot);
    form.set("field", attachment.profileField);
    form.set(
      "file",
      new Blob([new Uint8Array(bytes)], { type: attachment.mimeType }),
      attachment.filename,
    );
    const res = await fetch(url, {
      method: "POST",
      headers: this.headers(false),
      body: form,
    });
    if (!res.ok) throw new Error(`Document upload failed: ${res.status} ${await res.text()}`);
  }

  toRecord(api: ApiProfile, phone: string, fields: Record<string, unknown>): ProfileRecord {
    const now = new Date().toISOString();
    return {
      id: String(api.id),
      entity: this.config.entity,
      phone: normalizePhone(phone),
      fields,
      documents: {},
      source: "whatsapp",
      createdAt: now,
      updatedAt: now,
    };
  }
}
