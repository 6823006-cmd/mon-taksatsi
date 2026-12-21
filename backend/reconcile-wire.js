const { openSnapshot } = require("./store-migration");

async function readAll(pathname, apiKey) {
  const prefix = pathname === "/v1/charges" ? /^ch_[a-z0-9_]+$/i : /^pi_[a-z0-9_]+$/i;
  const rows = new Map();
  const url = new URL(pathname, "https://api.wire.mn");
  url.searchParams.set("limit", "100");
  for (;;) {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${apiKey}` }, redirect: "error", signal: AbortSignal.timeout(10_000)
    });
    if (!response.ok) throw new Error(`Wire read failed with HTTP ${response.status}`);
    const { data, has_more: more } = await response.json();
    if (!Array.isArray(data) || typeof more !== "boolean") throw new Error("Unexpected Wire list response");
    for (const row of data) {
      if (!prefix.test(row?.id || "") || rows.has(row.id)) throw new Error("Invalid or repeated Wire list entry");
      rows.set(row.id, row);
    }
    if (!more) return rows;
    if (!data.length) throw new Error("Wire pagination returned an empty page");
    url.searchParams.set("starting_after", data.at(-1).id);
  }
}

// Wire серверийн GET мэдээлэл ба нөөц дэх төлөгдсөн бүртгэлийг хоёр талаас нь тулгана.
function compareWire(db, intents, charges) {
  const local = db.prepare(`SELECT w.*, o.order_number, p.amount AS ledger_amount,
    p.status AS ledger_status, p.provider AS ledger_provider
    FROM wire_payments w JOIN orders o ON w.order_id = o.id LEFT JOIN payments p ON p.order_id = o.id`).all();
  const localPaid = local.filter(row => row.payment_status === "paid");
  const recorded = new Set(localPaid.map(row => row.payment_intent_id));
  const unsettled = new Set(["new", "requires_payment_method", "requires_action", "requires_capture", "processing"]);
  const statusByKey = new Set(local.map(row => row.attempt_key));
  const related = [...intents.values()].filter(intent => statusByKey.has(intent.metadata?.attempt_key) ||
    /^MT-[A-Z0-9-]{6,40}$/.test(intent.metadata?.order_number || ""));
  const missingLedger = related.filter(intent => intent.status === "succeeded" && !recorded.has(intent.id));
  const pending = related.filter(intent => unsettled.has(intent.status));
  const mismatched = localPaid.filter(row => {
    const intent = intents.get(row.payment_intent_id);
    const charge = charges.get(row.charge_id);
    return row.ledger_amount !== row.payment_amount || row.ledger_status !== "paid" || row.ledger_provider !== "wire" ||
      intent?.status !== "succeeded" || intent.currency !== "MNT" || intent.amount !== row.payment_amount ||
      intent.metadata?.order_number !== row.order_number || intent.metadata?.attempt_key !== row.attempt_key ||
      charge?.status !== "succeeded" || charge.amount !== row.payment_amount || charge.operator !== row.operator_id ||
      charge.payment_intent !== row.payment_intent_id;
  });
  const { count: ledgerCount } = db.prepare("SELECT COUNT(*) AS count FROM payments WHERE provider = 'wire' AND status = 'paid'").get();
  const { count: unresolvedAttempts } = db.prepare(`SELECT COUNT(*) AS count FROM wire_payments
    WHERE payment_status IN ('pending', 'failed')`).get();
  const matched = !mismatched.length && !missingLedger.length && ledgerCount === localPaid.length;
  return { matched, localPaid: localPaid.length,
    paidAmountMnt: localPaid.reduce((sum, row) => sum + row.payment_amount, 0),
    missingLedger: missingLedger.length, mismatchedPaid: mismatched.length + Math.abs(ledgerCount - localPaid.length),
    unsettledWire: pending.length, unresolvedLocalAttempts: unresolvedAttempts,
    readyForCutover: matched && !pending.length && !unresolvedAttempts };
}

async function main() {
  const apiKey = process.env.WIRE_API_KEY;
  if (!apiKey || apiKey !== apiKey.trim()) throw new Error("Set the existing Wire project key securely in WIRE_API_KEY");
  const db = openSnapshot(process.argv[2]);
  try {
    const [intents, charges] = await Promise.all([readAll("/v1/payment_intents", apiKey), readAll("/v1/charges", apiKey)]);
    const result = compareWire(db, intents, charges);
    console.log(JSON.stringify(result));
    if (!result.readyForCutover) process.exitCode = 2;
  } finally { db.close(); }
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });

module.exports = { compareWire };
