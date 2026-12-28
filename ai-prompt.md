# Prompt for an AI site builder

Copy the box below into Lovable, Bolt, Cursor, Claude, or any AI that builds your site.

Before you paste it:
1. Put your **Phone Number ID** and **template name** in the `ENV` part.
2. Leave `WA_ACCESS_TOKEN` empty. Add the token yourself on the server or in the platform's secrets. **Never paste the token into an AI chat.**
3. Your template must be **APPROVED** first (README steps 2–3).

```
Add WhatsApp OTP (phone verification) to this site.
If the site already has a login or OTP flow (e.g. email), reuse its logic, add WhatsApp as a channel, and keep the existing methods working.

ENV (server only; never in frontend code, logs or git)
WA_GRAPH_URL=https://graph.facebook.com/v26.0
WA_PHONE_NUMBER_ID=<PHONE_NUMBER_ID>
WA_TEMPLATE_NAME=<TEMPLATE_NAME>
WA_TEMPLATE_LANG=ar
WA_ACCESS_TOKEN=
Leave the token empty. The owner will add it.

SEND (backend only)
POST {WA_GRAPH_URL}/{WA_PHONE_NUMBER_ID}/messages
Authorization: Bearer {WA_ACCESS_TOKEN}
Content-Type: application/json

{
  "messaging_product": "whatsapp",
  "to": "<PHONE>",
  "type": "template",
  "template": {
    "name": "{WA_TEMPLATE_NAME}",
    "language": { "code": "{WA_TEMPLATE_LANG}" },
    "components": [
      { "type": "body", "parameters": [{ "type": "text", "text": "<CODE>" }] },
      { "type": "button", "sub_type": "url", "index": "0",
        "parameters": [{ "type": "text", "text": "<CODE>" }] }
    ]
  }
}

- PHONE: international format, digits only, no "+" (e.g. 201001234567).
- CODE must be identical in body and button.
- Success = messages[0].id in the response. It means accepted, not delivered.

RULES
- 6 digits from a secure random generator. Store only a keyed hash (HMAC).
- Expires in 10 minutes, single use. A new code cancels the old one.
- Max 5 wrong attempts per code.
- Resend after 60 seconds. Max 5 sends per phone per day, plus a per-IP limit.
- Same response whether or not the phone is registered.
- Never log the code or the token.
- The site cannot see delivery status, so after 60 seconds show "Resend" (and another sign-in method if the site has one). If sending fails, say so clearly.

UI
- Arabic RTL page; the code field is LTR, numeric, autocomplete="one-time-code".
- Accept Arabic digits (٠-٩) and convert them to 0-9.

When done, list the files you changed and how to test it.
```

Using **Supabase Auth**? Skip this prompt and follow README path **A**: Supabase handles the code, you only deploy one Edge Function.
