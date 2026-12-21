const catalog = require("./spring-catalog.json");

function installSpringCatalog(db, previousVersion) {
  const careColumns = [
    "description", "image", "images_json", "sunlight", "watering", "soil", "planting_season",
    "planting_step1", "planting_step2", "planting_step3", "planting_step4", "care_warning"
  ];
  const previous = new Map(db.prepare(`
    SELECT TRIM(name) AS name, SUM(stock) AS stock
    FROM products WHERE merged_into IS NULL AND catalog_archived = 0 GROUP BY TRIM(name)
  `).all().map(row => [row.name, row.stock]));
  const previousCare = new Map(db.prepare(`
    SELECT TRIM(name) AS name, ${careColumns.join(", ")}
    FROM products WHERE merged_into IS NULL AND catalog_archived = 0 ORDER BY id
  `).all().map(row => [row.name, row]));
  const existingOffers = db.prepare(`
    SELECT id, height, packaging, price, catalog_offer
    FROM products WHERE catalog_archived = 0 AND merged_into IS NULL AND catalog_offer IS NOT NULL
    ORDER BY id
  `).all().map(row => ({ ...row, offer: JSON.parse(row.catalog_offer) }));
  if (previousVersion < 8) db.exec("UPDATE products SET catalog_archived = 1 WHERE catalog_archived = 0");
  const insert = db.prepare(`
    INSERT INTO products(name, category, height, packaging, price, stock, catalog_offer, ${careColumns.join(", ")})
    VALUES (?, ?, ?, ?, ?, ?, ?, ${careColumns.map(() => "?").join(", ")})
  `);
  const log = db.prepare("INSERT INTO stock_movements(product_id, change_amount, reason) VALUES (?, ?, ?)");
  const update = db.prepare(`
    UPDATE products
    SET name = ?, category = ?, height = ?, packaging = ?, price = ?, catalog_offer = ?
    WHERE id = ?
  `);

  for (const { key, name, category, bare = [], potted = [] } of catalog) {
    const variants = [...bare.map(row => ["Ил үндэстэй", row]), ...potted.map(row => ["Далд үндэстэй (бортоготой)", row])];
    const previousStock = previous.get(name);
    const estimate = previousStock ?? 20;
    const oldCare = previousCare.get(name);
    const care = careColumns.map(column => oldCare?.[column] ?? (column === "images_json" ? "[]" : null));
    const current = existingOffers.filter(row => row.offer.group === key);
    let remaining = estimate;
    variants.forEach(([root, [height, min, max, bundle = 1]], index) => {
      const estimateForVariant = Math.ceil(remaining / (variants.length - index));
      remaining -= estimateForVariant;
      const stock = bundle > 1 ? Math.floor(estimateForVariant / bundle) : estimateForVariant;
      const offer = JSON.stringify({ group: key, min, max, bundle });
      const sameRoot = current.filter(row => row.packaging === root);
      const match = sameRoot.find(row => row.height === height)
        || (variants.filter(([variantRoot]) => variantRoot === root).length === 1 ? sameRoot[0] : null);
      const storedPrice = match?.price;
      const price = min === max ? min : storedPrice >= min && storedPrice <= max ? storedPrice : 0;
      if (match) {
        update.run(name, category, height, root, price, offer, match.id);
        return;
      }
      const { lastInsertRowid } = insert.run(name, category, height, root, price, stock, offer, ...care);
      if (stock > 0) log.run(lastInsertRowid, stock, "2026 оны хаврын каталогийн түр тооцоолсон үлдэгдэл");
    });
  }
}

module.exports = { installSpringCatalog };
