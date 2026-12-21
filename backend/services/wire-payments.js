const { randomUUID } = require("node:crypto");
const QRCode = require("qrcode");
const api = require("./wire-api");
const { changeOrderStock } = require("./order-stock");

const active = new Set(["pending", "failed"]);
const intentId = /^pi_[a-z0-9_]+$/i;
const chargeId = /^ch_[a-z0-9_]+$/i;
const sessionId = /^cs_[a-z0-9_]+$/i;
const acceptedEvents = new Set([
  "payment_intent.succeeded", "payment_intent.payment_failed", "payment_intent.canceled"
]);
// Wire POST түлхүүрийг 48 цаг хадгалдаг. Тодорхойгүй үүсгэлтийг түүнээс цааш давтахгүй.
const retryWindow = 47 * 60 * 60;
const unixNow = () => Math.floor(Date.now() / 1000);

function bankLinks(qr) {
  if (!Array.isArray(qr?.deeplinks)) return [];
  return qr.deeplinks.slice(0, 40).flatMap(entry => {
    const { name, link } = entry ?? {};
    if (typeof name !== "string" || !name.trim() || typeof link !== "string" ||
        link.length > 4096 || /[\u0000-\u0020\u007f]/.test(link)) return [];
    try {
      const url = new URL(link);
      const externalApp = /^[a-z][a-z\d+.-]*:\/\//i.test(link) &&
        !/^(?:https?|javascript|vbscript|data|file|blob|about|intent|chrome|edge|ms-settings|res|ftp|ws|wss):$/i.test(url.protocol);
      if (!url.hostname || url.username || url.password || (url.protocol !== "https:" && !externalApp)) return [];
      return [{ name: name.trim().slice(0, 80), url: url.href }];
    } catch { return []; }
  });
}

// Wire-ийн баталгаажсан intent-оос зөвхөн харуулахад шаардлагатай QR зургийг авна.
async function qrImageFor(qr) {
  const image = qr?.image_url;
  if (typeof image === "string" && image.length <= 200_000) {
    if (/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)) return image;
    try {
      const url = new URL(image);
      if (url.protocol === "https:" && !url.username && !url.password &&
          /^(?:[a-z0-9-]+\.)*(?:wire|qpay)\.mn$/.test(url.hostname)) return url.href;
    } catch {}
  }
  if (typeof qr?.text === "string" && qr.text.length > 0 && Buffer.byteLength(qr.text) <= 1024) {
    return QRCode.toDataURL(qr.text, { scale: 6, margin: 4 }).catch(() => "");
  }
  return "";
}

