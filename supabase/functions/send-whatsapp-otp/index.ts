// Supabase Auth "Send SMS" hook → WhatsApp Cloud API (Authentication template).
// Supabase makes and checks the code. This function only delivers it on WhatsApp.
// Deploy: supabase functions deploy send-whatsapp-otp --no-verify-jwt
import { Webhook } from "https://esm.sh/standardwebhooks@1.0.0";

const GRAPH = Deno.env.get("WA_GRAPH_URL") ?? "https://graph.facebook.com/v26.0";
const TOKEN = Deno.env.get("WA_ACCESS_TOKEN") ?? "";
const PHONE_NUMBER_ID = Deno.env.get("WA_PHONE_NUMBER_ID") ?? "";
const TEMPLATE = Deno.env.get("WA_TEMPLATE_NAME") ?? "app_otp";
const LANG = Deno.env.get("WA_TEMPLATE_LANG") ?? "ar";
const HOOK_SECRET = (Deno.env.get("SEND_SMS_HOOK_SECRET") ?? "").replace("v1,whsec_", "");

type SendSmsEvent = { user: { phone?: string }; sms: { otp: string } };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// Supabase Auth shows this message to the app, so keep it generic.
const fail = (status: number, message: string) => json(status, { error: { http_code: status, message } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return fail(405, "Method not allowed");
  if (!TOKEN || !PHONE_NUMBER_ID || !HOOK_SECRET) {
    console.error("missing_secrets: set WA_ACCESS_TOKEN, WA_PHONE_NUMBER_ID, SEND_SMS_HOOK_SECRET");
    return fail(500, "WhatsApp sender is not configured");
  }

  // 1) Only Supabase Auth can call this: check the hook signature on the raw body.
  const payload = await req.text();
  let event: SendSmsEvent;
  try {
    event = new Webhook(HOOK_SECRET).verify(payload, Object.fromEntries(req.headers)) as SendSmsEvent;
  } catch {
    return fail(401, "Invalid hook signature");
  }

  // 2) Supabase sends "+201001234567". WhatsApp wants digits only.
  const to = (event.user?.phone ?? "").replace(/\D/g, "");
  const code = event.sms?.otp ?? "";
  if (!to || !/^\d{4,10}$/.test(code)) return fail(400, "Missing phone or code");

  // 3) Send the approved Authentication template. The code goes in the body AND the button.
  let res: Response;
  let data: { messages?: { id: string }[]; error?: { code?: number; message?: string } } = {};
  try {
    res = await fetch(`${GRAPH}/${PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: TEMPLATE,
          language: { code: LANG },
          components: [
            { type: "body", parameters: [{ type: "text", text: code }] },
            { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
          ],
        },
      }),
      signal: AbortSignal.timeout(4000), // Supabase gives HTTP hooks 5 seconds in total
    });
    data = await res.json().catch(() => ({}));
  } catch (err) {
    console.error("whatsapp_send_failed", 0, "", (err as Error).message);
    return fail(502, "Could not send the WhatsApp code");
  }

  if (!res.ok || !data.messages?.[0]?.id) {
    // Meta's error code only. Never log the code or the token.
    console.error("whatsapp_send_failed", res.status, data.error?.code ?? "", data.error?.message ?? "");
    return fail(502, "Could not send the WhatsApp code");
  }

  // Empty 200 = success for Supabase Auth.
  return json(200, {});
});
