// js/core/api.js - Cliente HTTP centralizado para os webhooks do n8n

export const BASE_WEBHOOK_URL = "https://n8n.trufos.com.br/webhook";
const TOKEN_KEY = "trufos_erp_auth";

function obterHeadersAuth() {
  const headers = { "Content-Type": "application/json" };
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.token) {
        headers["X-ERP-Session"] = parsed.token;
      }
    }
  } catch {
    // ignora erro de parse
  }
  return headers;
}

function withTimestamp(endpoint) {
  const sep = endpoint.includes("?") ? "&" : "?";
  return `${BASE_WEBHOOK_URL}/${endpoint}${sep}_t=${Date.now()}`;
}

export async function apiGet(endpoint) {
  const response = await fetch(withTimestamp(endpoint), {
    cache: "no-store",
    headers: obterHeadersAuth(),
  });
  if (response.status === 401) {
    localStorage.removeItem(TOKEN_KEY);
    if (!window.location.pathname.endsWith("login.html")) {
      window.location.href = "login.html";
    }
  }
  if (!response.ok) {
    throw new Error(`Erro HTTP ${response.status} em GET ${endpoint}`);
  }
  return response.json();
}

export async function apiPost(endpoint, payload) {
  const response = await fetch(withTimestamp(endpoint), {
    method: "POST",
    cache: "no-store",
    headers: obterHeadersAuth(),
    body: JSON.stringify(payload),
  });
  if (response.status === 401) {
    localStorage.removeItem(TOKEN_KEY);
    if (!window.location.pathname.endsWith("login.html")) {
      window.location.href = "login.html";
    }
  }
  if (!response.ok) {
    throw new Error(`Erro HTTP ${response.status} em POST ${endpoint}`);
  }
  const text = await response.text();
  return text ? JSON.parse(text) : { ok: true };
}

export async function apiDelete(endpoint) {
  const response = await fetch(withTimestamp(endpoint), {
    method: "DELETE",
    cache: "no-store",
    headers: obterHeadersAuth(),
  });
  if (response.status === 401) {
    localStorage.removeItem(TOKEN_KEY);
    if (!window.location.pathname.endsWith("login.html")) {
      window.location.href = "login.html";
    }
  }
  if (!response.ok) {
    throw new Error(`Erro HTTP ${response.status} em DELETE ${endpoint}`);
  }
  return true;
}
