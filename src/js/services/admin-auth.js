import { API_BASE as API_URL } from "./api.js";
const TOKEN_KEY = "admin_token";
let verifiedToken = null;
let expiryTimer;

export function isAdminSignedIn() {
  return verifiedToken !== null;
}

function updateSession(token, expiresAt, expired = false) {
  clearTimeout(expiryTimer);

  if (token) {
    sessionStorage.setItem(TOKEN_KEY, token);
    expiryTimer = setTimeout(() => updateSession(null, null, true), expiresAt - Date.now());
  } else {
    sessionStorage.removeItem(TOKEN_KEY);
  }

  verifiedToken = token;
  window.dispatchEvent(new CustomEvent("admin-session-change", { detail: { expired } }));
}

export async function request(path, options = {}, auth = true) {
  const headers = new Headers(options.headers);
  const token = sessionStorage.getItem(TOKEN_KEY);

  if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");

  if (auth) {
    if (!token) throw new Error("Админ нэвтрэх шаардлагатай.");
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...options, headers });
  } catch {
    throw new Error("Сервертэй холбогдож чадсангүй. Дахин оролдоно уу.");
  }

  if (auth && [401, 403].includes(response.status) &&
      sessionStorage.getItem(TOKEN_KEY) === token) {
    updateSession(null, null, path !== "/api/admin/logout");
  }

  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.success) {
    throw new Error(data?.message || "Серверээс хариу авахад алдаа гарлаа.");
  }

  return data;
}

export async function verifyAdminSession() {
  const token = sessionStorage.getItem(TOKEN_KEY);
  if (!token) return false;

  try {
    const { expiresAt } = await request("/api/admin/session");
    if (sessionStorage.getItem(TOKEN_KEY) !== token) return isAdminSignedIn();
    updateSession(token, expiresAt);
    return true;
  } catch (error) {
    if (!sessionStorage.getItem(TOKEN_KEY)) return false;
    throw error;
  }
}

export async function signInAdmin(username, password) {
  const { token, expiresAt } = await request("/api/admin/login", {
    method: "POST",
    body: JSON.stringify({ username, password })
  }, false);

  updateSession(token, expiresAt);
}

export async function signOutAdmin() {
  const token = sessionStorage.getItem(TOKEN_KEY);
  try {
    await request("/api/admin/logout", { method: "POST" });
  } catch (error) {
    if (sessionStorage.getItem(TOKEN_KEY) === token && token) throw error;
  }
  if (sessionStorage.getItem(TOKEN_KEY) === token && token) updateSession(null);
}
