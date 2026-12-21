
const express = require("express");
const compression = require("compression");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { createHash, createHmac, timingSafeEqual, randomUUID } = require("node:crypto");
const path = require("node:path");
const { text, validInteger } = require("./lib/validation");
const { storagePaths } = require("./lib/storage");
const { usesTurso } = require("./lib/turso-store");
const { createProductUploads } = require("./services/product-uploads");
const { registerCatalogRoutes } = require("./routes/catalog");

require("dotenv").config({ path: path.join(__dirname, ".env") });

const db = require("./database");
const qpay = require("./qpay");
const wireApi = require("./services/wire-api");
const { createWirePayments } = require("./services/wire-payments");
const { changeOrderStock } = require("./services/order-stock");
const { paymentsEnabled } = require("./services/payment-config");
const { sendOrderEmail } = require("./services/order-email");
const app = express();
const wire = createWirePayments(db, transaction);
const PORT = process.env.PORT || 3000;
const remoteStorage = usesTurso();
const uploads = createProductUploads(db, { remote: remoteStorage, directory: remoteStorage ? null : storagePaths().uploads });

const production = process.env.NODE_ENV === "production";
const onRender = process.env.RENDER === "true";
const allowedOrigins = new Set((process.env.CORS_ORIGINS || "").split(",").map(origin => origin.trim()).filter(Boolean));
const localOrigin = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):\d{1,5}$/;

app.disable("x-powered-by");
if (onRender) app.set("trust proxy", 1);
else if (process.env.TRUST_PROXY === "1") app.set("trust proxy", "loopback");
app.use((req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Referrer-Policy", "same-origin");
  res.set("X-Frame-Options", "DENY");
  if (production) {
    res.set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: https:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
  }
  if (production && !req.secure && req.path !== "/api/health") {
    return res.status(426).json({ success: false, message: "HTTPS холболт шаардлагатай." });
  }
  if (production && req.secure) res.set("Strict-Transport-Security", "max-age=31536000");
  next();
});
app.use(cors({ origin: (origin, done) => done(null,
  !origin || allowedOrigins.has(origin) || (!production && localOrigin.test(origin))
) }));
app.post("/api/webhooks/wire", (req, res, next) => {
  const requestId = randomUUID();
  res.set("X-Request-Id", requestId);
  res.locals.wireOutcome = "request_rejected";
  res.once("finish", () => {
    console.info("wire_webhook", { requestId, status: res.statusCode, outcome: res.locals.wireOutcome });
  });
  next();
}, express.raw({ type: "application/json", limit: "64kb", inflate: false }), async (req, res) => {
  const { event, reason } = wireApi.verifyEvent(req.body, req.get("WirePayment-Signature"));
  if (reason) {
    res.locals.wireOutcome = reason;
    const status = ["secret_missing", "secret_whitespace"].includes(reason) ? 503 : 400;
    return failure(res, "Webhook баталгаажсангүй.", status);
  }
  if (typeof event?.type !== "string") {
    res.locals.wireOutcome = "invalid_event";
    return failure(res, "Webhook баталгаажсангүй.", 400);
  }
  if (event.type === "endpoint.verification") {
    res.locals.wireOutcome = "verification_accepted";
    return res.sendStatus(200);
  }
  if (!paymentsEnabled()) {
    res.locals.wireOutcome = "payments_disabled";
    return failure(res, "QPay идэвхгүй байна.", 404);
  }
  try {
    await wire.handleEvent(event);
    res.locals.wireOutcome = "event_acknowledged";
    return res.sendStatus(204);
  } catch (error) {
    if (error.message === "WIRE_EVENT_INVALID") {
      res.locals.wireOutcome = "invalid_event";
      return failure(res, "Webhook мэдээлэл зөрж байна.", 400);
    }
    res.locals.wireOutcome = "reconciliation_failed";
    return failure(res, "Webhook мэдээллийг дахин шалгана.", 503);
  }
});
app.use(express.json({ limit: "100kb" }));
app.use(compression({
  filter: (req, res) => !req.path.startsWith("/api/") && compression.filter(req, res)
}));
app.use("/product-images", uploads.serve);
app.use(express.static(path.join(__dirname, "..", "src")));

// ======================================
// ТУСЛАХ ФУНКЦҮҮД
// ======================================

const success = (res, data = {}, status = 200) =>
  res.status(status).json({ success: true, ...data });

const failure = (res, message, status = 400) =>
  res.status(status).json({ success: false, message });

