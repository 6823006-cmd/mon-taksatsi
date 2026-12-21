const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { storagePaths } = require("./lib/storage");
require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });

function verify(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const results = db.prepare("PRAGMA integrity_check").all();
    if (results.length !== 1 || Object.values(results[0])[0] !== "ok") throw new Error("SQLite integrity check failed");
    const foreignKeys = db.prepare("PRAGMA foreign_key_check").all();
    if (foreignKeys.length) throw new Error("SQLite foreign key check failed");
    return db.prepare("PRAGMA user_version").get().user_version;
  } finally {
    db.close();
  }
}

// Хэрэглэгчийн мэдээлэл хэвлэхгүйгээр эх сан, нөөц ба сэргээсэн санг тулгана.
function summarize(file) {
  const version = verify(file);
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const tables = ["products", "orders", "order_items", "payments", "wire_payments", "wire_webhook_events"];
    const counts = Object.fromEntries(tables.map(table => [table, db.prepare(`SELECT COUNT(*) AS total FROM ${table}`).get().total]));
    const { total } = db.prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE status = 'paid'").get();
    return { version, counts, paidAmountMnt: total };
  } finally {
    db.close();
  }
}

const [command, sourceArgument, destinationArgument] = process.argv.slice(2);
try {
  const source = sourceArgument ? path.resolve(sourceArgument) : storagePaths().database;
  if (!fs.existsSync(source)) throw new Error("SQLite source does not exist");
  if (command === "backup") {
    const directory = path.join(path.dirname(source), "backups");
    fs.mkdirSync(directory, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const destination = path.join(directory, `snapshot-${stamp}.db`);
    const db = new DatabaseSync(source, { readOnly: true });
    try {
      db.exec("PRAGMA busy_timeout = 5000");
      db.prepare("VACUUM INTO ?").run(destination);
    } finally {
      db.close();
    }
    console.log("Verified v" + verify(destination), destination);
  } else if (command === "verify" && sourceArgument) {
    console.log("Verified v" + verify(source), source);
  } else if (command === "summary") {
    console.log(JSON.stringify(summarize(source)));
  } else if (command === "restore-copy" && sourceArgument && destinationArgument) {
    const destination = path.resolve(destinationArgument);
    verify(source);
    fs.copyFileSync(source, destination, fs.constants.COPYFILE_EXCL);
    console.log("Restored and verified v" + verify(destination), destination);
  } else {
    throw new Error("Usage: node maintenance.js backup [database] | verify <backup> | summary [database] | restore-copy <backup> <new-file>");
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

