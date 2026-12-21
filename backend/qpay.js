const { paymentsEnabled } = require("./services/payment-config");

const HOSTS = {
  sandbox: "https://merchant-sandbox.qpay.mn",
  production: "https://merchant.qpay.mn"
};

let cachedToken;
let tokenRequest;

function isConfigured() {
  return Boolean(paymentsEnabled() && HOSTS[process.env.QPAY_MODE] && process.env.QPAY_CLIENT_ID &&
    process.env.QPAY_CLIENT_SECRET && process.env.QPAY_INVOICE_CODE &&
    /^https:\/\//.test(process.env.PUBLIC_BASE_URL || ""));
}

async function call(endpoint, authorization, data) {
  return fetch(HOSTS[process.env.QPAY_MODE] + endpoint, {
    method: "POST",
    headers: { Authorization: authorization, "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(10_000)
  });
}

async function token() {
  if (cachedToken?.expiresAt > Date.now() + 60_000) return cachedToken.value;
  if (!tokenRequest) {
    tokenRequest = (async () => {
      const credentials = Buffer.from(`${process.env.QPAY_CLIENT_ID}:${process.env.QPAY_CLIENT_SECRET}`).toString("base64");
      const response = await call("/v2/auth/token", `Basic ${credentials}`);
      if (!response.ok) throw new Error("QPAY_AUTH");
      const data = await response.json();
      if (!data.access_token) throw new Error("QPAY_AUTH");
      cachedToken = { value: data.access_token, expiresAt: Number(data.expires_in) * 1000 };
      return cachedToken.value;
    })().finally(() => { tokenRequest = null; });
  }
  return tokenRequest;
}

async function request(endpoint, data) {
  const accessToken = await token();
  let response = await call(endpoint, `Bearer ${accessToken}`, data);
  if ([401, 403].includes(response.status)) {
    if (cachedToken?.value === accessToken) cachedToken = null;
    response = await call(endpoint, `Bearer ${await token()}`, data);
  }
  if (!response.ok) throw new Error("QPAY_REQUEST");
  return response.json();
}

async function createInvoice(order) {
  const callback = new URL("/api/payments/qpay/callback", process.env.PUBLIC_BASE_URL);
  callback.searchParams.set("order", order.order_number);
  const data = await request("/v2/invoice", {
    invoice_code: process.env.QPAY_INVOICE_CODE,
    sender_invoice_no: order.order_number,
    invoice_receiver_code: "ONLINE",
    invoice_description: `Ойн Таксаци ${order.order_number}`,
    amount: order.total,
    callback_url: callback.href
  });
  if (typeof data.invoice_id !== "string" || typeof data.qr_image !== "string" ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(data.qr_image)) throw new Error("QPAY_INVOICE");
  return { invoiceId: data.invoice_id, qrImage: data.qr_image };
}

async function isPaid(invoiceId, amount) {
  const result = await request("/v2/payment/check", {
    object_type: "INVOICE", object_id: invoiceId,
    offset: { page_number: 1, page_limit: 100 }
  });
  const paid = new Map();
  for (const row of result.rows || []) {
    const value = Number(row.payment_amount);
    if (row.payment_status === "PAID" && row.payment_currency === "MNT" &&
        row.payment_id && Number.isSafeInteger(value) && value > 0) paid.set(row.payment_id, value);
  }
  return [...paid.values()].reduce((total, value) => total + value, 0) === amount;
}

module.exports = { isConfigured, createInvoice, isPaid };