const normalizePhone = value => text(value).replace(/^\+976\s*/, "").replace(/[\s-]/g, "");
const audit = (req, action, target = "") =>
  db.prepare("INSERT INTO admin_audit(actor, action, target) VALUES (?, ?, ?)")
    .run(req.admin?.sub || process.env.ADMIN_USERNAME || "admin", action, String(target));

function rateLimit(limit, duration) {
  const attempts = new Map();
  let nextSweep = 0;
  return (req, res, next) => {
    const now = Date.now();
    if (now >= nextSweep) {
      for (const [key, entry] of attempts) {
        if (entry.until <= now) attempts.delete(key);
      }
      nextSweep = now + duration;
    }
    const key = req.ip;
    const previous = attempts.get(key);
    const entry = previous?.until > now ? previous : { count: 0, until: now + duration };
    if (attempts.size >= 10000 && !attempts.has(key)) {
      return failure(res, "Дахин оролдоно уу.", 429);
    }
    attempts.set(key, entry);
    if (++entry.count > limit) {
      res.set("Retry-After", String(Math.ceil((entry.until - now) / 1000)));
      return failure(res, "Хэт олон хүсэлт илгээлээ. Түр хүлээгээд дахин оролдоно уу.", 429);
    }
    next();
  };
}

const checkoutLimit = rateLimit(20, 60_000);
const wireCheckoutLimit = rateLimit(20, 60_000);
const lookupLimit = rateLimit(90, 60_000);

function transaction(callback) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = callback();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function requireAdmin(req, res, next) {
  res.set("Cache-Control", "no-store");
  const header = req.headers.authorization || "";

  if (!header.startsWith("Bearer ")) {
    return failure(res, "Админ нэвтрэх шаардлагатай.", 401);
  }

  const token = header.slice(7);
  let decoded;
  try {
    decoded = jwt.verify(
      token,
      process.env.JWT_SECRET,
      { algorithms: ["HS256"] }
    );

  } catch {
    return failure(res, "Нэвтрэх эрх хүчингүй болсон.", 401);
  }

  if (decoded.role !== "admin") {
    return failure(res, "Админы эрх шаардлагатай.", 403);
  }

  const sessionId = createHash("sha256").update(token).digest("hex");
  if (db.prepare(
    "SELECT 1 FROM revoked_admin_sessions WHERE id = ?"
  ).get(sessionId)) {
    return failure(res, "Нэвтрэх эрх хүчингүй болсон.", 401);
  }

  req.admin = decoded;
  req.adminSessionId = sessionId;
  next();
}

// ======================================
// GMAIL МЭДЭГДЭЛ
// ======================================

// ======================================
// НҮҮР БОЛОН СЕРВЕРИЙН ТӨЛӨВ
// ======================================

app.get("/", (req, res) => {
  success(res, {
    message: "Ойн Таксаци ХХК-ийн сервер ажиллаж байна."
  });
});

app.get("/api/health", (req, res) => {
  res.set("Cache-Control", "no-store");
  const revision = process.env.RENDER_GIT_COMMIT;
  success(res, {
    status: "Ажиллаж байна",
    project: "Ойн Таксаци ХХК",
    timestamp: new Date().toISOString(),
    ...(/^[a-f0-9]{40}$/.test(revision || "") && { revision })
  });
});

// ======================================
// АДМИН НЭВТРЭХ
// ======================================

app.post("/api/admin/login", rateLimit(10, 15 * 60_000), async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { username, password } = req.body || {};

  if (typeof username !== "string" || !username.trim() ||
      typeof password !== "string" || !password ||
      username.length > 100 || Buffer.byteLength(password) > 72) {
    return failure(res, "Нэвтрэх мэдээллээ оруулна уу.");
  }

  if (!process.env.ADMIN_USERNAME ||
      !process.env.ADMIN_PASSWORD_HASH ||
      !process.env.JWT_SECRET) {
    return failure(res, "Админы тохиргоо дутуу.", 500);
  }

  const usernameValid =
    username === process.env.ADMIN_USERNAME;

  const passwordValid = await bcrypt.compare(
    password,
    process.env.ADMIN_PASSWORD_HASH
  );

  if (!usernameValid || !passwordValid) {
    return failure(res, "Нэр эсвэл нууц үг буруу.", 401);
  }

  const token = jwt.sign(
    { role: "admin", sub: process.env.ADMIN_USERNAME },
    process.env.JWT_SECRET,
    { expiresIn: "2h", algorithm: "HS256", jwtid: randomUUID() }
  );

  audit({ admin: { sub: username } }, "Нэвтэрсэн");
  success(res, {
    message: "Амжилттай нэвтэрлээ.",
    token,
    expiresAt: jwt.decode(token).exp * 1000
  });
});

