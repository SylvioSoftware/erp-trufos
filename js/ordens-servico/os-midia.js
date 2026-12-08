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

export function createOSMidia({
  endpoints,
  resolverUrlWebhook,
  rodarAcaoBotao,
  gerarNomeTimestampSeq,
}) {
  let imagens = [];
  let contadorSeqArquivo = 0;
  let tokenCarregamento = 0;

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

  function render() {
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
        render();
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

  async function carregarDaOS(osId, token = null) {
    if (!osId || !urlListarImagens) return;
    const tokenAtual = token ?? ++tokenCarregamento;
    try {
      const r = await fetch(urlListarImagens, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ os_id: Number(osId) }),
      });
      if (tokenAtual !== tokenCarregamento) return;
      if (!r.ok) {
        render();
        return;
      }
      const texto = await r.text();
      if (tokenAtual !== tokenCarregamento) return;
      if (!texto?.trim()) {
        render();
        return;
      }
      const parsed = JSON.parse(texto);
      if (tokenAtual !== tokenCarregamento) return;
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
      render();
    } catch (errList) {
      if (tokenAtual !== tokenCarregamento) return;
      console.warn("Aviso ao carregar imagens da OS:", errList);
      render();
    }
  }

  async function salvarNovasDaOS(idFinal, dadosBase) {
    const novasImagens = imagens.filter(
      (img) => typeof img.dataUrl === "string" && img.dataUrl.includes(","),
    );
    if (!idFinal || !novasImagens.length || !urlSalvarImagens) return;

    const rImg = await fetch(urlSalvarImagens, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...dadosBase,
        id: idFinal,
        os_id: idFinal,
        imagens: novasImagens,
      }),
    });
    if (!rImg.ok) return;

    const txtImg = await rImg.text();
    if (!txtImg?.trim()) return;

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
        const alvo = imagens.find((i) => i.nome === (s.nome || s.nome_arquivo));
        if (alvo) {
          alvo.id = s.id ?? alvo.id;
          alvo.drive_file_id = s.drive_file_id ?? alvo.drive_file_id;
          alvo.url = montarUrlVisualizacao(s) || alvo.url;
          delete alvo.dataUrl;
        }
      });
      render();
    } catch {
      // resposta simples sem JSON estruturado
    }
  }

  function limpar() {
    tokenCarregamento++;
    imagens = [];
    contadorSeqArquivo = 0;
    render();
  }

  function definirImagens(lista) {
    imagens = Array.isArray(lista) ? JSON.parse(JSON.stringify(lista)) : [];
    render();
  }

  function obterImagens() {
    return imagens;
  }

  function proximoTokenCarregamento() {
    return ++tokenCarregamento;
  }

  function mostrarCarregando() {
    const box = document.getElementById("os-galeria-imagens");
    if (box) {
      box.innerHTML = `<div style="grid-column:1/-1;padding:30px;text-align:center;background:#f8fafc;border:2px dashed #cbd5e1;border-radius:8px;color:#64748b">⏳ Carregando imagens da OS...</div>`;
    }
  }

  function init() {
    const processarArquivos = async (fileList) => {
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
          render();
        } catch (errArq) {
          console.error("Erro ao processar arquivo da Aba 5:", errArq);
          alert(`Não foi possível processar o arquivo "${f.name}".`);
        }
      }
    };

    ["os-input-camera", "os-input-galeria"].forEach((id) =>
      document.getElementById(id)?.addEventListener("change", async (e) => {
        await processarArquivos(e.target.files);
        e.target.value = "";
      }),
    );
  }

  return {
    init,
    limpar,
    render,
    definirImagens,
    obterImagens,
    carregarDaOS,
    salvarNovasDaOS,
    proximoTokenCarregamento,
    mostrarCarregando,
    temEndpointListar: Boolean(urlListarImagens),
  };
}
