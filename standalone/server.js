// WhatsApp OTP server: no Supabase, no packages (Node 20.6+).
// Run: cp .env.example .env  →  fill it  →  npm start
import http from 'node:http';
import { randomInt, createHmac, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const env = process.env;
const config = {
  port: Number(env.PORT || 3000),
  graph: env.WA_GRAPH_URL || 'https://graph.facebook.com/v26.0',
  token: env.WA_ACCESS_TOKEN,
  phoneNumberId: env.WA_PHONE_NUMBER_ID,
  template: env.WA_TEMPLATE_NAME || 'app_otp',
  lang: env.WA_TEMPLATE_LANG || 'ar',
  hmacKey: env.OTP_HMAC_KEY,
  defaultCountryCode: (env.DEFAULT_COUNTRY_CODE || '').replace(/\D/g, ''),
  trustProxy: env.TRUST_PROXY === '1',
  codeTtlMs: 10 * 60 * 1000, // keep equal to code_expiration_minutes in the template
  resendAfterMs: 60 * 1000,
  maxAttempts: 5,
  maxSendsPerPhonePerDay: 5,
  maxSendsPerIpPerHour: 20,
};

const required = { token: 'WA_ACCESS_TOKEN', phoneNumberId: 'WA_PHONE_NUMBER_ID', hmacKey: 'OTP_HMAC_KEY' };
for (const [key, name] of Object.entries(required)) {
  if (!config[key]) {
    console.error(`Missing ${name} in .env`);
    process.exit(1);
  }
}

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

// ---------------------------------------------------------------------------
// Store: in memory. Fine for one server process.
// More than one instance, or codes must survive a restart? Move these two
// maps to Redis or Postgres (see schema.sql). Nothing else changes.
// ---------------------------------------------------------------------------
const codes = new Map(); // phone -> { hash, expiresAt, attempts, sentAt }
const sends = new Map(); // 'phone:<p>' | 'ip:<ip>' -> [timestamps]

function recentSends(key, windowMs, now) {
  const list = (sends.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length) sends.set(key, list);
  else sends.delete(key);
  return list;
}

function recordSend(key, windowMs, now) {
  sends.set(key, [...recentSends(key, windowMs, now), now]);
}

setInterval(() => {
  const now = Date.now();
  for (const [phone, record] of codes) if (now > record.expiresAt) codes.delete(phone);
  for (const key of sends.keys()) recentSends(key, key.startsWith('ip:') ? HOUR : DAY, now);
}, 10 * 60 * 1000).unref();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function toLatinDigits(value) {
  return String(value ?? '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)) // ٠-٩
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0)); // ۰-۹
}

// International format, digits only, no "+": 201001234567
function normalizePhone(value) {
  let phone = toLatinDigits(value).replace(/\D/g, '');
  if (phone.startsWith('00')) phone = phone.slice(2);
  else if (phone.startsWith('0') && config.defaultCountryCode) phone = config.defaultCountryCode + phone.slice(1);
  return /^\d{8,15}$/.test(phone) ? phone : null;
}

function hashCode(phone, code) {
  return createHmac('sha256', config.hmacKey).update(`${phone}:${code}`).digest();
}

async function sendWhatsAppCode(to, code) {
  let res;
  let data = {};
  try {
    res = await fetch(`${config.graph}/${config.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: config.template,
          language: { code: config.lang },
          components: [
            { type: 'body', parameters: [{ type: 'text', text: code }] },
            { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
          ],
        },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    data = await res.json().catch(() => ({}));
  } catch (err) {
    console.error('whatsapp_send_failed', 0, '', err.message);
    return false;
  }
  // "accepted" by Meta. Delivery status arrives later on your webhook, if you have one.
  if (res.ok && data?.messages?.[0]?.id) return true;
  // Log Meta's error code only. Never log the code or the token.
  console.error('whatsapp_send_failed', res.status, data?.error?.code ?? '', data?.error?.message ?? '');
  return false;
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------
async function handleSend(body, ip) {
  const phone = normalizePhone(body.phone);
  if (!phone) return [400, { ok: false, error: 'invalid_phone' }];

  const now = Date.now();
  const existing = codes.get(phone);
  if (existing && now - existing.sentAt < config.resendAfterMs) {
    const retryAfter = Math.ceil((config.resendAfterMs - (now - existing.sentAt)) / 1000);
    return [429, { ok: false, error: 'wait', retry_after: retryAfter }];
  }
  if (
    recentSends(`phone:${phone}`, DAY, now).length >= config.maxSendsPerPhonePerDay ||
    recentSends(`ip:${ip}`, HOUR, now).length >= config.maxSendsPerIpPerHour
  ) {
    return [429, { ok: false, error: 'too_many_requests' }];
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  // Save before sending, so two fast requests can't both send. A new code replaces the old one.
  codes.set(phone, { hash: hashCode(phone, code), expiresAt: now + config.codeTtlMs, attempts: 0, sentAt: now });
  recordSend(`phone:${phone}`, DAY, now);
  recordSend(`ip:${ip}`, HOUR, now);

  if (!(await sendWhatsAppCode(phone, code))) {
    codes.delete(phone);
    return [502, { ok: false, error: 'send_failed' }];
  }
  return [200, { ok: true, resend_after: config.resendAfterMs / 1000 }];
}

function handleVerify(body) {
  const phone = normalizePhone(body.phone);
  const code = toLatinDigits(body.code).replace(/\D/g, '');
  if (!phone || code.length !== 6) return [400, { ok: false, error: 'invalid_input' }];

  const record = codes.get(phone);
  if (!record || Date.now() > record.expiresAt) {
    codes.delete(phone);
    return [400, { ok: false, error: 'expired' }];
  }

  record.attempts += 1;
  if (timingSafeEqual(record.hash, hashCode(phone, code))) {
    codes.delete(phone); // single use
    // ✅ Verified. Sign the user in or mark the phone as verified here.
    return [200, { ok: true, verified: true, phone }];
  }

  const attemptsLeft = config.maxAttempts - record.attempts;
  if (attemptsLeft <= 0) {
    codes.delete(phone);
    return [429, { ok: false, error: 'too_many_attempts' }];
  }
  return [400, { ok: false, error: 'wrong_code', attempts_left: attemptsLeft }];
}

// ---------------------------------------------------------------------------
// HTTP server
// ---------------------------------------------------------------------------
const indexHtml = await readFile(new URL('./public/index.html', import.meta.url));

function clientIp(req) {
  if (config.trustProxy && req.headers['x-forwarded-for']) {
    return String(req.headers['x-forwarded-for']).split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2048) throw new Error('body_too_large');
    chunks.push(chunk);
  }
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  if (!body || typeof body !== 'object') throw new Error('bad_body');
  return body;
}

function reply(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

http
  .createServer(async (req, res) => {
    try {
      if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(indexHtml);
      }
      if (req.method === 'POST' && req.url === '/otp/send') {
        return reply(res, ...(await handleSend(await readJson(req), clientIp(req))));
      }
      if (req.method === 'POST' && req.url === '/otp/verify') {
        return reply(res, ...handleVerify(await readJson(req)));
      }
      reply(res, 404, { ok: false, error: 'not_found' });
    } catch {
      reply(res, 400, { ok: false, error: 'bad_request' });
    }
  })
  .listen(config.port, () => console.log(`WhatsApp OTP server → http://localhost:${config.port}`));
