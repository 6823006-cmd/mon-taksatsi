export const ORDER_NUMBER = /^MT-[A-Z0-9-]{6,40}$/;
const LEGACY_KEY = "mon_taksatsi_server_order_numbers";
const HISTORY_KEY = "mon_taksatsi_order_access";
let activeCheckout;

export function savedOrders() {
  try {
    const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) || "[]");
    const history = new Map();
    for (const { number, token } of Array.isArray(saved) ? saved.filter(Boolean) : []) {
      if (typeof number === "string" && ORDER_NUMBER.test(number) && /^[a-f0-9]{64}$/.test(token)) {
        history.set(number, token);
      }
    }
    for (const number of Array.isArray(legacy) ? legacy : []) {
      if (typeof number === "string" && ORDER_NUMBER.test(number) && !history.has(number)) history.set(number, "");
    }
    return [...history].slice(0, 60).map(([number, token]) => ({ number, token }));
  } catch {
    return [];
  }
}

export function rememberOrder(number, token) {
  if (!ORDER_NUMBER.test(number) || !/^[a-f0-9]{64}$/.test(token)) return;
  try {
    const history = savedOrders().filter(entry => entry.token && entry.number !== number);
    localStorage.setItem(HISTORY_KEY, JSON.stringify([{ number, token }, ...history].slice(0, 60)));
  } catch {
    // Lookup by order number and phone remains available when storage is disabled.
  }
}

export async function checkoutKey(payload) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const fingerprint = Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("");
  const storageKey = "mon_taksatsi_checkout_attempt";
  if (activeCheckout?.fingerprint === fingerprint) return activeCheckout.key;
  try {
    const previous = JSON.parse(sessionStorage.getItem(storageKey) || "null");
    if (previous?.fingerprint === fingerprint && previous.key) {
      activeCheckout = previous;
      return previous.key;
    }
  } catch {
    // A fresh attempt can still be sent when storage is unavailable.
  }
  const key = crypto.randomUUID();
  activeCheckout = { key, fingerprint };
  try { sessionStorage.setItem(storageKey, JSON.stringify(activeCheckout)); } catch {}
  return key;
}

export function completeCheckout() {
  activeCheckout = null;
  try { sessionStorage.removeItem("mon_taksatsi_checkout_attempt"); } catch {}
}

