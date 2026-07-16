/**
 * Offline demo: parse a PROFILE message + attachment caption without WhatsApp.
 * Run: npm run parse:demo
 */
/// <reference types="node" />
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadConfig } from "../src/config.js";
import { parseAttachmentSlot, parseTemplateMessage } from "../src/parser.js";
import { normalizePhone } from "../src/phone.js";
import { LocalProfileStore } from "../src/profile-store.js";
import { saveMediaLocal } from "../src/storage.js";

const sampleText = `
PROFILE
name: Jane Doe
phone: 9876543210
email: jane@example.com
city: Mumbai
notes: Referred by partner
`.trim();

async function main() {
  const config = loadConfig("./config/default.example.yaml");
  const parsed = parseTemplateMessage(sampleText, config);
  if (!parsed || parsed.missingRequired.length) {
    console.error("Parse failed", parsed);
    process.exit(1);
  }

  const phone = normalizePhone(parsed.fields.phone);
  const store = new LocalProfileStore(config);
  const upsert = await store.upsertFields({
    phone,
    fields: parsed.mapped,
  });
  console.log("Profile:", upsert.action, upsert.profile.id, `(entity=${upsert.profile.entity})`);

  const slot = parseAttachmentSlot("certificate", Object.keys(config.attachments.slots));
  if (!slot) throw new Error("slot parse failed");

  const fakePdf = Buffer.from("%PDF-1.4 demo certificate\n%%EOF\n");
  const saved = await saveMediaLocal(config, {
    phone,
    slot,
    profileField: config.attachments.slots[slot].profile_field,
    mimeType: "application/pdf",
    filename: "certificate.pdf",
    bytes: fakePdf,
    whatsappMediaId: "demo-media-1",
  });

  const withDoc = await store.attachDocument(phone, saved);
  console.log("Attachment:", slot, "->", saved.pathOrUrl);
  console.log("Documents:", Object.keys(withDoc.documents));

  await mkdir("./data", { recursive: true });
  await writeFile(join("./data", "last-demo.json"), JSON.stringify(withDoc, null, 2));
  console.log("Wrote ./data/last-demo.json");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
