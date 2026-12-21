
const { DatabaseSync } = require("node:sqlite");
const path = require("node:path");
const fs = require("node:fs");
const { storagePaths } = require("./lib/storage");
const { usesTurso, openTursoStore, SUPPORTED_SCHEMA } = require("./lib/turso-store");
const { seedCatalog, reviseCatalogWarning, updateSalesCatalog, varyEstimatedStock } = require("./catalog-research.js");
const { installSpringCatalog } = require("./spring-catalog.js");

// ========================================
// МОН ТАКСАЦИ ХХК
// SQLite өгөгдлийн сангийн тохиргоо
// ========================================

if (usesTurso()) {
    module.exports = openTursoStore();
    return;
}

const dbPath = storagePaths().database;
const existingDatabase = fs.existsSync(dbPath);
const db = new DatabaseSync(dbPath);

// Гадаад түлхүүрийн холбоос
db.exec("PRAGMA foreign_keys = ON");

// Өгөгдлийн сангийн хүлээлтийн хугацаа
db.exec("PRAGMA busy_timeout = 5000");

const initialVersion = db.prepare("PRAGMA user_version").get().user_version;
if (existingDatabase && initialVersion < SUPPORTED_SCHEMA) {
    const backupDir = path.join(path.dirname(dbPath), "backups");
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    db.prepare("VACUUM INTO ?").run(path.join(backupDir, `before-v${initialVersion + 1}-${stamp}.db`));
}

db.exec(`
    CREATE TABLE IF NOT EXISTS revoked_admin_sessions (
        id TEXT PRIMARY KEY,
        expires_at INTEGER NOT NULL
    )
`);

// ========================================
// 1. БҮТЭЭГДЭХҮҮНИЙ ХҮСНЭГТ
// ========================================

db.exec(`
    CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        category TEXT,
        price INTEGER NOT NULL DEFAULT 0,
        stock INTEGER NOT NULL DEFAULT 0,
        description TEXT,
        image TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
`);

// ========================================
// 2. ЗАХИАЛГЫН ХҮСНЭГТ
// ========================================

db.exec(`
    CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_number TEXT NOT NULL UNIQUE,
        customer_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        address TEXT NOT NULL,
        note TEXT,
        total INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'Шинэ',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
`);

// ========================================
// 3. ЗАХИАЛГЫН БҮТЭЭГДЭХҮҮН
// ========================================

db.exec(`
    CREATE TABLE IF NOT EXISTS order_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        product_id INTEGER,
        product_name TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        price INTEGER NOT NULL DEFAULT 0,

        FOREIGN KEY (order_id)
            REFERENCES orders(id)
            ON DELETE CASCADE
    )
`);

// ========================================
// 4. ХУУЧИН ХҮСНЭГТИЙГ ШИНЭЧЛЭХ
// ========================================

// Байхгүй баганыг нэмэх.
// Байгаа багана болон өгөгдлийг өөрчлөхгүй.

function addColumnIfMissing(table, column, definition) {
    const allowedTables = ["products", "orders"];

    if (!allowedTables.includes(table)) {
        throw new Error("Зөвшөөрөгдөөгүй хүснэгт");
    }

    const columns = db.prepare(
        `PRAGMA table_info(${table})`
    ).all();

    const exists = columns.some(
        item => item.name === column
    );

    if (!exists) {
        db.exec(
            `ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`
        );

        console.log(
            `${table} хүснэгтэд ${column} багана нэмэгдлээ.`
        );
    }
}

// Захиалгын имэйл
addColumnIfMissing(
    "orders",
    "email",
    "TEXT"
);

// ========================================
// 5. МОДНЫ АРЧИЛГААНЫ МЭДЭЭЛЭЛ
// ========================================

const careColumns = [
    ["sunlight", "TEXT"],
    ["watering", "TEXT"],
    ["soil", "TEXT"],
    ["planting_step1", "TEXT"],
    ["planting_step2", "TEXT"],
    ["planting_step3", "TEXT"],
    ["planting_step4", "TEXT"],
    ["care_warning", "TEXT"]
];

for (const [column, definition] of careColumns) {
    addColumnIfMissing(
        "products",
        column,
        definition
    );
}

// ========================================
// 6. БҮТЭЭГДЭХҮҮНИЙ НЭМЭЛТ МЭДЭЭЛЭЛ
// ========================================

addColumnIfMissing(
    "products",
    "updated_at",
    "TEXT"
);

// ========================================
// 7. НӨӨЦИЙН ӨӨРЧЛӨЛТИЙН ТҮҮХ
// ========================================