app.get("/api/admin/session", requireAdmin, (req, res) => {
  success(res, { expiresAt: req.admin.exp * 1000 });
});

app.post("/api/admin/logout", requireAdmin, (req, res) => {
  db.prepare("DELETE FROM revoked_admin_sessions WHERE expires_at <= ?")
    .run(Math.floor(Date.now() / 1000));
  db.prepare(
    "INSERT OR IGNORE INTO revoked_admin_sessions (id, expires_at) VALUES (?, ?)"
  ).run(req.adminSessionId, req.admin.exp);
  audit(req, "Гарсан");
  success(res);
});

registerCatalogRoutes(app, { db, uploads, requireAdmin, rateLimit, transaction, audit, success, failure });

// ======================================
// ЗАХИАЛГА ҮҮСГЭХ
// ======================================

app.get("/api/payment-options", (req, res) => {
  res.set("Cache-Control", "no-store");
  success(res, { wireQpay: Boolean(wireApi.configuration()) });
});

app.post("/api/orders", checkoutLimit, (req, res) => {
  res.set("Cache-Control", "no-store");
  const { customer, items, fulfillment = "delivery", expectedTotal, paymentMethod = "offline" } = req.body || {};
  const email = text(customer?.email).toLowerCase();
  const phone = normalizePhone(customer?.phone);
  const requestKey = req.get("Idempotency-Key")?.toLowerCase() || "";

  if (
    !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(requestKey) ||
    !["delivery", "pickup"].includes(fulfillment) ||
    !["offline", "wire"].includes(paymentMethod) ||
    (expectedTotal !== undefined && !Number.isSafeInteger(expectedTotal)) ||
    !customer || typeof customer.name !== "string" ||
    !text(customer.name) ||
    !/^[0-9]{8}$/.test(phone) ||
    (fulfillment === "delivery" && !text(customer.address)) ||
    text(customer.name).length > 120 || text(customer.address).length > 500 ||
    text(customer.note).length > 500 || email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !Array.isArray(items) ||
    items.length === 0 || items.length > 100
  ) {
    return failure(res, "Захиалгын мэдээлэл дутуу байна.");
  }

  if (!orderAccessSecret()) return failure(res, "Захиалгын үйлчилгээ бэлэн бус байна.", 503);
  const customerInfo = {
    name: text(customer.name), phone, email,
    address: fulfillment === "pickup" ? "" : text(customer.address),
    note: text(customer.note), fulfillment
  };

  try {
    const orderNumber =
      "MT-" + randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase();

    const order = transaction(() => {
      const quantities = new Map();

      for (const item of items) {
        const id = Number(item?.productId ?? item?.id);
        const qty = Number(item?.quantity);

        if (!validInteger(id, 1) || !validInteger(qty, 1)) {
          throw new Error("INVALID_ITEM");
        }

        quantities.set(id, (quantities.get(id) || 0) + qty);
      }

      const quantitiesById = [...quantities].sort(([a], [b]) => a - b);
      const requestData = [customerInfo, quantitiesById];
      if (paymentMethod === "wire") requestData.push(paymentMethod);
      const fingerprint = createHash("sha256").update(JSON.stringify(requestData)).digest("hex");
      const existing = db.prepare("SELECT * FROM orders WHERE request_key = ?").get(requestKey);
      if (existing) {
        if (existing.request_fingerprint !== fingerprint) throw new Error("REQUEST_CONFLICT");
        return { ...formatOrder(existing), replay: true };
      }
      if (paymentMethod === "wire" && !wireApi.configuration()) throw new Error("WIRE_NOT_CONFIGURED");

      const selectedItems = [];
      let total = 0;

      const resolveProduct = db.prepare(`
        SELECT id, name, price, stock, height, packaging, catalog_offer FROM products
        WHERE id = (SELECT COALESCE(merged_into, id) FROM products WHERE id = ?)
        AND merged_into IS NULL AND catalog_archived = 0
      `);
      const orderProducts = new Map();
      for (const [id, quantity] of quantitiesById) {
        const product = resolveProduct.get(id);
        if (!product) throw new Error("PRODUCT_NOT_FOUND");
        const previousQuantity = orderProducts.get(product.id)?.quantity || 0;
        orderProducts.set(product.id, { product, quantity: previousQuantity + quantity });
      }
      for (const { product, quantity } of orderProducts.values()) {
        if (quantity > product.stock) {
          throw new Error("INSUFFICIENT_STOCK");
        }
        if (product.price <= 0) throw new Error("INVALID_TOTAL");

        const lineTotal = product.price * quantity;
        total += lineTotal;

        if (!Number.isSafeInteger(total)) {
          throw new Error("INVALID_TOTAL");
        }

        const offer = product.catalog_offer ? JSON.parse(product.catalog_offer) : null;
        const variant = offer ? [product.height, product.packaging, offer.bundle > 1 ? `${offer.bundle} ш багц` : ""].filter(Boolean) : [];
        selectedItems.push({
          id: product.id,
          name: [product.name, ...variant].join(" · "),
          price: product.price,
          quantity
        });
      }

      if (expectedTotal !== undefined && expectedTotal !== total) throw new Error("PRICE_CHANGED");
      if (paymentMethod === "wire" && total > 1_000_000_000) throw new Error("WIRE_AMOUNT_LIMIT");
      const result = db.prepare(`
        INSERT INTO orders
        (
          order_number, customer_name, phone,
          email, address, note, total, status,
          stock_deducted, fulfillment, request_key, request_fingerprint, payment_method
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
      `).run(
        orderNumber,
        customerInfo.name,
        phone,
        email,
        customerInfo.address,
        customerInfo.note,
        total,
        "Шинэ",
        fulfillment,
        requestKey,
        fingerprint,
        paymentMethod
      );

      const orderId = Number(result.lastInsertRowid);

      const insert = db.prepare(`
        INSERT INTO order_items
        (order_id, product_id, product_name, quantity, price)
        VALUES (?, ?, ?, ?, ?)
      `);

      for (const item of selectedItems) {
        insert.run(
          orderId,
          item.id,
          item.name,
          item.quantity,
          item.price
        );
      }

      return {
        id: orderId,
        orderNumber,
        total,
        status: "Шинэ",
        items: selectedItems
      };
    });

    if (!order.replay) {
      sendOrderEmail({ ...order, paymentMethod }, customerInfo, order.items)
        .catch(() => console.error("Захиалгын имэйл илгээж чадсангүй."));
    }

    success(res, {
      message: paymentMethod === "wire" ? "Төлбөр хүлээгдэж байна." : "Захиалга бүртгэгдлээ.",
      order: {
        id: order.id,
        orderNumber: order.orderNumber,
        total: order.total,
        status: order.status,
        paymentMethod,
        accessToken: orderAccessToken(order.orderNumber)
      }
    }, order.replay ? 200 : 201);
  } catch (error) {
    if (error.message === "WIRE_NOT_CONFIGURED") return failure(res, "QPay түр идэвхгүй байна.", 503);
    console.error("Захиалгын алдаа:", error.message);

    const messages = {
      INVALID_ITEM: "Бүтээгдэхүүний ID эсвэл тоо буруу.",
      PRODUCT_NOT_FOUND: "Бүтээгдэхүүн бүртгэлгүй байна.",
      INSUFFICIENT_STOCK: "Бүтээгдэхүүний үлдэгдэл хүрэлцэхгүй.",
      INVALID_TOTAL: "Нийт үнийн дүн буруу.",
      PRICE_CHANGED: "Үнэ өөрчлөгдлөө. Захиалгын дүнгээ дахин шалгана уу.",
      WIRE_AMOUNT_LIMIT: "Захиалгын дүн Wire QPay-ийн зөвшөөрсөн хэмжээнээс хэтэрсэн байна."
    };

    failure(
      res,
      error.message === "REQUEST_CONFLICT" ? "Дахин илгээсэн захиалгын мэдээлэл зөрж байна." :
        messages[error.message] || "Захиалга хадгалахад алдаа гарлаа.",
      error.message === "REQUEST_CONFLICT" ? 409 : messages[error.message] ? 400 : 500
    );
  }
});

