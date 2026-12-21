const records = require("./catalog-research.json");

function catalogKey(value) {
  const key = String(value ?? "").trim().toLocaleLowerCase("mn-MN");
  return key === "улаалзагана" ? "улаалзгана" : key;
}

const byName = new Map(records.map(item => [catalogKey(item.name), item]));
const initialStock = 20;

function catalogPriceFor(name) {
  const item = byName.get(catalogKey(name));
  if (!item) return null;
  const { min, max, spec } = item.offers[0];
  return item.storePrice ? { min: item.storePrice, max: item.storePrice, spec } : { min, max, spec };
}

function seedCatalog(db) {
  const columns = [
    "description", "sunlight", "watering", "soil", "planting_season",
    "planting_step1", "planting_step2", "planting_step3", "planting_step4", "care_warning"
  ];
  const existing = db.prepare("SELECT id, name FROM products").all();
  const fillMissing = db.prepare(`
    UPDATE products SET ${columns.map(column => `${column} = COALESCE(NULLIF(TRIM(${column}), ''), ?)`).join(", ")}
    WHERE id = ?
  `);
  const insert = db.prepare(`
    INSERT INTO products (name, category, price, stock, catalog_reference_only, ${columns.join(", ")})
    VALUES (?, ?, ?, ?, 0, ${columns.map(() => "?").join(", ")})
  `);
  const activateReference = db.prepare(`
    UPDATE products
    SET price = COALESCE(NULLIF(price, 0), ?),
        stock = CASE WHEN stock = 0 THEN ? ELSE stock END,
        catalog_reference_only = 0
    WHERE id = ? AND COALESCE(price, 0) = 0 AND COALESCE(stock, 0) = 0
  `);

  for (const item of records) {
    const values = [item.description, item.sunlight, item.watering, item.soil, item.season, ...item.steps, item.warning];
    const { min, max = min } = catalogPriceFor(item.name);
    const price = Math.round((min + max) / 2);
    const lots = existing.filter(product => catalogKey(product.name) === catalogKey(item.name));
    if (!lots.length) insert.run(item.name, item.category, price, initialStock, ...values);
    for (const lot of lots) {
      fillMissing.run(...values, lot.id);
      activateReference.run(price, initialStock, lot.id);
    }
  }
}

function reviseCatalogWarning(db) {
  db.prepare("UPDATE products SET care_warning = ? WHERE TRIM(name) = ? AND TRIM(care_warning) = ?")
    .run(byName.get("голт бор").warning, "Голт бор",
      "Цэцэглэхийн өмнө хүчтэй тайрах нь тухайн улирлын цэцгийн нахиа алдах шалтгаан болдог.");
}

function updateSalesCatalog(db) {
  const seaBuckthorn = db.prepare(`
    SELECT id, stock FROM products
    WHERE TRIM(name) = 'Чацаргана' AND merged_into IS NULL
    ORDER BY id
  `).all();
  const [primary, ...duplicates] = seaBuckthorn;
  if (primary) {
    const stock = seaBuckthorn.reduce((total, product) => total + Number(product.stock || 0), 0);
    db.prepare("UPDATE products SET price = 15000, stock = ? WHERE id = ?").run(stock, primary.id);
    const redirectOrders = db.prepare("UPDATE order_items SET product_id = ? WHERE product_id = ?");
    const mergeProduct = db.prepare("UPDATE products SET merged_into = ?, stock = 0 WHERE id = ?");
    for (const duplicate of duplicates) {
      redirectOrders.run(primary.id, duplicate.id);
      mergeProduct.run(primary.id, duplicate.id);
    }
  }
  db.prepare("UPDATE products SET price = 30000 WHERE TRIM(name) = 'Гацуур' AND merged_into IS NULL").run();
}

function varyEstimatedStock(db) {
  const estimates = [
    ["Улиас", 35], ["Бургас", 113], ["Монос", 48], ["Агч", 50],
    ["Голт бор", 80], ["Шар хуайс", 64], ["Боролзгоно", 42],
    ["Үхрийн нүд", 76], ["Улаалзгана", 53], ["Улаалзагана", 53]
  ];
  const setStock = db.prepare(`
    UPDATE products
    SET stock = ?, updated_at = CURRENT_TIMESTAMP
    WHERE TRIM(name) = ? AND merged_into IS NULL AND stock = ?
      AND NOT EXISTS (SELECT 1 FROM stock_movements WHERE product_id = products.id)
    RETURNING id
  `);
  const log = db.prepare(`
    INSERT INTO stock_movements (product_id, change_amount, reason)
    VALUES (?, ?, 'Тооцоолсон эхний үлдэгдэл шинэчилсэн')
  `);
  for (const [name, stock] of estimates) {
    for (const { id } of setStock.all(stock, name, initialStock)) log.run(id, stock - initialStock);
  }
}

module.exports = { catalogPriceFor, seedCatalog, reviseCatalogWarning, updateSalesCatalog, varyEstimatedStock };
