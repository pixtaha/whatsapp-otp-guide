# WhatsApp OTP with the Cloud API

Send login and verification codes on **WhatsApp** instead of SMS, with Meta's **Authentication template** and a **Copy code** button.

Use it **inside Supabase Auth** (`signInWithOtp` just works), or with **no Supabase at all** (a small Node server with no packages), or from **any backend / n8n / AI site builder**.

```
your app ──► WhatsApp Cloud API ──► user's WhatsApp
                                     ┌─────────────────────────────────────┐
                                     │ 482913 is your verification code.   │
                                     │ For your security, do not share it. │
                                     │ This code expires in 10 minutes.    │
                                     │            [ Copy code ]            │
                                     └─────────────────────────────────────┘
```

Meta writes the message text itself, in the template's language (Arabic, English, French…). You only send the code.

🍎 **Mac** → open **Terminal**
🪟 **Windows** → open **CMD** (not PowerShell)

Every command is **one line**. Paste it, press Enter once.

---

## What you need

- A WhatsApp Business number on the **Cloud API** (`"platform_type":"CLOUD_API"`).
  New to this? Do steps 1–6 of **[whatsapp-n8n-guide](https://github.com/pixtaha/whatsapp-n8n-guide)** first.
- An access token with `whatsapp_business_management` + `whatsapp_business_messaging`.
- Number connected through a **Tech Provider / BSP**? You only need the **token**, **WABA ID** and **Phone Number ID**. No App ID, no App Secret.

---

## 1. Variables

**🍎 Mac**
```bash
export TOKEN="PASTE_TOKEN"
export WABA_ID="PASTE_WABA_ID"
export PHONE_NUMBER_ID="PASTE_PHONE_NUMBER_ID"
export TEMPLATE_NAME="app_otp"
export TEMPLATE_LANG="ar"
export TO="201001234567"
```

**🪟 CMD** (no spaces around `=`, no quotes)
```cmd
set TOKEN=PASTE_TOKEN
set WABA_ID=PASTE_WABA_ID
set PHONE_NUMBER_ID=PASTE_PHONE_NUMBER_ID
set TEMPLATE_NAME=app_otp
set TEMPLATE_LANG=ar
set TO=201001234567
```

- `TEMPLATE_NAME`: lowercase letters, digits and `_` only. One template per WABA, so give each brand its own name (`brand_otp`).
- `TEMPLATE_LANG`: `ar`, `en_US`, `fr`, `es`… The message shows in this language.
- `TO`: **your** number for the test, international format, digits only, no `+`.

**🍎 Keep the token out of your history** (optional, recommended):
```bash
security add-generic-password -a "$USER" -s whatsapp-otp-token -w
```
It asks for the token (hidden). Then, in every new Terminal window:
```bash
export TOKEN="$(security find-generic-password -s whatsapp-otp-token -w)"
```

⚠️ Never screenshot or paste `TOKEN` anywhere: chat, code, AI prompts, git. Leaked → generate a new one.

---

## 2. Create the Authentication template

🍎
```bash
curl -X POST "https://graph.facebook.com/v26.0/$WABA_ID/message_templates" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d "{\"name\":\"$TEMPLATE_NAME\",\"language\":\"$TEMPLATE_LANG\",\"category\":\"AUTHENTICATION\",\"message_send_ttl_seconds\":600,\"components\":[{\"type\":\"BODY\",\"add_security_recommendation\":true},{\"type\":\"FOOTER\",\"code_expiration_minutes\":10},{\"type\":\"BUTTONS\",\"buttons\":[{\"type\":\"OTP\",\"otp_type\":\"COPY_CODE\"}]}]}"
```
🪟
```cmd
curl -X POST "https://graph.facebook.com/v26.0/%WABA_ID%/message_templates" -H "Authorization: Bearer %TOKEN%" -H "Content-Type: application/json" -d "{\"name\":\"%TEMPLATE_NAME%\",\"language\":\"%TEMPLATE_LANG%\",\"category\":\"AUTHENTICATION\",\"message_send_ttl_seconds\":600,\"components\":[{\"type\":\"BODY\",\"add_security_recommendation\":true},{\"type\":\"FOOTER\",\"code_expiration_minutes\":10},{\"type\":\"BUTTONS\",\"buttons\":[{\"type\":\"OTP\",\"otp_type\":\"COPY_CODE\"}]}]}"
```

✅ `{"id":"1234567890","status":"PENDING","category":"AUTHENTICATION"}` → save the `id`:

🍎 `export TEMPLATE_ID="PASTE_ID"`  🪟 `set TEMPLATE_ID=PASTE_ID`

What each setting does:

| Setting | Meaning |
| --- | --- |
| `add_security_recommendation` | adds "For your security, do not share this code." |
| `code_expiration_minutes: 10` | footer "This code expires in 10 minutes." Your code must really expire after 10 minutes. |
| `message_send_ttl_seconds: 600` | if WhatsApp can't deliver within 10 minutes, Meta drops it, so an old code never arrives late |
| `COPY_CODE` | the **Copy code** button |

❌ `already exists` → this name + language is taken on this WABA: pick another name
❌ `Invalid parameter` → a `\"` got lost while copying: copy the command again
❌ `Object with ID ... does not exist` → wrong `WABA_ID`, or Mac syntax in CMD

---

## 3. Wait for approval

🍎
```bash
curl "https://graph.facebook.com/v26.0/$TEMPLATE_ID?fields=name,status,rejected_reason" -H "Authorization: Bearer $TOKEN"
```
🪟
```cmd
curl "https://graph.facebook.com/v26.0/%TEMPLATE_ID%?fields=name,status,rejected_reason" -H "Authorization: Bearer %TOKEN%"
```

✅ `"status":"APPROVED"` → go to step 4
⏳ `"status":"PENDING"`, `"rejected_reason":"NONE"` → still in review. Usually minutes, can take up to 24 hours. Check again later.
❌ `"status":"REJECTED"` → read `rejected_reason`, fix, create it again with a new name

---

## 4. Send yourself a test code

🍎
```bash
curl -X POST "https://graph.facebook.com/v26.0/$PHONE_NUMBER_ID/messages" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d "{\"messaging_product\":\"whatsapp\",\"to\":\"$TO\",\"type\":\"template\",\"template\":{\"name\":\"$TEMPLATE_NAME\",\"language\":{\"code\":\"$TEMPLATE_LANG\"},\"components\":[{\"type\":\"body\",\"parameters\":[{\"type\":\"text\",\"text\":\"482913\"}]},{\"type\":\"button\",\"sub_type\":\"url\",\"index\":\"0\",\"parameters\":[{\"type\":\"text\",\"text\":\"482913\"}]}]}}"
```
🪟
```cmd
curl -X POST "https://graph.facebook.com/v26.0/%PHONE_NUMBER_ID%/messages" -H "Authorization: Bearer %TOKEN%" -H "Content-Type: application/json" -d "{\"messaging_product\":\"whatsapp\",\"to\":\"%TO%\",\"type\":\"template\",\"template\":{\"name\":\"%TEMPLATE_NAME%\",\"language\":{\"code\":\"%TEMPLATE_LANG%\"},\"components\":[{\"type\":\"body\",\"parameters\":[{\"type\":\"text\",\"text\":\"482913\"}]},{\"type\":\"button\",\"sub_type\":\"url\",\"index\":\"0\",\"parameters\":[{\"type\":\"text\",\"text\":\"482913\"}]}]}}"
```

✅ `"message_status":"accepted"` + `"id":"wamid..."` → open WhatsApp: the message is there, **Copy code** copies `482913`.

Two rules for every send:
- The code goes in **two places**: the body **and** the button (`sub_type: "url"`, `index: "0"`). Same value in both.
- `language.code` must match the template's language exactly.

⚠️ `accepted` means Meta took it, not that it was delivered. Delivery status (`delivered`, `read`, `failed`) only arrives on your webhook. Your app can't see it from this call, so always show a **Resend** button after 60 seconds.

---

## 5. Pick your path

| Path | Use it when | Where |
| --- | --- | --- |
| **A. Supabase Auth** | your app signs users in with `supabase.auth` | [`supabase/`](supabase) |
| **B. No Supabase** | any Node backend, any database, or a quick demo | [`standalone/`](standalone) |
| **C. Anything else** | PHP, Python, Laravel, n8n, Lovable, Bolt, Cursor… | [`ai-prompt.md`](ai-prompt.md) + section C below |

---

## A. Supabase Auth (Send SMS hook)

Supabase still makes and checks the code. A small Edge Function delivers it on WhatsApp instead of SMS. No Twilio, no SMS provider.

**1. Add the function to your project**

Copy `supabase/functions/send-whatsapp-otp/` into your project's `supabase/functions/`.

**2. Deploy it**
```bash
supabase functions deploy send-whatsapp-otp --no-verify-jwt
```
`--no-verify-jwt` is required: Auth calls the hook before the user has a JWT. The function checks the hook signature instead.

**3. Create the hook**

Dashboard → **Authentication** → **Hooks** → **Add hook** → **Send SMS hook**
- Hook type: **HTTPS**
- URL: `https://<project-ref>.supabase.co/functions/v1/send-whatsapp-otp`
- **Generate secret** → copy it (`v1,whsec_...`)
- **Create**

**4. Add the secrets**
```bash
cp supabase/functions/.env.example supabase/functions/.env
```
Fill `supabase/functions/.env` (token, Phone Number ID, template name + language, the hook secret), then:
```bash
supabase secrets set --env-file supabase/functions/.env
```

**5. Turn on phone sign-in**

Dashboard → **Authentication** → **Sign In / Providers** → **Phone** → **Enable**
- **SMS OTP Expiry**: `600` (matches "expires in 10 minutes")
- **SMS OTP Length**: `6`
- With the hook on, the SMS provider fields are not needed.

**6. Use it in your app**
```js
await supabase.auth.signInWithOtp({ phone: '+201001234567' })

const { data, error } = await supabase.auth.verifyOtp({
  phone: '+201001234567',
  token: '482913',
  type: 'sms',
})
// data.session → the user is signed in
```

The same hook also sends the code for phone change (`updateUser({ phone })`) and reauthentication.

| Result | Fix |
| --- | --- |
| Error `401` / hook "unauthorized" | deployed without `--no-verify-jwt` → deploy again with it |
| Function log `Invalid hook signature` | `SEND_SMS_HOOK_SECRET` ≠ the secret in Hooks. Paste the whole `v1,whsec_...` |
| Function log `missing_secrets` | step 4 not done, or a name is misspelled |
| Function log `whatsapp_send_failed 400 132001` | template name/language wrong or not approved yet (step 3) |
| `For security purposes, you can only request this after 60 seconds` | Supabase's resend limit. Normal. |
| Hook timeout | hooks must answer within 5 seconds. Check Meta's status and your token. |

Logs: Dashboard → **Edge Functions** → `send-whatsapp-otp` → **Logs**.
Local development (`supabase start`): see [`supabase/config.example.toml`](supabase/config.example.toml).

---

## B. No Supabase (standalone server)

One file, **no packages**, Node **20.6+**. It makes the code, sends it, stores only a hash, and checks it.

```bash
cd standalone
cp .env.example .env
```

Fill `.env`. Make the hashing key with:
```bash
openssl rand -hex 32
```
Then:
```bash
npm start
```
Open **http://localhost:3000** → a ready Arabic test page (phone → code → ✓).

**API**

| Endpoint | Body | Success |
| --- | --- | --- |
| `POST /otp/send` | `{"phone":"201001234567"}` | `{"ok":true,"resend_after":60}` |
| `POST /otp/verify` | `{"phone":"201001234567","code":"482913"}` | `{"ok":true,"verified":true}` |

Errors (`"ok":false`): `invalid_phone` · `wait` (+ `retry_after`) · `too_many_requests` · `send_failed` · `invalid_input` · `expired` · `wrong_code` (+ `attempts_left`) · `too_many_attempts`

**Test from the terminal** (server running):

🍎
```bash
curl -X POST localhost:3000/otp/send -H "Content-Type: application/json" -d "{\"phone\":\"$TO\"}"
```
🪟
```cmd
curl -X POST localhost:3000/otp/send -H "Content-Type: application/json" -d "{\"phone\":\"%TO%\"}"
```
Then with the code you got (replace `482913`):

🍎
```bash
curl -X POST localhost:3000/otp/verify -H "Content-Type: application/json" -d "{\"phone\":\"$TO\",\"code\":\"482913\"}"
```
🪟
```cmd
curl -X POST localhost:3000/otp/verify -H "Content-Type: application/json" -d "{\"phone\":\"%TO%\",\"code\":\"482913\"}"
```

✅ `{"ok":true,"verified":true,"phone":"..."}`

**Make it yours**
- Sign the user in: in `server.js`, find `✅ Verified` in `handleVerify` and create your session there.
- Limits (10 min, 60 s resend, 5 tries, 5 sends/day per phone, 20/hour per IP) are at the top of `server.js`.
- Codes live in memory: one process only, and a restart clears pending codes. Running more than one instance? Move the two maps to Redis or Postgres ([`schema.sql`](standalone/schema.sql)).
- Behind nginx or a load balancer: set `TRUST_PROXY=1` so rate limits use the real client IP.
- Users type local numbers (`010…`)? Set `DEFAULT_COUNTRY_CODE` (e.g. `20`).

---

## C. Any other backend, n8n, or an AI site builder

**AI site builder** (Lovable, Bolt, Cursor, Claude…): copy [`ai-prompt.md`](ai-prompt.md), fill the Phone Number ID and template name, paste it. Add the token yourself on the server.

**Raw request** (any language):
```
POST https://graph.facebook.com/v26.0/<PHONE_NUMBER_ID>/messages
Authorization: Bearer <TOKEN>
Content-Type: application/json

{
  "messaging_product": "whatsapp",
  "to": "<PHONE>",
  "type": "template",
  "template": {
    "name": "<TEMPLATE_NAME>",
    "language": { "code": "<TEMPLATE_LANG>" },
    "components": [
      { "type": "body", "parameters": [ { "type": "text", "text": "<CODE>" } ] },
      { "type": "button", "sub_type": "url", "index": "0", "parameters": [ { "type": "text", "text": "<CODE>" } ] }
    ]
  }
}
```

**n8n**
- **Code node**: make the code with `crypto.randomInt(0, 1000000)` padded to 6 digits (self-hosted needs `NODE_FUNCTION_ALLOW_BUILTIN=crypto`). Never `Math.random()`.
- **Crypto node** (Hmac, SHA256, your secret key): hash `phone:code`.
- **Postgres node**: save phone + hash + expiry + attempts (table in [`standalone/schema.sql`](standalone/schema.sql)).
- **HTTP Request node**: Method `POST`, URL above, Authentication → Generic Credential Type → **Header Auth** (Name `Authorization`, Value `Bearer <TOKEN>`), Body → JSON above with `{{ $json.code }}` in both places.
- **Respond to Webhook node**: return only `{"ok":true}`. Never the code.

---

## Security rules (every path)

- 6 digits from a **secure** random generator. Store only a **hash** (HMAC), never the code.
- Expires in **10 minutes** (same as the template footer). **Single use.** A new code cancels the old one.
- Max **5 wrong tries** per code.
- **Resend after 60 s.** Cap sends per phone per day **and** per IP per hour: each code costs money.
- Same answer whether or not the phone has an account.
- The token lives **only on the server**. Never in frontend code, git, logs or AI chats.
- Never log the code.

---

## Costs and limits

- Meta charges each **delivered** authentication message, priced by the **recipient's country**. Some countries have a higher *authentication-international* rate when your business is registered in another country. → [WhatsApp pricing](https://developers.facebook.com/docs/whatsapp/pricing)
- A business that isn't verified can message **250 unique people per 24 hours** per number. Business verification raises the limit.
- Many codes to one number in a short time → error `131056`. The resend limit prevents it.

---

## Meta errors

| Code | Meaning | Fix |
| --- | --- | --- |
| `190` | token expired or wrong | new token, check `Bearer <TOKEN>` |
| `132001` | template doesn't exist in this language | check `TEMPLATE_NAME` + `TEMPLATE_LANG`, status `APPROVED` |
| `132000` / `131008` | wrong number of parameters | code in body **and** button |
| `131009` | a parameter value isn't valid | code is digits only, `index` is `"0"` |
| `132015` / `132016` | template paused / disabled | check it in WhatsApp Manager |
| `131030` | recipient not in the allowed list | app in test mode: add the number, or go live |
| `131026` | message can't be delivered | number has no WhatsApp, or an old app version |
| `131056` | too many messages to the same number | wait, keep the resend limit |
| `130429` | throughput limit | slow down, retry later |
| `133010` | sender number not registered | register the number (whatsapp-n8n-guide step 5) |

---

## Files

```
whatsapp-otp-guide/
├── README.md
├── ai-prompt.md                         paste into any AI site builder
├── supabase/
│   ├── config.example.toml              local dev (supabase start)
│   └── functions/
│       ├── .env.example
│       └── send-whatsapp-otp/index.ts   Send SMS hook → WhatsApp
└── standalone/
    ├── .env.example
    ├── package.json                     no dependencies
    ├── server.js                        /otp/send + /otp/verify
    ├── schema.sql                       optional Postgres store
    └── public/index.html                Arabic RTL test page
```

---

MIT · by [Pixtaha](https://pixtaha.com)
