const assert = require("node:assert/strict");
const { once } = require("node:events");
const { createHmac, randomUUID } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const bcrypt = require("bcryptjs");

test("Wire QPay checkout, retries, webhook reconciliation and SQLite stock", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wire-store-test-"));
  const secret = "whsec_fixture_only";
  const password = randomUUID();
  Object.assign(process.env, {
    DB_PATH: path.join(dir, "store.db"), NODE_ENV: "test",
    JWT_SECRET: randomUUID() + randomUUID(), ORDER_ACCESS_SECRET: randomUUID() + randomUUID(),
    ADMIN_USERNAME: "wire-fixture", ADMIN_PASSWORD_HASH: bcrypt.hashSync(password, 4),
    PUBLIC_BASE_URL: "https://shop.example.invalid", PAYMENTS_ENABLED: "1", WIRE_API_KEY: "mock-key", WIRE_WEBHOOK_SECRET: secret,
    WIRE_QPAY_OPERATOR: "qpay", QPAY_MODE: "", OIN_TAKSATSI_GMAIL_USER: "", OIN_TAKSATSI_GMAIL_APP_PASSWORD: ""
  });
  const nativeFetch = global.fetch;
  const intents = new Map();
  const sessions = new Map();
  const charges = new Map();
  const byKey = new Map();
  let loseIntentResponse = false;
  let loseSessionResponse = false;
  let intentPosts = 0;
  let sessionPosts = 0;
  global.fetch = async (input, options) => {
    const url = new URL(input);
    if (url.hostname === "127.0.0.1") return nativeFetch(input, options);
    assert.equal(url.origin, "https://api.wire.mn");
    assert.equal(options.headers.Authorization, "Bearer mock-key");
    if (options.method === "POST") {
      const key = options.headers["Idempotency-Key"];
      assert.ok(key);
      const body = JSON.parse(options.body);
      if (url.pathname === "/v1/payment_intents") {
        intentPosts++;
        assert.match(key, /^intent-/);
        assert.deepEqual(body.allowed_operators, ["qpay"]);
        assert.equal(body.currency, "MNT");
        assert.equal(body.amount, 4500);
        assert.match(body.metadata.order_number, /^MT-/);
        assert.deepEqual(Object.keys(body.metadata).sort(), ["attempt_key", "order_number"]);
        if (!byKey.has(key)) {
          const id = `pi_${intents.size + 1}`;
          const intent = { ...body, id, object: "payment_intent", status: "requires_payment_method",
            selected_operator: null, expires_at: Math.floor(Date.now() / 1000) + 3600 };
          intents.set(id, intent);
          byKey.set(key, intent);
        }
        if (loseIntentResponse) {
          loseIntentResponse = false;
          throw new Error("fixture network timeout after server created intent");
        }
        return Response.json(byKey.get(key));
      }
      assert.equal(url.pathname, "/v1/checkout/sessions");
      sessionPosts++;
      assert.match(key, /^checkout-/);
      assert.equal(body.success_url, body.cancel_url);
      assert.equal(body.success_url, "https://shop.example.invalid/#/orders?wire=" + intents.get(body.payment_intent).metadata.order_number);
      if (!byKey.has(key)) {
        const id = `cs_${sessions.size + 1}`;
        const session = { id, object: "checkout_session", payment_intent: body.payment_intent,
          status: "open", url: `https://pay.wire.mn/c/${id}` };
        sessions.set(id, session);
        byKey.set(key, session);
      }
      if (loseSessionResponse) {
        loseSessionResponse = false;
        throw new Error("fixture network timeout after server created session");
      }
      return Response.json(byKey.get(key));
    }
    if (url.pathname.startsWith("/v1/payment_intents/")) return Response.json(intents.get(url.pathname.split("/").at(-1)));
    if (url.pathname.startsWith("/v1/charges/")) return Response.json(charges.get(url.pathname.split("/").at(-1)));
    assert.equal(url.pathname, "/v1/charges");
    return Response.json({ data: [...charges.values()].filter(charge => charge.payment_intent === url.searchParams.get("payment_intent")) });
  };

  const app = require("../server");
  const db = require("../database");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    global.fetch = nativeFetch;
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  async function call(route, body, { token, key, method = body ? "POST" : "GET" } = {}) {
    const response = await fetch(base + route, {
      method,
      headers: {
        ...(body && { "Content-Type": "application/json" }),
        ...(token && { Authorization: "Bearer " + token }),
        ...(key && { "Idempotency-Key": key })
      },
      body: body ? JSON.stringify(body) : undefined
    });
    return { status: response.status, body: await response.json() };
  }

  async function deliver(event, { signed = true, age = 0, tampered = false } = {}) {
    const raw = JSON.stringify(event, null, 2);
    const time = Math.floor(Date.now() / 1000) - age;
    const signature = createHmac("sha256", secret).update(`${time}.${raw}`).digest("hex");
    const response = await fetch(base + "/api/webhooks/wire", {
      method: "POST",
      headers: { "Content-Type": "application/json", "WirePayment-Signature": `t=${time},v1=${signed ? signature : "0".repeat(64)}` },
      body: tampered ? raw + "\n" : raw
    });
    return response.status;
  }
  function wireEvent(type, intent, data = {}) {
    return {
      id: "evt_" + randomUUID().replaceAll("-", ""),
      object: "event", type: "payment_intent." + type, created: Math.floor(Date.now() / 1000),
      data: { id: intent.id, object: intent.object, amount: intent.amount, currency: intent.currency, status: intent.status, ...data }
    };
  }
  function settle(intent) {
    intent.status = "succeeded";
    intent.selected_operator = "qpay";
    const id = `ch_${charges.size + 1}`;
    const charge = { id, object: "charge", status: "succeeded", operator: "qpay",
      operator_charge_id: `qpay-ref-${charges.size + 1}`, payment_intent: intent.id, amount: intent.amount };
    charges.set(id, charge);
    return charge;
  }
  const productId = Number(db.prepare("INSERT INTO products(name, category, price, stock) VALUES ('Тест мод', 'Мод', 4500, 3)")
    .run().lastInsertRowid);
  const stock = () => db.prepare("SELECT stock FROM products WHERE id = ?").get(productId).stock;
  const customer = { name: "Тест", phone: "99112233", email: "test@example.invalid" };
  const orderPayload = { customer, fulfillment: "pickup", items: [{ productId, quantity: 1 }], paymentMethod: "wire" };
  async function create(overrides = {}) {
    const response = await call("/api/orders", { ...orderPayload, ...overrides }, { key: randomUUID() });
    assert.equal(response.status, 201);
    const { id, total, orderNumber, accessToken } = response.body.order;
    assert.equal(total, 4500);
    return { id, orderNumber, accessToken };
  }
  const start = auth => call("/api/orders/payment/checkout", auth);
  const check = auth => call("/api/orders/payment/check", auth);
  const auth = await create();
  assert.equal((await call("/api/payment-options")).body.wireQpay, true);
  assert.equal((await call("/api/orders", { ...orderPayload, expectedTotal: 1 }, { key: randomUUID() })).status, 400);
  assert.equal((await start({ orderNumber: auth.orderNumber, phone: "99000000" })).status, 404);

  loseSessionResponse = true;
  assert.equal((await start(auth)).status, 502);
  assert.equal(stock(), 2);
  const starts = await Promise.all([start(auth), start(auth)]);
  assert.ok(starts.every(response => response.status === 200 && response.body.checkoutUrl === "https://pay.wire.mn/c/cs_1"));
  assert.equal(intentPosts, 1);
  assert.equal(sessionPosts, 2);
  assert.equal(sessions.size, 1);
  assert.equal((await check(auth)).body.paymentStatus, "pending");
  assert.equal((await call("/api/orders/cancel", auth)).status, 409);
  assert.equal((await call("/api/orders/payment/invoice", auth)).status, 503);
  const verification = { id: "evt_verify", object: "event", type: "endpoint.verification", data: {} };
  assert.equal(await deliver(verification), 200);

  const firstIntent = intents.get("pi_1");
  const failed = wireEvent("payment_failed", firstIntent);
  assert.equal(await deliver(failed), 204);
  assert.equal((await check(auth)).body.paymentStatus, "failed");
  assert.equal((await start(auth)).body.checkoutUrl, "https://pay.wire.mn/c/cs_1");
  assert.equal(stock(), 2);

  const charge = settle(firstIntent);
  const event = wireEvent("succeeded", firstIntent, { charge: charge.id });
  assert.equal(await deliver(event, { signed: false }), 400);
  assert.equal(await deliver(event, { age: 301 }), 400);
  assert.equal(await deliver({ ...event, data: { ...event.data, amount: 1 } }), 400);
  assert.equal(await deliver({ ...event, data: { ...event.data, currency: "USD" } }), 400);
  const orderNumber = firstIntent.metadata.order_number;
  firstIntent.metadata.order_number = "MT-WRONG01";
  assert.equal(await deliver(event), 503);
  firstIntent.metadata.order_number = orderNumber;
  charge.amount = 1;
  assert.equal(await deliver(event), 503);
  charge.amount = 4500;
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM payments").get().count, 0);
  assert.deepEqual(await Promise.all([deliver(event), deliver(event)]), [204, 204]);
  assert.equal(await deliver({ ...event, id: "evt_distinct" }), 204);
  assert.equal((await check(auth)).body.paymentStatus, "paid");
  assert.equal((await start(auth)).body.checkoutUrl, undefined);
  assert.equal(stock(), 2);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM stock_movements WHERE order_id = ?").get(auth.id).count, 1);

  const login = await call("/api/admin/login", { username: "wire-fixture", password });
  assert.equal(login.status, 200);
  const token = login.body.token;
  const admin = await call("/api/orders/" + auth.orderNumber, null, { token });
  assert.equal(admin.body.order.payment.transactionId, "qpay-ref-1");
  assert.ok(admin.body.order.payment.paidAt);
  assert.equal((await call("/api/admin/reports?period=day", null, { token })).body.paidTotal, 4500);

  const second = await create();
  assert.equal((await start(second)).status, 200);
  const secondIntent = intents.get("pi_2");
  secondIntent.status = "canceled";
  assert.equal(await deliver(wireEvent("canceled", secondIntent)), 204);
  assert.equal((await check(second)).body.paymentStatus, "canceled");
  assert.equal(stock(), 2);
  assert.equal((await start(second)).status, 200);
  const thirdIntent = intents.get("pi_3");
  thirdIntent.status = "canceled";
  thirdIntent.expires_at = Math.floor(Date.now() / 1000) - 5;
  assert.equal((await check(second)).body.paymentStatus, "expired");
  assert.equal(stock(), 2);
  assert.equal((await call("/api/orders/cancel", second)).status, 200);

  const approved = await create({ paymentMethod: "offline" });
  assert.equal((await call("/api/orders/" + approved.orderNumber + "/status",
    { status: "Баталгаажсан" }, { method: "PATCH", token })).status, 200);
  assert.equal(stock(), 1);
  loseIntentResponse = true;
  assert.equal((await start(approved)).status, 502);
  assert.equal((await start(approved)).status, 200);
  assert.equal(intents.size, 4);
  assert.equal(stock(), 1);
  const approvedIntent = intents.get("pi_4");
  const approvedCharge = settle(approvedIntent);
  assert.equal((await check(approved)).body.paymentStatus, "paid");
  const lateWebhook = wireEvent("succeeded", approvedIntent, { charge: approvedCharge.id });
  lateWebhook.created -= 2;
  assert.equal(await deliver(lateWebhook), 204);
  assert.equal(db.prepare("SELECT paid_at FROM payments WHERE order_id = ?").get(approved.id).paid_at,
    new Date(lateWebhook.created * 1000).toISOString());
  assert.equal(stock(), 1);

  const outOfStock = await create();
  db.prepare("UPDATE products SET stock = 0 WHERE id = ?").run(productId);
  assert.equal((await start(outOfStock)).status, 409);
  assert.equal(intents.size, 4);
  assert.equal((await call("/api/admin/reports?period=day", null, { token })).body.paidTotal, 9000);

  if (process.env.PLAYWRIGHT_MODULE) {
    db.prepare("UPDATE products SET stock = 1 WHERE id = ?").run(productId);
    const { chromium } = require(process.env.PLAYWRIGHT_MODULE);
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
      await page.route("https://pay.wire.mn/**", route => route.fulfill({ contentType: "text/html", body: "<h1>Mock Wire checkout</h1>" }));
      await page.addInitScript(product => {
        if (location.hostname === "127.0.0.1" && !localStorage.getItem("wire-fixture-started")) {
          localStorage.setItem("wire-fixture-started", "1");
          localStorage.setItem("mon_taksatsi_cart", JSON.stringify([
            { id: product, name: "Тест мод", price: 4500, quantity: 1, stock: 1 }
          ]));
        }
      }, productId);
      await page.goto(base + "/#/checkout");
      await page.getByLabel("Захиалгаа авах хэлбэр").selectOption("pickup");
      await page.getByLabel("Төлбөрийн хэлбэр").selectOption("wire");
      await page.getByLabel("Овог, нэр").fill(customer.name);
      await page.getByLabel("Утасны дугаар").fill(customer.phone);
      await page.getByLabel("Имэйл хаяг").fill(customer.email);
      await page.getByRole("button", { name: "Захиалга илгээх" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      assert.match(await dialog.locator(".mt-wire-payment").textContent(), /4[,.\s]500/);
      await page.setViewportSize({ width: 1280, height: 900 });
      assert.equal(await dialog.getByRole("button", { name: "Төлбөр шалгах" }).isVisible(), true);
      await page.setViewportSize({ width: 390, height: 844 });
      const number = await dialog.locator("#mt-created-order-number").textContent();
      const opening = page.waitForResponse(response => response.url().endsWith("/api/orders/payment/checkout"));
      await dialog.getByRole("button", { name: "QPay төлөх" }).click();
      const opened = await opening;
      assert.equal(opened.status(), 200);
      await page.waitForURL("https://pay.wire.mn/c/cs_5");
      await page.getByRole("heading", { name: "Mock Wire checkout" }).waitFor();
      await page.goto(base + "/#/orders?wire=" + number);
      const card = page.locator("[data-order]").filter({ has: page.getByRole("heading", { name: number }) });
      await card.getByText(/Төлбөр хүлээгдэж байна/).waitFor();
      settle(intents.get("pi_5"));
      await card.getByRole("button", { name: "Төлбөр шалгах" }).click();
      await card.getByText(/Төлөгдсөн/).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert.equal(stock(), 0);
    } finally {
      await browser.close();
    }
  }

  process.env.RENDER = "true";
  process.env.PAYMENTS_ENABLED = "0";
  assert.equal((await call("/api/payment-options")).body.wireQpay, false);
  assert.equal((await start(auth)).status, 503);
  delete process.env.WIRE_API_KEY;
  assert.equal(await deliver(verification), 200);
  assert.equal(await deliver(verification, { signed: false }), 400);
  assert.equal(await deliver(verification, { age: 301 }), 400);
  assert.equal(await deliver(verification, { tampered: true }), 400);
  assert.equal(await deliver(event), 404);
  process.env.WIRE_WEBHOOK_SECRET = "";
  assert.equal(await deliver(verification), 400);
  process.env.WIRE_WEBHOOK_SECRET = secret;
  delete process.env.PAYMENTS_ENABLED;
  assert.equal((await call("/api/payment-options")).body.wireQpay, false);
  assert.equal(await deliver(verification), 200);
});
