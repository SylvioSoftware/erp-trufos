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

function formatarDataSimples(val) {
  if (!val) return "—";
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [ano, mes, dia] = str.split("-");
    return `${dia}/${mes}/${ano}`;
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return str;
  return d.toLocaleDateString("pt-BR");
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

function extrairNumeroOS(dados) {
  const raw = String(dados?.numero_os || dados?.id || "").trim();
  const limpo = raw.replace(/^OS\s*#?\s*/i, "").replace(/[^a-zA-Z0-9_-]/g, "");
  return limpo || "0000";
}

function formatarRevisao(rev) {
  if (typeof rev === "string" && /^rev\d+$/i.test(rev.trim())) {
    return rev.trim().toLowerCase();
  }
  const num = Math.max(0, Number(rev) || 0);
  return `rev${String(num).padStart(2, "0")}`;
}

function montarNomeBaseArquivo(modo, dados, revisaoStr) {
  const num = extrairNumeroOS(dados);
  const rev = formatarRevisao(revisaoStr);
  const prefixo =
    modo === "orcamento" ? "Orcamento de Servico" : "Ordem de Servico";
  return `${prefixo} ${num} - ${rev}`;
}

function hashAssinatura(obj) {
  const str = JSON.stringify(obj);
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

function obterEstilosImpressao() {
  return `
    <style>
      @page {
        size: A4 portrait;
        margin: 12mm 12mm 16mm 12mm;
        @bottom-right {
          content: "Página " counter(page) " de " counter(pages);
          font-family: Arial, Helvetica, sans-serif;
          font-size: 9pt;
          color: #475569;
        }
        @bottom-left {
          content: "Trufos — Assistência Técnica Hospitalar";
          font-family: Arial, Helvetica, sans-serif;
          font-size: 8.5pt;
          color: #64748b;
        }
      }
      .os-print-table-layout {
        width: 100%;
        border-collapse: collapse;
        border: none;
      }
      .os-print-table-layout > thead {
        display: table-header-group;
      }
      .os-print-table-layout > thead > tr > td,
      .os-print-table-layout > tbody > tr > td {
        padding: 0;
        border: none;
        vertical-align: top;
      }
      .os-print-header-recorrente {
        padding-bottom: 8px;
        margin-bottom: 10px;
        border-bottom: 2px solid #0f172a;
      }
      .os-folha-a4.os-folha-imagens {
        page-break-before: always;
        break-before: page;
      }
      .os-doc-assinaturas {
        margin-top: 22mm !important;
        padding-top: 4px;
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .os-doc-box-variavel {
        height: auto !important;
        min-height: 0 !important;
        overflow: visible !important;
        break-inside: avoid;
        page-break-inside: avoid;
      }
    </style>
  `;
}

export function createOSImpressao({
  onEncerrarOS,
  onGerarDocumento,
  onEnviarDocumento,
  onDocumentoProcessado,
} = {}) {
  let estadoAtual = null;

  function normalizarModoLayout(estilo) {
    if (estilo === "4_por_folha" || estilo === "compacto") {
      return "4_por_folha";
    }
    if (estilo === "6_por_folha") {
      return "6_por_folha";
    }
    return "1_por_folha";
  }

  function obterQuantidadePorFolha(estilo) {
    const modoNorm = normalizarModoLayout(estilo);
    if (modoNorm === "4_por_folha") return 4;
    if (modoNorm === "6_por_folha") return 6;
    return 1;
  }

  function obterClasseGrid(estilo) {
    const modoNorm = normalizarModoLayout(estilo);
    if (modoNorm === "4_por_folha") {
      return "os-imagens-grid os-imagens-grid--4";
    }
    if (modoNorm === "6_por_folha") {
      return "os-imagens-grid os-imagens-grid--6";
    }
    return "os-imagens-grid os-imagens-grid--1";
  }

  function obterPrazoEntrega(dados) {
    const inp = document.getElementById("os-orc-prazo-entrega");
    const val = inp?.value || dados?.prazo_entrega || "";
    return String(val).trim() || "A combinar";
  }

  function obterCondicaoPagamento(dados) {
    const inp = document.getElementById("os-orc-condicao-pagamento");
    const val = inp?.value || dados?.condicao_pagamento || "";
    return String(val).trim() || "50% entrada + 50% na entrega";
  }

  function obterValidadeProposta(dados) {
    if (dados?.validade_proposta) return String(dados.validade_proposta).trim();
    if (dados?.data_validade_orcamento) {
      return formatarDataSimples(dados.data_validade_orcamento);
    }
    const dias = Number(
      dados?.prazo_validade_orcamento_dias ||
        document.getElementById("os-cliente-prazo-validade")?.value ||
        30,
    );
    return dias > 0 ? `${dias} dias` : "30 dias";
  }

  function obterObservacoesOrcamento(dados) {
    const el = document.getElementById("os-orc-observacoes");
    const val =
      el?.value ??
      dados?.observacoes_orcamento ??
      dados?.observacoes_proposta ??
      "";
    return String(val).trim();
  }

  function obterConfigValores(ehOrcamento) {
    if (ehOrcamento) {
      const modo =
        document.getElementById("os-modo-valores-orcamento")?.value ||
        "apenas_total";
      return {
        modoValores: modo,
        mostrarItens: modo === "itens_e_total",
        mostrarBlocoTotal: true,
        apenasTotal: modo === "apenas_total",
      };
    }

    const chk = document.getElementById("os-mostrar-valores-pdf");
    const mostrar = Boolean(chk?.checked);
    return {
      modoValores: mostrar ? "itens_e_total" : "sem_valores",
      mostrarItens: mostrar,
      mostrarBlocoTotal: mostrar,
      apenasTotal: false,
    };
  }

  function calcularRevisaoLocal(
    modo,
    dados,
    servicos,
    produtos,
    imagens,
    cfgValores,
  ) {
    const ehOrcamento = modo === "orcamento";
    const assinatura = hashAssinatura({
      modo,
      cliente_razao_social: dados.cliente_razao_social || "",
      cliente_cnpj_cpf: dados.cliente_cnpj_cpf || "",
      cliente_telefone: dados.cliente_telefone || "",
      cliente_endereco: dados.cliente_endereco || "",
      cliente_cidade_uf: dados.cliente_cidade_uf || "",
      equip_tipo: dados.equip_tipo || "",
      equip_fabricante: dados.equip_fabricante || "",
      equip_modelo: dados.equip_modelo || "",
      equip_numero_serie: dados.equip_numero_serie || "",
      equip_patrimonio: dados.equip_patrimonio || "",
      aspecto_aparencia: dados.aspecto_aparencia || "",
      descricao_defeito: dados.descricao_defeito || "",
      defeito_constatado: dados.defeito_constatado || "",
      laudo_tecnico: dados.laudo_tecnico || "",
      prazo_entrega: ehOrcamento ? obterPrazoEntrega(dados) : "",
      condicao_pagamento: ehOrcamento ? obterCondicaoPagamento(dados) : "",
      validade_proposta: ehOrcamento ? obterValidadeProposta(dados) : "",
      observacoes_orcamento: ehOrcamento ? obterObservacoesOrcamento(dados) : "",
      modo_valores: cfgValores.modoValores,
      subtotal: Number(dados.subtotal || 0),
      desconto: Number(dados.desconto || 0),
      valor_total: Number(dados.valor_total || 0),
      servicos,
      produtos,
      imagens: imagens.map((img) => ({
        nome: img.nome || "",
        legenda: img.legenda || "",
      })),
    });

    const chaveOS = String(dados.id || dados.numero_os || "nova");
    const storageKey = `trufos_rev_${chaveOS}_${modo}`;
    let salvo = null;
    try {
      salvo = JSON.parse(localStorage.getItem(storageKey) || "null");
    } catch {
      salvo = null;
    }

    let revNum = 0;
    if (!salvo) {
      revNum = 0;
    } else if (salvo.hash === assinatura) {
      revNum = Number(salvo.revNum) || 0;
    } else {
      revNum = (Number(salvo.revNum) || 0) + 1;
    }

    const revisao = formatarRevisao(revNum);
    return { revisao, revNum, assinatura, storageKey };
  }

  function persistirRevisaoLocal(metaRev) {
    if (!metaRev?.storageKey) return;
    try {
      localStorage.setItem(
        metaRev.storageKey,
        JSON.stringify({
          revNum: metaRev.revNum,
          revisao: metaRev.revisao,
          hash: metaRev.assinatura,
          atualizadoEm: new Date().toISOString(),
        }),
      );
    } catch {
      // ignora erro de storage
    }
  }

  function sincronizarControlesModal(ehOrcamento, revisaoStr) {
    const titulo = document.getElementById("titulo-modal-impressao-os");
    if (titulo) {
      titulo.textContent = ehOrcamento
        ? `Pré-visualização do Orçamento (${revisaoStr})`
        : `Pré-visualização da OS (${revisaoStr})`;
    }

    const btnEncerrar = document.getElementById("btn-confirmar-encerrar-os");
    if (btnEncerrar) {
      btnEncerrar.style.display = ehOrcamento ? "none" : "";
    }

    const boxModoOrc = document.getElementById("os-controle-modo-orcamento");
    const boxModoOS = document.getElementById("os-controle-modo-os");
    if (boxModoOrc) {
      boxModoOrc.style.display = ehOrcamento ? "inline-flex" : "none";
    }
    if (boxModoOS) {
      boxModoOS.style.display = ehOrcamento ? "none" : "inline-flex";
    }
    const boxModoOrcValores = document.getElementById(
      "os-controle-modo-orcamento-valores",
    );
    if (boxModoOrcValores) {
      boxModoOrcValores.style.display = ehOrcamento ? "inline-flex" : "none";
    }
  }

  function renderizarConteudo() {
    const container = document.getElementById("os-preview-conteudo");
    const resumoFotos = document.getElementById("os-preview-resumo-fotos");
    const estiloSelect = document.getElementById("os-layout-imagens-select");
    if (!container || !estadoAtual) return;

    const { modo, dados, servicos, produtos, imagens } = estadoAtual;
    const ehOrcamento = modo === "orcamento";
    const estilo = normalizarModoLayout(estiloSelect?.value || "1_por_folha");
    const cfgValores = obterConfigValores(ehOrcamento);

    const metaRev = estadoAtual.revisaoForcada
      ? {
          revisao: formatarRevisao(estadoAtual.revisaoForcada),
          revNum:
            Number(String(estadoAtual.revisaoForcada).replace(/\D/g, "")) || 0,
          assinatura: null,
          storageKey: null,
        }
      : calcularRevisaoLocal(
          modo,
          dados,
          servicos,
          produtos,
          imagens,
          cfgValores,
        );

    estadoAtual.metaRevisao = metaRev;
    estadoAtual.nomeArquivo = montarNomeBaseArquivo(
      modo,
      dados,
      metaRev.revisao,
    );

    sincronizarControlesModal(ehOrcamento, metaRev.revisao);

    if (resumoFotos) {
      resumoFotos.textContent = `${imagens.length} ${imagens.length === 1 ? "foto anexada" : "fotos anexadas"} • ${metaRev.revisao}`;
    }

    const colSpanVazio = cfgValores.mostrarItens ? 4 : 2;

    const linhasServicos = servicos.length
      ? servicos
          .map(
            (s) => `
          <tr>
            <td>${escapeHtml(s.desc)}</td>
            <td style="text-align:center">${escapeHtml(s.qtd)}</td>
            ${
              cfgValores.mostrarItens
                ? `<td style="text-align:right">${escapeHtml(s.unit)}</td><td style="text-align:right">${escapeHtml(s.total)}</td>`
                : ""
            }
          </tr>`,
          )
          .join("")
      : `<tr><td colspan="${colSpanVazio}" style="color:#64748b">${ehOrcamento ? "Nenhum serviço previsto." : "Nenhum serviço lançado."}</td></tr>`;

    const linhasProdutos = produtos.length
      ? produtos
          .map(
            (p) => `
          <tr>
            <td>${escapeHtml(p.desc)}</td>
            <td style="text-align:center">${escapeHtml(p.qtd)}</td>
            ${
              cfgValores.mostrarItens
                ? `<td style="text-align:right">${escapeHtml(p.unit)}</td><td style="text-align:right">${escapeHtml(p.total)}</td>`
                : ""
            }
          </tr>`,
          )
          .join("")
      : `<tr><td colspan="${colSpanVazio}" style="color:#64748b">${ehOrcamento ? "Nenhuma peça prevista." : "Nenhuma peça/produto lançado."}</td></tr>`;

    const blocoValores = !cfgValores.mostrarBlocoTotal
      ? ""
      : cfgValores.apenasTotal
        ? `
        <div class="os-doc-totais">
          <span>Valor Total da Proposta: ${escapeHtml(formatarMoeda(dados.valor_total))}</span>
        </div>
      `
        : `
        <div class="os-doc-totais">
          <span>Subtotal: ${escapeHtml(formatarMoeda(dados.subtotal))}</span>
          <span>Desconto: ${escapeHtml(formatarMoeda(dados.desconto))}</span>
          <span>${ehOrcamento ? "Valor Total da Proposta" : "Total"}: ${escapeHtml(formatarMoeda(dados.valor_total))}</span>
        </div>
      `;

    const tituloDoc = ehOrcamento ? "Orçamento" : "Ordem de Serviço";
    const subtituloDoc = ehOrcamento
      ? "Proposta Técnico-Comercial"
      : "Relatório Técnico de Atendimento";

    const prazoEntrega = obterPrazoEntrega(dados);
    const condicaoPagamento = obterCondicaoPagamento(dados);
    const validadeProposta = obterValidadeProposta(dados);
    const observacoesOrc = obterObservacoesOrcamento(dados);

    const blocoMetaTopo = ehOrcamento
      ? `
        <div><strong>${escapeHtml(tituloDoc)} — ${escapeHtml(dados.numeroLabel)} (${escapeHtml(metaRev.revisao)})</strong></div>
        <div>Emissão: ${escapeHtml(formatarDataHora(dados.data_orcamento || dados.data_abertura))}</div>
      `
      : `
        <div><strong>${escapeHtml(tituloDoc)} — ${escapeHtml(dados.numeroLabel)} (${escapeHtml(metaRev.revisao)})</strong></div>
        <div>Status: <strong>${escapeHtml(dados.status)}</strong></div>
        <div>Abertura: ${escapeHtml(formatarDataHora(dados.data_abertura))}</div>
        <div>Término: ${escapeHtml(formatarDataHora(dados.data_conclusao))}</div>
      `;

    const cabecalhoRecorrente = `
      <div class="os-doc-header os-print-header-recorrente" style="display:flex;align-items:center;justify-content:space-between;gap:14px;">
        <div style="display:flex;align-items:center;gap:12px;">
          <img
            src="http://erp.trufos.com.br/img/logo.png"
            alt="Trufos"
            style="height:44px;width:auto;object-fit:contain;"
            onerror="this.style.display='none'"
          />
          <div>
            <h2 class="os-doc-titulo" style="margin:0">${escapeHtml(tituloDoc)} — Trufos</h2>
            <p class="os-doc-sub" style="margin:0">${escapeHtml(subtituloDoc)}</p>
          </div>
        </div>
        <div class="os-doc-meta">
          ${blocoMetaTopo}
        </div>
      </div>
    `;

    const blocoCondicoesOrcamento = !ehOrcamento
      ? ""
      : `
        <div class="os-doc-box os-doc-box-variavel" style="margin-top: 8px; margin-bottom: 8px;">
          <div class="os-doc-box-titulo">Condições Comerciais</div>
          <div style="display:flex;flex-wrap:wrap;gap:8px 24px;font-size:0.92em;">
            <div><strong>Prazo de entrega:</strong> ${escapeHtml(prazoEntrega)}</div>
            <div><strong>Condição de pagamento:</strong> ${escapeHtml(condicaoPagamento)}</div>
            <div><strong>Validade da proposta:</strong> ${escapeHtml(validadeProposta)}</div>
          </div>
        </div>
      `;

    const blocoObservacoesOrcamento =
      !ehOrcamento || !observacoesOrc
        ? ""
        : `
          <div class="os-doc-box os-doc-box-variavel" style="margin-top: 8px; margin-bottom: 8px;">
            <div class="os-doc-box-titulo">Observações</div>
            <div class="os-doc-texto-bloco" style="white-space: pre-line; height: auto; min-height: 0; overflow: visible;">${escapeHtml(observacoesOrc)}</div>
          </div>
        `;

    const tituloBlocoLaudo = ehOrcamento
      ? "Diagnóstico e Escopo Proposto"
      : "Laudo Técnico e Diagnóstico";
    const rotuloServico = ehOrcamento
      ? "Serviço a ser realizado:"
      : "Serviço Realizado:";
    const tituloTabelaServicos = ehOrcamento
      ? "Serviços a serem executados"
      : "Serviços Executados";
    const tituloTabelaProdutos = ehOrcamento
      ? "Peças previstas de serem substituidas"
      : "Peças e Produtos Utilizados";
    const tituloAssinaturaEsq = ehOrcamento
      ? "Emitente / Responsável Técnico"
      : "Assinatura do Técnico";
    const tituloAssinaturaDir = ehOrcamento
      ? "De acordo do Cliente / Aprovação"
      : "Assinatura do Cliente / Responsável";

    const blocoCorpoPrincipal = `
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
        <div class="os-doc-box-titulo">${escapeHtml(tituloBlocoLaudo)}</div>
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
            <strong>${escapeHtml(rotuloServico)}</strong>
            <div class="os-doc-texto-bloco">${escapeHtml(dados.laudo_tecnico || "—")}</div>
          </div>
        </div>
      </div>

      <table class="os-doc-tabela">
        <thead>
          <tr>
            <th>${escapeHtml(tituloTabelaServicos)}</th>
            <th style="width: 55px; text-align:center">Qtd</th>
            ${
              cfgValores.mostrarItens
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
            <th>${escapeHtml(tituloTabelaProdutos)}</th>
            <th style="width: 55px; text-align:center">Qtd</th>
            ${
              cfgValores.mostrarItens
                ? `<th style="width: 95px; text-align:right">Unitário</th><th style="width: 95px; text-align:right">Total</th>`
                : ""
            }
          </tr>
        </thead>
        <tbody>${linhasProdutos}</tbody>
      </table>

      ${blocoValores}
      ${blocoCondicoesOrcamento}
      ${blocoObservacoesOrcamento}

      <div class="os-doc-assinaturas">
        <div class="os-doc-assinatura-linha">${escapeHtml(tituloAssinaturaEsq)}</div>
        <div class="os-doc-assinatura-linha">${escapeHtml(tituloAssinaturaDir)}</div>
      </div>
    `;

    const qtdPorFolha = obterQuantidadePorFolha(estilo);
    const classeGrid = obterClasseGrid(estilo);
    const subtituloEquip = escapeHtml(
      [
        dados.equip_tipo,
        dados.equip_fabricante,
        dados.equip_modelo,
        dados.equip_numero_serie ? `S/N ${dados.equip_numero_serie}` : "",
      ]
        .filter(Boolean)
        .join(" / "),
    );

    const gruposImagens = [];
    for (let i = 0; i < imagens.length; i += qtdPorFolha) {
      gruposImagens.push(imagens.slice(i, i + qtdPorFolha));
    }

    const blocoImagens = gruposImagens
      .map((grupo, idxGrupo) => {
        const cardsHtml = grupo
          .map((img, idxNoGrupo) => {
            const idxGlobal = idxGrupo * qtdPorFolha + idxNoGrupo;
            const src = img.dataUrl || img.url || "";
            const legenda = String(img.legenda || "").trim();
            return `
              <div class="os-imagem-card-print">
                <img src="${escapeHtml(src)}" alt="Foto ${idxGlobal + 1}" />
                ${
                  legenda
                    ? `<div class="os-imagem-legenda-print">${escapeHtml(legenda)}</div>`
                    : ""
                }
              </div>`;
          })
          .join("");

        return `
          <div class="os-folha-a4 os-folha-imagens">
            <div style="margin-bottom: 8px;">
              <h3 class="os-doc-titulo" style="font-size: 13px; margin: 0;">Anexo de Imagens — ${escapeHtml(dados.cliente_razao_social || "")}${subtituloEquip ? ` • ${subtituloEquip}` : ""}</h3>
            </div>
            <div class="${classeGrid}">
              ${cardsHtml}
            </div>
          </div>
        `;
      })
      .join("");

    container.innerHTML = `
      ${obterEstilosImpressao()}
      <div class="os-folha-a4 os-folha-principal">
        <table class="os-print-table-layout">
          <thead>
            <tr>
              <td>${cabecalhoRecorrente}</td>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                ${blocoCorpoPrincipal}
                ${blocoImagens}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    `;
  }

  async function dispararGeracaoDocumento(gerarPdfLocal = true) {
    if (!estadoAtual) return null;
    const {
      modo,
      dados,
      servicos,
      produtos,
      imagens,
      metaRevisao,
      nomeArquivo,
    } = estadoAtual;
    const ehOrcamento = modo === "orcamento";
    const cfgValores = obterConfigValores(ehOrcamento);

    persistirRevisaoLocal(metaRevisao);

    const payloadDoc = {
      os_id: dados.id || null,
      numero_os: extrairNumeroOS(dados),
      cliente_id: dados.cliente_id || null,
      equipamento_id: dados.equipamento_id || null,
      empresa_drive: dados.empresa_drive || "Trufos",
      pasta_raiz_drive: dados.pasta_raiz_drive || "ERP",
      tipo_documento: ehOrcamento ? "ORCAMENTO" : "OS",
      modo,
      revisao: metaRevisao?.revisao || "rev00",
      assinatura_conteudo: metaRevisao?.assinatura || "",
      nome_arquivo: `${nomeArquivo}.pdf`,
      prazo_entrega: ehOrcamento ? obterPrazoEntrega(dados) : null,
      condicao_pagamento: ehOrcamento ? obterCondicaoPagamento(dados) : null,
      validade_proposta: ehOrcamento ? obterValidadeProposta(dados) : null,
      observacoes_orcamento: ehOrcamento ? obterObservacoesOrcamento(dados) : null,
      modo_valores: cfgValores.modoValores,
      html_documento:
        document.getElementById("os-preview-conteudo")?.innerHTML || "",
      dados_os: dados,
      servicos,
      produtos,
      imagens,
    };

    let retorno = null;
    if (typeof onGerarDocumento === "function") {
      retorno = await onGerarDocumento(payloadDoc);
      if (retorno?.revisao) {
        estadoAtual.revisaoForcada = formatarRevisao(retorno.revisao);
        renderizarConteudo();
      }
      await onDocumentoProcessado?.(retorno, payloadDoc);
    }

    if (gerarPdfLocal) {
      const tituloAnterior = document.title;
      document.title = estadoAtual.nomeArquivo || nomeArquivo;
      try {
        window.print();
      } finally {
        setTimeout(() => {
          document.title = tituloAnterior;
        }, 500);
      }
    }

    return retorno;
  }

  function abrir({ dados, imagens = [], modo = "os", revisao = null } = {}) {
    const inpPrazo = document.getElementById("os-orc-prazo-entrega");
    if (inpPrazo && !inpPrazo.value && dados?.prazo_entrega) {
      inpPrazo.value = dados.prazo_entrega;
    }

    const inpCond = document.getElementById("os-orc-condicao-pagamento");
    if (inpCond && !inpCond.value) {
      inpCond.value =
        dados?.condicao_pagamento || "50% entrada + 50% na entrega";
    }

    const txtObs = document.getElementById("os-orc-observacoes");
    if (txtObs) {
      const obsSalva =
        dados?.observacoes_orcamento ?? dados?.observacoes_proposta ?? "";
      if (!txtObs.value && obsSalva) {
        txtObs.value = obsSalva;
      }
    }

    const selValoresOrc = document.getElementById("os-modo-valores-orcamento");
    if (selValoresOrc && modo === "orcamento" && !estadoAtual) {
      selValoresOrc.value = "apenas_total";
    }

    estadoAtual = {
      modo: modo === "orcamento" ? "orcamento" : "os",
      revisaoForcada: revisao || null,
      dados: {
        ...dados,
        numeroLabel:
          document.getElementById("os-badge-numero")?.textContent?.trim() ||
          `OS #${dados?.id || ""}`,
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
      .getElementById("os-modo-valores-orcamento")
      ?.addEventListener("change", renderizarConteudo);
    document
      .getElementById("os-orc-prazo-entrega")
      ?.addEventListener("input", renderizarConteudo);
    document
      .getElementById("os-orc-condicao-pagamento")
      ?.addEventListener("input", renderizarConteudo);
    document
      .getElementById("os-orc-observacoes")
      ?.addEventListener("input", renderizarConteudo);

    document
      .getElementById("btn-imprimir-pdf-os")
      ?.addEventListener("click", async () => {
        await dispararGeracaoDocumento(true);
      });

    document
      .getElementById("btn-enviar-email-doc")
      ?.addEventListener("click", async () => {
        const docGerado = await dispararGeracaoDocumento(false);
        await onEnviarDocumento?.("email", {
          ...estadoAtual?.dados,
          documento: docGerado,
          revisao: estadoAtual?.metaRevisao?.revisao || "rev00",
          modo: estadoAtual?.modo || "os",
          nome_arquivo: `${estadoAtual?.nomeArquivo || "documento"}.pdf`,
        });
      });

    document
      .getElementById("btn-enviar-whatsapp-doc")
      ?.addEventListener("click", async () => {
        const docGerado = await dispararGeracaoDocumento(false);
        await onEnviarDocumento?.("whatsapp", {
          ...estadoAtual?.dados,
          documento: docGerado,
          revisao: estadoAtual?.metaRevisao?.revisao || "rev00",
          modo: estadoAtual?.modo || "os",
          nome_arquivo: `${estadoAtual?.nomeArquivo || "documento"}.pdf`,
        });
      });

    document
      .getElementById("btn-confirmar-encerrar-os")
      ?.addEventListener("click", async () => {
        await dispararGeracaoDocumento(false);
        fechar();
        await onEncerrarOS?.();
      });
  }

  return { init, abrir, fechar };
}