function createWirePayments(db, transaction) {
  const inFlight = new Map();
  const latest = db.prepare("SELECT * FROM wire_payments WHERE order_id = ? ORDER BY id DESC LIMIT 1");
  const byId = db.prepare("SELECT * FROM wire_payments WHERE id = ?");
  const byIntent = db.prepare("SELECT * FROM wire_payments WHERE payment_intent_id = ?");
  const byKey = db.prepare("SELECT * FROM wire_payments WHERE attempt_key = ?");
  const getOrder = db.prepare("SELECT * FROM orders WHERE id = ?");
  const ledger = db.prepare("SELECT * FROM payments WHERE order_id = ?");
  const seen = db.prepare("SELECT 1 FROM wire_webhook_events WHERE event_id = ?");
  const remember = db.prepare("INSERT OR IGNORE INTO wire_webhook_events(event_id) VALUES (?)");

  function reserve(orderId, config) {
    return transaction(() => {
      const order = getOrder.get(orderId);
      const existing = latest.get(orderId);
      if (existing?.payment_status === "paid") return existing;
      if (ledger.get(orderId) || !["Шинэ", "Баталгаажсан"].includes(order.status) ||
          (order.status === "Шинэ" && order.payment_method !== "wire") ||
          !Number.isSafeInteger(order.total) || order.total < 1 || order.total > 1_000_000_000) {
        throw new Error("WIRE_ORDER_STATE");
      }
      if (active.has(existing?.payment_status)) return existing;

      const reserving = !order.stock_deducted;
      if (reserving) changeOrderStock(db, order.id, true, "Wire QPay төлбөрт нөөцөлсөн");
      db.prepare("UPDATE orders SET payment_method = 'wire', status = 'Баталгаажсан', stock_deducted = 1 WHERE id = ?")
        .run(orderId);
      const returnUrl = new URL("/", config.base);
      returnUrl.hash = `/payment?order=${encodeURIComponent(order.order_number)}`;
      const insertion = db.prepare(`
        INSERT INTO wire_payments(order_id, attempt_key, payment_amount, operator_id, return_url, reserved_for_wire, checkout_mode)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(orderId, randomUUID(), order.total, config.operator, returnUrl.href, Number(reserving), config.mode);
      return byId.get(insertion.lastInsertRowid);
    });
  }

  function validateIntent(attempt, intent, order = getOrder.get(attempt.order_id)) {
    if (intent.object !== "payment_intent" || !intentId.test(intent.id || "") ||
        (attempt.payment_intent_id && attempt.payment_intent_id !== intent.id) ||
        intent.amount !== attempt.payment_amount || intent.amount !== order.total || intent.currency !== "MNT" ||
        intent.metadata?.order_number !== order.order_number || intent.metadata?.attempt_key !== attempt.attempt_key ||
        (intent.selected_operator && intent.selected_operator !== attempt.operator_id)) {
      throw new Error("WIRE_MISMATCH");
    }
  }

  async function paidCharge(attempt, intent, hintedId) {
    const charges = hintedId
      ? [await api.request(`/v1/charges/${hintedId}`)]
      : (await api.request(`/v1/charges?payment_intent=${intent.id}`)).data;
    const paid = Array.isArray(charges) ? charges.filter(charge => charge.status === "succeeded") : [];
    const charge = paid[0];
    if (paid.length !== 1 || charge.object !== "charge" || !chargeId.test(charge.id || "") ||
        charge.payment_intent !== intent.id || charge.amount !== intent.amount ||
        charge.operator !== attempt.operator_id || (hintedId && charge.id !== hintedId)) {
      throw new Error("WIRE_MISMATCH");
    }
    return charge;
  }

  function commit(attemptId, intent, charge, event) {
    return transaction(() => {
      const attempt = byId.get(attemptId);
      const order = getOrder.get(attempt.order_id);
      validateIntent(attempt, intent, order);
      if (event && seen.get(event.id)) return attempt;
      const eventTime = Number.isSafeInteger(event?.created) && event.created > 0 && event.created <= unixNow() + 300
        ? event.created : null;
      const expiry = Number.isSafeInteger(intent.expires_at) ? intent.expires_at : attempt.expires_at;
      if (active.has(attempt.payment_status)) {
        db.prepare("UPDATE wire_payments SET payment_intent_id = ?, expires_at = ? WHERE id = ?")
          .run(intent.id, expiry, attempt.id);
        if (charge) {
          if (!order.stock_deducted || order.status === "Цуцлагдсан" || ledger.get(order.id)) {
            throw new Error("WIRE_ORDER_STATE");
          }
          const succeededAt = event?.type === "payment_intent.succeeded" ? eventTime : null;
          const paidAt = new Date((succeededAt ?? unixNow()) * 1000).toISOString();
          db.prepare(`
            UPDATE wire_payments SET payment_status = 'paid', charge_id = ?, operator_charge_id = ?, paid_at = ?
            WHERE id = ?
          `).run(charge.id, typeof charge.operator_charge_id === "string" ? charge.operator_charge_id : null, paidAt, attempt.id);
          db.prepare("INSERT INTO payments(order_id, provider, status, amount, paid_at) VALUES (?, 'wire', 'paid', ?, ?)")
            .run(order.id, attempt.payment_amount, paidAt);
        } else if (intent.status === "canceled") {
          const canceledAt = event?.type === "payment_intent.canceled" ? eventTime ?? unixNow() : unixNow();
          const state = expiry && canceledAt >= expiry ? "expired" : "canceled";
          db.prepare("UPDATE wire_payments SET payment_status = ? WHERE id = ?").run(state, attempt.id);
          if (attempt.reserved_for_wire && order.status === "Баталгаажсан" && order.stock_deducted) {
            changeOrderStock(db, order.id, false, "Wire QPay төлбөр хаагдаж, нөөц чөлөөлсөн");
            db.prepare("UPDATE orders SET status = 'Шинэ', stock_deducted = 0 WHERE id = ?").run(order.id);
          }
        } else if (event?.type === "payment_intent.payment_failed" && intent.status === "requires_payment_method") {
          db.prepare("UPDATE wire_payments SET payment_status = 'failed' WHERE id = ?").run(attempt.id);
        } else if (attempt.payment_status === "failed" && intent.status === "requires_action") {
          db.prepare("UPDATE wire_payments SET payment_status = 'pending' WHERE id = ?").run(attempt.id);
        }
      } else if (charge) {
        if (attempt.payment_status !== "paid" || attempt.charge_id !== charge.id) throw new Error("WIRE_ORDER_STATE");
        if (event?.type === "payment_intent.succeeded" && eventTime) {
          const paidAt = new Date(eventTime * 1000).toISOString();
          if (paidAt < attempt.paid_at) {
            db.prepare("UPDATE wire_payments SET paid_at = ? WHERE id = ?").run(paidAt, attempt.id);
            db.prepare("UPDATE payments SET paid_at = ? WHERE order_id = ? AND provider = 'wire'").run(paidAt, order.id);
          }
        }
      } else if (event?.type === "payment_intent.canceled" && eventTime && intent.status === "canceled") {
        const state = expiry && eventTime >= expiry ? "expired" : "canceled";
        db.prepare("UPDATE wire_payments SET payment_status = ?, expires_at = ? WHERE id = ?")
          .run(state, expiry, attempt.id);
      }
      if (event) remember.run(event.id);
      return byId.get(attemptId);
    });
  }

  async function reconcile(attempt, intent, event) {
    validateIntent(attempt, intent);
    if (event?.type === "payment_intent.succeeded" && intent.status !== "succeeded") {
      throw new Error("WIRE_NOT_SETTLED");
    }
    if (event?.type === "payment_intent.canceled" && intent.status !== "canceled" && intent.status !== "succeeded") {
      throw new Error("WIRE_NOT_SETTLED");
    }
    const charge = intent.status === "succeeded"
      ? await paidCharge(attempt, intent, event?.type === "payment_intent.succeeded" ? event.data.charge : null) : null;
    return commit(attempt.id, intent, charge, event);
  }

  async function result(attempt, intent) {
    const payable = active.has(attempt?.payment_status) &&
      (!attempt.expires_at || attempt.expires_at > unixNow());
    const qr = payable && intent?.status === "requires_action" && intent.selected_operator === attempt.operator_id &&
      intent.next_action?.type === "qr" ? intent.next_action.qr : undefined;
    const qrImage = qr ? await qrImageFor(qr) : "";
    const links = bankLinks(qr);
    return {
      paymentStatus: attempt?.payment_status || "unpaid",
      ...(active.has(attempt?.payment_status) && attempt.expires_at && { expiresAt: attempt.expires_at }),
      ...(payable && attempt.checkout_url && { checkoutUrl: attempt.checkout_url }),
      ...(qrImage && { qrImageUrl: qrImage }),
      ...(links.length && { bankLinks: links }),
      waitingForPayment: Boolean(active.has(attempt?.payment_status) && attempt.payment_intent_id &&
        (!payable || ["requires_action", "processing", "requires_capture"].includes(intent?.status)))
    };
  }

  async function start(attempt, config) {
    if (!active.has(attempt.payment_status)) return result(attempt);
    let intent;
    if (attempt.payment_intent_id) {
      intent = await api.request(`/v1/payment_intents/${attempt.payment_intent_id}`);
    } else {
      if (unixNow() - attempt.created_at >= retryWindow) throw new Error("WIRE_REVIEW");
      const order = getOrder.get(attempt.order_id);
      intent = await api.request("/v1/payment_intents", {
        amount: attempt.payment_amount,
        currency: "MNT",
        description: `Ойн Таксаци ${order.order_number}`,
        allowed_operators: [attempt.operator_id],
        metadata: { order_number: order.order_number, attempt_key: attempt.attempt_key }
      }, `intent-${attempt.attempt_key}`);
    }
    attempt = await reconcile(attempt, intent);
    if (!active.has(attempt.payment_status) || attempt.checkout_session_id) return result(attempt, intent);
    if (attempt.checkout_mode === "direct") {
      if (intent.status !== "requires_payment_method" || (attempt.expires_at && attempt.expires_at <= unixNow())) {
        return result(attempt, intent);
      }
      if (attempt.payment_status === "failed") {
        // Wire хуучин нэхэмжлэлийг хаасны дараа шинэ оролдлого нээнэ.
        const closed = await api.request(`/v1/payment_intents/${intent.id}/cancel`, {}, `cancel-${attempt.attempt_key}`);
        const previous = await reconcile(attempt, closed);
        if (closed.status !== "canceled") return result(previous, closed);
        return start(reserve(attempt.order_id, config), config);
      }
      if (unixNow() - attempt.created_at >= retryWindow) throw new Error("WIRE_REVIEW");
      const confirmed = await api.request(`/v1/payment_intents/${intent.id}/confirm`, {
        operator: attempt.operator_id,
        return_url: attempt.return_url
      }, `confirm-${attempt.attempt_key}`);
      return result(await reconcile(attempt, confirmed), confirmed);
    }
    if (intent.status !== "requires_payment_method") throw new Error("WIRE_REVIEW");
    const session = await api.request("/v1/checkout/sessions", {
      payment_intent: intent.id,
      success_url: attempt.return_url,
      cancel_url: attempt.return_url
    }, `checkout-${attempt.attempt_key}`);
    if (session.object !== "checkout_session" || !sessionId.test(session.id || "") ||
        session.payment_intent !== intent.id) throw new Error("WIRE_MISMATCH");
    const url = api.hostedUrl(session.url, session.id);
    db.prepare(`
      UPDATE wire_payments SET checkout_session_id = ?, checkout_url = ?
      WHERE id = ? AND payment_status IN ('pending', 'failed')
    `).run(session.id, url, attempt.id);
    return result(byId.get(attempt.id));
  }

  async function openCheckout(orderId) {
    const config = api.configuration();
    if (!config) throw new Error("WIRE_NOT_CONFIGURED");
    if (inFlight.has(orderId)) return inFlight.get(orderId);
    const task = start(reserve(orderId, config), config).finally(() => inFlight.delete(orderId));
    inFlight.set(orderId, task);
    return task;
  }

  async function check(orderId) {
    const attempt = latest.get(orderId);
    if (!active.has(attempt?.payment_status) || !attempt.payment_intent_id) return result(attempt);
    const intent = await api.request(`/v1/payment_intents/${attempt.payment_intent_id}`);
    return result(await reconcile(attempt, intent), intent);
  }

  async function handleEvent(event) {
    if (!acceptedEvents.has(event.type)) return;
    const data = event.data;
    if (!/^evt_[a-z0-9_]+$/i.test(event.id || "") || event.object !== "event" ||
        data?.object !== "payment_intent" || !intentId.test(data.id || "") ||
        !Number.isSafeInteger(data.amount) || data.currency !== "MNT" ||
        (event.type === "payment_intent.succeeded" && (data.status !== "succeeded" || !chargeId.test(data.charge || ""))) ||
        (event.type === "payment_intent.canceled" && data.status !== "canceled")) throw new Error("WIRE_EVENT_INVALID");
    if (seen.get(event.id)) return;
    const local = byIntent.get(data.id);
    if (local && local.payment_amount !== data.amount) throw new Error("WIRE_EVENT_INVALID");
    const intent = await api.request(`/v1/payment_intents/${data.id}`);
    const attempt = local || byKey.get(typeof intent.metadata?.attempt_key === "string" ? intent.metadata.attempt_key : "");
    if (!attempt) return;
    if (data.amount !== attempt.payment_amount || intent.id !== data.id) throw new Error("WIRE_EVENT_INVALID");
    await reconcile(attempt, intent, event);
  }

  return { latest: orderId => latest.get(orderId), openCheckout, check, handleEvent, isActive: status => active.has(status) };
}

module.exports = { createWirePayments };