// ======================================
// ЗАХИАЛГЫН МЭДЭЭЛЭЛ
// ======================================

function getOrderItems(orderId) {
  return db.prepare(`
    SELECT
      product_id AS productId,
      product_name AS name,
      quantity,
      price
    FROM order_items
    WHERE order_id = ?
  `).all(orderId);
}

function formatOrder(row, includeCustomer = false) {
  const payment = db.prepare("SELECT * FROM payments WHERE order_id = ?").get(row.id);
  const wirePayment = wire.latest(row.id);
  const status = payment?.status || wirePayment?.payment_status || "unpaid";
  const confirmed = row.status === "Баталгаажсан" && row.stock_deducted === 1;
  const useWire = row.payment_method === "wire" || (!payment && Boolean(wireApi.configuration()) && confirmed);
  const order = {
    id: row.id,
    orderNumber: row.order_number,
    total: row.total,
    status: row.status,
    fulfillment: row.fulfillment,
    paymentStatus: status,
    paymentMethod: useWire ? "wire" : payment ? "qpay" : "offline",
    canCancel: row.status === "Шинэ" && !row.stock_deducted && !payment && !wire.isActive(status),
    canPay: row.total > 0 && status !== "paid" && (useWire
      ? Boolean(wireApi.configuration()) && (confirmed || row.status === "Шинэ")
      : confirmed && qpay.isConfigured()),
    canCheckPayment: Boolean(wirePayment?.payment_intent_id && wire.isActive(status)) ||
      Boolean(payment?.provider === "qpay" && status === "pending"),
    createdAt: row.created_at,
    items: getOrderItems(row.id)
  };

  if (payment?.status === "paid") {
    order.receipt = {
      amount: payment.amount,
      paidAt: payment.paid_at,
      provider: payment.provider,
      transactionId: wirePayment?.operator_charge_id || wirePayment?.charge_id || payment.invoice_id || "",
      wireChargeId: wirePayment?.charge_id || ""
    };
  }

  if (includeCustomer) {
    Object.assign(order, {
      customerName: row.customer_name,
      phone: row.phone,
      email: row.email,
      address: row.address,
      note: row.note
    });
    if (payment || wirePayment) order.payment = {
      amount: payment?.amount ?? wirePayment?.payment_amount,
      transactionId: wirePayment?.operator_charge_id || wirePayment?.charge_id || payment?.invoice_id || "",
      wireChargeId: wirePayment?.charge_id || "",
      intentId: wirePayment?.payment_intent_id || "",
      paidAt: payment?.paid_at || wirePayment?.paid_at || ""
    };
  }

  return order;
}

