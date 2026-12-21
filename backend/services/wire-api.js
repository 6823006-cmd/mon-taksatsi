const { createHmac, timingSafeEqual } = require("node:crypto");
const { paymentsEnabled } = require("./payment-config");

const API = "https://api.wire.mn";
const SIGNATURE_WINDOW = 300;

function configuration() {
  if (!paymentsEnabled() || !process.env.WIRE_API_KEY || !process.env.WIRE_WEBHOOK_SECRET) return null;
  const operator = process.env.WIRE_QPAY_OPERATOR || "qpay";
  try {
    const base = new URL(process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL);
    const local = process.env.NODE_ENV !== "production" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
    if ((base.protocol !== "https:" && !(local && base.protocol === "http:")) ||
        base.username || base.password || !/^[a-z0-9_-]{1,50}$/i.test(operator)) return null;
    const mode = process.env.WIRE_QPAY_MODE === "hosted" ? "hosted" : "direct";
    return { operator, base, mode };
  } catch {
    return null;
  }
}

async function request(path, body, key) {
  const apiKey = process.env.WIRE_API_KEY;
  if (!paymentsEnabled() || !apiKey) throw new Error("WIRE_NOT_CONFIGURED");
  const response = await fetch(API + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      ...(body && { "Content-Type": "application/json", "Idempotency-Key": key })
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(8_000)
  });
  if (!response.ok) throw new Error("WIRE_UPSTREAM");
  return response.json();
}

function verifyEvent(raw, signature, now = Math.floor(Date.now() / 1000)) {
  const secret = process.env.WIRE_WEBHOOK_SECRET;
  if (!secret?.trim()) return { reason: "secret_missing" };
  if (secret !== secret.trim()) return { reason: "secret_whitespace" };
  if (!Buffer.isBuffer(raw) || raw.length === 0) return { reason: "invalid_body" };
  if (typeof signature !== "string" || !signature.trim()) return { reason: "signature_missing" };
  const parts = signature.split(",").map(part => part.trim());
  const timestamps = parts.filter(part => /^t=\d{1,12}$/.test(part));
  const signatures = parts.filter(part => /^v1=[a-f\d]{64}$/i.test(part));
  if (timestamps.length !== 1 || signatures.length === 0) return { reason: "signature_malformed" };
  const timestamp = timestamps[0].slice(2);
  if (Math.abs(now - Number(timestamp)) > SIGNATURE_WINDOW) return { reason: "timestamp_out_of_range" };
  const expected = createHmac("sha256", secret).update(timestamp + ".").update(raw).digest();
  if (!signatures.some(part => timingSafeEqual(expected, Buffer.from(part.slice(3), "hex")))) {
    return { reason: "signature_mismatch" };
  }
  try { return { event: JSON.parse(raw.toString("utf8")) }; } catch { return { reason: "invalid_json" }; }
}

function hostedUrl(value, sessionId) {
  try {
    const url = new URL(value);
    if (url.origin === "https://pay.wire.mn" && !url.username && !url.password &&
        url.pathname === `/c/${sessionId}` && !url.search && !url.hash) return url.href;
  } catch {}
  throw new Error("WIRE_MISMATCH");
}

module.exports = { request, configuration, verifyEvent, hostedUrl };
