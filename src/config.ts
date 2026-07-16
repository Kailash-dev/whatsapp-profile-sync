import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import type { PluginConfig } from "./types.js";

function requireString(value: unknown, path: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`Config missing string at ${path}`);
  }
  return value;
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string");
}

function applyEnvOverrides(config: PluginConfig): PluginConfig {
  const wa = { ...config.whatsapp };
  if (process.env.WHATSAPP_VERIFY_TOKEN) wa.verify_token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (process.env.WHATSAPP_APP_SECRET) wa.app_secret = process.env.WHATSAPP_APP_SECRET;
  if (process.env.WHATSAPP_ACCESS_TOKEN) wa.access_token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (process.env.WHATSAPP_PHONE_NUMBER_ID) wa.phone_number_id = process.env.WHATSAPP_PHONE_NUMBER_ID;

  const api = { ...config.api };
  if (process.env.PROFILE_API_TOKEN) api.token = process.env.PROFILE_API_TOKEN;

  const server = { ...config.server };
  if (process.env.PORT) server.port = Number(process.env.PORT) || server.port;

  return { ...config, whatsapp: wa, api, server };
}

export function loadConfig(path = process.env.CONFIG_PATH ?? "./config/safework.example.yaml"): PluginConfig {
  const abs = resolve(path);
  const raw = parseYaml(readFileSync(abs, "utf8")) as Record<string, unknown>;

  const templatesRaw = (raw.templates ?? {}) as Record<string, Record<string, unknown>>;
  const templates: PluginConfig["templates"] = {};
  for (const [key, tmpl] of Object.entries(templatesRaw)) {
    templates[key] = {
      required: asStringArray(tmpl.required),
      optional: asStringArray(tmpl.optional),
      map: (tmpl.map as Record<string, string>) ?? {},
    };
  }

  const attachmentsRaw = (raw.attachments ?? {}) as Record<string, unknown>;
  const slotsRaw = (attachmentsRaw.slots ?? {}) as Record<string, Record<string, unknown>>;
  const slots: PluginConfig["attachments"]["slots"] = {};
  for (const [key, slot] of Object.entries(slotsRaw)) {
    slots[key] = {
      profile_field: requireString(slot.profile_field, `attachments.slots.${key}.profile_field`),
      accept: asStringArray(slot.accept),
    };
  }

  const whatsapp = (raw.whatsapp ?? {}) as Record<string, unknown>;
  const identity = (raw.identity ?? {}) as Record<string, unknown>;
  const storage = (raw.storage ?? {}) as Record<string, unknown>;
  const storageLocal = (storage.local ?? {}) as Record<string, unknown>;
  const api = (raw.api ?? {}) as Record<string, unknown>;
  const server = (raw.server ?? {}) as Record<string, unknown>;
  const localStore = (raw.local_store ?? {}) as Record<string, unknown>;
  const replies = (raw.replies ?? {}) as Record<string, string>;

  const entity = requireString(raw.entity, "entity");
  // SafeWork freeze: worker entity name stays explicit in config; warn if mismatched name.
  if (String(raw.name ?? "").includes("safework") && entity !== "worker") {
    throw new Error('SafeWork configs must set entity: "worker"');
  }

  const config: PluginConfig = {
    name: requireString(raw.name, "name"),
    entity,
    server: {
      port: asNumber(server.port, 8787),
      path: typeof server.path === "string" ? server.path : "/webhooks/whatsapp",
    },
    whatsapp: {
      verify_token: requireString(whatsapp.verify_token, "whatsapp.verify_token"),
      app_secret: requireString(whatsapp.app_secret, "whatsapp.app_secret"),
      access_token: requireString(whatsapp.access_token, "whatsapp.access_token"),
      phone_number_id: typeof whatsapp.phone_number_id === "string" ? whatsapp.phone_number_id : "",
      allowlist: asStringArray(whatsapp.allowlist),
    },
    identity: {
      match_field: typeof identity.match_field === "string" ? identity.match_field : "phone",
      fallback_to_sender: identity.fallback_to_sender !== false,
    },
    templates,
    attachments: {
      max_bytes: asNumber(attachmentsRaw.max_bytes, 10 * 1024 * 1024),
      allowed_mime: asStringArray(attachmentsRaw.allowed_mime),
      slots,
    },
    storage: {
      driver: storage.driver === "http" ? "http" : "local",
      local: {
        dir: typeof storageLocal.dir === "string" ? storageLocal.dir : "./data/uploads",
      },
    },
    api: {
      enabled: api.enabled === true,
      base_url: typeof api.base_url === "string" ? api.base_url : "",
      auth_header: typeof api.auth_header === "string" ? api.auth_header : "Authorization",
      auth_scheme: typeof api.auth_scheme === "string" ? api.auth_scheme : "Bearer",
      token: typeof api.token === "string" ? api.token : "",
      find_path: typeof api.find_path === "string" ? api.find_path : "/workers?phone={phone}",
      create_path: typeof api.create_path === "string" ? api.create_path : "/workers",
      update_path: typeof api.update_path === "string" ? api.update_path : "/workers/{id}",
      upload_path: typeof api.upload_path === "string" ? api.upload_path : "/workers/{id}/documents",
    },
    local_store: {
      path: typeof localStore.path === "string" ? localStore.path : "./data/store.json",
    },
    replies: {
      created: replies.created ?? "Created {id}",
      updated: replies.updated ?? "Updated {id}",
      attachment_saved: replies.attachment_saved ?? "Saved {slot}",
      invalid: replies.invalid ?? "Missing {fields}",
      unauthorized: replies.unauthorized ?? "Unauthorized",
      unsupported_media: replies.unsupported_media ?? "Unsupported {slot}",
      help: replies.help ?? "Send template fields.",
    },
  };

  if (Object.keys(config.templates).length === 0) {
    throw new Error("Config must define at least one template");
  }

  return applyEnvOverrides(config);
}