db.exec(`
    CREATE TABLE IF NOT EXISTS stock_movements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL,
        order_id INTEGER,
        change_amount INTEGER NOT NULL,
        reason TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,

        FOREIGN KEY (product_id)
            REFERENCES products(id),

        FOREIGN KEY (order_id)
            REFERENCES orders(id)
    )
`);

// ========================================
// 8. ЗАХИАЛГЫН НӨӨЦИЙН ТӨЛӨВ
// ========================================

// Захиалгын нөөцийг давхар хасахаас
// хамгаалахад ашиглах багана.
// Нөөц хасах логикийг server.js-д хийнэ.

addColumnIfMissing(
    "orders",
    "stock_deducted",
    "INTEGER NOT NULL DEFAULT 0"
);

if (db.prepare("PRAGMA user_version").get().user_version < 1) {
    db.exec("BEGIN IMMEDIATE");
    try {
        for (const column of ["height", "age", "size", "packaging", "origin", "planting_season"]) {
            addColumnIfMissing("products", column, "TEXT");
        }
        addColumnIfMissing("products", "images_json", "TEXT NOT NULL DEFAULT '[]'");
        addColumnIfMissing("orders", "fulfillment", "TEXT NOT NULL DEFAULT 'delivery'");
        addColumnIfMissing("orders", "request_key", "TEXT");
        addColumnIfMissing("orders", "request_fingerprint", "TEXT");
        db.exec(`
            CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_request_key ON orders(request_key);
            CREATE TABLE IF NOT EXISTS payments (
                order_id INTEGER PRIMARY KEY REFERENCES orders(id),
                provider TEXT NOT NULL DEFAULT 'qpay',
                status TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'paid')),
                amount INTEGER NOT NULL CHECK (amount > 0),
                invoice_id TEXT UNIQUE,
                qr_image TEXT,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                paid_at TEXT
            );
            CREATE TABLE IF NOT EXISTS admin_audit (
                id INTEGER PRIMARY KEY,
                actor TEXT NOT NULL,
                action TEXT NOT NULL,
                target TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            UPDATE products SET category = 'Жимсгэний бут' WHERE name = 'Чацаргана';
        `);
        const defaults = require("./care-defaults.json");
        const updateCare = db.prepare(`
            UPDATE products SET
                sunlight = COALESCE(NULLIF(TRIM(sunlight), ''), ?),
                watering = COALESCE(NULLIF(TRIM(watering), ''), ?),
                soil = COALESCE(NULLIF(TRIM(soil), ''), ?),
                planting_step1 = COALESCE(NULLIF(TRIM(planting_step1), ''), ?),
                planting_step2 = COALESCE(NULLIF(TRIM(planting_step2), ''), ?),
                planting_step3 = COALESCE(NULLIF(TRIM(planting_step3), ''), ?),
                planting_step4 = COALESCE(NULLIF(TRIM(planting_step4), ''), ?),
                care_warning = COALESCE(NULLIF(TRIM(care_warning), ''), ?),
                planting_season = COALESCE(NULLIF(TRIM(planting_season), ''), ?)
            WHERE TRIM(name) = ?
        `);
        for (const item of defaults) {
            updateCare.run(item.sunlight, item.watering, item.soil, ...item.steps, item.warning, item.season, item.name);
        }
        db.exec("PRAGMA user_version = 1; COMMIT;");
    } catch (error) {
        db.exec("ROLLBACK");
        throw error;
    }
}

if (db.prepare("PRAGMA user_version").get().user_version < 10) {
    db.exec("BEGIN IMMEDIATE");
    try {
        const version = db.prepare("PRAGMA user_version").get().user_version;
        if (version < 2) {
            addColumnIfMissing("products", "catalog_reference_only", "INTEGER NOT NULL DEFAULT 0");
        }
        if (version < 4) {
            addColumnIfMissing("products", "merged_into", "INTEGER");
            seedCatalog(db);
            updateSalesCatalog(db);
        }
        if (version < 3) {
            reviseCatalogWarning(db);
        }
        if (version < 5) varyEstimatedStock(db);
        if (version < 6) {
            const updateHeight = db.prepare("UPDATE products SET height = ? WHERE TRIM(name) = ? AND merged_into IS NULL");
            updateHeight.run("40–60 см", "Гацуур");
            updateHeight.run("1.5–2.5 м", "Бургас");
        }
        if (version < 7) {
            db.prepare("UPDATE products SET height = ? WHERE TRIM(name) = ? AND merged_into IS NULL").run("80–150 см", "Агч");
        }
        if (version < 8) {
            addColumnIfMissing("products", "catalog_archived", "INTEGER NOT NULL DEFAULT 0");
            addColumnIfMissing("products", "catalog_offer", "TEXT");
        }
        if (version < 9) installSpringCatalog(db, version);
        if (version < 10) {
            db.exec(`
                UPDATE products
                SET price = CASE
                    WHEN json_extract(catalog_offer, '$.group') = 'blackcurrant'
                      AND json_extract(catalog_offer, '$.min') = 10000
                      AND json_extract(catalog_offer, '$.max') = 15000 THEN 12000
                    ELSE (json_extract(catalog_offer, '$.min') + json_extract(catalog_offer, '$.max')) / 2
                END
                WHERE catalog_archived = 0 AND merged_into IS NULL AND catalog_offer IS NOT NULL AND price = 0
            `);
        }
        db.exec("PRAGMA user_version = 10");
        db.exec("COMMIT");
    } catch (error) {
        db.exec("ROLLBACK");
        throw error;
    }
}

