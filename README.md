# WhatsApp Profile Sync

[![CI](https://github.com/Kailash-dev/whatsapp-profile-sync/actions/workflows/ci.yml/badge.svg)](https://github.com/Kailash-dev/whatsapp-profile-sync/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](./package.json)

**Generic plugin** that turns structured WhatsApp messages (plus photos / PDFs) into create-or-update profile calls on *your* server.

Configure once via YAML — use it for workers, leads, customers, patients, students, or any entity. No AI, OCR, or RPA.

| | |
|---|---|
| **Ingress** | WhatsApp Cloud API webhooks |
| **Parsing** | Deterministic `key: value` templates |
| **Media** | Caption-based slots (photo, certificate, PDF, …) |
| **Identity** | Match by phone (configurable) |
| **Backend** | Local JSON store *or* your HTTP API |

## Who is this for?

Anyone who wants WhatsApp → CRM / HR / marketplace profiles without writing a custom webhook each time:

- Recruitment / workforce platforms
- CRM lead capture from field teams
- Clinic / school / membership intake
- Any product with a “upsert profile by phone” API

## How it works

1. Someone sends a templated WhatsApp message (and optional media).
2. This plugin verifies the webhook, parses fields from config, downloads media.
3. It finds the profile by phone → **updates**, or **creates** if missing.
4. Files are stored locally or uploaded to your API.

Everything product-specific lives in **config**, not in code.

## Quick start

```bash
npm install
cp .env.example .env
cp config/default.example.yaml config/local.yaml
# edit config/local.yaml: WhatsApp secrets, allowlist, templates, API

CONFIG_PATH=./config/local.yaml npm run dev
```

- Health: `GET http://localhost:8787/health`
- Webhook: `GET|POST http://localhost:8787/webhooks/whatsapp`

Offline demo (no WhatsApp):

```bash
npm run parse:demo
```

## Message format

```text
PROFILE
name: Jane Doe
phone: 9876543210
email: jane@example.com
city: Mumbai
```

Then send media with a caption that matches a slot:

| Caption | Typical file |
|---------|----------------|
| `photo` | JPEG / PNG |
| `id_document` | PDF / image |
| `certificate` | PDF / image |
| `resume` | PDF |

Caption can also be `document:certificate`. You can put the full template in a media caption to create + attach in one shot.

Change the template name (`PROFILE`, `WORKER`, `LEAD`, …) in YAML — the first line of the message must match.

## Configure for your product

Edit YAML (or start from a preset):

| File | Use |
|------|-----|
| `config/default.example.yaml` | Generic profiles |
| `config/presets/crm-lead.example.yaml` | CRM leads |
| `config/presets/safework.example.yaml` | SafeWork Global workers |

What you customize:

```yaml
entity: lead                    # worker | lead | customer | anything
templates:
  LEAD:
    required: [name, phone]
    optional: [company, email]
    map:
      name: full_name
      phone: mobile
attachments:
  slots:
    business_card:
      profile_field: documents.business_card
      accept: [image/jpeg, image/png]
api:
  enabled: true
  base_url: https://your-api.example.com
  find_path: /leads?phone={phone}
  create_path: /leads
  update_path: /leads/{id}
  upload_path: /leads/{id}/documents
```

## Use as a library / plugin

```bash
npm install whatsapp-profile-sync
```

```ts
import {
  loadConfig,
  ProfileSyncService,
  startServer,
} from "whatsapp-profile-sync";

const config = loadConfig("./config/local.yaml");

// Option A — run the built-in webhook server
startServer(config);

// Option B — embed in your app
const sync = new ProfileSyncService(config);
await sync.handleMessage(incomingWhatsAppMessage);
```

Exports: `loadConfig`, `ProfileSyncService`, `startServer`, parsers, and types.

## Meta WhatsApp setup

1. Create a Meta WhatsApp Cloud API app + business number.
2. Callback URL: `https://<your-host>/webhooks/whatsapp`
3. Match `whatsapp.verify_token` with Meta’s verify token.
4. Set `app_secret`, `access_token`, `phone_number_id` (config or env).
5. Restrict `whatsapp.allowlist` to trusted staff numbers in production.

Signature checks run when `app_secret` is not a `change-me*` placeholder.

## Connect your API

```yaml
api:
  enabled: true
  base_url: https://api.example.com
  token: <service-token>
  find_path: /profiles?phone={phone}
  create_path: /profiles
  update_path: /profiles/{id}
  upload_path: /profiles/{id}/documents

storage:
  driver: http   # also multipart-upload files to upload_path
```

Until then, data is stored in `./data/store.json` and `./data/uploads/<phone>/`.

## Security

- Keep the allowlist tight in production
- Prefer env for secrets (`WHATSAPP_*`, `PROFILE_API_TOKEN`)
- Never commit `config/local.yaml` or real tokens
- Message idempotency uses WhatsApp `message.id`

## Project layout

```text
config/
  default.example.yaml     # generic default
  presets/                 # product examples (CRM, SafeWork, …)
src/
  parser.ts                # template + caption parsing
  sync.ts                  # upsert + media orchestration
  profile-store.ts         # local JSON store
  profile-api.ts           # remote HTTP client
  storage.ts               # save photos/PDFs
  whatsapp/                # signature, media, send, webhook parse
  server.ts                # HTTP webhook server
```

## License

MIT — see [LICENSE](./LICENSE).
