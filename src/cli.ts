#!/usr/bin/env node
import { loadConfig } from "./config.js";
import { startServer } from "./server.js";

try {
  const config = loadConfig();
  startServer(config);
} catch (err) {
  console.error("Failed to start whatsapp-profile-sync:", err);
  process.exit(1);
}
