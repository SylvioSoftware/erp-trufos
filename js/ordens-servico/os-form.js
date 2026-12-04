import { padronizarTexto } from "./modais/modal-cliente.js";
import {
  salvarEquipamentoNaHierarquia,
  sincronizarCamposEquipamentoOS,
} from "./equipamento-autocomplete.js";
import { createOSImpressao } from "./os-impressao.js";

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

function comprimirImagemParaDataUrl(
  file,
  { maxLargura = 1400, qualidade = 0.78 } = {},
) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Falha ao ler imagem."));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => reject(new Error("Falha ao carregar imagem."));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxLargura) {
          height = Math.round((height * maxLargura) / width);
          width = maxLargura;
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(ev.target.result);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", qualidade));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function lerArquivoComoDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Falha ao ler arquivo."));
    reader.onload = (ev) => resolve(ev.target.result);
    reader.readAsDataURL(file);
  });
}

function dataUrlParaBlob(dataUrl) {
  const partes = String(dataUrl || "").split(",");
  if (partes.length < 2) throw new Error("DataURL inválido.");
  const mime =
    partes[0].match(/data:([^;]+);base64/i)?.[1] || "application/octet-stream";
  const binStr = atob(partes[1]);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function dispararDownloadLink(href, nomeArq, revogarUrl = false) {
  const a = document.createElement("a");
  a.href = href;
  a.download = nomeArq;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (revogarUrl) setTimeout(() => URL.revokeObjectURL(href), 4000);
}

function resolverUrlWebhook(endpoints, chaveEndpoint, rotaPadrao) {
  if (endpoints?.[chaveEndpoint]) return endpoints[chaveEndpoint];
  const baseUrl = endpoints?.salvarOS || "";
  if (baseUrl.includes("/")) {
    return `${baseUrl.slice(0, baseUrl.lastIndexOf("/"))}/${rotaPadrao}`;
  }
  return "";
}

function escaparAttr(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function isPdfMidia(img) {
  return (
    img?.tipo === "pdf" ||
    img?.mimeType === "application/pdf" ||
    img?.mime_type === "application/pdf" ||
    String(img?.nome || "")
      .toLowerCase()
      .endsWith(".pdf")
  );
}

function formatarRevisaoExibicao(rev) {
  if (typeof rev === "string" && /^rev\d+$/i.test(rev.trim())) {
    return rev.trim().toLowerCase();
  }
  return `rev${String(Math.max(0, Number(rev) || 0)).padStart(2, "0")}`;
}

export function createOSForm({
  endpoints,
  financeiro,
  historico,
  isConcluido,
  onVoltarLista,
  onSalvo,
}) {
  let imagens = [];
  let documentosGerados = [];
  let contatosCliente = [];
  let estadoInicial = null;
  let contadorSeqArquivo = 0;
  let tokenCarregamentoImagens = 0;
  let tokenCarregamentoDocumentos = 0;

  const urlSalvarImagens = resolverUrlWebhook(
    endpoints,
    "salvarImagensOS",
    "os-imagens-salvar",
  );
  const urlListarImagens = resolverUrlWebhook(
    endpoints,
    "listarImagensOS",
    "os-imagens-listar",
  );
  const urlExcluirImagem = resolverUrlWebhook(
    endpoints,
    "excluirImagemOS",
    "os-imagens-excluir",
  );
  const urlVerImagemBase = resolverUrlWebhook(
    endpoints,
    "verImagemOS",
    "os-imagem-ver",
  );
  const urlListarDocumentos = resolverUrlWebhook(
    endpoints,
    "listarDocumentosOS",
    "os-documentos-listar",
  );
  const urlGerarDocumento = resolverUrlWebhook(
    endpoints,
    "gerarDocumentoOS",
    "os-documento-gerar",
  );
  const urlEnviarDocumento = resolverUrlWebhook(
    endpoints,
    "enviarDocumentoOS",
    "os-documento-enviar",
  );
  const urlListarContatos = resolverUrlWebhook(
    endpoints,
    "listarContatos",
    "contatos-listar",
  );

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

  function capturarSnapshot(dados, duplicada = false) {
    return {
      isNova: !dados.id || duplicada,
      duplicada,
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

  function obterSrcMidia(img) {
    return String(img?.dataUrl || img?.url || "").trim();
  }

  function nomePadraoMidia(img) {
    return (
      img?.nome ||
      (isPdfMidia(img) ? "anexo.pdf" : `foto_${img?.id || "os"}.jpg`)
    );
  }

  async function obterBlobMidia(img) {
    const src = obterSrcMidia(img);
    if (!src) throw new Error("URL ou conteúdo da mídia não disponível.");
    if (src.startsWith("data:")) return dataUrlParaBlob(src);
    const resp = await fetch(src, { mode: "cors" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return resp.blob();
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

  async function baixarMidia(img, btnEl = null) {
    if (!img) return;
    const src = obterSrcMidia(img);
    const nomeArq = nomePadraoMidia(img);
    await rodarAcaoBotao(btnEl, "⏳", async () => {
      try {
        const blob = await obterBlobMidia(img);
        dispararDownloadLink(URL.createObjectURL(blob), nomeArq, true);
      } catch (err) {
        console.warn(
          "Fetch/Blob falhou, tentando download direto pela URL:",
          err,
        );
        if (src) {
          dispararDownloadLink(src, nomeArq, false);
        } else {
          alert("Não foi possível baixar o arquivo.");
        }
      }
    });
  }

  async function compartilharMidia(img, btnEl = null) {
    if (!img) return;
    const nomeArq = nomePadraoMidia(img);
    await rodarAcaoBotao(btnEl, "⏳", async () => {
      try {
        const blob = await obterBlobMidia(img);
        const mime =
          blob.type ||
          img.mimeType ||
          img.mime_type ||
          (isPdfMidia(img) ? "application/pdf" : "image/jpeg");
        const arquivo = new File([blob], nomeArq, { type: mime });
        if (
          typeof navigator.share === "function" &&
          (!navigator.canShare || navigator.canShare({ files: [arquivo] }))
        ) {
          await navigator.share({
            title: img.legenda || nomeArq,
            text: img.legenda || nomeArq,
            files: [arquivo],
          });
          return;
        }
        await baixarMidia(img);
      } catch (err) {
        if (err?.name !== "AbortError") {
          console.error("Erro ao compartilhar mídia:", err);
          await baixarMidia(img);
        }
      }
    });
  }

  function garantirModalVisualizacao() {
    let modal = document.getElementById("os-lightbox-imagem");
    if (modal) return modal;

    modal = document.createElement("div");
    modal.id = "os-lightbox-imagem";
    modal.className = "os-lightbox-overlay";
    modal.innerHTML = `
      <div class="os-lightbox-box">
        <div class="os-lightbox-header">
          <div class="os-lightbox-info">
            <div id="os-lightbox-titulo" class="os-lightbox-titulo"></div>
            <div id="os-lightbox-legenda" class="os-lightbox-legenda"></div>
          </div>
          <div class="os-lightbox-acoes">
            <button type="button" id="os-lightbox-baixar" class="btn-secondary" style="padding:6px 10px;font-size:0.85rem;">⬇️ Baixar</button>
            <button type="button" id="os-lightbox-fechar" class="btn-secondary" style="padding:6px 10px;font-size:0.85rem;">✕ Fechar</button>
          </div>
        </div>
        <div id="os-lightbox-corpo" class="os-lightbox-corpo"></div>
      </div>`;
    document.body.appendChild(modal);

    const fechar = () => {
      modal.style.display = "none";
      const corpo = document.getElementById("os-lightbox-corpo");
      if (corpo) corpo.innerHTML = "";
    };
    document
      .getElementById("os-lightbox-fechar")
      ?.addEventListener("click", fechar);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) fechar();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && modal.style.display === "flex") fechar();
    });
    return modal;
  }

  function abrirImagemAmpliada(img) {
    if (!img) return;
    const modal = garantirModalVisualizacao();
    const src = obterSrcMidia(img);
    document.getElementById("os-lightbox-titulo").textContent =
      img.nome || "Anexo da OS";
    document.getElementById("os-lightbox-legenda").textContent =
      img.legenda || "Sem legenda";
    document.getElementById("os-lightbox-corpo").innerHTML = !src
      ? `<div style="padding:24px;color:#94a3b8;">Prévia indisponível.</div>`
      : isPdfMidia(img)
        ? `<iframe src="${escaparAttr(src)}" class="os-lightbox-pdf"></iframe>`
        : `<img src="${escaparAttr(src)}" alt="${escaparAttr(img.nome || "Foto OS")}" class="os-lightbox-img" />`;

    const btnBaixar = document.getElementById("os-lightbox-baixar");
    if (btnBaixar) btnBaixar.onclick = () => baixarMidia(img, btnBaixar);
    modal.style.display = "flex";
  }

  function renderImagens() {
    const box = document.getElementById("os-galeria-imagens");
    if (!box) return;
    if (!imagens.length) {
      box.innerHTML = `<div style="grid-column:1/-1;padding:30px;text-align:center;background:#f8fafc;border:2px dashed #cbd5e1;border-radius:8px;color:#64748b">📸 Nenhuma imagem anexada a esta Ordem de Serviço ainda.</div>`;
      return;
    }

    box.innerHTML = imagens
      .map((img, i) => {
        const src = escaparAttr(obterSrcMidia(img));
        const nomeEsc = escaparAttr(img.nome || "");
        const legEsc = escaparAttr(img.legenda || "");
        const previa = isPdfMidia(img)
          ? `<div class="os-img-pdf img-abrir" data-idx="${i}" title="Clique para abrir">
               <div class="os-img-pdf-icon">📄</div>
               <div class="os-img-pdf-nome">${nomeEsc || "Anexo.pdf"}</div>
             </div>`
          : `<img class="os-img-previa img-abrir" data-idx="${i}" title="Clique para ampliar" src="${src}" alt="${nomeEsc || "Foto OS"}" />`;

        return `
      <div class="os-img-card">
        ${previa}
        <div class="os-img-nome">${nomeEsc}</div>
        <input type="text" class="form-control img-leg" data-idx="${i}" value="${legEsc}" placeholder="Legenda da foto..." style="margin-bottom:8px;font-size:0.88em" />
        <div class="os-img-acoes-linha">
          <button type="button" class="btn-secondary img-dl-file" data-idx="${i}" style="flex:1;padding:6px;font-size:0.82em">⬇️ Baixar</button>
          <button type="button" class="btn-secondary img-share" data-idx="${i}" style="flex:1;padding:6px;font-size:0.82em">📤 Enviar</button>
        </div>
        <button type="button" class="btn-secondary img-del" data-idx="${i}" style="width:100%;padding:6px;font-size:0.85em">🗑️ Remover</button>
      </div>`;
      })
      .join("");

    box
      .querySelectorAll(".img-abrir")
      .forEach((el) =>
        el.addEventListener("click", () =>
          abrirImagemAmpliada(imagens[Number(el.dataset.idx)]),
        ),
      );
    box
      .querySelectorAll(".img-dl-file")
      .forEach((btn) =>
        btn.addEventListener("click", () =>
          baixarMidia(imagens[Number(btn.dataset.idx)], btn),
        ),
      );
    box
      .querySelectorAll(".img-share")
      .forEach((btn) =>
        btn.addEventListener("click", () =>
          compartilharMidia(imagens[Number(btn.dataset.idx)], btn),
        ),
      );
    box.querySelectorAll(".img-leg").forEach((inp) =>
      inp.addEventListener("input", () => {
        imagens[Number(inp.dataset.idx)].legenda = inp.value;
      }),
    );
    box.querySelectorAll(".img-del").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const idx = Number(btn.dataset.idx);
        const item = imagens[idx];
        if (!item) return;

        if ((item.id || item.drive_file_id) && urlExcluirImagem) {
          const ok = await rodarAcaoBotao(btn, "⏳ Excluindo...", async () => {
            const r = await fetch(urlExcluirImagem, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                id: item.id || null,
                drive_file_id: item.drive_file_id || null,
              }),
            });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return true;
          }).catch((errDel) => {
            console.error("Erro ao excluir imagem:", errDel);
            alert("Não foi possível excluir a imagem no servidor/Drive.");
            return false;
          });
          if (!ok) return;
        }

        imagens.splice(idx, 1);
        renderImagens();
      }),
    );
  }

  function montarUrlVisualizacao(item) {
    const direta = String(item.url || item.url_visualizacao || "").trim();
    if (direta) return direta;
    if (item.id && urlVerImagemBase) {
      return `${urlVerImagemBase}?id=${encodeURIComponent(item.id)}`;
    }
    return String(item.drive_url || "").trim();
  }

  async function carregarImagensDaOS(osId, token = null) {
    if (!osId || !urlListarImagens) return;
    const tokenAtual = token ?? ++tokenCarregamentoImagens;
    try {
      const r = await fetch(urlListarImagens, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ os_id: Number(osId) }),
      });
      if (tokenAtual !== tokenCarregamentoImagens) return;
      if (!r.ok) {
        renderImagens();
        return;
      }
      const texto = await r.text();
      if (tokenAtual !== tokenCarregamentoImagens) return;
      if (!texto?.trim()) {
        renderImagens();
        return;
      }
      const parsed = JSON.parse(texto);
      if (tokenAtual !== tokenCarregamentoImagens) return;
      const lista = Array.isArray(parsed)
        ? parsed
        : parsed?.imagens || parsed?.data || parsed?.registros || [];

      imagens = lista.map((item) => ({
        id: item.id ?? null,
        nome: item.nome || item.nome_arquivo || "",
        tipo: item.tipo || "imagem",
        mimeType: item.mime_type || "image/jpeg",
        legenda: item.legenda || "",
        drive_file_id: item.drive_file_id || "",
        url: montarUrlVisualizacao(item),
        dataUrl: "",
      }));
      renderImagens();
    } catch (errList) {
      if (tokenAtual !== tokenCarregamentoImagens) return;
      console.warn("Aviso ao carregar imagens da OS:", errList);
      renderImagens();
    }
  }

  async function carregarContatosDoCliente(clienteId) {
    const idNum = Number(clienteId || 0);
    if (!idNum) {
      contatosCliente = [];
      return [];
    }
    if (!urlListarContatos) return contatosCliente;
    try {
      const r = await fetch(urlListarContatos, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cliente_id: idNum }),
      });
      if (!r.ok) return contatosCliente;
      const txt = await r.text();
      if (!txt?.trim()) return contatosCliente;
      const parsed = JSON.parse(txt);
      const lista = Array.isArray(parsed)
        ? parsed
        : parsed?.contatos || parsed?.data || parsed?.registros || [];
      if (Array.isArray(lista) && lista.length) {
        contatosCliente = lista;
      }
    } catch (err) {
      console.warn("Aviso ao buscar contatos do cliente:", err);
    }
    return contatosCliente;
  }

  function abrirSeletorDestinatario(canal, dadosEnvio) {
    return new Promise((resolve) => {
      const ehEmail = canal === "email";
      const telefoneCampo = String(
        document.getElementById("os-cliente-telefone")?.value || "",
      ).trim();

      const opcoes = [];
      contatosCliente.forEach((ct) => {
        const valor = ehEmail
          ? String(ct?.email || "").trim()
          : String(ct?.telefone || "").trim();
        if (!valor) return;
        const nome = String(ct?.nome || "Contato").trim();
        const dept = String(ct?.departamento || "").trim();
        opcoes.push({
          contato_id: ct?.id ?? null,
          valor,
          label: `${nome}${dept ? ` (${dept})` : ""} — ${valor}`,
        });
      });

      if (!ehEmail && telefoneCampo) {
        const jaExiste = opcoes.some(
          (o) =>
            o.valor.replace(/\D/g, "") === telefoneCampo.replace(/\D/g, ""),
        );
        if (!jaExiste) {
          opcoes.unshift({
            contato_id: null,
            valor: telefoneCampo,
            label: `Telefone informado na OS — ${telefoneCampo}`,
          });
        }
      }

      document.getElementById("os-modal-destinatario")?.remove();

      const overlay = document.createElement("div");
      overlay.id = "os-modal-destinatario";
      overlay.style.cssText =
        "position:fixed;inset:0;background:rgba(15,23,42,0.55);display:flex;align-items:center;justify-content:center;z-index:9999;padding:16px;";

      const valorInicial = opcoes[0]?.valor || "";
      const contatoInicialId = opcoes[0]?.contato_id ?? "";

      overlay.innerHTML = `
        <div style="background:#fff;border-radius:10px;max-width:460px;width:100%;padding:20px;box-shadow:0 20px 40px rgba(0,0,0,0.25);font-family:inherit;">
          <h3 style="margin:0 0 6px;font-size:1.05rem;color:#0f172a;">
            ${ehEmail ? "✉️ Enviar documento por E-mail" : "💬 Enviar documento por WhatsApp"}
          </h3>
          <p style="margin:0 0 14px;font-size:0.88rem;color:#475569;">
            Arquivo: <strong>${escaparAttr(dadosEnvio.nome_arquivo || "Documento.pdf")}</strong>
          </p>

          ${
            opcoes.length
              ? `<label style="display:block;font-size:0.84rem;font-weight:600;color:#334155;margin-bottom:6px;">
                   Contatos cadastrados (${ehEmail ? "E-mail" : "Telefone"})
                 </label>
                 <select id="os-dest-select" class="form-control" style="width:100%;margin-bottom:12px;">
                   ${opcoes
                     .map(
                       (op, idx) =>
                         `<option value="${escaparAttr(op.valor)}" data-contato-id="${escaparAttr(op.contato_id ?? "")}" ${idx === 0 ? "selected" : ""}>${escaparAttr(op.label)}</option>`,
                     )
                     .join("")}
                 </select>`
              : `<div style="padding:10px;background:#fef3c7;border-radius:6px;font-size:0.84rem;color:#92400e;margin-bottom:12px;">
                   Nenhum contato com ${ehEmail ? "e-mail" : "telefone"} encontrado. Informe o destino abaixo:
                 </div>`
          }

          <label style="display:block;font-size:0.84rem;font-weight:600;color:#334155;margin-bottom:6px;">
            ${ehEmail ? "E-mail do destinatário" : "Telefone (com DDD)"}
          </label>
          <input
            type="${ehEmail ? "email" : "tel"}"
            id="os-dest-input"
            class="form-control"
            value="${escaparAttr(valorInicial)}"
            data-contato-id="${escaparAttr(contatoInicialId)}"
            placeholder="${ehEmail ? "contato@cliente.com.br" : "51999999999"}"
            style="width:100%;margin-bottom:16px;"
          />

          <div style="display:flex;justify-content:flex-end;gap:8px;">
            <button type="button" id="os-dest-cancelar" class="btn-secondary">Cancelar</button>
            <button type="button" id="os-dest-confirmar" class="btn-primary">Enviar agora</button>
          </div>
        </div>
      `;

      document.body.appendChild(overlay);

      const sel = document.getElementById("os-dest-select");
      const inp = document.getElementById("os-dest-input");

      sel?.addEventListener("change", () => {
        const opt = sel.options[sel.selectedIndex];
        if (inp) {
          inp.value = sel.value;
          inp.dataset.contatoId = opt?.dataset?.contatoId || "";
        }
      });

      const fechar = (resultado = null) => {
        overlay.remove();
        resolve(resultado);
      };

      document
        .getElementById("os-dest-cancelar")
        ?.addEventListener("click", () => fechar(null));
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) fechar(null);
      });

      document
        .getElementById("os-dest-confirmar")
        ?.addEventListener("click", () => {
          const bruto = String(inp?.value || "").trim();
          if (!bruto) {
            alert(
              ehEmail
                ? "Informe um e-mail válido para enviar."
                : "Informe um telefone válido para enviar.",
            );
            return;
          }
          const valorFinal = ehEmail ? bruto : bruto.replace(/\D/g, "");
          if (!ehEmail && valorFinal.length < 10) {
            alert("Informe o telefone completo com DDD.");
            return;
          }
          fechar({
            contato_id: inp?.dataset?.contatoId
              ? Number(inp.dataset.contatoId)
              : null,
            email_destino: ehEmail ? valorFinal : "",
            telefone: ehEmail ? "" : valorFinal,
          });
        });
    });
  }

  function lerDocumentosLocais(osId) {
    if (!osId) return [];
    try {
      const raw = localStorage.getItem(`trufos_docs_os_${osId}`);
      const arr = JSON.parse(raw || "[]");
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function salvarDocumentoLocal(doc) {
    const osId = doc?.os_id || document.getElementById("os-id")?.value;
    if (!osId) return;
    const atuais = lerDocumentosLocais(osId);
    const rev = formatarRevisaoExibicao(doc.revisao);
    const tipo = String(doc.tipo_documento || doc.modo || "OS").toUpperCase();
    const semDuplicata = atuais.filter(
      (d) =>
        !(
          String(d.tipo_documento || d.modo || "OS").toUpperCase() === tipo &&
          formatarRevisaoExibicao(d.revisao) === rev
        ),
    );
    semDuplicata.unshift({
      ...doc,
      os_id: Number(osId),
      tipo_documento: tipo,
      revisao: rev,
      criado_em: doc.criado_em || new Date().toISOString(),
    });
    try {
      localStorage.setItem(
        `trufos_docs_os_${osId}`,
        JSON.stringify(semDuplicata.slice(0, 40)),
      );
    } catch {
      // ignora erro de storage
    }
  }

  function renderDocumentosGerados() {
    const tbody = document.getElementById("tabela-documentos-os");
    if (!tbody) return;

    const osIdAtual = document.getElementById("os-id")?.value;
    if (!osIdAtual) {
      tbody.innerHTML =
        '<tr><td colspan="6" style="padding:20px;text-align:center;color:#64748b">Salve a Ordem de Serviço primeiro para registrar e listar documentos gerados.</td></tr>';
      return;
    }

    if (!documentosGerados.length) {
      tbody.innerHTML =
        '<tr><td colspan="6" style="padding:20px;text-align:center;color:#64748b">Nenhum documento gerado para esta OS ainda.</td></tr>';
      return;
    }

    tbody.innerHTML = documentosGerados
      .map((doc, idx) => {
        const ehOrc =
          String(doc.tipo_documento || doc.modo || "").toUpperCase() ===
          "ORCAMENTO";
        const rev = formatarRevisaoExibicao(doc.revisao);
        const envios = [];
        if (doc.enviado_email_em || doc.enviado_email) envios.push("✉️ E-mail");
        if (doc.enviado_whatsapp_em || doc.enviado_whatsapp)
          envios.push("💬 WhatsApp");

        return `
          <tr>
            <td><strong>${ehOrc ? "Orçamento" : "OS"}</strong></td>
            <td><code>${escaparAttr(rev)}</code></td>
            <td>${escaparAttr(formatarValorDataLog(doc.criado_em || doc.data_geracao))}</td>
            <td>${escaparAttr(doc.nome_arquivo || doc.arquivo_nome || "—")}</td>
            <td>${envios.length ? envios.join(" • ") : '<span style="color:#94a3b8">Não enviado</span>'}</td>
            <td style="text-align:center;white-space:nowrap;">
              <button type="button" class="btn-secondary btn-doc-ver" data-idx="${idx}" style="padding:4px 8px;font-size:0.8em;">👁️ Ver</button>
              <button type="button" class="btn-secondary btn-doc-mail" data-idx="${idx}" style="padding:4px 8px;font-size:0.8em;">✉️</button>
              <button type="button" class="btn-secondary btn-doc-wpp" data-idx="${idx}" style="padding:4px 8px;font-size:0.8em;">💬</button>
            </td>
          </tr>`;
      })
      .join("");

    tbody.querySelectorAll(".btn-doc-ver").forEach((btn) =>
      btn.addEventListener("click", () => {
        const doc = documentosGerados[Number(btn.dataset.idx)];
        if (!doc) return;
        const ehOrc =
          String(doc.tipo_documento || doc.modo || "").toUpperCase() ===
          "ORCAMENTO";
        impressao.abrir({
          dados: { ...payload(), ...(doc.dados_os || {}) },
          imagens,
          modo: ehOrc ? "orcamento" : "os",
          revisao: doc.revisao || "rev00",
        });
      }),
    );

    tbody.querySelectorAll(".btn-doc-mail").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const doc = documentosGerados[Number(btn.dataset.idx)];
        if (!doc) return;
        await enviarDocumentoViaN8n("email", {
          ...payload(),
          documento: doc,
          revisao: doc.revisao || "rev00",
          modo:
            String(doc.tipo_documento || doc.modo || "").toUpperCase() ===
            "ORCAMENTO"
              ? "orcamento"
              : "os",
          nome_arquivo: doc.nome_arquivo || "",
        });
      }),
    );

    tbody.querySelectorAll(".btn-doc-wpp").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const doc = documentosGerados[Number(btn.dataset.idx)];
        if (!doc) return;
        await enviarDocumentoViaN8n("whatsapp", {
          ...payload(),
          documento: doc,
          revisao: doc.revisao || "rev00",
          modo:
            String(doc.tipo_documento || doc.modo || "").toUpperCase() ===
            "ORCAMENTO"
              ? "orcamento"
              : "os",
          nome_arquivo: doc.nome_arquivo || "",
        });
      }),
    );
  }

  async function carregarDocumentosDaOS(osId, token = null) {
    if (!osId) {
      documentosGerados = [];
      renderDocumentosGerados();
      return;
    }
    const tokenAtual = token ?? ++tokenCarregamentoDocumentos;
    const locais = lerDocumentosLocais(osId);

    if (!urlListarDocumentos) {
      documentosGerados = locais;
      renderDocumentosGerados();
      return;
    }

    try {
      const r = await fetch(urlListarDocumentos, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ os_id: Number(osId) }),
      });
      if (tokenAtual !== tokenCarregamentoDocumentos) return;
      if (r.ok) {
        const txt = await r.text();
        if (tokenAtual !== tokenCarregamentoDocumentos) return;
        if (txt?.trim()) {
          const parsed = JSON.parse(txt);
          const remotos = Array.isArray(parsed)
            ? parsed
            : parsed?.documentos || parsed?.data || parsed?.registros || [];
          documentosGerados = remotos.length ? remotos : locais;
          renderDocumentosGerados();
          return;
        }
      }
    } catch (err) {
      if (tokenAtual !== tokenCarregamentoDocumentos) return;
      console.warn("Aviso ao listar documentos da OS:", err);
    }

    documentosGerados = locais;
    renderDocumentosGerados();
  }

  async function gerarDocumentoViaN8n(payloadDoc) {
    salvarDocumentoLocal(payloadDoc);
    documentosGerados = lerDocumentosLocais(payloadDoc.os_id);
    renderDocumentosGerados();

    if (!urlGerarDocumento) return null;
    try {
      const r = await fetch(urlGerarDocumento, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payloadDoc),
      });
      if (!r.ok) return null;
      const txt = await r.text();
      if (!txt?.trim()) return null;
      const parsed = JSON.parse(txt);
      if (Array.isArray(parsed?.contatos) && parsed.contatos.length) {
        contatosCliente = parsed.contatos;
      }
      const docRetorno = parsed?.documento || parsed?.data || parsed || null;
      if (docRetorno?.revisao) {
        salvarDocumentoLocal({ ...payloadDoc, ...docRetorno });
        documentosGerados = lerDocumentosLocais(payloadDoc.os_id);
        renderDocumentosGerados();
      }
      return docRetorno;
    } catch (err) {
      console.warn("Aviso ao gerar/registrar documento no n8n:", err);
      return null;
    }
  }

  async function enviarDocumentoViaN8n(canal, dadosEnvio) {
    if (!urlEnviarDocumento) {
      alert(
        `Fluxo de envio (${canal === "email" ? "e-mail" : "WhatsApp"}) ainda não configurado no n8n.`,
      );
      return;
    }

    if (dadosEnvio.cliente_id && !contatosCliente.length) {
      await carregarContatosDoCliente(dadosEnvio.cliente_id);
    }

    const destinoEscolhido = await abrirSeletorDestinatario(canal, dadosEnvio);
    if (!destinoEscolhido) return;

    try {
      const r = await fetch(urlEnviarDocumento, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          canal,
          os_id: dadosEnvio.id || null,
          cliente_id: dadosEnvio.cliente_id || null,
          cliente_razao_social: dadosEnvio.cliente_razao_social || "",
          contato_id: destinoEscolhido.contato_id,
          cliente_telefone: destinoEscolhido.telefone,
          cliente_email: destinoEscolhido.email_destino,
          modo: dadosEnvio.modo || "os",
          revisao: dadosEnvio.revisao || "rev00",
          nome_arquivo: dadosEnvio.nome_arquivo || "",
          documento_id: dadosEnvio.documento?.id || null,
        }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      alert(
        canal === "email"
          ? `Documento enviado por e-mail para ${destinoEscolhido.email_destino}!`
          : `Documento enviado por WhatsApp para ${destinoEscolhido.telefone}!`,
      );
      if (dadosEnvio.id) await carregarDocumentosDaOS(dadosEnvio.id);
    } catch (err) {
      console.error("Erro ao enviar documento:", err);
      alert("Não foi possível disparar o envio do documento.");
    }
  }

  function limpar() {
    tokenCarregamentoImagens++;
    tokenCarregamentoDocumentos++;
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
      document.getElementById(id).value = "";
    });
    document.getElementById("os-cliente-prazo-validade").value = "30";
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

    imagens = [];
    documentosGerados = [];
    contatosCliente = [];
    contadorSeqArquivo = 0;
    estadoInicial = capturarSnapshot({ id: null, status: "ABERTA" }, false);
    financeiro.setItens([], [], 0, 0);
    renderImagens();
    renderDocumentosGerados();
    sincronizarCamposEquipamentoOS();
  }

  async function preencher(os, duplicar = false) {
    limpar();
    const tokenAbertura = ++tokenCarregamentoImagens;
    const tokenDoc = ++tokenCarregamentoDocumentos;

    if (!duplicar && os.id) {
      document.getElementById("os-id").value = os.id;
      document.getElementById("btn-duplicar-os").style.display = "inline-flex";
      document.getElementById("btn-encerrar-pdf-os").style.display =
        "inline-flex";
      const btnOrc = document.getElementById("btn-orcamento-pdf-os");
      if (btnOrc) btnOrc.style.display = "inline-flex";
    }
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
      void carregarContatosDoCliente(os.cliente_id);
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
    imagens =
      !duplicar && Array.isArray(os.imagens)
        ? JSON.parse(JSON.stringify(os.imagens))
        : [];
    renderImagens();

    estadoInicial = capturarSnapshot(
      {
        id: duplicar ? null : os.id,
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
      void carregarDocumentosDaOS(os.id, tokenDoc);
      if (!imagens.length && urlListarImagens) {
        const box = document.getElementById("os-galeria-imagens");
        if (box) {
          box.innerHTML = `<div style="grid-column:1/-1;padding:30px;text-align:center;background:#f8fafc;border:2px dashed #cbd5e1;border-radius:8px;color:#64748b">⏳ Carregando imagens da OS...</div>`;
        }
        void carregarImagensDaOS(os.id, tokenAbertura);
      }
    }
  }

  function payload() {
    const status = document.getElementById("os-status").value;
    const conclusaoVal = document.getElementById("os-data-conclusao").value;
    return {
      id: document.getElementById("os-id").value || null,
      empresa_drive: "Trufos",
      pasta_raiz_drive: "ERP",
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
      imagens,
    };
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
          ? `OS criada por duplicação (Status: ${dadosSalvos.status}, Abertura: ${formatarValorDataLog(dadosSalvos.data_abertura)}).`
          : `OS aberta em ${formatarValorDataLog(dadosSalvos.data_abertura)} com status ${dadosSalvos.status}.`,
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
        void carregarDocumentosDaOS(idFinal);
      }

      await sincronizarParqueInstalado(dados);

      const novasImagens = imagens.filter(
        (img) => typeof img.dataUrl === "string" && img.dataUrl.includes(","),
      );
      if (idFinal && novasImagens.length && urlSalvarImagens) {
        const rImg = await fetch(urlSalvarImagens, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...dados,
            id: idFinal,
            os_id: idFinal,
            imagens: novasImagens,
          }),
        });
        if (rImg.ok) {
          const txtImg = await rImg.text();
          if (txtImg?.trim()) {
            try {
              const parsedImg = JSON.parse(txtImg);
              const salvas = Array.isArray(parsedImg?.registros)
                ? parsedImg.registros
                : Array.isArray(parsedImg)
                  ? parsedImg
                  : parsedImg?.data
                    ? [parsedImg.data]
                    : [parsedImg];
              salvas.forEach((s) => {
                if (!s) return;
                const alvo = imagens.find(
                  (i) => i.nome === (s.nome || s.nome_arquivo),
                );
                if (alvo) {
                  alvo.id = s.id ?? alvo.id;
                  alvo.drive_file_id = s.drive_file_id ?? alvo.drive_file_id;
                  alvo.url = montarUrlVisualizacao(s) || alvo.url;
                  delete alvo.dataUrl;
                }
              });
              renderImagens();
            } catch {
              // resposta simples sem JSON estruturado
            }
          }
        }
      }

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
    onGerarDocumento: gerarDocumentoViaN8n,
    onEnviarDocumento: enviarDocumentoViaN8n,
    onDocumentoProcessado: async (_ret, payloadDoc) => {
      const osId = payloadDoc?.os_id || document.getElementById("os-id")?.value;
      if (osId) {
        await carregarDocumentosDaOS(osId);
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

  function init() {
    impressao.init();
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
        impressao.abrir({ dados: payload(), imagens, modo: "os" });
      });
    document
      .getElementById("btn-orcamento-pdf-os")
      ?.addEventListener("click", () => {
        impressao.abrir({ dados: payload(), imagens, modo: "orcamento" });
      });
    document
      .getElementById("btn-gerar-orcamento-aba-doc")
      ?.addEventListener("click", () => {
        impressao.abrir({ dados: payload(), imagens, modo: "orcamento" });
      });
    document
      .getElementById("btn-gerar-os-aba-doc")
      ?.addEventListener("click", () => {
        impressao.abrir({ dados: payload(), imagens, modo: "os" });
      });
    document
      .getElementById("btn-atualizar-documentos-os")
      ?.addEventListener("click", () => {
        const osId = document.getElementById("os-id")?.value;
        carregarDocumentosDaOS(osId);
      });

    const processarArquivosAba5 = async (fileList) => {
      for (const f of Array.from(fileList || [])) {
        const baseNome = gerarNomeTimestampSeq(contadorSeqArquivo++);
        const ehPdf =
          f.type === "application/pdf" ||
          String(f.name || "")
            .toLowerCase()
            .endsWith(".pdf");
        try {
          const dataUrl = ehPdf
            ? await lerArquivoComoDataUrl(f)
            : await comprimirImagemParaDataUrl(f, {
                maxLargura: 1400,
                qualidade: 0.78,
              });
          imagens.push({
            nome: `${baseNome}.${ehPdf ? "pdf" : "jpg"}`,
            nomeOriginal: f.name,
            tipo: ehPdf ? "pdf" : "imagem",
            mimeType: ehPdf ? "application/pdf" : "image/jpeg",
            legenda: "",
            dataUrl,
          });
          renderImagens();
        } catch (errArq) {
          console.error("Erro ao processar arquivo da Aba 5:", errArq);
          alert(`Não foi possível processar o arquivo "${f.name}".`);
        }
      }
    };

    ["os-input-camera", "os-input-galeria"].forEach((id) =>
      document.getElementById(id)?.addEventListener("change", async (e) => {
        await processarArquivosAba5(e.target.files);
        e.target.value = "";
      }),
    );

    document
      .getElementById("btn-laudo-ia")
      ?.addEventListener("click", async () => {
        const btn = document.getElementById("btn-laudo-ia");
        const relato = document
          .getElementById("os-defeito-relatado")
          .value.trim();
        const constatado = document
          .getElementById("os-defeito-constatado")
          .value.trim();
        const servico = document
          .getElementById("os-servico-realizado")
          .value.trim();
        if (!relato && !constatado && !servico) {
          alert(
            "Preencha ao menos um campo do laudo antes de pedir revisão à IA.",
          );
          return;
        }
        await rodarAcaoBotao(btn, "⏳ Melhorando texto...", async () => {
          try {
            const r = await fetch(endpoints.melhorarLaudoIA, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                equipamento:
                  `${document.getElementById("os-equip-tipo").value} ${document.getElementById("os-equip-fabricante").value} ${document.getElementById("os-equip-modelo").value}`.trim(),
                defeito_relatado: relato,
                defeito_constatado: constatado,
                servico_realizado: servico,
              }),
            });
            const res = await r.json();
            if (res.defeito_constatado) {
              document.getElementById("os-defeito-constatado").value =
                res.defeito_constatado;
            }
            if (res.servico_realizado) {
              document.getElementById("os-servico-realizado").value =
                res.servico_realizado;
            }
          } catch {
            alert("Não foi possível conectar ao webhook de IA no momento.");
          }
        });
      });
  }

  return { init, preencher, ativarAba };
}
