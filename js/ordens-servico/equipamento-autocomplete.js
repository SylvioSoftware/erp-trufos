import { padronizarTexto } from "./modais/modal-cliente.js";

let renderizarVitrineRef = null;

function normalizarChave(v) {
  return String(v || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function extrairId(respJson) {
  const item = Array.isArray(respJson)
    ? respJson[0]
    : respJson?.data || respJson;
  return item?.id ? Number(item.id) : null;
}

export async function salvarEquipamentoNaHierarquia({
  endpoints,
  dadosEquipamento,
}) {
  const {
    salvarTipo,
    salvarMarca,
    salvarModelo,
    salvarParque,
    listarParque,
    listarTipos,
    listarMarcas,
    listarModelos,
  } = endpoints || {};

  if (!salvarParque) {
    throw new Error("Endpoint de salvar parque não configurado.");
  }

  const numeroSerie = String(dadosEquipamento.numero_serie || "").trim();
  const patrimonioTag = String(dadosEquipamento.patrimonio_tag || "").trim();

  if (!numeroSerie && !patrimonioTag) {
    throw new Error(
      "Informe pelo menos o Número de Série ou o Patrimônio / TAG para rastreabilidade.",
    );
  }

  let tipoId = dadosEquipamento.tipo_id
    ? Number(dadosEquipamento.tipo_id)
    : null;
  let marcaId = dadosEquipamento.marca_id
    ? Number(dadosEquipamento.marca_id)
    : null;
  let modeloId = dadosEquipamento.modelo_id
    ? Number(dadosEquipamento.modelo_id)
    : null;

  const tipoNome = padronizarTexto(dadosEquipamento.tipo || "", "TITLE");
  const marcaNome = padronizarTexto(dadosEquipamento.fabricante || "", "TITLE");
  const modeloNome = String(dadosEquipamento.modelo || "").trim();

  // 1. Resolve ou grava Tipo
  if (!tipoId && tipoNome) {
    if (listarTipos) {
      const rList = await fetch(listarTipos).catch(() => null);
      const dList = rList?.ok ? await rList.json().catch(() => []) : [];
      const listaTipos = Array.isArray(dList) ? dList : dList?.data || [];
      const achado = listaTipos.find(
        (t) => normalizarChave(t.nome) === normalizarChave(tipoNome),
      );
      if (achado?.id) tipoId = Number(achado.id);
    }
    if (!tipoId && salvarTipo) {
      const rTipo = await fetch(salvarTipo, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome: tipoNome }),
      });
      if (!rTipo.ok)
        throw new Error(`Falha ao salvar tipo (HTTP ${rTipo.status})`);
      const dTipo = await rTipo.json().catch(() => null);
      tipoId = extrairId(dTipo);
    }
  }

  // 2. Resolve ou grava Marca
  if (!marcaId && marcaNome) {
    if (listarMarcas) {
      const rList = await fetch(listarMarcas).catch(() => null);
      const dList = rList?.ok ? await rList.json().catch(() => []) : [];
      const listaMarcas = Array.isArray(dList) ? dList : dList?.data || [];
      const achado = listaMarcas.find(
        (m) => normalizarChave(m.nome) === normalizarChave(marcaNome),
      );
      if (achado?.id) marcaId = Number(achado.id);
    }
    if (!marcaId && salvarMarca) {
      const rMarca = await fetch(salvarMarca, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome: marcaNome }),
      });
      if (!rMarca.ok)
        throw new Error(`Falha ao salvar marca (HTTP ${rMarca.status})`);
      const dMarca = await rMarca.json().catch(() => null);
      marcaId = extrairId(dMarca);
    }
  }

  // 3. Resolve ou grava Modelo
  if (!modeloId && modeloNome) {
    if (listarModelos) {
      const rList = await fetch(listarModelos).catch(() => null);
      const dList = rList?.ok ? await rList.json().catch(() => []) : [];
      const listaModelos = Array.isArray(dList) ? dList : dList?.data || [];
      const achado = listaModelos.find(
        (m) =>
          normalizarChave(m.nome) === normalizarChave(modeloNome) &&
          (!tipoId || !m.tipo_id || Number(m.tipo_id) === Number(tipoId)) &&
          (!marcaId || !m.marca_id || Number(m.marca_id) === Number(marcaId)),
      );
      if (achado?.id) modeloId = Number(achado.id);
    }
    if (!modeloId && salvarModelo) {
      const rModelo = await fetch(salvarModelo, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipo_id: tipoId,
          marca_id: marcaId,
          nome: modeloNome,
        }),
      });
      if (!rModelo.ok) {
        throw new Error(`Falha ao salvar modelo (HTTP ${rModelo.status})`);
      }
      const dModelo = await rModelo.json().catch(() => null);
      modeloId = extrairId(dModelo);
    }
  }

  // 4. Deduplicação no Parque Instalado antes de inserir novo
  let idParqueFinal = dadosEquipamento.id ? Number(dadosEquipamento.id) : null;
  const clienteNum = Number(dadosEquipamento.cliente_id);

  if (!idParqueFinal && listarParque && clienteNum) {
    const urlParque = `${listarParque}?cliente_id=${encodeURIComponent(clienteNum)}`;
    const rParqueLista = await fetch(urlParque).catch(() => null);
    if (rParqueLista?.ok) {
      const dParqueLista = await rParqueLista.json().catch(() => []);
      const listaParque = Array.isArray(dParqueLista)
        ? dParqueLista
        : dParqueLista?.data || [];

      const serieChave = normalizarChave(numeroSerie);
      const tagChave = normalizarChave(patrimonioTag);

      const duplicado = listaParque.find((item) => {
        if (!item || item.id == null) return false;
        if (item.cliente_id && Number(item.cliente_id) !== clienteNum)
          return false;
        if (
          modeloId &&
          item.modelo_id &&
          Number(item.modelo_id) !== Number(modeloId)
        ) {
          return false;
        }
        const itemSerie = normalizarChave(item.numero_serie || item.serie);
        const itemTag = normalizarChave(item.patrimonio_tag || item.patrimonio);
        if (serieChave) return itemSerie === serieChave;
        if (tagChave) return itemTag === tagChave;
        return false;
      });

      if (duplicado?.id) {
        idParqueFinal = Number(duplicado.id);
      }
    }
  }

  // 5. Grava Parque Instalado
  const rParque = await fetch(salvarParque, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: idParqueFinal,
      cliente_id: clienteNum,
      modelo_id: modeloId,
      numero_serie: numeroSerie || null,
      patrimonio_tag: patrimonioTag || null,
      observacoes: dadosEquipamento.observacoes || null,
    }),
  });
  if (!rParque.ok) {
    throw new Error(
      `Falha ao salvar parque instalado (HTTP ${rParque.status})`,
    );
  }
  const dParque = await rParque.json().catch(() => null);

  return {
    tipoId,
    marcaId,
    modeloId,
    equipamentoId: extrairId(dParque) || idParqueFinal,
  };
}

