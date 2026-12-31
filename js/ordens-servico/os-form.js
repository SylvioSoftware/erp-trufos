import { padronizarTexto } from "./modais/modal-cliente.js";
import {
  salvarEquipamentoNaHierarquia,
  sincronizarCamposEquipamentoOS,
} from "./equipamento-autocomplete.js";
import { createOSImpressao } from "./os-impressao.js";
import { createOSMidia } from "./os-midia.js";
import { createOSDocumentos } from "./os-documentos.js";
import { createModalLaudoIA } from "./modais/modal-laudo-ia.js";

const CAMPOS_DATA_MONITORADOS = [
  { campo: "data_agendada", rotulo: "Agendamento" },
  { campo: "data_inicio_servico", rotulo: "Início do serviço" },
  { campo: "data_conclusao", rotulo: "Término do serviço" },
  { campo: "data_orcamento", rotulo: "Data do orçamento" },
  { campo: "data_validade_orcamento", rotulo: "Validade do orçamento" },
  { campo: "data_aprovacao", rotulo: "Data de aprovação" },
];

function gerarNomeTimestampSeq(seq = 0) {
  const agora = new Date();
  const aa = String(agora.getFullYear()).slice(-2);
  const mm = String(agora.getMonth() + 1).padStart(2, "0");
  const dd = String(agora.getDate()).padStart(2, "0");
  const hh = String(agora.getHours()).padStart(2, "0");
  const min = String(agora.getMinutes()).padStart(2, "0");
  const ss = String(agora.getSeconds()).padStart(2, "0");
  const idx = String(Math.max(0, Number(seq) || 0)).padStart(2, "0");
  return `${aa}${mm}${dd}${hh}${min}${ss}${idx}`;
}

function resolverUrlWebhook(endpoints, chaveEndpoint, rotaPadrao) {
  if (endpoints?.[chaveEndpoint]) return endpoints[chaveEndpoint];
  const baseUrl = endpoints?.salvarOS || "";
  if (baseUrl.includes("/")) {
    return `${baseUrl.slice(0, baseUrl.lastIndexOf("/"))}/${rotaPadrao}`;
  }
  return "";
}

