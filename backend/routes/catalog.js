const express = require("express");
const { createHash, randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { text, validInteger } = require("../lib/validation");
const { productFields, formatProduct, validateProduct, productValues } = require("../services/catalog");

// Каталогийн нийтийн болон админы API замуудыг Express-д бүртгэнэ.
function registerCatalogRoutes(app, { db, uploadDirectory, requireAdmin, rateLimit, transaction, audit, success, failure }) {
  app.post("/api/admin/product-images", requireAdmin, rateLimit(60, 60_000),
    express.raw({ type: ["image/jpeg", "image/png", "image/webp"], limit: "3mb" }), async (req, res) => {
      const buffer = req.body;
      if (!Buffer.isBuffer(buffer) || buffer.length < 12) return failure(res, "JPEG, PNG эсвэл WebP зураг оруулна уу.");
      let extension;
      if (req.is("image/jpeg") && buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) extension = "jpg";
      if (req.is("image/png") && buffer.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) extension = "png";
      if (req.is("image/webp") && buffer.toString("ascii", 0, 4) === "RIFF" &&
          buffer.toString("ascii", 8, 12) === "WEBP") extension = "webp";
      if (!extension) return failure(res, "Зургийн төрөл тохирохгүй байна.");
      const name = createHash("sha256").update(buffer).digest("hex") + "." + extension;
      await fs.mkdir(uploadDirectory, { recursive: true });
      const destination = path.join(uploadDirectory, name);
      const temporary = destination + "." + randomUUID() + ".tmp";
      try {
        await fs.writeFile(temporary, buffer, { flag: "wx" });
        await fs.rename(temporary, destination);
      } finally {
        await fs.unlink(temporary).catch(error => { if (error.code !== "ENOENT") throw error; });
      }
      success(res, { image: "/product-images/" + name }, 201);
    }
  );

  // ======================================
  // БҮТЭЭГДЭХҮҮН УНШИХ
  // ======================================

  app.get("/api/products", (req, res) => {
    try {
      const products = db.prepare(`
        SELECT product.*, (SELECT json_group_array(id) FROM products WHERE merged_into = product.id) AS merged_ids
        FROM products product WHERE product.merged_into IS NULL AND product.catalog_archived = 0 ORDER BY product.id DESC
      `).all();

      success(res, { products: products.map(formatProduct) });
    } catch (error) {
      console.error(error);
      failure(res, "Бүтээгдэхүүн уншихад алдаа гарлаа.", 500);
    }
  });

  app.get("/api/products/:id", (req, res) => {
    if (!validInteger(req.params.id, 1)) {
      return failure(res, "Бүтээгдэхүүний ID буруу.");
    }

    const product = db.prepare(`
      SELECT * FROM products
      WHERE id = (SELECT COALESCE(merged_into, id) FROM products WHERE id = ?)
      AND merged_into IS NULL AND catalog_archived = 0
    `).get(Number(req.params.id));

    if (!product) {
      return failure(res, "Бүтээгдэхүүн олдсонгүй.", 404);
    }

    const formatted = formatProduct(product);
    const variants = formatted.catalog_offer ? db.prepare(`
      SELECT * FROM products WHERE merged_into IS NULL AND catalog_archived = 0
      AND json_extract(catalog_offer, '$.group') = ? ORDER BY id
    `).all(formatted.catalog_offer.group).map(formatProduct) : [];
    success(res, { product: formatted, variants });
  });

  // ======================================
  // БҮТЭЭГДЭХҮҮН НЭМЭХ
  // ======================================

  app.post("/api/admin/products", requireAdmin, (req, res) => {
    const body = req.body || {};
    const error = validateProduct(body);

    if (error) return failure(res, error);

    try {
      const columns = productFields.join(", ");
      const placeholders = productFields.map(() => "?").join(", ");

      const result = transaction(() => {
        const created = db.prepare(`
        INSERT INTO products (${columns})
        VALUES (${placeholders})
        `).run(...productValues(body));
        audit(req, "Бүтээгдэхүүн нэмсэн", created.lastInsertRowid);
        return created;
      });

      success(res, {
        message: "Бүтээгдэхүүн нэмэгдлээ.",
        productId: Number(result.lastInsertRowid)
      }, 201);
    } catch (error) {
      console.error(error);
      failure(res, "Бүтээгдэхүүн нэмэхэд алдаа гарлаа.", 500);
    }
  });

  // ======================================
  // БҮТЭЭГДЭХҮҮН ЗАСАХ
  // ======================================

  app.put("/api/admin/products/:id", requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const body = req.body || {};

    if (!validInteger(id, 1)) {
      return failure(res, "ID буруу.");
    }

    const error = validateProduct(body);
    if (error) return failure(res, error);

    try {
      const assignments = productFields
        .map(field => `${field} = ?`)
        .join(", ");

      const result = transaction(() => {
        const oldProduct = db.prepare(`
          SELECT stock FROM products WHERE id = ? AND merged_into IS NULL
        `).get(id);

        if (!oldProduct) return null;

        const updated = db.prepare(`
          UPDATE products
          SET ${assignments},
              catalog_reference_only = CASE WHEN ? > 0 THEN 0 ELSE catalog_reference_only END,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(...productValues(body), Number(body.stock), id);

        const difference = Number(body.stock) - oldProduct.stock;

        if (difference !== 0) {
          db.prepare(`
            INSERT INTO stock_movements
            (product_id, change_amount, reason)
            VALUES (?, ?, ?)
          `).run(id, difference, text(body.stock_reason) || "Админ засвар");
        }

        audit(req, "Бүтээгдэхүүн зассан", id);
        return updated;
      });

      if (!result) {
        return failure(res, "Бүтээгдэхүүн олдсонгүй.", 404);
      }

      success(res, { message: "Бүтээгдэхүүн шинэчлэгдлээ." });
    } catch (error) {
      console.error(error);
      failure(res, "Бүтээгдэхүүн засахад алдаа гарлаа.", 500);
    }
  });

  // ======================================
  // БҮТЭЭГДЭХҮҮН УСТГАХ
  // ======================================

  app.delete("/api/admin/products/:id", requireAdmin, (req, res) => {
    const id = Number(req.params.id);

    if (!validInteger(id, 1)) {
      return failure(res, "ID буруу.");
    }

    try {
      const usedInOrders = db.prepare(`
        SELECT COUNT(*) AS total
        FROM order_items
        WHERE product_id = ?
      `).get(id).total;

      const usedInHistory = db.prepare(`
        SELECT COUNT(*) AS total
        FROM stock_movements
        WHERE product_id = ?
      `).get(id).total;

      if (usedInOrders > 0 || usedInHistory > 0) {
        return failure(
          res,
          "Энэ бүтээгдэхүүн захиалга эсвэл нөөцийн түүхтэй тул устгах боломжгүй.",
          409
        );
      }

      const result = db.prepare(`
        DELETE FROM products WHERE id = ? AND merged_into IS NULL
      `).run(id);

      if (result.changes === 0) {
        return failure(res, "Бүтээгдэхүүн олдсонгүй.", 404);
      }
      audit(req, "Бүтээгдэхүүн устгасан", id);

      success(res, { message: "Бүтээгдэхүүн устгагдлаа." });
    } catch (error) {
      console.error(error);
      failure(res, "Устгахад алдаа гарлаа.", 500);
    }
  });
}

module.exports = { registerCatalogRoutes };