export function sincronizarCamposEquipamentoOS() {
  renderizarVitrineRef?.();
}

export function initEquipamentoAutocomplete({
  endpointListar,
  endpointSalvar,
  endpointTipos,
  endpointMarcas,
  endpointModelos,
  endpointSalvarTipo,
  endpointSalvarMarca,
  endpointSalvarModelo,
} = {}) {
  const vitrineEl = document.getElementById("os-equipamento-vitrine");
  const modalFormEl = document.getElementById("modal-form-equipamento-os");
  const formEqEl = document.getElementById("form-equipamento-os");

  function lerEstadoAtual() {
    return {
      equipamentoId: (
        document.getElementById("os-equipamento-id")?.value || ""
      ).trim(),
      tipo: (document.getElementById("os-equip-tipo")?.value || "").trim(),
      fabricante: (
        document.getElementById("os-equip-fabricante")?.value || ""
      ).trim(),
      modelo: (document.getElementById("os-equip-modelo")?.value || "").trim(),
      serie: (document.getElementById("os-equip-serie")?.value || "").trim(),
      patrimonio: (
        document.getElementById("os-equip-patrimonio")?.value || ""
      ).trim(),
      aspecto: (
        document.getElementById("os-aspecto-aparencia")?.value || ""
      ).trim(),
    };
  }

  function renderVitrine() {
    if (!vitrineEl) return;
    const eq = lerEstadoAtual();
    const temDados = Boolean(
      eq.equipamentoId ||
      eq.tipo ||
      eq.fabricante ||
      eq.modelo ||
      eq.serie ||
      eq.patrimonio,
    );

    if (!temDados) {
      vitrineEl.innerHTML = `
        <div class="os-equip-vitrine-vazio">
          Nenhum equipamento selecionado para esta OS. Use
          <strong>Selecionar do Parque do Cliente</strong> ou
          <strong>Novo / Editar Equipamento</strong>.
        </div>
      `;
      return;
    }

    const vinculoBadge = eq.equipamentoId
      ? `<span style="background:#dcfce7;color:#166534;padding:3px 9px;border-radius:999px;font-size:0.78rem;font-weight:700;">Vinculado ao Parque #${escapeHtml(eq.equipamentoId)}</span>`
      : `<span style="background:#fef3c7;color:#92400e;padding:3px 9px;border-radius:999px;font-size:0.78rem;font-weight:700;">Não vinculado ao parque ainda</span>`;

    vitrineEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px;flex-wrap:wrap;">
        <strong style="color:#0f172a;font-size:1rem;">
          ${escapeHtml([eq.tipo, eq.fabricante].filter(Boolean).join(" • ") || "Equipamento")}
        </strong>
        ${vinculoBadge}
      </div>
      <div class="os-equip-vitrine-grid">
        <div class="os-equip-vitrine-item">
          <span class="os-equip-vitrine-label">Tipo</span>
          <span class="os-equip-vitrine-valor">${escapeHtml(eq.tipo || "—")}</span>
        </div>
        <div class="os-equip-vitrine-item">
          <span class="os-equip-vitrine-label">Marca / Fabricante</span>
          <span class="os-equip-vitrine-valor">${escapeHtml(eq.fabricante || "—")}</span>
        </div>
        <div class="os-equip-vitrine-item">
          <span class="os-equip-vitrine-label">Modelo</span>
          <span class="os-equip-vitrine-valor">${escapeHtml(eq.modelo || "—")}</span>
        </div>
        <div class="os-equip-vitrine-item">
          <span class="os-equip-vitrine-label">Número de Série</span>
          <span class="os-equip-vitrine-valor">${escapeHtml(eq.serie || "—")}</span>
        </div>
        <div class="os-equip-vitrine-item">
          <span class="os-equip-vitrine-label">Patrimônio / TAG</span>
          <span class="os-equip-vitrine-valor">${escapeHtml(eq.patrimonio || "—")}</span>
        </div>
        <div class="os-equip-vitrine-item">
          <span class="os-equip-vitrine-label">Aspecto / Observações</span>
          <span class="os-equip-vitrine-valor">${escapeHtml(eq.aspecto || "—")}</span>
        </div>
      </div>
    `;
  }

  renderizarVitrineRef = renderVitrine;

  function abrirModalFormEquipamento() {
    const clienteId = (
      document.getElementById("os-cliente-id")?.value || ""
    ).trim();
    if (!clienteId) {
      alert("Selecione primeiro o cliente na Aba 1.");
      document.querySelector('.tab-btn[data-target="aba-cliente"]')?.click();
      return;
    }

    const eq = lerEstadoAtual();
    const tituloEl = document.getElementById("titulo-modal-form-equip-os");
    if (tituloEl) {
      tituloEl.textContent = eq.equipamentoId
        ? `Editar Equipamento do Parque (#${eq.equipamentoId})`
        : "Novo Equipamento no Parque do Cliente";
    }

    document.getElementById("modal-eq-tipo").value = eq.tipo;
    document.getElementById("modal-eq-fabricante").value = eq.fabricante;
    document.getElementById("modal-eq-modelo").value = eq.modelo;
    document.getElementById("modal-eq-serie").value = eq.serie;
    document.getElementById("modal-eq-patrimonio").value = eq.patrimonio;
    document.getElementById("modal-eq-observacoes").value = eq.aspecto;

    if (modalFormEl) modalFormEl.style.display = "flex";
    document.getElementById("modal-eq-tipo")?.focus();
  }

  function fecharModalFormEquipamento() {
    if (modalFormEl) modalFormEl.style.display = "none";
  }

  function limparEquipamentoOS() {
    document.getElementById("os-equipamento-id").value = "";
    document.getElementById("os-equip-tipo").value = "";
    document.getElementById("os-equip-fabricante").value = "";
    document.getElementById("os-equip-modelo").value = "";
    document.getElementById("os-equip-serie").value = "";
    document.getElementById("os-equip-patrimonio").value = "";
    renderVitrine();
  }

  document
    .getElementById("btn-abrir-modal-novo-equipamento-os")
    ?.addEventListener("click", abrirModalFormEquipamento);

  document
    .getElementById("btn-fechar-modal-form-equip-os")
    ?.addEventListener("click", fecharModalFormEquipamento);

  document
    .getElementById("btn-cancelar-modal-form-equip-os")
    ?.addEventListener("click", fecharModalFormEquipamento);

  modalFormEl?.addEventListener("click", (e) => {
    if (e.target === modalFormEl) fecharModalFormEquipamento();
  });

  document
    .getElementById("btn-limpar-equipamento-os")
    ?.addEventListener("click", limparEquipamentoOS);

  document
    .getElementById("os-aspecto-aparencia")
    ?.addEventListener("input", renderVitrine);

  formEqEl?.addEventListener("submit", async (e) => {
    e.preventDefault();

    const clienteId = Number(document.getElementById("os-cliente-id")?.value);
    if (!clienteId) {
      alert("Selecione um cliente na Aba 1 antes de salvar o equipamento.");
      return;
    }

    const eqAtualId = (
      document.getElementById("os-equipamento-id")?.value || ""
    ).trim();
    const tipo = padronizarTexto(
      document.getElementById("modal-eq-tipo")?.value || "",
      "TITLE",
    );
    const fabricante = padronizarTexto(
      document.getElementById("modal-eq-fabricante")?.value || "",
      "TITLE",
    );
    const modelo = (
      document.getElementById("modal-eq-modelo")?.value || ""
    ).trim();
    const serie = (
      document.getElementById("modal-eq-serie")?.value || ""
    ).trim();
    const patrimonio = (
      document.getElementById("modal-eq-patrimonio")?.value || ""
    ).trim();
    const observacoes = (
      document.getElementById("modal-eq-observacoes")?.value || ""
    ).trim();

    if (!serie && !patrimonio) {
      alert(
        "Informe pelo menos o Número de Série ou o Patrimônio / TAG para rastreabilidade.",
      );
      document.getElementById("modal-eq-serie")?.focus();
      return;
    }

    const btnSubmit = document.getElementById("btn-submit-modal-form-equip-os");
    const txtOriginal = btnSubmit?.textContent || "Salvar Equipamento";
    if (btnSubmit) {
      btnSubmit.disabled = true;
      btnSubmit.textContent = "⏳ Salvando...";
    }

    try {
      const res = await salvarEquipamentoNaHierarquia({
        endpoints: {
          salvarTipo: endpointSalvarTipo,
          salvarMarca: endpointSalvarMarca,
          salvarModelo: endpointSalvarModelo,
          salvarParque: endpointSalvar,
          listarParque: endpointListar,
          listarTipos: endpointTipos,
          listarMarcas: endpointMarcas,
          listarModelos: endpointModelos,
        },
        dadosEquipamento: {
          id: eqAtualId || null,
          cliente_id: clienteId,
          tipo,
          fabricante,
          modelo,
          numero_serie: serie || null,
          patrimonio_tag: patrimonio || null,
          observacoes: observacoes || null,
        },
      });

      if (res?.equipamentoId) {
        document.getElementById("os-equipamento-id").value = res.equipamentoId;
      }
      document.getElementById("os-equip-tipo").value = tipo;
      document.getElementById("os-equip-fabricante").value = fabricante;
      document.getElementById("os-equip-modelo").value = modelo;
      document.getElementById("os-equip-serie").value = serie;
      document.getElementById("os-equip-patrimonio").value = patrimonio;
      if (observacoes) {
        document.getElementById("os-aspecto-aparencia").value = observacoes;
      }

      renderVitrine();
      fecharModalFormEquipamento();
    } catch (err) {
      console.error(err);
      alert(
        err?.message ||
          "Não foi possível salvar o equipamento no parque do cliente.",
      );
    } finally {
      if (btnSubmit) {
        btnSubmit.disabled = false;
        btnSubmit.textContent = txtOriginal;
      }
    }
  });

  renderVitrine();
}
