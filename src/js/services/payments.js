import { API_BASE } from "./api.js";

const moneyFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export const paymentMoney = amount => moneyFormat.format(Number(amount) || 0) + "\u00a0₮";
export const paymentLink = orderNumber => `#/payment?order=${encodeURIComponent(orderNumber)}`;

export const PAYMENT_LABELS = Object.freeze({
  unpaid: "Төлбөр бүртгэгдээгүй",
  pending: "Төлбөр хүлээгдэж байна",
  paid: "Төлөгдсөн",
  failed: "Төлбөр амжилтгүй",
  canceled: "Төлбөр цуцлагдсан",
  expired: "Төлбөрийн хугацаа дууссан"
});

export async function orderRequest(action, data) {
  let response;
  try {
    response = await fetch(`${API_BASE}/api/orders/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });
  } catch {
    throw new Error("Сервертэй холбогдож чадсангүй. Дахин оролдоно уу.");
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.success) {
    const error = new Error(result?.message || "Захиалгын мэдээлэл авахад алдаа гарлаа.");
    error.status = response.status;
    throw error;
  }
  return result;
}

export function openWireCheckout(value) {
  const url = new URL(value);
  if (url.origin !== "https://pay.wire.mn" || url.username || url.password ||
      !/^\/c\/cs_[a-z0-9_]+$/i.test(url.pathname) || url.search || url.hash) {
    throw new Error("Wire төлбөрийн холбоос буруу байна.");
  }
  location.assign(url.href);
}
