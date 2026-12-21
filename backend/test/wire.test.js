const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { once } = require("node:events");
const { createHmac, randomUUID } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { DatabaseSync } = require("node:sqlite");
const bcrypt = require("bcryptjs");
const { storagePaths } = require("../lib/storage");

test("Wire QPay checkout, retries, webhook reconciliation and SQLite stock", async t => {
  const webhookLogs = [];
  t.mock.method(console, "info", (label, fields) => {
    if (label === "wire_webhook") webhookLogs.push(fields);
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wire-store-test-"));
  const secret = "whsec_fixture_only";
  const password = randomUUID();
  Object.assign(process.env, {
    DB_PATH: path.join(dir, "store.db"), NODE_ENV: "test",
    STORE_DATA_ROOT: "", STORE_REQUIRE_EXISTING_DB: "0", RENDER: "", UPLOAD_DIR: path.join(dir, "uploads"),
    JWT_SECRET: randomUUID() + randomUUID(), ORDER_ACCESS_SECRET: randomUUID() + randomUUID(),
    ADMIN_USERNAME: "wire-fixture", ADMIN_PASSWORD_HASH: bcrypt.hashSync(password, 4),
    PUBLIC_BASE_URL: "https://shop.example.invalid", PAYMENTS_ENABLED: "1", WIRE_API_KEY: "mock-key", WIRE_WEBHOOK_SECRET: secret,
    WIRE_QPAY_OPERATOR: "qpay", WIRE_QPAY_MODE: "hosted", QPAY_MODE: "",
    OIN_TAKSATSI_GMAIL_USER: "", OIN_TAKSATSI_GMAIL_APP_PASSWORD: ""
  });
  const nativeFetch = global.fetch;
  const intents = new Map();
  const sessions = new Map();
  const charges = new Map();
  const byKey = new Map();
  const confirmations = new Map();
  let loseIntentResponse = false;
  let loseSessionResponse = false;
  let loseConfirmResponse = false;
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
      const action = url.pathname.match(/^\/v1\/payment_intents\/([^/]+)\/(confirm|cancel)$/);
      if (action) {
        const [, id, operation] = action;
        const intent = intents.get(id);
        assert.ok(intent);
        assert.ok(![...sessions.values()].some(session => session.payment_intent === id));
        assert.equal(key, `${operation}-${intent.metadata.attempt_key}`);
        if (byKey.has(key)) return Response.json(byKey.get(key));
        assert.equal(intent.status, "requires_payment_method");
        if (operation === "confirm") {
          assert.equal(body.operator, "qpay");
          assert.equal(body.return_url, `https://shop.example.invalid/#/payment?order=${intent.metadata.order_number}`);
          confirmations.set(id, (confirmations.get(id) || 0) + 1);
          intent.status = "requires_action";
          intent.selected_operator = "qpay";
          intent.next_action = { type: "qr", qr: { text: "TEST ONLY - " + id, deeplinks: [
            { name: "Тест банк", link: "fixturebank://pay?invoice=" + id },
            { name: "Invalid", link: "javascript://example.invalid/run" }, null
          ] } };
        } else intent.status = "canceled";
        byKey.set(key, structuredClone(intent));
        if (operation === "confirm" && loseConfirmResponse) {
          loseConfirmResponse = false;
          throw new Error("fixture network timeout after invoice confirmation");
        }
        return Response.json(intent);
      }
      assert.equal(url.pathname, "/v1/checkout/sessions");
      sessionPosts++;
      assert.match(key, /^checkout-/);
      assert.equal(body.success_url, body.cancel_url);
      assert.equal(body.success_url, "https://shop.example.invalid/#/payment?order=" + intents.get(body.payment_intent).metadata.order_number);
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

  async function deliver(event, { signed = true, age = 0, tampered = false, signatureMissing = false } = {}) {
    const raw = JSON.stringify(event, null, 2);
    const time = Math.floor(Date.now() / 1000) - age;
    const signature = createHmac("sha256", secret).update(`${time}.${raw}`).digest("hex");
    const response = await fetch(base + "/api/webhooks/wire", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(!signatureMissing && { "WirePayment-Signature": `t=${time},v1=${signed ? signature : "0".repeat(64)}` })
      },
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
  process.env.WIRE_QPAY_MODE = "direct";
  const starts = await Promise.all([start(auth), start(auth)]);
  process.env.WIRE_QPAY_MODE = "hosted";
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
  assert.equal((await call("/api/orders/lookup", auth)).body.order.receipt.transactionId, charge.operator_charge_id);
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

  process.env.WIRE_QPAY_MODE = "direct";
  await t.test("Direct QPay invoice recovers from a lost response and only verified payments enter revenue", async () => {
    db.prepare("UPDATE products SET stock = 1 WHERE id = ?").run(productId);
    const order = await create();
    loseConfirmResponse = true;
    assert.equal((await start(order)).status, 502);
    const responses = await Promise.all([check(order), check(order)]);
    const intent = [...intents.values()].findLast(entry => entry.metadata.order_number === order.orderNumber);
    for (const response of responses) {
      assert.equal(response.status, 200);
      assert.match(response.body.qrImageUrl, /^data:image\/png;base64,/);
      assert.deepEqual(response.body.bankLinks, [{ name: "Тест банк", url: "fixturebank://pay?invoice=" + intent.id }]);
      assert.equal(response.body.checkoutUrl, undefined);
    }
    assert.equal(confirmations.get(intent.id), 1);
    assert.equal((await call("/api/orders/lookup", order)).body.order.receipt, undefined);
    assert.equal((await call("/api/admin/reports?period=year", null, { token })).body.paidTotal, 9000);
    settle(intent);
    assert.equal((await check(order)).body.paymentStatus, "paid");
    const report = (await call("/api/admin/reports?period=year", null, { token })).body;
    assert.equal(report.paidTotal, 13500);
    assert.equal(report.transactions.find(row => row.orderNumber === order.orderNumber).invoiceReference, intent.id);
    assert.equal(stock(), 0);
    assert.equal(sessions.size, 4);
  });

  if (process.env.PLAYWRIGHT_MODULE) {
    db.prepare("UPDATE products SET stock = 3 WHERE id = ?").run(productId);
    const { chromium } = require(process.env.PLAYWRIGHT_MODULE);
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
      await page.addInitScript(() => {
        const showModal = HTMLDialogElement.prototype.showModal;
        window.legacyCheckoutModalCount = 0;
        HTMLDialogElement.prototype.showModal = function () {
          if (this.querySelector("#mt-order-success-title")) window.legacyCheckoutModalCount++;
          return showModal.call(this);
        };
      });
      await page.route("https://pay.wire.mn/**", route => route.abort());
      const screenshotDir = process.env.PAYMENT_SCREENSHOTS_DIR;
      async function screenshot(file) {
        if (!screenshotDir) return;
        fs.mkdirSync(screenshotDir, { recursive: true });
        await page.screenshot({ path: path.join(screenshotDir, file), fullPage: true, animations: "disabled" });
      }
      await page.goto(base + "/#/products");
      const numbers = [];
      for (let index = 0; index < 3; index++) {
        await page.evaluate(({ product, inventory, stale }) => {
          localStorage.setItem("mon_taksatsi_cart", JSON.stringify([
            { id: product, name: "Тест мод", price: 4500, quantity: 1, stock: inventory }
          ]));
          if (stale) sessionStorage.setItem("mon_taksatsi_pending_success",
            JSON.stringify({ orderNumber: stale, paymentMethod: "wire", total: 4500 }));
        }, { product: productId, inventory: 3 - index, stale: numbers.at(-1) });
        await page.goto(base + "/#/checkout");
        const method = page.getByLabel("Төлбөрийн хэлбэр");
        await method.waitFor();
        assert.equal(await method.inputValue(), "wire");
        await page.getByLabel("Захиалгаа авах хэлбэр").selectOption("pickup");
        await page.getByLabel("Овог, нэр").fill(customer.name);
        await page.getByLabel("Утасны дугаар").fill(customer.phone);
        await page.getByLabel("Имэйл хаяг").fill(customer.email);
        if (!index) {
          await screenshot("checkout-desktop.png");
          await page.setViewportSize({ width: 768, height: 1024 });
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
          await screenshot("checkout-tablet.png");
          await page.setViewportSize({ width: 390, height: 844 });
        }
        const submitted = page.waitForResponse(response => response.url().endsWith("/api/orders") && response.request().method() === "POST");
        const invoiceOpened = page.waitForResponse(response => response.url().endsWith("/api/orders/payment/checkout"));
        await page.getByRole("button", { name: "QPay-ээр төлөх" }).click();
        const orderResponse = await submitted;
        assert.equal(orderResponse.status(), 201);
        const { order } = await orderResponse.json();
        assert.equal(order.paymentMethod, "wire");
        numbers.push(order.orderNumber);
        await page.waitForURL(base + "/#/payment?order=" + order.orderNumber);
        assert.equal((await invoiceOpened).status(), 200);
        await page.getByRole("img", { name: "QPay төлбөрийн QR код" }).waitFor();
        assert.equal(await page.evaluate(() => window.legacyCheckoutModalCount), 0);
        assert.equal(await page.locator(".mt-order-dialog[open]").count(), 0);
        assert.equal(await page.evaluate(() => sessionStorage.getItem("mon_taksatsi_pending_success")), null);
        assert.equal(await page.locator("[data-payment-state=paid]").count(), 0);
        assert.equal((await page.locator('.mt-payment-steps [aria-current="step"]').textContent()).trim(), "QPay төлбөр");
        assert.equal(await page.locator(".mt-payment-steps li:last-child .fa-check").count(), 0);
        if (!index) await screenshot("checkout-direct-payment-mobile.png");
        if (!index && screenshotDir) {
          await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
          await screenshot("payment-dark-mobile.png");
          await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
        }
        await page.locator(".mt-payment-banks summary").click();
        assert.match(await page.getByRole("link", { name: "Тест банк" }).getAttribute("href"), /^fixturebank:/);
        await page.reload();
        await page.getByRole("img", { name: "QPay төлбөрийн QR код" }).waitFor();
        assert.equal(await page.locator("[data-payment-state=paid]").count(), 0);
        if (!index) await screenshot("payment-pending-mobile.png");
        let intent = [...intents.values()].findLast(entry => entry.metadata.order_number === order.orderNumber);
        if (!index) {
          intent.status = "requires_payment_method";
          assert.equal(await deliver(wireEvent("payment_failed", intent)), 204);
          await page.getByRole("button", { name: "Төлбөр шалгах" }).click();
          await page.getByRole("heading", { name: "Төлбөр амжилтгүй" }).waitFor();
        } else {
          const expired = index === 2;
          intent.status = "canceled";
          if (expired) intent.expires_at = Math.floor(Date.now() / 1000) - 1;
          assert.equal(await deliver(wireEvent("canceled", intent)), 204);
          await page.getByRole("button", { name: "Төлбөр шалгах" }).click();
          await page.getByRole("heading", { name: expired ? "Төлбөрийн хугацаа дууссан" : "Төлбөр цуцлагдсан" }).waitFor();
        }
        const previous = intent.id;
        const retryOpened = page.waitForResponse(response => response.url().endsWith("/api/orders/payment/checkout"));
        await page.getByRole("button", { name: "Дахин төлөх" }).click();
        assert.equal((await retryOpened).status(), 200);
        await page.getByRole("img", { name: "QPay төлбөрийн QR код" }).waitFor();
        intent = [...intents.values()].findLast(entry => entry.metadata.order_number === order.orderNumber);
        assert.notEqual(intent.id, previous);
        assert.equal(confirmations.get(intent.id), 1);
        settle(intent);
        if (index) await page.getByRole("button", { name: "Төлбөр шалгах" }).click();
        await page.getByRole("heading", { name: "Төлбөр амжилттай төлөгдлөө!" }).waitFor();
        await page.reload();
        await page.getByRole("heading", { name: "Төлбөр амжилттай төлөгдлөө!" }).waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        if (!index) {
          await screenshot("receipt-mobile.png");
          await page.setViewportSize({ width: 1280, height: 900 });
          await screenshot("receipt-desktop.png");
          const downloading = page.waitForEvent("download");
          await page.getByRole("button", { name: "Баримт татах" }).click();
          assert.equal((await downloading).suggestedFilename(), `order-${order.orderNumber}.html`);
          await page.setViewportSize({ width: 390, height: 844 });
        }
      }
      assert.equal(new Set(numbers).size, 3);
      assert.equal(intents.size, 11);
      assert.equal(sessions.size, 4);
      assert.equal(stock(), 0);
      await page.getByRole("link", { name: "Захиалгын дэлгэрэнгүй харах" }).click();
      await page.locator(`[data-order="${numbers[2]}"]`).waitFor();
      assert.equal(await page.locator("[data-order]").count(), 3);
      await page.setViewportSize({ width: 1280, height: 900 });
      await screenshot("order-history.png");
      await page.goto(base + "/#/login");
      await page.locator("#admin-username").fill("wire-fixture");
      await page.locator("#admin-password").fill(password);
      await page.locator("#admin-login-form button[type=submit]").click();
      await page.getByRole("heading", { name: "Төлбөрийн тойм" }).waitFor();
      await screenshot("admin-payments.png");
      await page.locator('[data-admin-section="reports"]').click();
      const reportCSV = page.getByRole("button", { name: "Төлбөрийн дэлгэрэнгүй CSV" });
      await reportCSV.waitFor();
      await screenshot("admin-payment-report.png");
      const exportFile = page.waitForEvent("download");
      await reportCSV.click();
      const csv = fs.readFileSync(await (await exportFile).path(), "utf8");
      assert.match(csv, /Нэхэмжлэл/);
      assert.match(csv, /"4500"/);
      await page.goto(base + "/#/payment?order=MT-UNKNOWN");
      await page.getByRole("heading", { name: "Захиалга олдсонгүй" }).waitFor();
      await page.evaluate(({ orderNumber, accessToken }) => {
        const key = "mon_taksatsi_order_access";
        const history = JSON.parse(localStorage.getItem(key));
        localStorage.setItem(key, JSON.stringify([{ number: orderNumber, token: accessToken }, ...history]));
      }, outOfStock);
      await page.goto(base + "/#/payment?order=" + outOfStock.orderNumber + "&start=1");
      await page.getByRole("heading", { name: "Барааны үлдэгдэл хүрэлцэхгүй" }).waitFor();
      assert.equal((await call("/api/orders/cancel", outOfStock)).status, 200);
      await page.reload();
      await page.getByRole("heading", { name: "Захиалга цуцлагдсан" }).waitFor();
      const lookupMatcher = "**/api/orders/lookup";
      const lookup = Promise.withResolvers();
      await page.route(lookupMatcher, async route => { await lookup.promise; await route.abort(); });
      await page.goto(base + "/#/payment?order=" + numbers[0]);
      try {
        await page.getByRole("heading", { name: "Төлбөрийн мэдээлэл шалгаж байна" }).waitFor();
      } finally {
        lookup.resolve();
      }
      await page.getByRole("heading", { name: "Төлбөрийн мэдээлэл авахад алдаа гарлаа" }).waitFor();
      await page.unroute(lookupMatcher);
      await page.getByRole("button", { name: "Дахин шалгах" }).click();
      await page.getByRole("heading", { name: "Төлбөр амжилттай төлөгдлөө!" }).waitFor();
    } finally {
      await browser.close();
    }
  }

  await t.test("SQLite snapshot keeps orders, payment attempts and paid ledger entries", () => {
    const maintenance = path.join(__dirname, "..", "maintenance.js");
    const run = (...args) => execFileSync(process.execPath, [maintenance, ...args], { encoding: "utf8" });
    run("backup", process.env.DB_PATH);
    const backups = path.join(dir, "backups");
    const files = fs.readdirSync(backups).filter(name => /^snapshot-.*\.db$/.test(name));
    assert.equal(files.length, 1);
    const restoredPath = path.join(dir, "restored.db");
    run("restore-copy", path.join(backups, files[0]), restoredPath);
    run("verify", restoredPath);
    const summary = JSON.parse(run("summary", restoredPath));
    assert.deepEqual(summary, JSON.parse(run("summary", process.env.DB_PATH)));
    assert.ok(summary.paidAmountMnt > 0);
    const restored = new DatabaseSync(restoredPath, { readOnly: true });
    try {
      for (const table of ["orders", "order_items", "payments", "wire_payments", "wire_webhook_events", "products"]) {
        assert.deepEqual(restored.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all(),
          db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all(), table);
      }
      assert.ok(restored.prepare("SELECT COUNT(*) AS count FROM payments WHERE status = 'paid'").get().count > 0);
    } finally {
      restored.close();
    }
  });

  process.env.RENDER = "true";
  process.env.PAYMENTS_ENABLED = "0";
  assert.equal((await call("/api/payment-options")).body.wireQpay, false);
  assert.equal((await start(auth)).status, 503);
  delete process.env.WIRE_API_KEY;
  assert.equal(await deliver(verification), 200);
  assert.equal(await deliver(verification, { signatureMissing: true }), 400);
  assert.equal(await deliver(verification, { signed: false }), 400);
  assert.equal(await deliver(verification, { age: 301 }), 400);
  assert.equal(await deliver(verification, { tampered: true }), 400);
  assert.equal(await deliver(event), 404);
  process.env.WIRE_WEBHOOK_SECRET = "";
  assert.equal(await deliver(verification), 503);
  process.env.WIRE_WEBHOOK_SECRET = secret + "\n";
  assert.equal(await deliver(verification), 503);
  process.env.WIRE_WEBHOOK_SECRET = secret;
  delete process.env.PAYMENTS_ENABLED;
  assert.equal((await call("/api/payment-options")).body.wireQpay, false);
  assert.equal(await deliver(verification), 200);
  assert.deepEqual(webhookLogs.slice(-9).map(({ status, outcome }) => [status, outcome]), [
    [200, "verification_accepted"],
    [400, "signature_missing"],
    [400, "signature_mismatch"],
    [400, "timestamp_out_of_range"],
    [400, "signature_mismatch"],
    [404, "payments_disabled"],
    [503, "secret_missing"],
    [503, "secret_whitespace"],
    [200, "verification_accepted"]
  ]);
  for (const fields of webhookLogs) {
    assert.deepEqual(Object.keys(fields).sort(), ["outcome", "requestId", "status"]);
    assert.match(fields.requestId, /^[a-f0-9-]{36}$/);
  }
});

test("Persistent storage keeps a SQLite record and refuses an empty restore", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "wire-persistent-test-"));
  const variables = ["RENDER", "STORE_DATA_ROOT", "STORE_REQUIRE_EXISTING_DB"];
  const saved = new Map(variables.map(key => [key, process.env[key]]));
  try {
    Object.assign(process.env, { RENDER: "", STORE_DATA_ROOT: root, STORE_REQUIRE_EXISTING_DB: "1" });
    assert.throws(storagePaths, /Restore the existing store database/);
    fs.writeFileSync(path.join(root, "mon_taksatsi.db"), "");
    assert.throws(storagePaths, /Restore the existing store database/);
    process.env.STORE_REQUIRE_EXISTING_DB = "0";
    const first = new DatabaseSync(storagePaths().database);
    first.exec("CREATE TABLE fixture (status TEXT); INSERT INTO fixture VALUES ('paid')");
    first.close();
    process.env.STORE_REQUIRE_EXISTING_DB = "1";
    const restarted = new DatabaseSync(storagePaths().database);
    assert.equal(restarted.prepare("SELECT status FROM fixture").get().status, "paid");
    restarted.close();
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    if (path.dirname(root) === path.resolve(os.tmpdir())) fs.rmSync(root, { recursive: true, force: true });
  }
});
