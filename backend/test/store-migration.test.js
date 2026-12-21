const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { test } = require("node:test");
const { prepare, compareDestination } = require("../store-migration");
const { compareWire } = require("../reconcile-wire");
const { createProductUploads, imageName, uploadLimit } = require("../services/product-uploads");
const { connectTurso, openTursoStore } = require("../lib/turso-store");

test("v11 store snapshot preserves paid Wire history, customers and uploaded product images", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "store-import-test-"));
  t.after(() => {
    if (path.dirname(root) === path.resolve(os.tmpdir())) fs.rmSync(root, { recursive: true, force: true });
  });
  const source = path.join(root, "source.db");
  const destination = path.join(root, "prepared.db");
  Object.assign(process.env, { DB_PATH: source, STORE_BACKEND: "sqlite", STORE_DATA_ROOT: "", NODE_ENV: "test" });
  delete process.env.TURSO_DATABASE_URL;
  delete process.env.TURSO_AUTH_TOKEN;
  const db = require("../database");
  const image = Buffer.from("89504e470d0a1a0a00000000", "hex");
  const filename = imageName(image, "png");
  try {
    db.prepare("UPDATE products SET image = ? WHERE id = (SELECT MIN(id) FROM products)").run("/product-images/" + filename);
    db.exec(`
      INSERT INTO orders(id, order_number, customer_name, phone, email, address, total, payment_method)
        VALUES (41, 'MT-STORE-41', 'Fixture', '99112233', 'fixture@example.invalid', 'Fixture address', 4500, 'wire');
      INSERT INTO order_items(order_id, product_name, quantity, price) VALUES (41, 'Fixture tree', 1, 4500);
      INSERT INTO payments(order_id, provider, status, amount) VALUES (41, 'wire', 'paid', 4500);
      INSERT INTO wire_payments(order_id, attempt_key, payment_intent_id, payment_status, payment_amount,
        operator_id, return_url, charge_id) VALUES (41, 'fixture', 'pi_41', 'paid', 4500,
        'qpay', 'https://example.invalid', 'ch_41');
      INSERT INTO wire_webhook_events(event_id) VALUES ('evt_41');
      ALTER TABLE wire_payments DROP COLUMN checkout_mode;
      PRAGMA user_version = 11;
    `);
  } finally { db.close(); }

  const oldBytes = fs.readFileSync(source);
  const folder = path.join(root, "product-images");
  fs.mkdirSync(folder);
  assert.throws(() => prepare(source, folder, destination), /missing a referenced image/);
  assert.equal(fs.existsSync(destination), false);
  fs.writeFileSync(path.join(folder, filename), image);
  const report = prepare(source, folder, destination);
  assert.equal(report.orders, 1);
  assert.equal(report.images, 1);
  assert.equal(report.paid[0].amountMnt, 4500);
  assert.deepEqual(fs.readFileSync(source), oldBytes);
  assert.throws(() => prepare(source, folder, destination), /new destination/);

  const imported = new DatabaseSync(destination);
  try {
    assert.match(compareDestination(destination, imported).TURSO_IMPORT_ID, /^[a-f0-9]{64}$/);
    assert.equal(imported.prepare("SELECT checkout_mode FROM wire_payments").get().checkout_mode, "hosted");
    assert.deepEqual(Buffer.from(imported.prepare("SELECT content FROM store_product_images").get().content), image);
    const uploads = createProductUploads(imported, { remote: true });
    const received = {};
    const res = { set(headers) { Object.assign(received, headers); return this; }, send(bytes) { received.bytes = bytes; } };
    uploads.serve({ path: `/${filename}`, method: "GET", headers: {} }, res, () => assert.fail("Image not served"));
    assert.deepEqual(received.bytes, image);
    assert.equal(received["Content-Type"], "image/png");

    const intent = { id: "pi_41", status: "succeeded", amount: 4500, currency: "MNT",
      metadata: { order_number: "MT-STORE-41", attempt_key: "fixture" } };
    const charge = { id: "ch_41", status: "succeeded", amount: 4500, operator: "qpay", payment_intent: intent.id };
    const intents = new Map([[intent.id, intent]]);
    const charges = new Map([[charge.id, charge]]);
    const readOnly = new DatabaseSync(destination, { readOnly: true });
    try {
      assert.equal(compareWire(readOnly, intents, charges).readyForCutover, true);
      charge.amount = 1;
      assert.equal(compareWire(readOnly, intents, charges).mismatchedPaid, 1);
    } finally { readOnly.close(); }

    const original = path.join(root, "verified.db");
    fs.copyFileSync(destination, original);
    imported.exec("UPDATE orders SET customer_name = 'Wrong value' WHERE id = 41");
    assert.throws(() => compareDestination(original, imported), /Content differs in orders/);
  } finally { imported.close(); }
});

test("libSQL HTTP preserves synchronous transaction and upload semantics", { skip: !process.env.TURSO_TEST_URL }, () => {
  const importId = "a".repeat(64);
  Object.assign(process.env, { NODE_ENV: "test", TURSO_DATABASE_URL: process.env.TURSO_TEST_URL, TURSO_IMPORT_ID: importId });
  delete process.env.TURSO_AUTH_TOKEN;
  const remote = connectTurso();
  try {
    remote.exec(`
      CREATE TABLE store_import (id INTEGER PRIMARY KEY, schema_version INTEGER, import_id TEXT);
      CREATE TABLE store_product_images (name TEXT PRIMARY KEY, content BLOB NOT NULL);
      CREATE TABLE fixture_stock (id INTEGER PRIMARY KEY, quantity INTEGER NOT NULL);
      CREATE TABLE fixture_ledger (id INTEGER PRIMARY KEY, product INTEGER REFERENCES fixture_stock(id));
      INSERT INTO fixture_stock VALUES (1, 2);
    `);
    remote.prepare("INSERT INTO store_import VALUES (1, 12, ?)").run(importId);
  } finally { remote.close(); }

  const db = openTursoStore();
  try {
    db.exec("BEGIN IMMEDIATE");
    assert.equal(db.prepare("UPDATE fixture_stock SET quantity = quantity - ? WHERE id = ?").run(1, 1).changes, 1);
    assert.equal(db.prepare("SELECT quantity FROM fixture_stock WHERE id = ?").get(1).quantity, 1);
    db.exec("ROLLBACK");
    assert.equal(db.prepare("SELECT quantity FROM fixture_stock WHERE id = ?").get(1).quantity, 2);
    db.exec("BEGIN IMMEDIATE");
    assert.equal(Number(db.prepare("INSERT INTO fixture_ledger(product) VALUES (?)").run(1).lastInsertRowid), 1);
    db.exec("COMMIT");
    assert.throws(() => db.prepare("INSERT INTO fixture_ledger(product) VALUES (?)").run(999));

    const content = Buffer.alloc(uploadLimit, 33);
    const name = imageName(content, "webp");
    const uploads = createProductUploads(db, { remote: true });
    uploads.put(name, content);
    assert.deepEqual(Buffer.from(db.prepare("SELECT content FROM store_product_images WHERE name = ?").get(name).content), content);
  } finally { db.close(); }
});
