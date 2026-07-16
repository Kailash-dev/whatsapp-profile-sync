import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { PluginConfig } from "./types.js";
import { ProfileSyncService } from "./sync.js";
import { extractIncomingMessages } from "./whatsapp/parse-webhook.js";
import { verifyWhatsAppSignature } from "./whatsapp/signature.js";

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

export function startServer(config: PluginConfig): void {
  const sync = new ProfileSyncService(config);
  const path = config.server.path;

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

      if (req.method === "GET" && url.pathname === "/health") {
        sendJson(res, 200, { ok: true, name: config.name, entity: config.entity });
        return;
      }

      if (url.pathname !== path) {
        sendJson(res, 404, { error: "not_found" });
        return;
      }

      if (req.method === "GET") {
        // Meta webhook verification
        const mode = url.searchParams.get("hub.mode");
        const token = url.searchParams.get("hub.verify_token");
        const challenge = url.searchParams.get("hub.challenge");
        if (mode === "subscribe" && token === config.whatsapp.verify_token && challenge) {
          res.writeHead(200, { "Content-Type": "text/plain" });
          res.end(challenge);
          return;
        }
        sendJson(res, 403, { error: "verification_failed" });
        return;
      }

      if (req.method !== "POST") {
        sendJson(res, 405, { error: "method_not_allowed" });
        return;
      }

      const raw = await readBody(req);
      const signature = req.headers["x-hub-signature-256"];
      const sig = Array.isArray(signature) ? signature[0] : signature;

      // Skip signature check only when app_secret is the placeholder (local demo)
      const skipSig = config.whatsapp.app_secret.startsWith("change-me");
      if (!skipSig && !verifyWhatsAppSignature(raw, sig, config.whatsapp.app_secret)) {
        sendJson(res, 401, { error: "invalid_signature" });
        return;
      }

      let payload: unknown;
      try {
        payload = JSON.parse(raw.toString("utf8"));
      } catch {
        sendJson(res, 400, { error: "invalid_json" });
        return;
      }

      // Acknowledge immediately; process next tick
      sendJson(res, 200, { ok: true });

      const messages = extractIncomingMessages(payload);
      for (const message of messages) {
        try {
          const result = await sync.handleMessage(message);
          console.log(`[sync] ${message.kind} from=${message.from} => ${result.action}`);
        } catch (err) {
          console.error(`[sync] failed for ${message.messageId}:`, err);
        }
      }
    } catch (err) {
      console.error("Request error:", err);
      if (!res.headersSent) sendJson(res, 500, { error: "internal_error" });
    }
  });

  server.listen(config.server.port, () => {
    console.log(
      `[${config.name}] listening on :${config.server.port}${path} (entity=${config.entity})`,
    );
  });
}
