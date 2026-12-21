const localPreview = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) &&
  /^(4173|55\d\d)$/.test(location.port);

export const API_BASE = localPreview ? `http://${location.hostname}:3000` : "";

export function safeImageURL(value) {
  if (!value) return "";
  try {
    const upload = /^\/product-images\/[a-f0-9]{64}\.(?:webp|png|jpg)$/.test(value);
    const url = new URL(upload ? API_BASE + value : value, location.href);
    return url.protocol === "https:" || ((upload || url.origin === location.origin) && url.protocol === "http:")
      ? url.href : "";
  } catch {
    return "";
  }
}