// Админы бүх захиалга
app.get("/api/admin/orders", requireAdmin, (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT * FROM orders ORDER BY id DESC
    `).all();

    success(res, {
      orders: rows.map(row => formatOrder(row, true))
    });
  } catch (error) {
    console.error(error);
    failure(res, "Захиалга уншихад алдаа гарлаа.", 500);
  }
});

// Өмнөх API-г хадгалсан боловч админ хамгаалалттай
app.get("/api/orders", requireAdmin, (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT * FROM orders ORDER BY id DESC
    `).all();

    success(res, {
      orders: rows.map(row => formatOrder(row, true))
    });
  } catch (error) {
    console.error(error);
    failure(res, "Захиалга уншихад алдаа гарлаа.", 500);
  }
});

// Захиалгын дугаараар төлөв шалгах
function orderAccessSecret() {
  return process.env.ORDER_ACCESS_SECRET || process.env.JWT_SECRET;
}

function orderAccessToken(number) {
  return createHmac("sha256", orderAccessSecret()).update(`order-access:${number}`).digest("hex");
}

function authorizedOrder(body) {
  const orderNumber = text(body?.orderNumber).toUpperCase();
  if (!/^MT-[A-Z0-9-]{6,40}$/.test(orderNumber) || !orderAccessSecret()) return null;
  const row = db.prepare("SELECT * FROM orders WHERE order_number = ?").get(orderNumber);
  if (!row) return null;

  const token = text(body?.accessToken);
  if (/^[a-f0-9]{64}$/.test(token) &&
      timingSafeEqual(Buffer.from(token), Buffer.from(orderAccessToken(orderNumber)))) return row;
  const phone = normalizePhone(body?.phone);
  return /^[0-9]{8}$/.test(phone) && normalizePhone(row.phone) === phone ? row : null;
}

app.get("/api/orders/:orderNumber", requireAdmin, (req, res) => {
  const row = db.prepare("SELECT * FROM orders WHERE order_number = ?").get(req.params.orderNumber);
  if (!row) return failure(res, "Захиалга олдсонгүй.", 404);
  success(res, { order: formatOrder(row, true) });
});

app.post("/api/orders/lookup", lookupLimit, (req, res) => {
  res.set("Cache-Control", "no-store");
  const row = authorizedOrder(req.body);
  if (!row) return failure(res, "Захиалгын дугаар эсвэл утас тохирохгүй байна.", 404);
  success(res, { order: formatOrder(row), accessToken: orderAccessToken(row.order_number) });
});

