const fs = require("node:fs");
const path = require("node:path");

function storagePaths() {
  const storageRoot = process.env.STORE_DATA_ROOT;
  if (!storageRoot) {
    const database = path.resolve(process.env.DB_PATH || path.join(__dirname, "../mon_taksatsi.db"));
    return { database, uploads: path.resolve(process.env.UPLOAD_DIR || path.join(path.dirname(database), "product-images")) };
  }
  if (!path.isAbsolute(storageRoot) || !fs.existsSync(storageRoot)) throw new Error("Store data mount is unavailable");
  const root = fs.realpathSync(storageRoot);
  if (process.env.RENDER === "true" && process.platform === "linux") {
    const mounts = fs.readFileSync("/proc/self/mountinfo", "utf8").split("\n");
    const mounted = mounts.some(line => line.split(" ")[4] === root);
    if (!mounted) throw new Error("Render persistent disk is not mounted at STORE_DATA_ROOT");
  }
  const database = path.join(root, "mon_taksatsi.db");
  if (process.env.STORE_REQUIRE_EXISTING_DB === "1") {
    const existing = fs.lstatSync(database, { throwIfNoEntry: false });
    if (!existing?.isFile() || existing.size === 0) {
      throw new Error("Restore the existing store database before starting");
    }
  }
  return { database, uploads: path.join(root, "product-images") };
}

module.exports = { storagePaths };
