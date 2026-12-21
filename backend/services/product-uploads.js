const express = require("express");
const { createHash, randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

const uploadName = /^[a-f0-9]{64}\.(?:jpg|png|webp)$/;
const uploadLimit = 3 * 1024 * 1024;
const contentTypes = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

function createProductUploads(db, { remote, directory }) {
  if (!remote) {
    return {
      serve: express.static(directory, { index: false, immutable: true, maxAge: "1y" }),
      async put(name, buffer) {
        await fs.mkdir(directory, { recursive: true });
        const destination = path.join(directory, name);
        const temporary = destination + "." + randomUUID() + ".tmp";
        try {
          await fs.writeFile(temporary, buffer, { flag: "wx" });
          await fs.rename(temporary, destination);
        } finally {
          await fs.unlink(temporary).catch(error => { if (error.code !== "ENOENT") throw error; });
        }
      }
    };
  }

  const put = db.prepare("INSERT OR IGNORE INTO store_product_images(name, content) VALUES (?, ?)");
  const read = db.prepare("SELECT content FROM store_product_images WHERE name = ?");
  return {
    put(name, bytes) { put.run(name, bytes); },
    serve(req, res, next) {
      const name = req.path.slice(1);
      if (!["GET", "HEAD"].includes(req.method) || !uploadName.test(name)) return next();
      const tag = `"${name}"`;
      if (req.headers["if-none-match"] === tag) {
        res.set({ ETag: tag, "Cache-Control": "public, max-age=31536000, immutable" });
        return res.sendStatus(304);
      }
      const image = read.get(name);
      if (!image) return next();
      res.set({
        "Content-Type": contentTypes[name.split(".").at(-1)],
        "Cache-Control": "public, max-age=31536000, immutable",
        ETag: tag
      });
      return res.send(Buffer.from(image.content));
    }
  };
}

function imageName(bytes, extension) {
  return createHash("sha256").update(bytes).digest("hex") + "." + extension;
}

module.exports = { createProductUploads, imageName, uploadName, uploadLimit };
