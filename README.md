# WhatsApp Profile Sync

[![CI](https://github.com/Kailash-dev/whatsapp-profile-sync/actions/workflows/ci.yml/badge.svg)](https://github.com/Kailash-dev/whatsapp-profile-sync/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](./package.json)

A **config-driven WhatsApp plugin** that creates or updates profiles on your server when someone sends details (and photos / PDFs) on WhatsApp.

Originally built for [SafeWork Global](https://safeworkglobal.com) worker onboarding — and designed so **any platform can use the same plugin** by changing YAML config only. No AI, OCR, or RPA.

**Contents:** [Why](#why-this-exists) · [Features](#what-you-get) · [Use on your platform](#how-to-use-it-on-your-platform) · [Commands](#development-commands) · [Meta setup](#connect-meta-whatsapp) · [API contract](#expected-api-contract-your-platform) · [Troubleshooting](#troubleshooting) · [SafeWork](#safework-global-original-use-case)

---

## Why this exists

On SafeWork Global, staff / centres share worker details on WhatsApp. This plugin turns those messages into worker profiles on the server (create if missing, update if the phone already exists), including certificates and photos.

The same flow works for **your** product: leads, customers, patients, students, freelancers — whatever you call a “profile”. You map WhatsApp fields → your API fields in config. You do not fork the core.

---

## What you get

| Capability | Detail |
|------------|--------|
| Inbound WhatsApp | Meta Cloud API webhook |
| Structured text | Deterministic `TEMPLATE` + `key: value` lines |
| Media | Images & PDFs via caption slots |
| Upsert | Find by phone → update, else create |
| Your backend | HTTP API hooks, or local JSON for testing |
| Product logic | Lives in YAML presets — not hardcoded |

---

## How to use it on your platform

Follow these steps whether you are SafeWork or another product.

### 1. Get the code

```bash
git clone https://github.com/Kailash-dev/whatsapp-profile-sync.git
cd whatsapp-profile-sync
npm install
```

Or install as a dependency later (see [Embed in your app](#embed-in-your-app)).

### 2. Copy a config for your product

```bash
cp config/default.example.yaml config/local.yaml
```

Pick a starting point:

| Start from | When |
|------------|------|
| `config/default.example.yaml` | Generic profiles (recommended for most platforms) |
| `config/presets/crm-lead.example.yaml` | CRM / sales lead intake |
| `config/presets/safework.example.yaml` | Worker profiles (SafeWork-style) |

`config/local.yaml` is gitignored — keep secrets there.

### 3. Customize the YAML for your domain

Open `config/local.yaml` and set at least:

**A. What you are syncing**

```yaml
name: my-company-whatsapp-sync
entity: customer          # your name for the record: lead, worker, patient, …
```

**B. The WhatsApp message template staff will send**

```yaml
templates:
  CUSTOMER:               # first line of the WhatsApp message must be CUSTOMER
    required: [name, phone]
    optional: [email, city]
    map:                  # WhatsApp key → your API / DB field
      name: full_name
      phone: mobile
      email: email
      city: city
```

Staff will then send:

```text
CUSTOMER
name: Priya Sharma
phone: 9876543210
email: priya@example.com
city: Pune
```

**C. Document / photo slots (optional)**

```yaml
attachments:
  slots:
    photo:
      profile_field: documents.photo
      accept: [image/jpeg, image/png]
    id_proof:
      profile_field: documents.id_proof
      accept: [image/jpeg, image/png, application/pdf]
```

Staff send a file with caption `photo` or `id_proof` (or `document:id_proof`).

**D. Point at your API**

Your backend should support find / create / update by phone (paths are configurable):

```yaml
api:
  enabled: true
  base_url: https://api.yourplatform.com
  token: YOUR_SERVICE_TOKEN
  find_path: /customers?phone={phone}
  create_path: /customers
  update_path: /customers/{id}
  upload_path: /customers/{id}/documents
```

Leave `api.enabled: false` to test with the built-in local store (`./data/store.json`).

**E. WhatsApp credentials + who may write**

```yaml
whatsapp:
  verify_token: your-verify-token   # you invent this; same value in Meta webhook
  app_secret: your-app-secret       # App settings → Basic
  access_token: your-access-token   # WhatsApp → API setup
  phone_number_id: "1234567890"
  allowlist:
    - "9198XXXXXXXX"                # only these numbers may create/update
```

You can also set secrets via env (see `.env.example`). Env vars override YAML.

### 4. Run the plugin

```bash
CONFIG_PATH=./config/local.yaml npm run dev
```

Check:

```bash
curl http://localhost:8787/health
```

Webhook path (default): `http://localhost:8787/webhooks/whatsapp`

### 5. Connect Meta WhatsApp

1. In [Meta for Developers](https://developers.facebook.com/), create a WhatsApp Cloud API app (**Integrate with API**).
2. Complete **Step 1. Try it out** — copy temporary access token + phone number ID; add your personal number as a recipient.
3. Expose local port `8787` with a tunnel, e.g.:

   ```bash
   cloudflared tunnel --url http://localhost:8787
   # or: ngrok http 8787
   ```

4. In Meta → WhatsApp → **Configuration** → **Webhook**:
   - Callback URL: `https://<tunnel-host>/webhooks/whatsapp`
   - Verify token: same as `whatsapp.verify_token`
   - Click **Verify and save**
5. In **Webhook fields**, subscribe **`messages`**.
6. Subscribe your app to the WhatsApp Business Account (required or inbound events may never arrive):

   ```bash
   curl -X POST "https://graph.facebook.com/v21.0/<WABA_ID>/subscribed_apps" \
     -H "Authorization: Bearer <ACCESS_TOKEN>"
   ```

### 6. Test the full loop

1. From an allowlisted number, **in the WhatsApp app**, message the Meta test / business number:

   ```text
   CUSTOMER
   name: Test User
   phone: 9000000001
   ```

   (Meta’s dashboard **Send message** button only sends *to* you — it does not run this plugin.)

2. You should get a WhatsApp reply that the profile was created.
3. Send a photo with caption `photo` — it attaches to that profile.
4. Send the same template again with a change → profile updates (matched by phone).

Offline checks (no WhatsApp needed):

```bash
npm run parse:demo   # parse + local store demo
npm run test:e2e     # create / update / help / allowlist suite
```

---

## Development commands

| Command | Purpose |
|---------|---------|
| `npm run dev` | Run webhook server with reload (`tsx watch`) |
| `npm start` | Run compiled `dist/cli.js` |
| `npm run build` | Compile `src/` → `dist/` (`tsconfig.build.json`) |
| `npm run typecheck` | Typecheck `src/` + `scripts/` (`tsconfig.json`) |
| `npm run parse:demo` | Offline PROFILE parse + attachment demo |
| `npm run test:e2e` | Offline webhook / upsert e2e suite |

Node **20+** required. `@types/node` is a devDependency; root + `scripts/tsconfig.json` load Node types for the IDE.

---

## Expected API contract (your platform)

When `api.enabled: true`, the plugin calls your HTTP API like this:

| Action | Method | Path template | Notes |
|--------|--------|---------------|--------|
| Find | `GET` | `find_path` with `{phone}` | Return one object with `id`, or `404` / empty |
| Create | `POST` | `create_path` | JSON body includes mapped fields + `phone` + `source: "whatsapp"` |
| Update | `PATCH` | `update_path` with `{id}` | JSON body = mapped fields |
| Upload (optional) | `POST` multipart | `upload_path` with `{id}` | Fields: `slot`, `field`, `file` |

Auth header defaults to `Authorization: Bearer <token>` (configurable).

You only need to expose these endpoints on **your** stack (Node, Laravel, Django, etc.). The plugin does not care about your framework.

---

## Embed in your app

Run standalone (above), or import as a library:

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

// A) Built-in webhook server
startServer(config);

// B) Wire into your own HTTP framework
const sync = new ProfileSyncService(config);
await sync.handleMessage(parsedWhatsAppMessage);
```

---

## SafeWork Global (original use case)

If you are running this for SafeWork workers:

```bash
cp config/presets/safework.example.yaml config/local.yaml
# set WhatsApp secrets + allowlist + API when ready
CONFIG_PATH=./config/local.yaml npm run dev
```

That preset uses:

- `entity: worker`
- Template `WORKER` (name, phone, skill, …)
- Slots like `passport_photo`, `trade_certificate`, `resume`

Same plugin code — only the preset differs.

---

## Message & media cheat sheet

**Text**

```text
<TEMPLATE_NAME>
field: value
field: value
```

**Media caption** (must match a configured slot)

```text
photo
```

or

```text
document:certificate
```

You can put the full template in a media caption to create the profile and attach the file in one message.

---

## Troubleshooting

| Symptom | What to check |
|---------|----------------|
| Webhook verify fails in Meta | Tunnel URL must end with `/webhooks/whatsapp`; verify token must match config exactly |
| Phone message never hits the plugin | Subscribe webhook field **`messages`**; run `POST /{WABA_ID}/subscribed_apps`; keep tunnel + `npm run dev` running |
| `(#131030) Recipient not in allowed list` | Add the recipient under Meta → Try it out; put that number in `whatsapp.allowlist` |
| Unsigned / `invalid_signature` locally | Real `app_secret` enables HMAC checks — Meta signs production traffic; local curl must send `X-Hub-Signature-256` |
| Temporary token expired | Copy a fresh token from API setup (or create a long-lived System User token) |
| IDE: `Cannot find name 'process'` | Run `npm install`; ensure `@types/node` is present; restart the TypeScript server |

---

## Security checklist

- [ ] Restrict `whatsapp.allowlist` in production  
- [ ] Put secrets in env (`WHATSAPP_*`, `PROFILE_API_TOKEN`), not git  
- [ ] Use HTTPS for the webhook URL  
- [ ] Do not commit `config/local.yaml`  
- [ ] Confirm signature verification (enabled when `app_secret` is not `change-me*`)

---

## Project layout

```text
config/
  default.example.yaml           # start here for any platform
  presets/
    crm-lead.example.yaml        # CRM example
    safework.example.yaml        # SafeWork workers example
src/                             # plugin core (product-agnostic)
scripts/
  parse-demo.ts                  # offline parse demo
  webhook-e2e.ts                 # offline e2e suite
  tsconfig.json                  # Node types for scripts (IDE)
tsconfig.json                    # typecheck src + scripts
tsconfig.build.json              # emit dist/ from src only
```

---

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md). New product examples belong under `config/presets/` — keep `src/` generic.

## License

MIT — see [LICENSE](./LICENSE).