app.post("/api/orders/cancel", checkoutLimit, (req, res) => {
  res.set("Cache-Control", "no-store");
  const row = authorizedOrder(req.body);
  if (!row) return failure(res, "Захиалгын дугаар эсвэл утас тохирохгүй байна.", 404);
  const cancelled = db.prepare(`
    UPDATE orders SET status = 'Цуцлагдсан'
    WHERE id = ? AND status = 'Шинэ' AND stock_deducted = 0
      AND NOT EXISTS (SELECT 1 FROM payments WHERE order_id = orders.id)
      AND NOT EXISTS (SELECT 1 FROM wire_payments WHERE order_id = orders.id AND payment_status IN ('pending', 'failed', 'paid'))
  `).run(row.id);
  if (!cancelled.changes) return failure(res, "Шинэ, төлөгдөөгүй захиалгыг цуцлах боломжтой.", 409);
  success(res, { order: formatOrder({ ...row, status: "Цуцлагдсан" }) });
});

function wireFailure(res, error) {
  const errors = {
    WIRE_NOT_CONFIGURED: [503, "Wire QPay түр идэвхгүй байна."],
    WIRE_ORDER_STATE: [409, "Энэ захиалгад Wire QPay нэхэмжлэх нээх боломжгүй байна."],
    WIRE_REVIEW: [409, "Төлбөрийн нэхэмжлэхийг дэлгүүрээр шалгуулна уу."],
    INSUFFICIENT_STOCK: [409, "Бүтээгдэхүүний үлдэгдэл хүрэлцэхгүй байна."],
    LEGACY_ORDER: [409, "Энэ захиалгын бүтээгдэхүүний бүртгэлийг дэлгүүрээр шалгуулна уу."]
  };
  const [status, message] = errors[error.message] || [502, "Wire төлбөрийг түр шалгах боломжгүй байна. Дахин оролдоно уу."];
  return failure(res, message, status);
}

app.post("/api/orders/payment/checkout", wireCheckoutLimit, async (req, res) => {
  res.set("Cache-Control", "no-store");
  const order = authorizedOrder(req.body);
  if (!order) return failure(res, "Захиалгын дугаар эсвэл утас тохирохгүй байна.", 404);
  try {
    return success(res, await wire.openCheckout(order.id));
  } catch (error) {
    return wireFailure(res, error);
  }
});

app.post("/api/orders/payment/invoice", checkoutLimit, async (req, res) => {
  res.set("Cache-Control", "no-store");
  const row = authorizedOrder(req.body);
  if (!row) return failure(res, "Захиалгын дугаар эсвэл утас тохирохгүй байна.", 404);
  if (!qpay.isConfigured()) return failure(res, "QPay одоогоор идэвхгүй байна.", 503);
  if (row.status !== "Баталгаажсан" || !row.stock_deducted || row.total <= 0) {
    return failure(res, "Нөөц баталгаажсан захиалгад нэхэмжлэх үүсгэнэ.", 409);
  }
  const current = db.prepare("SELECT * FROM payments WHERE order_id = ?").get(row.id);
  if (current?.status === "paid") return success(res, { paymentStatus: "paid" });
  if (row.payment_method === "wire" || (!current && wireApi.configuration())) {
    return failure(res, "Энэ захиалгын QPay төлбөрийг Wire checkout-оор нээнэ үү.", 409);
  }
  if (current?.invoice_id) return success(res, { paymentStatus: "pending", qrImage: current.qr_image });
  if (current) return failure(res, "Нэхэмжлэхийг шалгаж байна. Дэлгүүртэй холбогдоно уу.", 409);
  db.prepare("INSERT INTO payments(order_id, amount) VALUES (?, ?)").run(row.id, row.total);
  try {
    const invoice = await qpay.createInvoice(row);
    db.prepare("UPDATE payments SET invoice_id = ?, qr_image = ? WHERE order_id = ?")
      .run(invoice.invoiceId, invoice.qrImage, row.id);
    success(res, { paymentStatus: "pending", qrImage: invoice.qrImage }, 201);
  } catch (error) {
    console.error("QPay invoice status unknown:", row.order_number, error.message);
    failure(res, "Нэхэмжлэхийн төлөв тодорхойгүй байна. Дэлгүүртэй холбогдоно уу.", 502);
  }
});

