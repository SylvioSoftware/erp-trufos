function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatarDataHora(val) {
  if (!val) return "—";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function formatarMoeda(val) {
  const num = Number(val || 0);
  return num.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function parseNumeroBR(val) {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  const limpo = String(val ?? "")
    .replace(/[R$\s]/g, "")
    .replace(/\.(?=\d{3}(?:,|$))/g, "")
    .replace(",", ".");
  const n = Number(limpo);
  return Number.isFinite(n) ? n : 0;
}

function coletarLinhasTabela(tbodyId) {
  const linhas = [];
  document.querySelectorAll(`#${tbodyId} tr`).forEach((tr) => {
    const tds = Array.from(tr.querySelectorAll("td"));
    if (!tds.length) return;

    const textoCompleto = tr.textContent.trim().toLowerCase();
    if (
      textoCompleto.includes("nenhuma peça") ||
      textoCompleto.includes("nenhum serviço") ||
      textoCompleto.includes("nenhum item")
    ) {
      return;
    }

    const inputs = Array.from(tr.querySelectorAll("input"));
    const selects = Array.from(tr.querySelectorAll("select"));

    let desc = "";
    if (selects.length) {
      const opt = selects[0].selectedOptions?.[0];
      desc = opt?.textContent?.trim() || "";
    }
    if (!desc && inputs.length) {
      const inpTexto = inputs.find((i) => i.type === "text" || !i.type);
      desc = inpTexto?.value?.trim() || "";
    }
    if (!desc) {
      desc = tds[0]?.textContent?.trim() || "Item";
    }

    const numInputs = inputs.filter((i) => i.type === "number");
    const unitNum =
      numInputs.length > 0
        ? parseNumeroBR(numInputs[0].value)
        : parseNumeroBR(tds[1]?.textContent);
    const qtdNum =
      numInputs.length > 1
        ? parseNumeroBR(numInputs[1].value) || 1
        : parseNumeroBR(tds[2]?.textContent) || 1;
    const totalNum = unitNum * qtdNum;

    linhas.push({
      desc,
      qtd: String(qtdNum),
      unit: formatarMoeda(unitNum),
      total: formatarMoeda(totalNum),
    });
  });
  return linhas;
}

export function createOSImpressao({ onEncerrarOS } = {}) {
  let estadoAtual = null;

  function obterClasseGrid(estilo) {
    if (estilo === "compacto")
      return "os-imagens-grid os-imagens-grid--compacto";
    if (estilo === "destaque")
      return "os-imagens-grid os-imagens-grid--destaque";
    return "os-imagens-grid";
  }

  function renderizarConteudo() {
    const container = document.getElementById("os-preview-conteudo");
    const resumoFotos = document.getElementById("os-preview-resumo-fotos");
    const estiloSelect = document.getElementById("os-layout-imagens-select");
    const chkValores = document.getElementById("os-mostrar-valores-pdf");
    if (!container || !estadoAtual) return;

    const estilo = estiloSelect?.value || "padrao";
    const mostrarValores = Boolean(chkValores?.checked);
    const { dados, servicos, produtos, imagens } = estadoAtual;

    if (resumoFotos) {
      resumoFotos.textContent = `${imagens.length} ${imagens.length === 1 ? "foto anexada" : "fotos anexadas"}`;
    }

    const colSpanVazio = mostrarValores ? 4 : 2;

    const linhasServicos = servicos.length
      ? servicos
          .map(
            (s) => `
          <tr>
            <td>${escapeHtml(s.desc)}</td>
            <td style="text-align:center">${escapeHtml(s.qtd)}</td>
            ${
              mostrarValores
                ? `<td style="text-align:right">${escapeHtml(s.unit)}</td><td style="text-align:right">${escapeHtml(s.total)}</td>`
                : ""
            }
          </tr>`,
          )
          .join("")
      : `<tr><td colspan="${colSpanVazio}" style="color:#64748b">Nenhum serviço lançado.</td></tr>`;

    const linhasProdutos = produtos.length
      ? produtos
          .map(
            (p) => `
          <tr>
            <td>${escapeHtml(p.desc)}</td>
            <td style="text-align:center">${escapeHtml(p.qtd)}</td>
            ${
              mostrarValores
                ? `<td style="text-align:right">${escapeHtml(p.unit)}</td><td style="text-align:right">${escapeHtml(p.total)}</td>`
                : ""
            }
          </tr>`,
          )
          .join("")
      : `<tr><td colspan="${colSpanVazio}" style="color:#64748b">Nenhuma peça/produto lançado.</td></tr>`;

    const blocoValores = mostrarValores
      ? `
        <div class="os-doc-totais">
          <span>Subtotal: ${escapeHtml(formatarMoeda(dados.subtotal))}</span>
          <span>Desconto: ${escapeHtml(formatarMoeda(dados.desconto))}</span>
          <span>Total: ${escapeHtml(formatarMoeda(dados.valor_total))}</span>
        </div>
      `
      : "";

    const blocoFolhaPrincipal = `
      <div class="os-folha-a4 os-folha-principal">
        <div class="os-doc-header">
          <div>
            <h2 class="os-doc-titulo">Trufos — Assistência Técnica Hospitalar</h2>
            <p class="os-doc-sub">Ordem de Serviço / Relatório Técnico</p>
          </div>
          <div class="os-doc-meta">
            <div><strong>${escapeHtml(dados.numeroLabel)}</strong></div>
            <div>Status: <strong>${escapeHtml(dados.status)}</strong></div>
            <div>Abertura: ${escapeHtml(formatarDataHora(dados.data_abertura))}</div>
            <div>Término: ${escapeHtml(formatarDataHora(dados.data_conclusao))}</div>
          </div>
        </div>

        <div class="os-doc-grid-2">
          <div class="os-doc-box">
            <div class="os-doc-box-titulo">Cliente</div>
            <div class="os-doc-linha"><strong>Razão Social:</strong> ${escapeHtml(dados.cliente_razao_social || "—")}</div>
            <div class="os-doc-linha"><strong>CNPJ/CPF:</strong> ${escapeHtml(dados.cliente_cnpj_cpf || "—")}</div>
            <div class="os-doc-linha"><strong>Telefone:</strong> ${escapeHtml(dados.cliente_telefone || "—")}</div>
            <div class="os-doc-linha"><strong>Endereço:</strong> ${escapeHtml(dados.cliente_endereco || "—")}</div>
            <div class="os-doc-linha"><strong>Cidade/UF:</strong> ${escapeHtml(dados.cliente_cidade_uf || "—")}</div>
          </div>

          <div class="os-doc-box">
            <div class="os-doc-box-titulo">Equipamento</div>
            <div class="os-doc-linha"><strong>Tipo:</strong> ${escapeHtml(dados.equip_tipo || "—")}</div>
            <div class="os-doc-linha"><strong>Marca / Modelo:</strong> ${escapeHtml([dados.equip_fabricante, dados.equip_modelo].filter(Boolean).join(" ") || "—")}</div>
            <div class="os-doc-linha"><strong>Nº de Série:</strong> ${escapeHtml(dados.equip_numero_serie || "—")}</div>
            <div class="os-doc-linha"><strong>Patrimônio / TAG:</strong> ${escapeHtml(dados.equip_patrimonio || "—")}</div>
            <div class="os-doc-linha"><strong>Recepção:</strong> ${escapeHtml(dados.aspecto_aparencia || "—")}</div>
          </div>
        </div>

        <div class="os-doc-box" style="margin-bottom: 8px">
          <div class="os-doc-box-titulo">Laudo Técnico e Diagnóstico</div>
          <div class="os-doc-laudo-grid">
            <div class="os-doc-linha">
              <strong>Defeito Relatado:</strong>
              <div class="os-doc-texto-bloco">${escapeHtml(dados.descricao_defeito || "—")}</div>
            </div>
            <div class="os-doc-linha">
              <strong>Defeito Constatado:</strong>
              <div class="os-doc-texto-bloco">${escapeHtml(dados.defeito_constatado || "—")}</div>
            </div>
            <div class="os-doc-linha os-doc-laudo-full">
              <strong>Serviço Realizado:</strong>
              <div class="os-doc-texto-bloco">${escapeHtml(dados.laudo_tecnico || "—")}</div>
            </div>
          </div>
        </div>

        <table class="os-doc-tabela">
          <thead>
            <tr>
              <th>Serviços Executados</th>
              <th style="width: 55px; text-align:center">Qtd</th>
              ${
                mostrarValores
                  ? `<th style="width: 95px; text-align:right">Unitário</th><th style="width: 95px; text-align:right">Total</th>`
                  : ""
              }
            </tr>
          </thead>
          <tbody>${linhasServicos}</tbody>
        </table>

        <table class="os-doc-tabela">
          <thead>
            <tr>
              <th>Peças e Produtos Utilizados</th>
              <th style="width: 55px; text-align:center">Qtd</th>
              ${
                mostrarValores
                  ? `<th style="width: 95px; text-align:right">Unitário</th><th style="width: 95px; text-align:right">Total</th>`
                  : ""
              }
            </tr>
          </thead>
          <tbody>${linhasProdutos}</tbody>
        </table>

        ${blocoValores}

        <div class="os-doc-assinaturas">
          <div class="os-doc-assinatura-linha">Assinatura do Técnico</div>
          <div class="os-doc-assinatura-linha">Assinatura do Cliente / Responsável</div>
        </div>
      </div>
    `;

    const blocoImagens = imagens.length
      ? `
      <div class="os-folha-a4 os-folha-imagens">
        <div class="os-doc-header">
          <div>
            <h3 class="os-doc-titulo" style="font-size: 14px">Anexo de Imagens — ${escapeHtml(dados.numeroLabel)}</h3>
            <p class="os-doc-sub">${escapeHtml(dados.cliente_razao_social || "")} • ${escapeHtml([dados.equip_tipo, dados.equip_fabricante, dados.equip_modelo, dados.equip_numero_serie ? `S/N ${dados.equip_numero_serie}` : ""].filter(Boolean).join(" / "))}</p>
          </div>
        </div>
        <div class="${obterClasseGrid(estilo)}">
          ${imagens
            .map((img, idx) => {
              const src = img.dataUrl || img.url || "";
              return `<div class="os-imagem-card-print"><img src="${escapeHtml(src)}" alt="Foto ${idx + 1}" /></div>`;
            })
            .join("")}
        </div>
      </div>
    `
      : "";

    container.innerHTML = blocoFolhaPrincipal + blocoImagens;
  }

  function abrir({ dados, imagens = [] }) {
    estadoAtual = {
      dados: {
        ...dados,
        numeroLabel:
          document.getElementById("os-badge-numero")?.textContent?.trim() ||
          `OS #${dados.id || ""}`,
      },
      servicos: coletarLinhasTabela("tabela-servicos-os"),
      produtos: coletarLinhasTabela("tabela-produtos-os"),
      imagens: Array.isArray(imagens) ? imagens : [],
    };

    const modal = document.getElementById("modal-impressao-os");
    if (!modal) return;
    renderizarConteudo();
    modal.style.display = "flex";
  }

  function fechar() {
    const modal = document.getElementById("modal-impressao-os");
    if (modal) modal.style.display = "none";
  }

  function init() {
    document
      .getElementById("btn-fechar-modal-impressao-os")
      ?.addEventListener("click", fechar);
    document
      .getElementById("btn-cancelar-preview-os")
      ?.addEventListener("click", fechar);
    document
      .getElementById("os-layout-imagens-select")
      ?.addEventListener("change", renderizarConteudo);
    document
      .getElementById("os-mostrar-valores-pdf")
      ?.addEventListener("change", renderizarConteudo);
    document
      .getElementById("btn-imprimir-pdf-os")
      ?.addEventListener("click", () => {
        window.print();
      });
    document
      .getElementById("btn-confirmar-encerrar-os")
      ?.addEventListener("click", async () => {
        fechar();
        await onEncerrarOS?.();
      });
  }

  return { init, abrir, fechar };
}
