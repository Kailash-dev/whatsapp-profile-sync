import {
  detectHelp,
  formatReply,
  parseAttachmentSlot,
  parseTemplateMessage,
} from "./parser.js";
import { isAllowlisted, normalizePhone } from "./phone.js";
import { HttpProfileClient } from "./profile-api.js";
import { LocalProfileStore } from "./profile-store.js";
import { saveMediaLocal } from "./storage.js";
import type {
  IncomingMessage,
  PluginConfig,
  UpsertResult,
  WhatsAppMediaMessage,
} from "./types.js";
import { downloadWhatsAppMedia } from "./whatsapp/media.js";
import { sendWhatsAppText } from "./whatsapp/send.js";

export class ProfileSyncService {
  private readonly local: LocalProfileStore;
  private readonly remote: HttpProfileClient;
  private readonly seen = new Set<string>();

  constructor(private readonly config: PluginConfig) {
    this.local = new LocalProfileStore(config);
    this.remote = new HttpProfileClient(config);
  }

  async handleMessage(message: IncomingMessage): Promise<UpsertResult> {
    if (this.seen.has(message.messageId)) {
      const existing = await this.local.findByPhone(message.from);
      if (existing) return { action: "duplicate", profile: existing };
      return { action: "ignored", reason: "duplicate_message" };
    }
    this.seen.add(message.messageId);

    if (!isAllowlisted(message.from, this.config.whatsapp.allowlist)) {
      await this.reply(message.from, this.config.replies.unauthorized);
      return { action: "unauthorized" };
    }

    if (message.kind === "text") {
      return this.handleText(message.from, message.text, message.messageId);
    }
    return this.handleMedia(message);
  }

  private async handleText(
    from: string,
    text: string,
    messageId: string,
  ): Promise<UpsertResult> {
    if (detectHelp(text)) {
      await this.reply(from, this.config.replies.help);
      return { action: "help" };
    }

    const parsed = parseTemplateMessage(text, this.config);
    if (!parsed) {
      await this.reply(from, this.config.replies.help);
      return { action: "help" };
    }

    if (parsed.missingRequired.length > 0) {
      await this.reply(
        from,
        formatReply(this.config.replies.invalid, {
          fields: parsed.missingRequired.join(", "),
        }),
      );
      return { action: "invalid", missing: parsed.missingRequired };
    }

    const phoneField = this.config.identity.match_field.toLowerCase();
    const phone =
      parsed.fields[phoneField] ||
      (this.config.identity.fallback_to_sender ? from : "");
    if (!phone) {
      await this.reply(
        from,
        formatReply(this.config.replies.invalid, { fields: phoneField }),
      );
      return { action: "invalid", missing: [phoneField] };
    }

    const result = await this.upsertProfile(phone, parsed.mapped, messageId);
    const reply =
      result.action === "created"
        ? formatReply(this.config.replies.created, { id: result.profile.id, phone })
        : formatReply(this.config.replies.updated, { id: result.profile.id, phone });
    await this.reply(from, reply);
    return result;
  }

  private async handleMedia(message: WhatsAppMediaMessage): Promise<UpsertResult> {
    const slotKeys = Object.keys(this.config.attachments.slots);
    const slot = parseAttachmentSlot(message.caption, slotKeys);

    // Caption may also carry a full WORKER template for create-then-attach in one shot
    if (message.caption) {
      const parsed = parseTemplateMessage(message.caption, this.config);
      if (parsed && parsed.missingRequired.length === 0) {
        const phoneField = this.config.identity.match_field.toLowerCase();
        const phone =
          parsed.fields[phoneField] ||
          (this.config.identity.fallback_to_sender ? message.from : "");
        if (phone) {
          await this.upsertProfile(phone, parsed.mapped, message.messageId);
        }
      }
    }

    if (!slot) {
      await this.reply(
        message.from,
        `Send media with caption: ${slotKeys.join(" | ")}`,
      );
      return { action: "ignored", reason: "missing_slot_caption" };
    }

    const slotConfig = this.config.attachments.slots[slot];
    const accept = slotConfig.accept.length
      ? slotConfig.accept
      : this.config.attachments.allowed_mime;

    const downloaded = await downloadWhatsAppMedia(
      message.mediaId,
      this.config.whatsapp.access_token,
      message.mimeType,
      message.filename,
    );

    if (downloaded.bytes.length > this.config.attachments.max_bytes) {
      await this.reply(message.from, `File too large for ${slot}.`);
      return { action: "ignored", reason: "too_large" };
    }

    if (
      this.config.attachments.allowed_mime.length &&
      !this.config.attachments.allowed_mime.includes(downloaded.mimeType) &&
      !accept.includes(downloaded.mimeType)
    ) {
      await this.reply(
        message.from,
        formatReply(this.config.replies.unsupported_media, {
          slot,
          types: accept.join(", "),
        }),
      );
      return { action: "unsupported_media", slot, types: accept };
    }

    if (accept.length && !accept.includes(downloaded.mimeType)) {
      await this.reply(
        message.from,
        formatReply(this.config.replies.unsupported_media, {
          slot,
          types: accept.join(", "),
        }),
      );
      return { action: "unsupported_media", slot, types: accept };
    }

    // Attach to the worker profile for sender, or phone in caption if present
    let phone = message.from;
    if (message.caption) {
      const parsed = parseTemplateMessage(message.caption, this.config);
      const phoneField = this.config.identity.match_field.toLowerCase();
      if (parsed?.fields[phoneField]) phone = parsed.fields[phoneField];
    }

    const saved = await saveMediaLocal(this.config, {
      phone: normalizePhone(phone),
      slot,
      profileField: slotConfig.profile_field,
      mimeType: downloaded.mimeType,
      filename: downloaded.filename,
      bytes: downloaded.bytes,
      whatsappMediaId: message.mediaId,
    });

    const profile = await this.local.attachDocument(phone, saved);

    if (this.config.api.enabled) {
      try {
        let remote = await this.remote.findByPhone(phone);
        if (!remote) {
          remote = await this.remote.create(profile.fields, phone);
        }
        if (this.config.storage.driver === "http") {
          await this.remote.uploadDocument(String(remote.id), saved, downloaded.bytes);
        }
      } catch (err) {
        console.error("Remote document sync failed:", err);
      }
    }

    await this.reply(
      message.from,
      formatReply(this.config.replies.attachment_saved, {
        slot,
        phone: normalizePhone(phone),
        id: profile.id,
      }),
    );

    return { action: "attachment", profile, slot };
  }

  private async upsertProfile(
    phone: string,
    fields: Record<string, string>,
    messageId: string,
  ): Promise<{ action: "created" | "updated"; profile: import("./types.js").ProfileRecord }> {
    const local = await this.local.upsertFields({ phone, fields, messageId });

    if (this.config.api.enabled) {
      try {
        const existing = await this.remote.findByPhone(phone);
        if (existing) {
          const updated = await this.remote.update(String(existing.id), fields);
          return {
            action: "updated",
            profile: this.remote.toRecord(updated, phone, {
              ...local.profile.fields,
              ...fields,
            }),
          };
        }
        const created = await this.remote.create(fields, phone);
        return {
          action: "created",
          profile: this.remote.toRecord(created, phone, fields),
        };
      } catch (err) {
        console.error("Remote upsert failed, kept local store:", err);
      }
    }

    return local;
  }

  private async reply(to: string, body: string): Promise<void> {
    await sendWhatsAppText({
      phoneNumberId: this.config.whatsapp.phone_number_id,
      accessToken: this.config.whatsapp.access_token,
      to,
      body,
    });
  }
}