// Wire оролдлогын түүх болон webhook-ийг хуучин QPay бүртгэлээс тусад нь хадгална.
if (db.prepare("PRAGMA user_version").get().user_version < 11) {
    db.exec("BEGIN IMMEDIATE");
    try {
        addColumnIfMissing("orders", "payment_method", "TEXT NOT NULL DEFAULT 'offline'");
        db.exec(`
            CREATE TABLE IF NOT EXISTS wire_payments (
                id INTEGER PRIMARY KEY,
                order_id INTEGER NOT NULL REFERENCES orders(id),
                attempt_key TEXT NOT NULL UNIQUE,
                payment_intent_id TEXT UNIQUE,
                checkout_session_id TEXT UNIQUE,
                checkout_url TEXT,
                payment_status TEXT NOT NULL DEFAULT 'pending'
                    CHECK (payment_status IN ('pending', 'failed', 'paid', 'canceled', 'expired')),
                payment_amount INTEGER NOT NULL CHECK (payment_amount > 0),
                payment_method TEXT NOT NULL DEFAULT 'qpay',
                operator_id TEXT NOT NULL,
                return_url TEXT NOT NULL,
                reserved_for_wire INTEGER NOT NULL DEFAULT 0,
                charge_id TEXT UNIQUE,
                operator_charge_id TEXT,
                expires_at INTEGER,
                paid_at TEXT,
                created_at INTEGER NOT NULL DEFAULT (unixepoch())
            );
            CREATE INDEX IF NOT EXISTS wire_payment_order ON wire_payments(order_id, id);
            CREATE UNIQUE INDEX IF NOT EXISTS wire_one_active_payment ON wire_payments(order_id)
                WHERE payment_status IN ('pending', 'failed', 'paid');
            CREATE TABLE IF NOT EXISTS wire_webhook_events (
                event_id TEXT PRIMARY KEY,
                received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            PRAGMA user_version = 11;
        `);
        db.exec("COMMIT");
    } catch (error) {
        db.exec("ROLLBACK");
        throw error;
    }
}

// Өмнө үүсгэсэн нэхэмжлэл Wire-ийн төлбөрийн хуудсаар үргэлжилнэ.
if (db.prepare("PRAGMA user_version").get().user_version < 12) {
    db.exec(`
        BEGIN IMMEDIATE;
        ALTER TABLE wire_payments ADD COLUMN checkout_mode TEXT NOT NULL DEFAULT 'hosted'
            CHECK (checkout_mode IN ('direct', 'hosted'));
        PRAGMA user_version = 12;
        COMMIT;
    `);
}

// ========================================
// 9. ХАЙЛТЫН ИНДЕКСҮҮД
// ========================================

db.exec(`
    CREATE INDEX IF NOT EXISTS
    idx_products_name
    ON products(name)
`);

db.exec(`
    CREATE INDEX IF NOT EXISTS
    idx_products_category
    ON products(category)
`);

db.exec(`
    CREATE INDEX IF NOT EXISTS
    idx_orders_status
    ON orders(status)
`);

db.exec(`
    CREATE INDEX IF NOT EXISTS
    idx_order_items_order_id
    ON order_items(order_id)
`);

db.exec(`
    CREATE INDEX IF NOT EXISTS
    idx_stock_movements_product
    ON stock_movements(product_id)
`);

// ========================================
// 10. ӨГӨГДЛИЙН САНГ ШАЛГАХ
// ========================================

const productCount = db.prepare(
    "SELECT COUNT(*) AS total FROM products WHERE catalog_archived = 0 AND merged_into IS NULL"
).get();

const orderCount = db.prepare(
    "SELECT COUNT(*) AS total FROM orders"
).get();

console.log("--------------------------------");
console.log("ОЙН ТАКСАЦИ ХХК");
console.log("SQLite өгөгдлийн сан бэлэн.");
console.log(
    "Бүтээгдэхүүн:",
    productCount.total
);
console.log(
    "Захиалга:",
    orderCount.total
);
console.log("--------------------------------");

// Серверт ашиглуулах
module.exports = db;
