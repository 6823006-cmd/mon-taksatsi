const SUPPORTED_SCHEMA = 12;

function usesTurso() {
  const backend = process.env.STORE_BACKEND || "sqlite";
  if (backend !== "sqlite" && backend !== "turso") throw new Error("Unknown STORE_BACKEND");
  if (backend === "sqlite" && (process.env.TURSO_DATABASE_URL || process.env.TURSO_AUTH_TOKEN)) {
    throw new Error("Set STORE_BACKEND=turso before using Turso credentials");
  }
  return backend === "turso";
}

// Шууд алсын санд бичдэг. Render-ийн локал хуулбар эсвэл түр сан үүсгэхгүй.
function connectTurso() {
  let url;
  try { url = new URL(process.env.TURSO_DATABASE_URL || "about:blank"); }
  catch { throw new Error("Invalid Turso connection settings"); }
  const cloud = ["libsql:", "https:"].includes(url.protocol) && url.hostname.endsWith(".turso.io");
  const localTest = process.env.NODE_ENV === "test" && url.protocol === "http:" && url.hostname === "127.0.0.1";
  const authToken = process.env.TURSO_AUTH_TOKEN;
  if ((!cloud && !localTest) || url.username || url.password || url.search || url.hash ||
      (cloud && (!authToken || url.port || (url.pathname && url.pathname !== "/")))) {
    throw new Error("Invalid Turso connection settings");
  }
  const Database = require("libsql");
  return new Database(url.href, { authToken, defaultQueryTimeout: 8000 });
}

function openTursoStore() {
  const db = connectTurso();
  try {
    const importId = process.env.TURSO_IMPORT_ID;
    const marker = db.prepare("SELECT schema_version, import_id FROM store_import WHERE id = 1").get();
    if (!/^[a-f0-9]{64}$/.test(importId || "") || marker?.schema_version !== SUPPORTED_SCHEMA || marker.import_id !== importId) {
      throw new Error("Verify the imported Turso database before deploying");
    }
    db.exec("PRAGMA foreign_keys = ON");
    if (db.prepare("PRAGMA foreign_keys").get()?.foreign_keys !== 1) throw new Error("Turso foreign keys are unavailable");
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

module.exports = { SUPPORTED_SCHEMA, usesTurso, connectTurso, openTursoStore };
