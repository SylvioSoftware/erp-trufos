// js/core/auth.js - Controle de Sessão e Autenticação do ERP Trufos

const TOKEN_KEY = "trufos_erp_auth";

function obterSessaoERP() {
  const authData = localStorage.getItem(TOKEN_KEY);
  if (!authData) return null;

  try {
    const session = JSON.parse(authData);
    const expiresAt = Number(session?.expiresAt || 0);
    if (
      session?.authenticated !== true ||
      typeof session?.token !== "string" ||
      session.token.length < 16 ||
      !expiresAt ||
      Date.now() > expiresAt
    ) {
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

function obterTokenERP() {
  const session = obterSessaoERP();
  return session?.token ? String(session.token).trim() : "";
}

function montarHeadersAuthERP(headersExtras = {}) {
  const headers = { ...headersExtras };
  const token = obterTokenERP();
  if (token) {
    headers["Authorization"] = token.startsWith("Bearer ")
      ? token
      : `Bearer ${token}`;
    headers["x-token"] = token;
  }
  return headers;
}

async function fetchAutenticadoERP(url, options = {}) {
  const headers = montarHeadersAuthERP(options.headers || {});
  const resp = await fetch(url, {
    ...options,
    headers,
    credentials: options.credentials ?? "include",
  });

  if (resp.status === 401) {
    encerrarSessaoERP();
  }
  return resp;
}

function verificarAutenticacao() {
  const session = obterSessaoERP();
  if (!session) {
    localStorage.removeItem(TOKEN_KEY);
    redirecionarParaLogin();
  }
}

function encerrarSessaoERP() {
  localStorage.removeItem(TOKEN_KEY);
  redirecionarParaLogin();
}

function redirecionarParaLogin() {
  if (!window.location.pathname.endsWith("login.html")) {
    window.location.href = "login.html";
  }
}

window.obterSessaoERP = obterSessaoERP;
window.obterTokenERP = obterTokenERP;
window.montarHeadersAuthERP = montarHeadersAuthERP;
window.fetchAutenticadoERP = fetchAutenticadoERP;
window.encerrarSessaoERP = encerrarSessaoERP;

verificarAutenticacao();