async function verifyPayment(orderId) {
  const payment = db.prepare("SELECT * FROM payments WHERE order_id = ?").get(orderId);
  if (!payment) return "unpaid";
  if (payment.status === "paid") return "paid";
  if (!payment.invoice_id || !qpay.isConfigured()) return "pending";
  if (!await qpay.isPaid(payment.invoice_id, payment.amount)) return "pending";
  db.prepare("UPDATE payments SET status = 'paid', paid_at = CURRENT_TIMESTAMP WHERE order_id = ? AND status = 'pending'").run(orderId);
  return "paid";
}

app.post("/api/orders/payment/check", lookupLimit, async (req, res) => {
  res.set("Cache-Control", "no-store");
  const row = authorizedOrder(req.body);
  if (!row) return failure(res, "Захиалгын дугаар эсвэл утас тохирохгүй байна.", 404);
  if (row.payment_method !== "wire") return success(res, { paymentStatus: await verifyPayment(row.id) });
  try {
    return success(res, await wire.check(row.id));
  } catch (error) {
    return wireFailure(res, error);
  }
});

app.get("/api/payments/qpay/callback", lookupLimit, async (req, res) => {
  const row = db.prepare("SELECT id FROM orders WHERE order_number = ?").get(text(req.query.order));
  if (!row) return failure(res, "Захиалга олдсонгүй.", 404);
  await verifyPayment(row.id);
  res.sendStatus(200);
});

// ======================================
// НӨӨЦ ХАСАХ, СЭРГЭЭХ
// ======================================

const allowedStatuses = [
  "Шинэ",
  "Баталгаажсан",
  "Хүргэлтэд гарсан",
  "Дууссан",
  "Цуцлагдсан"
];

app.patch(
  "/api/orders/:orderNumber/status",
  requireAdmin,
  (req, res) => {
    const orderNumber = text(req.params.orderNumber);
    const status = text(req.body?.status);

    if (!allowedStatuses.includes(status)) {
      return failure(res, "Захиалгын төлөв буруу.");
    }

    try {
      const updated = transaction(() => {
        const order = db.prepare(`
          SELECT * FROM orders WHERE order_number = ?
        `).get(orderNumber);

        if (!order) throw new Error("ORDER_NOT_FOUND");
        const payment = db.prepare("SELECT status FROM payments WHERE order_id = ?").get(order.id);
        const wirePayment = wire.latest(order.id);
        if (["Шинэ", "Цуцлагдсан"].includes(status) && status !== order.status &&
            (payment || wire.isActive(wirePayment?.payment_status))) {
          throw new Error("PAYMENT_EXISTS");
        }
        if (["Хүргэлтэд гарсан", "Дууссан"].includes(status) && status !== order.status &&
            (payment?.status === "pending" || (order.payment_method === "wire" && payment?.status !== "paid"))) {
          throw new Error("PAYMENT_PENDING");
        }

        if (order.status === "Цуцлагдсан" &&
            status !== "Цуцлагдсан") {
          throw new Error("CANCELLED_ORDER");
        }

        if (
          order.status === "Дууссан" &&
          status !== "Дууссан"
        ) {
          throw new Error("COMPLETED_ORDER");
        }

        const needsStock =
          ["Баталгаажсан", "Хүргэлтэд гарсан", "Дууссан"]
            .includes(status);

        if (needsStock && !order.stock_deducted) {
          changeOrderStock(db, order.id, true, "Захиалга баталгаажсан");
        }

        if (!needsStock && order.stock_deducted) {
          const reason = status === "Цуцлагдсан" ? "Захиалга цуцлагдсан" : "Захиалга шинэ төлөвт буцсан";
          changeOrderStock(db, order.id, false, reason);
        }

        const deducted = Number(needsStock);

        db.prepare(`
          UPDATE orders
          SET status = ?, stock_deducted = ?
          WHERE id = ?
        `).run(status, deducted, order.id);

        if (order.status !== status) audit(req, "Захиалгын төлөв сольсон", orderNumber);
        return { orderNumber, status };
      });

      success(res, {
        message: "Захиалгын төлөв шинэчлэгдлээ.",
        ...updated
      });
    } catch (error) {
      console.error("Төлөвийн алдаа:", error.message);

      const messages = {
        PAYMENT_EXISTS: "QPay нэхэмжлэхтэй захиалгыг өөрчлөхөөс өмнө төлбөрийг тулгана уу.",
        PAYMENT_PENDING: "QPay төлбөр баталгаажихыг хүлээнэ үү.",
        ORDER_NOT_FOUND: "Захиалга олдсонгүй.",
        CANCELLED_ORDER: "Цуцлагдсан захиалгыг дахин идэвхжүүлэхгүй.",
        COMPLETED_ORDER: "Дууссан захиалгын төлөвийг өөрчлөхгүй.",
        LEGACY_ORDER: "Хуучин захиалгад бүтээгдэхүүний ID байхгүй.",
        INSUFFICIENT_STOCK: "Нөөц хүрэлцэхгүй байна."
      };

      failure(
        res,
        messages[error.message] || "Төлөв шинэчлэхэд алдаа гарлаа.",
        messages[error.message] ? 409 : 500
      );
    }
  }
);

