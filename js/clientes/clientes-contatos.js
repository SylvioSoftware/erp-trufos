// js/clientes/clientes-contatos.js - CRUD de Contatos vinculados ao Cliente

import { apiGet, apiPost, apiDelete } from "../core/api.js";

const contatosPorId = new Map();

export function verContatos(clienteId) {
  if (!clienteId) {
    alert("ID do cliente não identificado.");
    return;
  }
  document.getElementById("contato_cliente_id").value = clienteId;
  limparFormularioContato();
  document.getElementById("modalContatos").style.display = "flex";
  carregarContatos(clienteId);
}

export function fecharModalContatos() {
  document.getElementById("modalContatos").style.display = "none";
}

export function limparFormularioContato() {
  document.getElementById("contato_id").value = "";
  document.getElementById("contato_nome").value = "";
  document.getElementById("contato_departamento").value = "";
  document.getElementById("contato_telefone").value = "";
  document.getElementById("contato_email").value = "";
  const btnSalvar = document.getElementById("btnSalvarContato");
  if (btnSalvar) btnSalvar.textContent = "+ Adicionar";
}

export function mascaraTelefone(input) {
  let v = input.value.replace(/\D/g, "");
  if (v.length > 11) v = v.substring(0, 11);

  if (v.length > 6) {
    v = `(${v.substring(0, 2)}) ${v.substring(2, 7)}-${v.substring(7)}`;
  } else if (v.length > 2) {
    v = `(${v.substring(0, 2)}) ${v.substring(2)}`;
  } else if (v.length > 0) {
    v = `(${v}`;
  }
  input.value = v;
}

export async function carregarContatos(clienteId) {
  const tbody = document.getElementById("listaContatosTabela");
  if (!tbody) return;

  if (!clienteId) {
    tbody.innerHTML =
      '<tr><td colspan="5" style="text-align: center; padding: 15px; color: #dc2626;">Cliente inválido.</td></tr>';
    return;
  }

  tbody.innerHTML =
    '<tr><td colspan="5" style="text-align: center; padding: 15px;">Buscando contatos...</td></tr>';

  try {
    const dados = await apiGet(
      `contatos-listar?cliente_id=${encodeURIComponent(clienteId)}`,
    );
    const rawLista = Array.isArray(dados) ? dados : dados.data || [];
    const lista = rawLista.filter(
      (c) =>
        c &&
        c.id &&
        (c.cliente_id === undefined ||
          c.cliente_id === null ||
          Number(c.cliente_id) === Number(clienteId)),
    );

    contatosPorId.clear();
    lista.forEach((c) => contatosPorId.set(Number(c.id), c));

    if (lista.length > 0) {
      tbody.innerHTML = lista
        .map(
          (c) => `
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 10px;"><strong>${c.nome}</strong></td>
            <td style="padding: 10px;">${c.departamento || "-"}</td>
            <td style="padding: 10px;">${c.telefone || "-"}</td>
            <td style="padding: 10px;">${c.email || "-"}</td>
            <td style="padding: 10px; text-align: center; white-space: nowrap;">
              <button type="button" onclick="preencherEdicaoContato(${Number(c.id)})" title="Editar" style="background: none; border: none; cursor: pointer; font-size: 16px; margin-right: 5px;">✏️</button>
              <button type="button" onclick="excluirContato(${Number(c.id)}, ${Number(clienteId)})" title="Remover" style="background: none; border: none; cursor: pointer; font-size: 16px;">🗑️</button>
            </td>
          </tr>
        `,
        )
        .join("");
    } else {
      tbody.innerHTML =
        '<tr><td colspan="5" style="text-align: center; padding: 15px; color: #64748b;">Nenhum contato cadastrado para este cliente.</td></tr>';
    }
  } catch (error) {
    console.error("Erro ao carregar contatos:", error);
    tbody.innerHTML =
      '<tr><td colspan="5" style="text-align: center; padding: 15px; color: #dc2626;">Erro ao carregar lista.</td></tr>';
  }
}

export function preencherEdicaoContato(contatoOrId) {
  const c =
    typeof contatoOrId === "object"
      ? contatoOrId
      : contatosPorId.get(Number(contatoOrId));
  if (!c) return;

  document.getElementById("contato_id").value = c.id;
  document.getElementById("contato_nome").value = c.nome || "";
  document.getElementById("contato_departamento").value = c.departamento || "";
  document.getElementById("contato_telefone").value = c.telefone || "";
  document.getElementById("contato_email").value = c.email || "";

  const btnSalvar = document.getElementById("btnSalvarContato");
  if (btnSalvar) btnSalvar.textContent = "💾 Atualizar";
}

export async function salvarContato() {
  const clienteId = document.getElementById("contato_cliente_id").value;
  const contatoId = document.getElementById("contato_id").value;
  const nome = document.getElementById("contato_nome").value.trim();

  if (!clienteId) {
    alert("ID do cliente não identificado.");
    return;
  }
  if (!nome) {
    alert("Informe o nome do contato.");
    return;
  }

  const payload = {
    id: contatoId ? parseInt(contatoId, 10) : undefined,
    cliente_id: parseInt(clienteId, 10),
    nome,
    departamento: document.getElementById("contato_departamento").value.trim(),
    telefone: document.getElementById("contato_telefone").value.trim(),
    email: document.getElementById("contato_email").value.trim(),
  };

  try {
    await apiPost("contato-salvar", payload);
    limparFormularioContato();
    await carregarContatos(clienteId);
  } catch (error) {
    console.error("Erro ao salvar contato:", error);
    alert("Erro ao salvar contato.");
  }
}

export async function excluirContato(id, clienteId) {
  if (!confirm("Remover este contato?")) return;

  try {
    await apiDelete(`contato-excluir?id=${encodeURIComponent(id)}`);
    await carregarContatos(clienteId);
  } catch (error) {
    console.error("Erro ao excluir contato:", error);
    alert("Erro ao remover contato.");
  }
}

window.verContatos = verContatos;
window.fecharModalContatos = fecharModalContatos;
window.limparFormularioContato = limparFormularioContato;
window.mascaraTelefone = mascaraTelefone;
window.carregarContatos = carregarContatos;
window.preencherEdicaoContato = preencherEdicaoContato;
window.salvarContato = salvarContato;
window.excluirContato = excluirContato;
