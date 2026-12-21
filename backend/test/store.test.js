
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { test } = require("node:test");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

test("store migration, authorization, fulfillment, checkout and payment", async t => {
  const testRoot = path.resolve(__dirname, "../backups");
  fs.mkdirSync(testRoot, { recursive: true });
  const dir = fs.mkdtempSync(path.join(testRoot, "test-"));
  const file = path.join(dir, "store.db");
  const old = new DatabaseSync(file);
  old.exec("CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT, price INTEGER, stock INTEGER, description TEXT, image TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
  old.prepare("INSERT INTO products(name,category,price,stock) VALUES ('Чацаргана','Moд',4500,3)").run();
  old.exec("ALTER TABLE products ADD COLUMN care_warning TEXT");
  old.prepare("INSERT INTO products(name, category, price, stock, care_warning) VALUES (?, ?, 0, 0, ?)")
    .run("Голт бор", "Гоёлын бут", "Цэцэглэхийн өмнө хүчтэй тайрах нь тухайн улирлын цэцгийн нахиа алдах шалтгаан болдог.");
  old.prepare("INSERT INTO products(name,category,price,stock) VALUES ('Чацаргана','Жимсгэний бут',4500,0)").run();
  old.close();
  const password = randomUUID();
  const secret = randomUUID() + randomUUID();
  Object.assign(process.env, {
    DB_PATH: file, NODE_ENV: "test", JWT_SECRET: secret, ORDER_ACCESS_SECRET: secret,
    ADMIN_USERNAME: "test-admin", ADMIN_PASSWORD_HASH: bcrypt.hashSync(password, 4),
    QPAY_MODE: "sandbox", QPAY_CLIENT_ID: "fixture", QPAY_CLIENT_SECRET: "fixture",
    QPAY_INVOICE_CODE: "FIXTURE", PUBLIC_BASE_URL: "https://shop.example.invalid",
    PAYMENTS_ENABLED: "1", WIRE_API_KEY: "", WIRE_WEBHOOK_SECRET: "",
    OIN_TAKSATSI_GMAIL_USER: "fixture@example.invalid", OIN_TAKSATSI_GMAIL_APP_PASSWORD: "fixture", OIN_TAKSATSI_ORDER_EMAIL: ""
  });

  const sent = [];
  const nodemailer = require("nodemailer");
  const originalTransport = nodemailer.createTransport;
  nodemailer.createTransport = () => ({ sendMail: async message => { sent.push(message); } });

  let invoices = 0;
  let paidRows = [];
  const nativeFetch = global.fetch;
  global.fetch = async function (input, options) {
    const target = new URL(input);
    if (target.hostname !== "merchant-sandbox.qpay.mn") return nativeFetch(input, options);
    if (target.pathname === "/v2/auth/token") {
      assert.equal(options.headers.Authorization, "Basic " + Buffer.from("fixture:fixture").toString("base64"));
      return Response.json({ access_token: "fake-merch", expires_in: Math.floor(Date.now() / 1000) + 900 });
    }
    const body = JSON.parse(options.body);
    assert.equal(options.headers.Authorization, "Bearer fake-merch");
    if (target.pathname === "/v2/invoice") {
      invoices++;
      assert.equal(body.amount, 30000);
      assert.match(body.callback_url, /^https:\/\/shop\.example\.invalid/);
      return Response.json({ invoice_id: "fixture-invoice", qr_image: "aGVsbG8=" });
    }
    if (target.pathname === "/v2/payment/check") {
      assert.equal(body.object_id, "fixture-invoice");
      return Response.json({ rows: paidRows });
    }
    throw new Error("Unexpected QPay request");
  };

  const app = require("../server");
  const db = require("../database");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    global.fetch = nativeFetch;
    nodemailer.createTransport = originalTransport;
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    db.close();
    if (path.dirname(dir) === testRoot) fs.rmSync(dir, { recursive: true, force: true });
  });

  const base = "http://127.0.0.1:" + server.address().port;
  async function call(endpoint, { token, body, key, method = body ? "POST" : "GET", origin } = {}) {
    const headers = {};
    if (token) headers.Authorization = "Bearer " + token;
    if (body) headers["Content-Type"] = "application/json";
    if (key) headers["Idempotency-Key"] = key;
    if (origin) headers.Origin = origin;
    const response = await fetch(base + endpoint, { method, headers, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, json: await response.json(), headers: response.headers };
  }

  assert.equal(db.prepare("PRAGMA user_version").get().user_version, 11);
  const before = fs.readdirSync(path.join(dir, "backups"));
  assert.equal(before.length, 1);
  const oldCopy = new DatabaseSync(path.join(dir, "backups", before[0]), { readOnly: true });
  assert.equal(oldCopy.prepare("PRAGMA user_version").get().user_version, 0);
  oldCopy.close();
  assert.equal((await call("/api/products/1")).status, 404);
  const seed = db.prepare("SELECT * FROM products WHERE id = 1").get();
  assert.equal(seed.category, "Жимсгэний бут");
  assert.ok(seed.planting_step4);
  assert.equal(seed.stock, 3);
  assert.equal(seed.price, 15000);
  const catalog = (await call("/api/products")).json.products;
  assert.equal(catalog.length, 22);
  assert.equal(new Set(catalog.map(product => product.catalog_offer.group)).size, 15);
  assert.equal(catalog.find(product => product.name === "Агч").height, "0.4–0.5 м");
  assert.ok(catalog.every(product => product.catalog_price.min > 0));
  assert.match(catalog.find(product => product.name === "Голт бор").care_warning, /цэцэглэж дууссаны дараа хөнгөн тайраарай/);
  const blackcurrant = catalog.find(product => product.name === "Үхрийн нүд");
  assert.equal(blackcurrant.catalog_price.min, 10000);
  assert.equal(blackcurrant.catalog_price.max, 15000);
  assert.equal(blackcurrant.height, "1.0–1.2 м");
  assert.equal(blackcurrant.price, 12000);
  assert.equal(blackcurrant.stock, 76);
  const larch = catalog.find(product => product.name === "Шинэс");
  const lilac = catalog.find(product => product.name === "Голт бор" && product.height === "0.6–1.2 м");
  assert.equal(lilac.catalog_price.max, 10000);
  assert.equal(lilac.price, 9000);
  const { variants } = (await call("/api/products/" + larch.id)).json;
  assert.deepEqual(variants.map(variant => [variant.height, variant.catalog_offer.min, variant.catalog_offer.max, variant.stock]), [
    ["0.15–0.25 м", 2500, 3500, 10], ["0.6–1.3 м", 50000, 70000, 10]
  ]);
  assert.equal(catalog.find(product => product.name === "Монос" && product.price === 30000).catalog_offer.bundle, 3);
  // Restore one legacy fixture for the merged-ID checkout coverage below.
  db.prepare("UPDATE products SET catalog_archived = 0 WHERE id = 1").run();
  assert.deepEqual((await call("/api/products")).json.products.find(product => product.id === 1).merged_product_ids, [3]);
  assert.equal((await call("/api/products/3")).json.product.id, 1);
  const page = await fetch(base).then(response => response.text());
  assert.match(page, /Ойн Таксаци/);
  assert.match(page, /store\.css/);
  assert.equal((await call("/api/products", { origin: "https://unlisted.example.invalid" })).headers.get("access-control-allow-origin"), null);
  assert.equal((await call("/api/products", { origin: "http://localhost:5500" })).headers.get("access-control-allow-origin"), "http://localhost:5500");

  for (const endpoint of ["/api/admin/orders", "/api/admin/reports", "/api/admin/audit", "/api/admin/session"]) {
    assert.equal((await call(endpoint)).status, 401);
  }
  assert.equal((await call("/api/admin/login", { body: { username: "test-admin", password: "incorrect" } })).status, 401);
  const login = await call("/api/admin/login", { body: { username: "test-admin", password } });
  assert.equal(login.status, 200);
  const { token } = login.json;
  assert.equal((await call("/api/admin/session", { token })).status, 200);
  const expired = jwt.sign({ role: "admin" }, secret, { expiresIn: -1 });
  assert.equal((await call("/api/admin/session", { token: expired })).status, 401);

  const image = fs.readFileSync(path.join(__dirname, "../../src/images/catalog/spruce-tree.webp"));
  const upload = body => fetch(base + "/api/admin/product-images", {
    method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "image/webp" }, body
  });
  assert.equal((await upload(Buffer.from("invalid jpg body"))).status, 400);
  const uploaded = await upload(image);
  assert.equal(uploaded.status, 201);
  const uploadedImage = (await uploaded.json()).image;
  const readableImage = await fetch(base + uploadedImage);
  assert.equal(readableImage.headers.get("content-type"), "image/webp");
  assert.deepEqual(Buffer.from(await readableImage.arrayBuffer()), image);

  const setupProduct = { name: "Гацуур", category: "гоёлын мод", price: 0, stock: 4, age: "2 жил",
    image: uploadedImage, images: ["./images/catalog/spruce-branch.webp"] };
  const added = await call("/api/admin/products", { token, body: setupProduct });
  assert.equal(added.status, 201);
  const secondId = added.json.productId;
  assert.equal((await call("/api/products/" + secondId)).json.product.images.length, 2);
  assert.equal((await call("/api/products/" + secondId)).json.product.age, "2 жил");
  const changed = await call("/api/admin/products/" + secondId, {
    token, method: "PUT", body: { ...setupProduct, stock: 5, stock_reason: "Туршилтын орлого" }
  });
  assert.equal(changed.status, 200);
  assert.equal((await call("/api/admin/stock-movements", { token })).json.movements[0].reason, "Туршилтын орлого");

  const customer = { name: "Туршилт", phone: "99112233", email: "test@example.invalid" };
  const payload = { customer, fulfillment: "pickup", items: [{ productId: 1, quantity: 1 }, { productId: 3, quantity: 1 }], expectedTotal: 30000 };
  assert.equal((await call("/api/orders", { body: payload })).status, 400);
  assert.equal((await call("/api/orders", { key: randomUUID(), body: { ...payload, fulfillment: "delivery" } })).status, 400);
  assert.equal((await call("/api/orders", { key: randomUUID(), body: { ...payload, expectedTotal: 8000 } })).status, 400);
  assert.equal((await call("/api/orders", { key: randomUUID(), body: { ...payload, items: [{ productId: 1, quantity: 4 }] } })).status, 400);
  assert.equal((await call("/api/orders", { key: randomUUID(), body: { ...payload, items: [{ productId: secondId, quantity: 1 }] } })).status, 400);

  const key = randomUUID();
  const copies = await Promise.all([
    call("/api/orders", { body: payload, key }), call("/api/orders", { body: payload, key })
  ]);
  assert.deepEqual(copies.map(result => result.status).sort(), [200, 201]);
  const order = copies[0].json.order;
  assert.equal(copies[1].json.order.orderNumber, order.orderNumber);
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, new RegExp(order.orderNumber));
  assert.equal((await call("/api/orders", { body: { ...payload, customer: { ...customer, name: "Өөр" } }, key })).status, 409);
  assert.equal((await call("/api/orders/" + order.orderNumber)).status, 401);

  const lookup = { orderNumber: order.orderNumber, phone: customer.phone };
  const authorized = { orderNumber: order.orderNumber, accessToken: order.accessToken };
  assert.equal((await call("/api/orders/lookup", { body: { ...lookup, phone: "99000000" } })).status, 404);
  const publicOrder = await call("/api/orders/lookup", { body: lookup });
  assert.equal(publicOrder.json.order.phone, undefined);
  assert.equal(publicOrder.json.order.fulfillment, "pickup");
  assert.ok(publicOrder.json.order.canCancel);
  assert.equal((await call("/api/orders/lookup", { body: authorized })).status, 200);
  assert.equal((await call("/api/orders/payment/invoice", { body: authorized })).status, 409);

  const confirmed = await call("/api/orders/" + order.orderNumber + "/status", {
    token, method: "PATCH", body: { status: "Баталгаажсан" }
  });
  assert.equal(confirmed.status, 200);
  assert.equal((await call("/api/products/1")).json.product.stock, 1);
  assert.equal((await call("/api/orders/cancel", { body: authorized })).status, 409);
  const invoiceResults = await Promise.all([
    call("/api/orders/payment/invoice", { body: authorized }), call("/api/orders/payment/invoice", { body: authorized })
  ]);
  assert.equal(invoices, 1);
  assert.ok(invoiceResults.some(result => result.status === 201));
  assert.equal((await call("/api/orders/payment/invoice", { body: authorized })).json.qrImage, "aGVsbG8=");
  assert.equal((await call("/api/orders/" + order.orderNumber + "/status", {
    token, method: "PATCH", body: { status: "Хүргэлтэд гарсан" }
  })).status, 409);
  paidRows = [{ payment_id: "a", payment_status: "PAID", payment_currency: "USD", payment_amount: "30000.00" }];
  assert.equal((await call("/api/orders/payment/check", { body: authorized })).json.paymentStatus, "pending");
  paidRows = [{ payment_id: "a", payment_status: "PAID", payment_currency: "MNT", payment_amount: "30000.00" }];
  assert.equal((await call("/api/orders/payment/check", { body: authorized })).json.paymentStatus, "paid");
  assert.equal((await call("/api/orders/payment/check", { body: authorized })).json.paymentStatus, "paid");
  const reports = await call("/api/admin/reports?period=day", { token });
  assert.equal(reports.json.sales[0].total, 30000);
  assert.equal(reports.json.topProducts[0].quantity, 2);

  const pickup = await call("/api/orders", { key: randomUUID(), body: {
    ...payload, items: [{ productId: 1, quantity: 1 }], expectedTotal: 15000
  } });
  assert.equal(pickup.status, 201);
  const cancelled = await call("/api/orders/cancel", { body: {
    orderNumber: pickup.json.order.orderNumber, accessToken: pickup.json.order.accessToken
  } });
  assert.equal(cancelled.json.order.status, "Цуцлагдсан");
  const [smallLarch, tallLarch] = variants;
  assert.equal(smallLarch.price, 3000);
  assert.equal(tallLarch.price, 60000);
  const larchOrder = { customer, fulfillment: "pickup", items: [{ productId: tallLarch.id, quantity: 1 }], expectedTotal: 60000 };
  assert.equal((await call("/api/orders", { key: randomUUID(), body: { ...larchOrder, expectedTotal: 55000 } })).status, 400);
  const placedLarch = await call("/api/orders", { key: randomUUID(), body: larchOrder });
  assert.equal(placedLarch.status, 201);
  const larchNumber = placedLarch.json.order.orderNumber;
  const larchHistory = await call("/api/orders/lookup", { body: { orderNumber: larchNumber, phone: customer.phone } });
  assert.match(larchHistory.json.order.items[0].name, /Шинэс · 0.6–1.3 м · Ил үндэстэй/);
  assert.equal((await call("/api/orders/" + larchNumber + "/status", {
    token, method: "PATCH", body: { status: "Баталгаажсан" }
  })).status, 200);
  assert.equal((await call("/api/products/" + tallLarch.id)).json.product.stock, tallLarch.stock - 1);
  assert.equal((await call("/api/products/" + smallLarch.id)).json.product.stock, smallLarch.stock);
  assert.ok((await call("/api/admin/audit", { token })).json.entries.length >= 4);
  assert.equal((await call("/api/admin/logout", { token, method: "POST" })).status, 200);
  assert.equal((await call("/api/admin/session", { token })).status, 401);
});

