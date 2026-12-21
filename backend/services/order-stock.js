// Дуудагч SQLite transaction дотор захиалга болон барааны нөөцийг хамт шинэчилнэ.
function changeOrderStock(db, orderId, deduct, reason) {
  const items = db.prepare("SELECT product_id, quantity FROM order_items WHERE order_id = ?").all(orderId);
  if (deduct && !items.length) throw new Error("LEGACY_ORDER");

  const update = db.prepare(`
    UPDATE products SET stock = stock + ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND stock + ? >= 0
  `);
  const record = db.prepare(`
    INSERT INTO stock_movements(product_id, order_id, change_amount, reason) VALUES (?, ?, ?, ?)
  `);
  for (const item of items) {
    if (!item.product_id || !Number.isSafeInteger(item.quantity) || item.quantity < 1) {
      throw new Error("LEGACY_ORDER");
    }
    const change = deduct ? -item.quantity : item.quantity;
    if (update.run(change, item.product_id, change).changes !== 1) throw new Error("INSUFFICIENT_STOCK");
    record.run(item.product_id, orderId, change, reason);
  }
}

module.exports = { changeOrderStock };
