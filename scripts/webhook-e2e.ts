/**
 * End-to-end webhook simulation (no real WhatsApp / Meta).
 * Run while server is up, or: tsx scripts/webhook-e2e.ts
 */
/// <reference types="node" />
import { mkdir, rm, writeFile } from "node:fs/promises";
import { loadConfig } from "../src/config.js";
import { ProfileSyncService } from "../src/sync.js";
import { extractIncomingMessages } from "../src/whatsapp/parse-webhook.js";
import { parseTemplateMessage, parseAttachmentSlot, detectHelp } from "../src/parser.js";
import { normalizePhone, isAllowlisted } from "../src/phone.js";

const PASS: string[] = [];
const FAIL: string[] = [];

function assert(name: string, cond: boolean, detail = ""): void {
  if (cond) PASS.push(name);
  else FAIL.push(detail ? `${name}: ${detail}` : name);
}

async function resetStore(path: string): Promise<void> {
  await mkdir("./data", { recursive: true });
  await writeFile(path, JSON.stringify({ profiles: [] }, null, 2));
}

async function main() {
  const config = loadConfig("./config/default.example.yaml");
  await resetStore(config.local_store.path);
  await rm("./data/uploads", { recursive: true, force: true });

  // --- Unit: parser ---
  const parsed = parseTemplateMessage(
    `PROFILE\nname: Alex Kumar\nphone: 9123456780\nemail: alex@test.com\ncity: Delhi`,
    config,
  );
  assert("parse template", !!parsed && parsed.missingRequired.length === 0);
  assert("map full_name", parsed?.mapped.full_name === "Alex Kumar");
  assert("detect help", detectHelp("help") === true);
  assert(
    "parse slot",
    parseAttachmentSlot("document:certificate", Object.keys(config.attachments.slots)) ===
      "certificate",
  );
  assert("normalize 10-digit phone", normalizePhone("9123456780") === "919123456780");
  assert("allowlist empty = allow all", isAllowlisted("919999999999", []) === true);

  // --- Unit: webhook extract ---
  const payload = {
    object: "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            value: {
              messages: [
                {
                  id: "wamid.test.create.1",
                  from: "919876543210",
                  timestamp: "1710000000",
                  type: "text",
                  text: {
                    body: "PROFILE\nname: Alex Kumar\nphone: 9123456780\nemail: alex@test.com\ncity: Delhi",
                  },
                },
              ],
            },
          },
        ],
      },
    ],
  };
  const messages = extractIncomingMessages(payload);
  assert("extract 1 message", messages.length === 1 && messages[0].kind === "text");

  // --- Integration: sync service (create) ---
  const sync = new ProfileSyncService(config);
  const created = await sync.handleMessage(messages[0]);
  assert("upsert action created", created.action === "created", JSON.stringify(created));
  if (created.action === "created") {
    assert("entity is profile", created.profile.entity === "profile");
    assert("phone normalized", created.profile.phone === "919123456780");
    assert("field mapped", created.profile.fields.full_name === "Alex Kumar");
  }

  // --- Integration: update ---
  const updatePayload = {
    object: "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            value: {
              messages: [
                {
                  id: "wamid.test.update.1",
                  from: "919876543210",
                  timestamp: "1710000001",
                  type: "text",
                  text: {
                    body: "PROFILE\nname: Alex K\nphone: 9123456780\ncity: Noida",
                  },
                },
              ],
            },
          },
        ],
      },
    ],
  };
  const updateMsg = extractIncomingMessages(updatePayload)[0];
  const updated = await sync.handleMessage(updateMsg);
  assert("upsert action updated", updated.action === "updated", JSON.stringify(updated));
  if (updated.action === "updated") {
    assert("name updated", updated.profile.fields.full_name === "Alex K");
    assert("city updated", updated.profile.fields.city === "Noida");
  }

  // --- Duplicate message idempotency ---
  const dup = await sync.handleMessage(updateMsg);
  assert("duplicate ignored", dup.action === "ignored" && (dup as { reason?: string }).reason === "duplicate_message");

  // --- Invalid template ---
  const bad = await sync.handleMessage({
    kind: "text",
    messageId: "wamid.bad.1",
    from: "919876543210",
    timestamp: "1",
    text: "PROFILE\nname: Only Name",
  });
  assert("invalid missing phone", bad.action === "invalid");

  // --- Help ---
  const help = await sync.handleMessage({
    kind: "text",
    messageId: "wamid.help.1",
    from: "919876543210",
    timestamp: "1",
    text: "help",
  });
  assert("help reply", help.action === "help");

  // --- Unauthorized allowlist ---
  const locked = loadConfig("./config/default.example.yaml");
  locked.whatsapp.allowlist = ["911111111111"];
  const lockedSync = new ProfileSyncService(locked);
  const denied = await lockedSync.handleMessage({
    kind: "text",
    messageId: "wamid.deny.1",
    from: "919876543210",
    timestamp: "1",
    text: "PROFILE\nname: X\nphone: 9000000000",
  });
  assert("allowlist blocks", denied.action === "unauthorized");

  console.log("\n=== RESULTS ===");
  console.log(`PASS: ${PASS.length}`);
  for (const p of PASS) console.log(`  ✓ ${p}`);
  if (FAIL.length) {
    console.log(`FAIL: ${FAIL.length}`);
    for (const f of FAIL) console.log(`  ✗ ${f}`);
    process.exit(1);
  }
  console.log("\nAll checks passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
