export type AttachmentSlot = {
  profile_field: string;
  accept: string[];
};

export type TemplateConfig = {
  required: string[];
  optional: string[];
  map: Record<string, string>;
};

export type PluginConfig = {
  name: string;
  entity: string;
  server: {
    port: number;
    path: string;
  };
  whatsapp: {
    verify_token: string;
    app_secret: string;
    access_token: string;
    phone_number_id: string;
    allowlist: string[];
  };
  identity: {
    match_field: string;
    fallback_to_sender: boolean;
  };
  templates: Record<string, TemplateConfig>;
  attachments: {
    max_bytes: number;
    allowed_mime: string[];
    slots: Record<string, AttachmentSlot>;
  };
  storage: {
    driver: "local" | "http";
    local: { dir: string };
  };
  api: {
    enabled: boolean;
    base_url: string;
    auth_header: string;
    auth_scheme: string;
    token: string;
    find_path: string;
    create_path: string;
    update_path: string;
    upload_path: string;
  };
  local_store: {
    path: string;
  };
  replies: {
    created: string;
    updated: string;
    attachment_saved: string;
    invalid: string;
    unauthorized: string;
    unsupported_media: string;
    help: string;
  };
};

export type ParsedTemplate = {
  templateKey: string;
  fields: Record<string, string>;
  missingRequired: string[];
  mapped: Record<string, string>;
};

export type StoredAttachment = {
  slot: string;
  profileField: string;
  mimeType: string;
  filename: string;
  pathOrUrl: string;
  size: number;
  sha256: string;
  whatsappMediaId: string;
  receivedAt: string;
};

export type ProfileRecord = {
  id: string;
  entity: string;
  phone: string;
  fields: Record<string, unknown>;
  documents: Record<string, StoredAttachment>;
  source: "whatsapp";
  createdAt: string;
  updatedAt: string;
  lastMessageId?: string;
};

export type WhatsAppTextMessage = {
  kind: "text";
  messageId: string;
  from: string;
  timestamp: string;
  text: string;
};

export type WhatsAppMediaMessage = {
  kind: "media";
  messageId: string;
  from: string;
  timestamp: string;
  mediaId: string;
  mimeType: string;
  filename?: string;
  caption?: string;
  mediaKind: "image" | "document" | "audio" | "video" | "sticker";
};

export type IncomingMessage = WhatsAppTextMessage | WhatsAppMediaMessage;

export type UpsertResult =
  | { action: "created" | "updated"; profile: ProfileRecord }
  | { action: "invalid"; missing: string[] }
  | { action: "unauthorized" }
  | { action: "duplicate"; profile: ProfileRecord }
  | { action: "attachment"; profile: ProfileRecord; slot: string }
  | { action: "unsupported_media"; slot: string; types: string[] }
  | { action: "help" }
  | { action: "ignored"; reason: string };