export function createOSForm({
  endpoints,
  financeiro,
  historico,
  isConcluido,
  onVoltarLista,
  onSalvo,
}) {
  let estadoInicial = null;

  const dataHoraAgora = () => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  };

  function toDatetimeLocal(val) {
    if (!val) return "";
    const str = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(str)) return str.slice(0, 16);
    const parsed = new Date(str);
    if (Number.isNaN(parsed.getTime())) return str.slice(0, 16);
    return new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  }

  function toDateInput(val) {
    if (!val) return "";
    return String(val).trim().slice(0, 10);
  }

  function formatarValorDataLog(val) {
    if (!val) return "—";
    const str = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
      const [ano, mes, dia] = str.split("-");
      return `${dia}/${mes}/${ano}`;
    }
    const d = new Date(str);
    if (Number.isNaN(d.getTime())) return str;
    return d.toLocaleString("pt-BR", {
      dateStyle: "short",
      timeStyle: "short",
    });
  }

  async function rodarAcaoBotao(btnEl, textoTemporario, fn) {
    const orig = btnEl?.textContent;
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = textoTemporario;
    }
    try {
      return await fn();
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = orig;
      }
    }
  }

  function obterChaveMemoriaOS() {
    const idCampo = String(
      document.getElementById("os-id")?.value || "",
    ).trim();
    if (idCampo) return idCampo;
    const badge = String(
      document.getElementById("os-badge-numero")?.textContent || "",
    ).trim();
    const match = badge.match(/(\d+)/);
    return match ? match[1] : `rascunho_${Date.now()}`;
  }

  function capturarSnapshot(dados, duplicada = false) {
    return {
      isNova: !dados.id || duplicada,
      duplicada,
      tipo_os: dados.tipo_os || "CORRETIVA",
      status: dados.status || "ABERTA",
      datas: CAMPOS_DATA_MONITORADOS.reduce((acc, { campo }) => {
        acc[campo] = dados[campo] || "";
        return acc;
      }, {}),
    };
  }

  function obterAbaAtivaId() {
    return (
      document.querySelector(".tab-btn.active")?.dataset?.target ||
      "aba-cliente"
    );
  }

  function ativarAba(targetId) {
    document
      .querySelectorAll(".tab-btn")
      .forEach((b) =>
        b.classList.toggle("active", b.dataset.target === targetId),
      );
    document.querySelectorAll(".tab-pane").forEach((p) => {
      p.style.display = p.id === targetId ? "block" : "none";
    });
  }

  function mostrarView(titulo = "Nova Ordem de Serviço") {
    document.getElementById("os-view-lista").style.display = "none";
    document.getElementById("os-view-form").style.display = "block";
    document.getElementById("os-badge-numero").textContent = titulo;
    document.getElementById("os-subtitulo-pagina").textContent =
      "Preenchimento e acompanhamento técnico da Ordem de Serviço";
    ativarAba("aba-cliente");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const midia = createOSMidia({
    endpoints,
    resolverUrlWebhook,
    rodarAcaoBotao,
    gerarNomeTimestampSeq,
  });

  const documentos = createOSDocumentos({
    endpoints,
    resolverUrlWebhook,
    formatarValorDataLog,
    obterPayloadAtual: () => payload(),
    obterImagensAtual: () => midia.obterImagens(),
    onAbrirImpressao: (cfg) => impressao.abrir(cfg),
  });

  function payload() {
    const tipo_os = document.getElementById("os-tipo")?.value || "CORRETIVA";
    const status = document.getElementById("os-status").value;
    const conclusaoVal = document.getElementById("os-data-conclusao").value;
    const prazoEntrega = String(
      document.getElementById("os-orc-prazo-entrega")?.value || "",
    ).trim();
    const condicaoPagamento = String(
      document.getElementById("os-orc-condicao-pagamento")?.value || "",
    ).trim();

    return {
      id: document.getElementById("os-id").value || null,
      empresa_drive: "Trufos",
      pasta_raiz_drive: "ERP",
      tipo_os,
      status,
      data_abertura:
        document.getElementById("os-data-abertura").value || dataHoraAgora(),
      data_agendada: document.getElementById("os-data-agendada").value || null,
      data_inicio_servico:
        document.getElementById("os-data-inicio-servico").value || null,
      data_conclusao:
        conclusaoVal || (isConcluido(status) ? dataHoraAgora() : null),
      data_orcamento:
        document.getElementById("os-data-orcamento").value || null,
      data_validade_orcamento:
        document.getElementById("os-data-validade-orcamento").value || null,
      data_aprovacao:
        document.getElementById("os-data-aprovacao").value || null,
      prazo_entrega: prazoEntrega || null,
      condicao_pagamento: condicaoPagamento || "50% entrada + 50% na entrega",
      cliente_id: document.getElementById("os-cliente-id").value || null,
      cliente_razao_social: padronizarTexto(
        document.getElementById("os-razao-social").value,
        "TITLE",
      ),
      cliente_cnpj_cpf: document.getElementById("os-cnpj").value.trim(),
      cliente_telefone: document
        .getElementById("os-cliente-telefone")
        .value.trim(),
      cliente_endereco: padronizarTexto(
        document.getElementById("os-endereco").value,
        "TITLE",
      ),
      cliente_cidade_uf: padronizarTexto(
        document.getElementById("os-cidade").value,
        "TITLE",
      ),
      equipamento_id:
        document.getElementById("os-equipamento-id").value || null,
      equip_tipo: padronizarTexto(
        document.getElementById("os-equip-tipo").value,
        "TITLE",
      ),
      equip_fabricante: padronizarTexto(
        document.getElementById("os-equip-fabricante").value,
        "TITLE",
      ),
      equip_modelo: document.getElementById("os-equip-modelo").value.trim(),
      equip_numero_serie: document
        .getElementById("os-equip-serie")
        .value.trim(),
      equip_patrimonio: document
        .getElementById("os-equip-patrimonio")
        .value.trim(),
      aspecto_aparencia: padronizarTexto(
        document.getElementById("os-aspecto-aparencia").value,
        "TITLE",
      ),
      descricao_defeito: document.getElementById("os-defeito-relatado").value,
      defeito_constatado: document.getElementById("os-defeito-constatado")
        .value,
      laudo_tecnico: document.getElementById("os-servico-realizado").value,
      observacoes_tecnicas: document.getElementById("os-observacoes-tecnicas")
        .value,
      ...financeiro.getDados(),
      imagens: midia.obterImagens(),
    };
  }

  function limpar() {
    document.getElementById("form-os").reset();
    [
      "os-id",
      "os-cliente-id",
      "os-equipamento-id",
      "os-equip-tipo",
      "os-equip-fabricante",
      "os-equip-modelo",
      "os-equip-serie",
      "os-equip-patrimonio",
      "os-data-agendada",
      "os-data-inicio-servico",
      "os-data-conclusao",
      "os-data-orcamento",
      "os-data-validade-orcamento",
      "os-data-aprovacao",
    ].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = "";
    });
    const inpPrazo = document.getElementById("os-orc-prazo-entrega");
    if (inpPrazo) inpPrazo.value = "";
    const inpCond = document.getElementById("os-orc-condicao-pagamento");
    if (inpCond) inpCond.value = "50% entrada + 50% na entrega";

    document.getElementById("os-cliente-prazo-validade").value = "30";
    const selTipo = document.getElementById("os-tipo");
    if (selTipo) selTipo.value = "CORRETIVA";
    document.getElementById("os-status").value = "ABERTA";
    document.getElementById("os-data-abertura").value = dataHoraAgora();

    const btnCont = document.getElementById("btn-ver-contatos");
    btnCont.disabled = true;
    btnCont.style.opacity = "0.6";
    btnCont.style.cursor = "not-allowed";
    document.getElementById("btn-duplicar-os").style.display = "none";
    document.getElementById("btn-encerrar-pdf-os").style.display = "none";
    const btnOrc = document.getElementById("btn-orcamento-pdf-os");
    if (btnOrc) btnOrc.style.display = "none";

    estadoInicial = capturarSnapshot(
      { id: null, tipo_os: "CORRETIVA", status: "ABERTA" },
      false,
    );
    financeiro.setItens([], [], 0, 0);
    midia.limpar();
    documentos.limpar();
    sincronizarCamposEquipamentoOS();
  }

  async function preencher(os, duplicar = false) {
    limpar();
    const tokenAbertura = midia.proximoTokenCarregamento();
    const tokenDoc = documentos.proximoTokenCarregamento();

    if (!duplicar && os.id) {
      document.getElementById("os-id").value = os.id;
      document.getElementById("btn-duplicar-os").style.display = "inline-flex";
      document.getElementById("btn-encerrar-pdf-os").style.display =
        "inline-flex";
      const btnOrc = document.getElementById("btn-orcamento-pdf-os");
      if (btnOrc) btnOrc.style.display = "inline-flex";
    }
    const selTipo = document.getElementById("os-tipo");
    if (selTipo) selTipo.value = os.tipo_os || "CORRETIVA";
    document.getElementById("os-status").value = duplicar
      ? "ABERTA"
      : os.status || "ABERTA";
    document.getElementById("os-data-abertura").value = duplicar
      ? dataHoraAgora()
      : toDatetimeLocal(os.data_abertura) || dataHoraAgora();
    document.getElementById("os-data-agendada").value = duplicar
      ? ""
      : toDatetimeLocal(os.data_agendada);
    document.getElementById("os-data-inicio-servico").value = duplicar
      ? ""
      : toDatetimeLocal(os.data_inicio_servico);
    document.getElementById("os-data-conclusao").value = duplicar
      ? ""
      : toDatetimeLocal(os.data_conclusao);
    document.getElementById("os-data-orcamento").value = duplicar
      ? ""
      : toDatetimeLocal(os.data_orcamento);
    document.getElementById("os-data-validade-orcamento").value = duplicar
      ? ""
      : toDateInput(os.data_validade_orcamento);
    document.getElementById("os-data-aprovacao").value = duplicar
      ? ""
      : toDatetimeLocal(os.data_aprovacao);

    const inpPrazo = document.getElementById("os-orc-prazo-entrega");
    if (inpPrazo) inpPrazo.value = os.prazo_entrega || "";
    const inpCond = document.getElementById("os-orc-condicao-pagamento");
    if (inpCond) {
      inpCond.value = os.condicao_pagamento || "50% entrada + 50% na entrega";
    }

    if (os.prazo_validade_orcamento_dias) {
      historico?.definirPrazoCliente(os.prazo_validade_orcamento_dias);
    }

    document.getElementById("os-cliente-id").value = os.cliente_id || "";
    document.getElementById("os-razao-social").value = padronizarTexto(
      os.cliente_razao_social || "",
      "TITLE",
    );
    document.getElementById("os-cnpj").value = (
      os.cliente_cnpj_cpf || ""
    ).trim();
    document.getElementById("os-cliente-telefone").value =
      os.cliente_telefone || "";
    document.getElementById("os-endereco").value = padronizarTexto(
      os.cliente_endereco || "",
      "TITLE",
    );
    document.getElementById("os-cidade").value = padronizarTexto(
      os.cliente_cidade_uf || "",
      "TITLE",
    );

    if (os.cliente_id) {
      const btnCont = document.getElementById("btn-ver-contatos");
      btnCont.disabled = false;
      btnCont.style.opacity = "1";
      btnCont.style.cursor = "pointer";
      void documentos.carregarContatosDoCliente(os.cliente_id);
    }

    document.getElementById("os-equipamento-id").value =
      os.equipamento_id || "";
    document.getElementById("os-equip-tipo").value = padronizarTexto(
      os.equip_tipo || "",
      "TITLE",
    );
    document.getElementById("os-equip-fabricante").value = padronizarTexto(
      os.equip_fabricante || "",
      "TITLE",
    );
    document.getElementById("os-equip-modelo").value = (
      os.equip_modelo || ""
    ).trim();
    document.getElementById("os-equip-serie").value = (
      os.equip_numero_serie || ""
    ).trim();
    document.getElementById("os-equip-patrimonio").value = (
      os.equip_patrimonio || ""
    ).trim();
    document.getElementById("os-aspecto-aparencia").value = padronizarTexto(
      os.aspecto_aparencia || "",
      "TITLE",
    );
    sincronizarCamposEquipamentoOS();

    document.getElementById("os-defeito-relatado").value =
      os.descricao_defeito || os.defeito_relatado || "";
    document.getElementById("os-defeito-constatado").value =
      os.defeito_constatado || "";
    document.getElementById("os-servico-realizado").value =
      os.laudo_tecnico || os.servico_realizado || "";
    document.getElementById("os-observacoes-tecnicas").value =
      os.observacoes_tecnicas || "";

    financeiro.setItens(os.servicos, os.produtos, os.desconto, os.valor_total);
    midia.definirImagens(
      !duplicar && Array.isArray(os.imagens) ? os.imagens : [],
    );

    estadoInicial = capturarSnapshot(
      {
        id: duplicar ? null : os.id,
        tipo_os: os.tipo_os || "CORRETIVA",
        status: duplicar ? "ABERTA" : os.status || "ABERTA",
        data_agendada: document.getElementById("os-data-agendada").value,
        data_inicio_servico: document.getElementById("os-data-inicio-servico")
          .value,
        data_conclusao: document.getElementById("os-data-conclusao").value,
        data_orcamento: document.getElementById("os-data-orcamento").value,
        data_validade_orcamento: document.getElementById(
          "os-data-validade-orcamento",
        ).value,
        data_aprovacao: document.getElementById("os-data-aprovacao").value,
      },
      duplicar,
    );

    mostrarView(
      duplicar ? "Nova OS (Duplicada)" : `OS #${os.numero_os || os.id}`,
    );

    if (!duplicar && os.id) {
      void documentos.carregarDaOS(os.id, tokenDoc);
      if (!midia.obterImagens().length && midia.temEndpointListar) {
        midia.mostrarCarregando();
        void midia.carregarDaOS(os.id, tokenAbertura);
      }
    }
  }

  async function sincronizarParqueInstalado(dados) {
    const temRastreabilidade = Boolean(
      dados.equip_numero_serie || dados.equip_patrimonio,
    );
    if (
      !dados.cliente_id ||
      !temRastreabilidade ||
      !endpoints.salvarParqueInstalado
    )
      return;

    try {
      const eqIdAtual =
        document.getElementById("os-equipamento-id")?.value ||
        dados.equipamento_id ||
        null;
      const res = await salvarEquipamentoNaHierarquia({
        endpoints: {
          salvarTipo: endpoints.salvarEquipamentoTipo,
          salvarMarca: endpoints.salvarEquipamentoMarca,
          salvarModelo: endpoints.salvarEquipamentoModelo,
          salvarParque: endpoints.salvarParqueInstalado,
          listarParque: endpoints.listarParqueInstalado,
        },
        dadosEquipamento: {
          id: eqIdAtual,
          cliente_id: Number(dados.cliente_id),
          tipo: dados.equip_tipo,
          fabricante: dados.equip_fabricante,
          modelo: dados.equip_modelo,
          numero_serie: dados.equip_numero_serie || null,
          patrimonio_tag: dados.equip_patrimonio || null,
          observacoes: dados.aspecto_aparencia || null,
        },
      });
      if (res?.equipamentoId) {
        document.getElementById("os-equipamento-id").value = res.equipamentoId;
        dados.equipamento_id = res.equipamentoId;
        sincronizarCamposEquipamentoOS();
      }
    } catch (errParque) {
      console.warn("Aviso ao sincronizar equipamento com o parque:", errParque);
    }
  }

  async function registrarEventosAutomaticos(dadosSalvos, geradoPdf) {
    if (!historico?.registrarEvento) return;
    const baseCtx = {
      os_id: dadosSalvos?.id || dadosSalvos?.numero_os || null,
      cliente_id: dadosSalvos.cliente_id || null,
      equipamento_id: dadosSalvos.equipamento_id || null,
    };
    const eventos = [];
    const snap = estadoInicial || capturarSnapshot(dadosSalvos, false);

    if (snap.isNova) {
      eventos.push({
        ...baseCtx,
        tipo: "SISTEMA_DATA",
        descricao: snap.duplicada
          ? `OS criada por duplicação (Tipo: ${dadosSalvos.tipo_os}, Status: ${dadosSalvos.status}, Abertura: ${formatarValorDataLog(dadosSalvos.data_abertura)}).`
          : `OS aberta em ${formatarValorDataLog(dadosSalvos.data_abertura)} (Tipo: ${dadosSalvos.tipo_os}, Status: ${dadosSalvos.status}).`,
      });
    } else if (snap.status !== dadosSalvos.status) {
      eventos.push({
        ...baseCtx,
        tipo: "SISTEMA_DATA",
        descricao: `Status alterado de ${snap.status} para ${dadosSalvos.status}.`,
      });
    }

    for (const { campo, rotulo } of CAMPOS_DATA_MONITORADOS) {
      const anterior = snap.datas[campo] || "";
      const atual = dadosSalvos[campo] || "";
      if (anterior !== atual && atual) {
        eventos.push({
          ...baseCtx,
          tipo: "SISTEMA_DATA",
          descricao: anterior
            ? `${rotulo} atualizado de ${formatarValorDataLog(anterior)} para ${formatarValorDataLog(atual)}.`
            : `${rotulo} definido para ${formatarValorDataLog(atual)}.`,
        });
      }
    }

    if (geradoPdf) {
      eventos.push({
        ...baseCtx,
        tipo: "SISTEMA_DATA",
        descricao: "OS encerrada e enviada para geração de PDF.",
      });
    }

    for (const ev of eventos) await historico.registrarEvento(ev);
  }

  async function salvar(gerarPdf = false, voltarAoConcluir = false) {
    const abaAntes = obterAbaAtivaId();
    const dados = payload();
    if (!dados.cliente_id && !dados.cliente_razao_social) {
      alert(
        "Selecione um cliente na Aba 1 antes de salvar a Ordem de Serviço.",
      );
      ativarAba("aba-cliente");
      return;
    }

    const btnSalvar = document.querySelector('#form-os button[type="submit"]');
    const txtSalvarOrig =
      btnSalvar?.textContent || "💾 Salvar Ordem de Serviço";
    if (btnSalvar) {
      btnSalvar.disabled = true;
      btnSalvar.textContent = "⏳ Salvando...";
    }

    try {
      const r = await fetch(endpoints.salvarOS, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(dados),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);

      const rawText = await r.text();
      let salvo = null;
      if (rawText?.trim()) {
        try {
          const parsed = JSON.parse(rawText);
          salvo = Array.isArray(parsed) ? parsed[0] : parsed?.data || parsed;
        } catch {
          salvo = null;
        }
      }

      const idFinal = salvo?.id || dados.id;
      if (idFinal) {
        document.getElementById("os-id").value = idFinal;
        document.getElementById("btn-duplicar-os").style.display =
          "inline-flex";
        document.getElementById("btn-encerrar-pdf-os").style.display =
          "inline-flex";
        const btnOrc = document.getElementById("btn-orcamento-pdf-os");
        if (btnOrc) btnOrc.style.display = "inline-flex";
        document.getElementById("os-badge-numero").textContent =
          `OS #${salvo?.numero_os || idFinal}`;
        void documentos.carregarDaOS(idFinal);
      }

      await sincronizarParqueInstalado(dados);
      await midia.salvarNovasDaOS(idFinal, dados);

      if (gerarPdf) {
        await fetch(endpoints.encerrarOS, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...dados, id: idFinal }),
        });
      }

      await registrarEventosAutomaticos({ ...dados, id: idFinal }, gerarPdf);

      estadoInicial = capturarSnapshot(
        {
          id: idFinal,
          tipo_os: dados.tipo_os,
          status: dados.status,
          data_agendada: document.getElementById("os-data-agendada").value,
          data_inicio_servico: document.getElementById("os-data-inicio-servico")
            .value,
          data_conclusao: document.getElementById("os-data-conclusao").value,
          data_orcamento: document.getElementById("os-data-orcamento").value,
          data_validade_orcamento: document.getElementById(
            "os-data-validade-orcamento",
          ).value,
          data_aprovacao: document.getElementById("os-data-aprovacao").value,
        },
        false,
      );

      await onSalvo?.();

      if (voltarAoConcluir) {
        alert(
          gerarPdf
            ? "OS concluída e enviada para geração de PDF!"
            : "Ordem de Serviço salva com sucesso!",
        );
        onVoltarLista?.();
      } else {
        ativarAba(abaAntes);
        if (btnSalvar) {
          btnSalvar.textContent = "✅ Salvo!";
          setTimeout(() => {
            btnSalvar.textContent = txtSalvarOrig;
          }, 1500);
        }
      }
    } catch (err) {
      console.error(err);
      alert("Erro ao salvar no webhook do n8n.");
    } finally {
      if (btnSalvar) {
        btnSalvar.disabled = false;
        if (btnSalvar.textContent === "⏳ Salvando...")
          btnSalvar.textContent = txtSalvarOrig;
      }
    }
  }

  const impressao = createOSImpressao({
    onEncerrarOS: () => {
      if (!document.getElementById("os-data-conclusao").value) {
        document.getElementById("os-data-conclusao").value = dataHoraAgora();
      }
      document.getElementById("os-status").value = "CONCLUIDA";
      salvar(true, true);
    },
    onGerarDocumento: (payloadDoc) => documentos.gerarViaN8n(payloadDoc),
    onEnviarDocumento: (canal, dadosEnvio) =>
      documentos.enviarViaN8n(canal, dadosEnvio),
    onDocumentoProcessado: async (_ret, payloadDoc) => {
      const osId = payloadDoc?.os_id || document.getElementById("os-id")?.value;
      if (osId) {
        await documentos.carregarDaOS(osId);
        if (historico?.registrarEvento) {
          await historico.registrarEvento({
            os_id: osId,
            cliente_id: payloadDoc?.cliente_id || null,
            equipamento_id: payloadDoc?.equipamento_id || null,
            tipo: "SISTEMA_DATA",
            descricao: `${payloadDoc.tipo_documento} (${payloadDoc.revisao}) gerado: ${payloadDoc.nome_arquivo}.`,
          });
        }
      }
    },
  });

  const modalLaudoIA = createModalLaudoIA({
    endpoints,
    resolverUrlWebhook,
    rodarAcaoBotao,
    obterChaveMemoria: obterChaveMemoriaOS,
    obterContextoOS: () => {
      const p = payload();
      const fin = financeiro?.getDados?.() || {};
      return {
        equipamento: {
          tipo: p.equip_tipo || "",
          fabricante: p.equip_fabricante || "",
          modelo: p.equip_modelo || "",
          numero_serie: p.equip_numero_serie || "",
        },
        equipamento_resumo:
          `${p.equip_tipo || ""} ${p.equip_fabricante || ""} ${p.equip_modelo || ""}`.trim(),
        defeito_relatado: p.descricao_defeito || "",
        observacoes_internas: p.observacoes_tecnicas || "",
        defeito_constatado: p.defeito_constatado || "",
        servico_realizado: p.laudo_tecnico || "",
        pecas: Array.isArray(fin.produtos) ? fin.produtos : [],
        servicos: Array.isArray(fin.servicos) ? fin.servicos : [],
      };
    },
    onAplicarAprovado: ({ defeito_constatado, servico_realizado }) => {
      document.getElementById("os-defeito-constatado").value =
        defeito_constatado;
      document.getElementById("os-servico-realizado").value = servico_realizado;
    },
  });

  function init() {
    impressao.init();
    midia.init();
    modalLaudoIA.init();

    document
      .querySelectorAll(".tab-btn")
      .forEach((b) =>
        b.addEventListener("click", () => ativarAba(b.dataset.target)),
      );
    document.getElementById("btn-nova-os")?.addEventListener("click", () => {
      limpar();
      mostrarView("Nova Ordem de Serviço");
    });
    document
      .getElementById("btn-cancelar-edicao-os")
      ?.addEventListener("click", () => onVoltarLista?.());
    document.getElementById("form-os")?.addEventListener("submit", (e) => {
      e.preventDefault();
      salvar(false, false);
    });
    document
      .getElementById("btn-duplicar-os")
      ?.addEventListener("click", () => {
        preencher(payload(), true);
        alert(
          "OS duplicada! Revise os dados e clique em Salvar Ordem de Serviço.",
        );
      });
    document
      .getElementById("btn-encerrar-pdf-os")
      ?.addEventListener("click", () => {
        impressao.abrir({
          dados: payload(),
          imagens: midia.obterImagens(),
          modo: "os",
        });
      });
    document
      .getElementById("btn-orcamento-pdf-os")
      ?.addEventListener("click", () => {
        impressao.abrir({
          dados: payload(),
          imagens: midia.obterImagens(),
          modo: "orcamento",
        });
      });
    document
      .getElementById("btn-gerar-orcamento-aba-doc")
      ?.addEventListener("click", () => {
        impressao.abrir({
          dados: payload(),
          imagens: midia.obterImagens(),
          modo: "orcamento",
        });
      });
    document
      .getElementById("btn-gerar-os-aba-doc")
      ?.addEventListener("click", () => {
        impressao.abrir({
          dados: payload(),
          imagens: midia.obterImagens(),
          modo: "os",
        });
      });
    document
      .getElementById("btn-atualizar-documentos-os")
      ?.addEventListener("click", () => {
        const osId = document.getElementById("os-id")?.value;
        documentos.carregarDaOS(osId);
      });
  }

  return { init, preencher, ativarAba };
}
