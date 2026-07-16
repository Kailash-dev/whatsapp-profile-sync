# WhatsApp → Profile Sync Plugin

[![CI](https://github.com/Kailash-dev/whatsapp-profile-sync/actions/workflows/ci.yml/badge.svg)](https://github.com/Kailash-dev/whatsapp-profile-sync/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](./package.json)

Configurable webhook plugin that turns **structured WhatsApp messages** (plus photos / certificates / PDFs) into **create-or-update profile** calls.

Built for [SafeWork Global](https://safeworkglobal.com) worker onboarding, and reusable for any product via YAML config.

| | |
|---|---|
| **Entity (SafeWork)** | Workers only |
| **Ingress** | WhatsApp Cloud API webhooks |
| **Parsing** | Deterministic templates — no AI / OCR / RPA |
| **Media** | Photos + PDFs via caption slots |
| **Storage** | Local JSON + files, or remote profile API |

### Highlights

- Deterministic `key: value` templates
- Media slots via caption (`passport_photo`, `trade_certificate`, …)
- SafeWork Global ships with a **worker-only** preset
- Anyone else can copy `config/generic.example.yaml` and remap fields
- Allowlisted senders, HMAC signature verification, idempotent message handling

## How staff send data

**1. Create / update a worker**

```text
WORKER
name: Ramesh Kumar
phone: 9876543210
skill: Welding
experience_years: 5
city: Jaipur
preferred_country: UAE
```

**2. Attach media** (separate WhatsApp messages)

| Caption | Typical file |
|---------|----------------|
| `passport_photo` | JPEG / PNG |
| `trade_certificate` | PDF / image |
| `experience_certificate` | PDF / image |
| `resume` | PDF |
| `aadhaar` | PDF / image |

Caption can also be `document:trade_certificate`.

You can put the full `WORKER` template in an image/document caption to create the profile and attach in one shot.

## Quick start

```bash
npm install
cp .env.example .env
cp config/safework.example.yaml config/local.yaml
# edit config/local.yaml with WhatsApp secrets + allowlist

CONFIG_PATH=./config/local.yaml npm run dev
```

Health check: `GET http://localhost:8787/health`  
Webhook: `GET|POST http://localhost:8787/webhooks/whatsapp`

Offline parser / storage demo (no WhatsApp needed):

```bash
npm run parse:demo
```

## Meta WhatsApp setup

1. Create a Meta WhatsApp Cloud API app + business phone number.
2. Set callback URL to `https://<your-host>/webhooks/whatsapp`.
3. Use the same verify token as `whatsapp.verify_token`.
4. Put `app_secret`, `access_token`, and `phone_number_id` in config or env.
5. Add ops / eMitra numbers to `whatsapp.allowlist` (E.164).

Signature verification is enforced when `app_secret` is not a `change-me*` placeholder.

## Connect SafeWork API later

In config:

```yaml
api:
  enabled: true
  base_url: https://safeworkglobal.com/api
  token: <service-token>
  find_path: /workers?phone={phone}
  create_path: /workers
  update_path: /workers/{id}
  upload_path: /workers/{id}/documents

storage:
  driver: http   # optional: also multipart-upload files to upload_path
```

Until then, profiles land in `./data/store.json` and files in `./data/uploads/<phone>/`.

## Generic use (non-SafeWork)

1. Copy `config/generic.example.yaml`
2. Change `entity`, template name, field `map`, and attachment `slots`
3. Point `api.*` at your product

Library usage:

```ts
import { loadConfig, ProfileSyncService, startServer } from "@safework/whatsapp-profile-sync";

const config = loadConfig("./config/local.yaml");
startServer(config);
// or: const sync = new ProfileSyncService(config); await sync.handleMessage(msg);
```

## Security notes

- Keep allowlist tight in production
- Prefer env vars for secrets (`WHATSAPP_*`, `PROFILE_API_TOKEN`)
- Never commit `config/local.yaml` or real tokens
- Idempotent on WhatsApp `message.id` within a running process; local store also tracks `lastMessageId`

## Project layout

```text
config/                 # YAML presets
src/
  parser.ts             # template + caption parsing (no AI)
  sync.ts               # upsert + media orchestration
  profile-store.ts      # local JSON store
  profile-api.ts        # remote HTTP client
  storage.ts            # save photos/PDFs
  whatsapp/             # signature, media download, send, webhook parse
  server.ts             # HTTP webhook server
scripts/parse-demo.ts   # offline smoke test
```