// ======================================
// НӨӨЦИЙН ТҮҮХ
// ======================================

app.get(
  "/api/admin/stock-movements",
  requireAdmin,
  (req, res) => {
    try {
      const movements = db.prepare(`
        SELECT
          sm.*,
          p.name AS product_name
        FROM stock_movements sm
        JOIN products p ON p.id = sm.product_id
        ORDER BY sm.id DESC
        LIMIT 200
      `).all();

      success(res, { movements });
    } catch (error) {
      console.error(error);
      failure(res, "Нөөцийн түүх уншихад алдаа гарлаа.", 500);
    }
  }
);

// ======================================
// АЛДААНЫ БОЛОВСРУУЛАЛТ
// ======================================

app.get("/api/admin/reports", requireAdmin, (req, res) => {
  const periods = { day: "%Y-%m-%d", month: "%Y-%m", year: "%Y" };
  const granularity = req.query.period || "month";
  if (!Object.hasOwn(periods, granularity)) return failure(res, "Тайлангийн хугацаа буруу.");
  const sales = db.prepare(`
    SELECT strftime(?, paid_at, '+8 hours') AS period,
      SUM(amount) AS total, COUNT(*) AS orders
    FROM payments WHERE status = 'paid'
    GROUP BY period ORDER BY period DESC LIMIT 60
  `).all(periods[granularity]);
  const topProducts = db.prepare(`
    SELECT i.product_name AS name, SUM(i.quantity) AS quantity, SUM(i.price * i.quantity) AS total
    FROM order_items i JOIN payments p ON p.order_id = i.order_id
    WHERE p.status = 'paid' GROUP BY i.product_name
    ORDER BY quantity DESC, total DESC LIMIT 10
  `).all();
  const { paidTotal } = db.prepare("SELECT COALESCE(SUM(amount), 0) AS paidTotal FROM payments WHERE status = 'paid'").get();
  const transactions = db.prepare(`
    SELECT o.order_number AS orderNumber, o.status AS deliveryStatus,
      COALESCE(p.status, w.payment_status, 'unpaid') AS paymentStatus,
      COALESCE(p.amount, w.payment_amount) AS amount, COALESCE(p.paid_at, w.paid_at) AS paidAt,
      COALESCE(w.payment_intent_id, p.invoice_id) AS invoiceReference,
      COALESCE(w.operator_charge_id, w.charge_id, p.invoice_id) AS reference
    FROM orders o
    LEFT JOIN payments p ON p.order_id = o.id
    LEFT JOIN wire_payments w ON w.id = (
      SELECT id FROM wire_payments WHERE order_id = o.id ORDER BY id DESC LIMIT 1
    )
    WHERE p.order_id IS NOT NULL OR w.id IS NOT NULL
    ORDER BY o.id DESC LIMIT 200
  `).all();
  success(res, { sales, topProducts, paidTotal, transactions });
});

app.get("/api/admin/audit", requireAdmin, (req, res) => {
  success(res, { entries: db.prepare("SELECT * FROM admin_audit ORDER BY id DESC LIMIT 200").all() });
});

app.use((req, res) => {
  failure(res, "API олдсонгүй.", 404);
});

app.use((error, req, res, next) => {
  if (error.type === "entity.parse.failed") return failure(res, "Хүсэлтийн мэдээлэл буруу байна.");
  if (error.type === "entity.too.large") return failure(res, "Хүсэлтийн хэмжээ хэт том байна.", 413);
  console.error("Server error:", req.method, req.route?.path, error.code || error.name);
  failure(res, "Серверийн алдаа гарлаа.", 500);
});

// ======================================
// СЕРВЕР АСААХ
// ======================================

const host = process.env.HOST || (onRender ? "0.0.0.0" : "127.0.0.1");
if (require.main === module) app.listen(PORT, host, () => {
  console.log("=================================");
  console.log("ОЙН ТАКСАЦИ ХХК");
  console.log(`Сервер: ${host}:${PORT}`);
  console.log("SQLite холбогдсон.");
  console.log("=================================");
});
module.exports = app;
