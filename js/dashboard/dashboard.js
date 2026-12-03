// js/dashboard/dashboard.js - Painel de Gestão Operacional

import { apiGet } from "../core/api.js";

const STATUS_ENCERRADOS = new Set([
  "CONCLUIDA",
  "CONCLUÍDA",
  "CANCELADA",
  "CANCELADO",
]);

function normalizarStatusClasse(status) {
  return String(status || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
}

function extrairLista(resp, chavePossivel) {
  if (Array.isArray(resp)) return resp;
  if (resp && Array.isArray(resp[chavePossivel])) return resp[chavePossivel];
  if (resp && resp.data && Array.isArray(resp.data[chavePossivel]))
    return resp.data[chavePossivel];
  if (resp && Array.isArray(resp.data)) return resp.data;
  return [];
}

function formatarEquipamentoResumo(os) {
  if (os.equipamento) return os.equipamento;
  const partes = [os.equip_tipo, os.equip_fabricante, os.equip_modelo]
    .map((v) => String(v || "").trim())
    .filter(Boolean);
  const base = partes.join(" ");
  if (os.equip_numero_serie) {
    return base
      ? `${base} (S/N: ${os.equip_numero_serie})`
      : `S/N: ${os.equip_numero_serie}`;
  }
  return base || "—";
}

function montarOsAtivasFallback(listaOS) {
  return (listaOS || [])
    .filter(
      (os) =>
        !STATUS_ENCERRADOS.has(
          String(os.status || "")
            .trim()
            .toUpperCase(),
        ),
    )
    .map((os) => ({
      os_id: os.id ?? os.numero_os ?? "",
      cliente: os.cliente_razao_social || os.cliente || "—",
      equipamento: formatarEquipamentoResumo(os),
      status: os.status || "ABERTA",
    }));
}

function montarOrcamentosFallback(listaOS) {
  return (listaOS || [])
    .filter(
      (os) =>
        String(os.status || "")
          .trim()
          .toUpperCase()
          .includes("ORCAMENTO") ||
        String(os.status || "")
          .trim()
          .toUpperCase()
          .includes("ORÇAMENTO"),
    )
    .map((os) => ({
      os_id: os.id ?? os.numero_os ?? "",
      cliente: os.cliente_razao_social || os.cliente || "—",
      data_emissao: os.data_orcamento
        ? String(os.data_orcamento).slice(0, 10)
        : os.data_abertura
          ? String(os.data_abertura).slice(0, 10)
          : "—",
    }));
}

function renderizarManutencoes(manutencoes) {
  const tbodyManutencoes = document.getElementById("listaManutencoes");
  if (!tbodyManutencoes) return;

  if (Array.isArray(manutencoes) && manutencoes.length > 0) {
    tbodyManutencoes.innerHTML = manutencoes
      .map(
        (m) => `
        <tr class="clicavel" onclick="window.location.href='equipamentos.html?id=${m.equipamento_id || ""}'">
          <td>${m.cliente || "—"}</td>
          <td>${m.equipamento || "—"}</td>
          <td><span class="badge-status ${Number(m.diasRestantes) < 0 ? "badge-vencido" : "badge-alerta"}">${m.vencimento || "—"}</span></td>
        </tr>
      `,
      )
      .join("");
  } else {
    tbodyManutencoes.innerHTML = `<tr><td colspan="3" style="text-align: center; color: #999;">Nenhuma manutenção próxima.</td></tr>`;
  }
}

function renderizarOsFila(osAtivas) {
  const tbodyOsAberto = document.getElementById("listaOsAberto");
  if (!tbodyOsAberto) return;

  if (Array.isArray(osAtivas) && osAtivas.length > 0) {
    tbodyOsAberto.innerHTML = osAtivas
      .map((os) => {
        const osId = os.os_id ?? os.id ?? "";
        const statusTxt = os.status || "ABERTA";
        const clienteTxt = os.cliente || os.cliente_razao_social || "—";
        const equipTxt = os.equipamento || formatarEquipamentoResumo(os);
        return `
        <tr class="clicavel" onclick="abrirOS('${osId}')">
          <td><strong>#${osId}</strong></td>
          <td>${clienteTxt}<br><small style="color: #666;">${equipTxt}</small></td>
          <td><span class="badge-status status-${normalizarStatusClasse(statusTxt)}">${statusTxt}</span></td>
        </tr>
      `;
      })
      .join("");
  } else {
    tbodyOsAberto.innerHTML = `<tr><td colspan="3" style="text-align: center; color: #999;">Nenhuma OS aberta no momento.</td></tr>`;
  }
}

function renderizarOrcamentos(orcamentos) {
  const tbodyOrcamentos = document.getElementById("listaOrcamentos");
  if (!tbodyOrcamentos) return;

  if (Array.isArray(orcamentos) && orcamentos.length > 0) {
    tbodyOrcamentos.innerHTML = orcamentos
      .map((orc) => {
        const osId = orc.os_id ?? orc.id ?? "";
        return `
        <tr>
          <td><strong>#${osId}</strong><br><small>${orc.data_emissao || ""}</small></td>
          <td>${orc.cliente || orc.cliente_razao_social || "—"}</td>
          <td>
            <button class="btn-acao" title="Aprovar Orçamento" onclick="aprovarOrcamento('${osId}')">✅</button>
            <button class="btn-acao" title="Cancelar" onclick="cancelarOrcamento('${osId}')">❌</button>
          </td>
        </tr>
      `;
      })
      .join("");
  } else {
    tbodyOrcamentos.innerHTML = `<tr><td colspan="3" style="text-align: center; color: #999; padding: 20px;">Nenhum orçamento pendente.</td></tr>`;
  }
}

async function carregarDashboard() {
  let dados = {};
  try {
    const resp = await apiGet("erp-dashboard");
    dados = Array.isArray(resp) ? resp[0] || {} : resp?.data || resp || {};
  } catch (error) {
    console.warn(
      "Aviso ao consultar erp-dashboard, usando fallback de OS:",
      error,
    );
  }

  let manutencoes = extrairLista(dados, "manutencoes");
  let osAtivas = extrairLista(dados, "osAtivas").length
    ? extrairLista(dados, "osAtivas")
    : extrairLista(dados, "os_ativas");
  let orcamentos = extrairLista(dados, "orcamentos");

  if (!osAtivas.length || !orcamentos.length) {
    try {
      const respOS = await apiGet("os-listar");
      const listaOS = extrairLista(respOS, "ordens");
      if (!osAtivas.length) {
        osAtivas = montarOsAtivasFallback(listaOS);
      }
      if (!orcamentos.length) {
        orcamentos = montarOrcamentosFallback(listaOS);
      }
    } catch (errOS) {
      console.warn("Aviso ao carregar os-listar para o dashboard:", errOS);
    }
  }

  renderizarManutencoes(manutencoes);
  renderizarOsFila(osAtivas);
  renderizarOrcamentos(orcamentos);
}

window.abrirOS = (id) => {
  if (!id) return;
  window.location.href = `ordens-servico.html?id=${encodeURIComponent(id)}`;
};

window.aprovarOrcamento = (osId) => {
  if (
    confirm(
      `Deseja aprovar o orçamento da OS #${osId}? Ela passará para execução.`,
    )
  ) {
    alert(`OS #${osId} aprovada com sucesso!`);
    location.reload();
  }
};

window.cancelarOrcamento = (osId) => {
  const motivo = prompt(`Informe o motivo do cancelamento da OS #${osId}:`);
  if (motivo && motivo.trim() !== "") {
    alert(`OS #${osId} cancelada. Motivo: ${motivo}`);
    location.reload();
  }
};

window.addEventListener("DOMContentLoaded", () => {
  carregarDashboard();
});
