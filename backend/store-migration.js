const { DatabaseSync } = require("node:sqlite");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { connectTurso, SUPPORTED_SCHEMA } = require("./lib/turso-store");
const { imageName, uploadName, uploadLimit } = require("./services/product-uploads");

const requiredTables = ["products", "orders", "order_items", "payments", "wire_payments", "wire_webhook_events"];
const quote = name => '"' + name.replaceAll('"', '""') + '"';
const hash = content => createHash("sha256").update(content).digest("hex");

function openSnapshot(file) {
  if (!file || !fs.statSync(file, { throwIfNoEntry: false })?.isFile() || fs.statSync(file).size === 0) {
    throw new Error("An existing SQLite snapshot is required");
  }
  return new DatabaseSync(file, { readOnly: true });
}

function verifyIntegrity(db) {
  const rows = db.prepare("PRAGMA integrity_check").all();
  if (rows.length !== 1 || Object.values(rows[0])[0] !== "ok" || db.prepare("PRAGMA foreign_key_check").get()) {
    throw new Error("SQLite integrity or foreign keys failed verification");
  }
}

function tablesOf(db) {
  return db.prepare(`SELECT name FROM sqlite_schema WHERE type = 'table'
    AND (name = 'sqlite_sequence' OR substr(name, 1, 7) <> 'sqlite_') ORDER BY name`).all().map(row => row.name);
}

function* inventoryRows(db, name, columns) {
  const selected = columns.map(quote).join(", ");
  if (name === "store_product_images") {
    // Нэг хариунд олон том BLOB багтаахгүйгээр зургийг файл бүрээр тулгана.
    const files = db.prepare("SELECT name FROM store_product_images ORDER BY name").all();
    const image = db.prepare(`SELECT ${selected} FROM store_product_images WHERE name = ?`);
    for (const { name: filename } of files) yield image.get(filename);
    return;
  }
  const ordered = columns.map((_, index) => index + 1).join(", ");
  yield* db.prepare(`SELECT ${selected} FROM ${quote(name)} ORDER BY ${ordered}`).iterate();
}

// Мөрийн тоо болон агуулгын хураангуйг тооцно. Хэрэглэгчийн мэдээлэл хэвлэхгүй.
function inventory(db, select = tablesOf(db).map(name => ({ name }))) {
  return select.map(({ name, columns = db.prepare(`PRAGMA table_info(${quote(name)})`).all().map(row => row.name) }) => {
    if (!columns.length) throw new Error(`Missing table ${name}`);
    const digest = createHash("sha256");
    let count = 0;
    for (const row of inventoryRows(db, name, columns)) {
      const fields = columns.map(column => {
        const value = row[column];
        return value instanceof ArrayBuffer || ArrayBuffer.isView(value)
          ? ["blob", hash(Buffer.from(value))] : [typeof value, String(value)];
      });
      digest.update(JSON.stringify(fields) + "\n");
      count++;
    }
    return { name, columns, count, digest: digest.digest("hex") };
  });
}

function totals(db) {
  const { orders } = db.prepare("SELECT COUNT(*) AS orders FROM orders").get();
  const paid = db.prepare(`SELECT provider, COUNT(*) AS count, COALESCE(SUM(amount), 0) AS amountMnt
    FROM payments WHERE status = 'paid' GROUP BY provider ORDER BY provider`).all();
  return { orders, paid };
}

function compareInventory(expected, actual) {
  for (let index = 0; index < expected.length; index++) {
    const left = expected[index];
    const right = actual[index];
    if (left.count !== right.count || left.digest !== right.digest) throw new Error(`Content differs in ${left.name}`);
  }
}

