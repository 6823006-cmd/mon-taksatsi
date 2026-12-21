function paymentsEnabled() {
  if (process.env.RENDER === "true") return process.env.PAYMENTS_ENABLED === "1";
  return process.env.PAYMENTS_ENABLED !== "0";
}

module.exports = { paymentsEnabled };