function filesFor(db, directory) {
  if (!directory || !fs.statSync(directory, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error("The product upload backup folder is required, even if empty");
  }
  const names = new Set();
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !uploadName.test(entry.name)) throw new Error("Unexpected entry in product upload backup");
    names.add(entry.name);
  }
  for (const row of db.prepare("SELECT image, images_json FROM products").iterate()) {
    for (const value of [row.image, row.images_json]) {
      for (const [, reference] of String(value || "").matchAll(/\/product-images\/([^"'\s/?#]+)/g)) {
        if (!names.has(reference)) throw new Error("Product upload backup is missing a referenced image");
      }
    }
  }
  return [...names].sort();
}

function prepare(sourcePath, directory, outputPath) {
  if (!outputPath || fs.existsSync(outputPath)) throw new Error("A new destination SQLite path is required");
  const source = openSnapshot(sourcePath);
  try {
    verifyIntegrity(source);
    const { user_version: version } = source.prepare("PRAGMA user_version").get();
    if (![11, SUPPORTED_SCHEMA].includes(version) || requiredTables.some(name => !tablesOf(source).includes(name))) {
      throw new Error("This is not a complete supported store snapshot");
    }
    const names = filesFor(source, directory);
    const original = inventory(source);
    source.prepare("VACUUM INTO ?").run(path.resolve(outputPath));
    const candidate = new DatabaseSync(outputPath);
    try {
      if (candidate.prepare("PRAGMA encoding").get().encoding !== "UTF-8") throw new Error("Turso import requires UTF-8");
      candidate.exec("PRAGMA page_size = 4096; PRAGMA auto_vacuum = NONE; VACUUM");
      if (candidate.prepare("PRAGMA journal_mode = WAL").get().journal_mode !== "wal") throw new Error("Could not enable WAL for Turso import");
      candidate.exec("PRAGMA foreign_keys = ON; BEGIN IMMEDIATE");
      if (version === 11) candidate.exec(`ALTER TABLE wire_payments ADD COLUMN checkout_mode TEXT NOT NULL DEFAULT 'hosted'
        CHECK (checkout_mode IN ('direct', 'hosted')); PRAGMA user_version = 12;`);
      candidate.exec(`
        CREATE TABLE store_product_images (name TEXT PRIMARY KEY, content BLOB NOT NULL);
        CREATE TABLE store_import (id INTEGER PRIMARY KEY CHECK (id = 1), schema_version INTEGER NOT NULL, import_id TEXT NOT NULL);
      `);
      const insert = candidate.prepare("INSERT INTO store_product_images(name, content) VALUES (?, ?)");
      for (const name of names) {
        const filename = path.join(directory, name);
        if (fs.statSync(filename).size > uploadLimit) throw new Error("A product image exceeds the store upload limit");
        const content = fs.readFileSync(filename);
        if (imageName(content, name.split(".").at(-1)) !== name) throw new Error("A product image checksum is incorrect");
        insert.run(name, content);
      }
      compareInventory(original, inventory(candidate, original));
      const importId = hash(JSON.stringify(inventory(candidate).filter(entry => entry.name !== "store_import")));
      candidate.prepare("INSERT INTO store_import VALUES (1, ?, ?)").run(SUPPORTED_SCHEMA, importId);
      verifyIntegrity(candidate);
      candidate.exec("COMMIT");
      if (candidate.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get().busy !== 0) throw new Error("Turso import WAL could not be checkpointed");
      return { prepared: true, ...totals(candidate), images: names.length, bytes: fs.statSync(outputPath).size };
    } finally { candidate.close(); }
  } finally { source.close(); }
}

function compareDestination(file, db) {
  const source = openSnapshot(file);
  try {
    verifyIntegrity(source);
    const marker = source.prepare("SELECT * FROM store_import WHERE id = 1").get();
    if (marker?.schema_version !== SUPPORTED_SCHEMA) throw new Error("Use the prepared migration snapshot");
    const targetSchema = db.prepare("SELECT type, sql FROM sqlite_schema WHERE name = ?");
    for (const entry of source.prepare(`SELECT type, name, sql FROM sqlite_schema
      WHERE sql IS NOT NULL AND substr(name, 1, 7) <> 'sqlite_'`).iterate()) {
      const target = targetSchema.get(entry.name);
      if (target?.type !== entry.type || target.sql !== entry.sql) throw new Error(`Schema differs in ${entry.name}`);
    }
    const expected = inventory(source);
    compareInventory(expected, inventory(db, expected));
    if (db.prepare("PRAGMA foreign_key_check").get()) throw new Error("Destination foreign keys failed verification");
    return { verified: true, ...totals(db), images: expected.find(entry => entry.name === "store_product_images").count,
      TURSO_IMPORT_ID: marker.import_id };
  } finally { source.close(); }
}

if (require.main === module) {
  const [command, file, images, output] = process.argv.slice(2);
  try {
    if (command === "prepare") console.log(JSON.stringify(prepare(file, images, output)));
    else if (command === "verify-turso") {
      const db = connectTurso();
      try { console.log(JSON.stringify(compareDestination(file, db))); } finally { db.close(); }
    } else throw new Error("Usage: store-migration.js prepare <source.db> <uploads-folder> <prepared.db> | verify-turso <prepared.db>");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { prepare, compareDestination, openSnapshot };
