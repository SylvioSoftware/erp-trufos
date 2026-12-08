function escaparAttr(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatarRevisaoExibicao(rev) {
  if (typeof rev === "string" && /^rev\d+$/i.test(rev.trim())) {
    return rev.trim().toLowerCase();
  }
  return `rev${String(Math.max(0, Number(rev) || 0)).padStart(2, "0")}`;
}

export function createOSDocumentos({
  endpoints,
  resolverUrlWebhook,
  formatarValorDataLog,
  obterPayloadAtual,
  obterImagensAtual,
  onAbrirImpressao,
}) {
  let documentosGerados = [];
  let contatosCliente = [];
  let tokenCarregamento = 0;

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

  function lerLocais(osId) {
    if (!osId) return [];
    try {
      const raw = localStorage.getItem(`trufos_docs_os_${osId}`);
      const arr = JSON.parse(raw || "[]");
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function salvarLocal(doc) {
    const osId = doc?.os_id || document.getElementById("os-id")?.value;
    if (!osId) return;
    const atuais = lerLocais(osId);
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

  function render() {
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
        onAbrirImpressao?.({
          dados: { ...(obterPayloadAtual?.() || {}), ...(doc.dados_os || {}) },
          imagens: obterImagensAtual?.() || [],
          modo: ehOrc ? "orcamento" : "os",
          revisao: doc.revisao || "rev00",
        });
      }),
    );

    tbody.querySelectorAll(".btn-doc-mail").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const doc = documentosGerados[Number(btn.dataset.idx)];
        if (!doc) return;
        await enviarViaN8n("email", {
          ...(obterPayloadAtual?.() || {}),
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
        await enviarViaN8n("whatsapp", {
          ...(obterPayloadAtual?.() || {}),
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

  async function carregarDaOS(osId, token = null) {
    if (!osId) {
      documentosGerados = [];
      render();
      return;
    }
    const tokenAtual = token ?? ++tokenCarregamento;
    const locais = lerLocais(osId);

    if (!urlListarDocumentos) {
      documentosGerados = locais;
      render();
      return;
    }

    try {
      const r = await fetch(urlListarDocumentos, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ os_id: Number(osId) }),
      });
      if (tokenAtual !== tokenCarregamento) return;
      if (r.ok) {
        const txt = await r.text();
        if (tokenAtual !== tokenCarregamento) return;
        if (txt?.trim()) {
          const parsed = JSON.parse(txt);
          const remotos = Array.isArray(parsed)
            ? parsed
            : parsed?.documentos || parsed?.data || parsed?.registros || [];
          documentosGerados = remotos.length ? remotos : locais;
          render();
          return;
        }
      }
    } catch (err) {
      if (tokenAtual !== tokenCarregamento) return;
      console.warn("Aviso ao listar documentos da OS:", err);
    }

    documentosGerados = locais;
    render();
  }

  async function gerarViaN8n(payloadDoc) {
    salvarLocal(payloadDoc);
    documentosGerados = lerLocais(payloadDoc.os_id);
    render();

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
        salvarLocal({ ...payloadDoc, ...docRetorno });
        documentosGerados = lerLocais(payloadDoc.os_id);
        render();
      }
      return docRetorno;
    } catch (err) {
      console.warn("Aviso ao gerar/registrar documento no n8n:", err);
      return null;
    }
  }

  async function enviarViaN8n(canal, dadosEnvio) {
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
      if (dadosEnvio.id) await carregarDaOS(dadosEnvio.id);
    } catch (err) {
      console.error("Erro ao enviar documento:", err);
      alert("Não foi possível disparar o envio do documento.");
    }
  }

  function limpar() {
    tokenCarregamento++;
    documentosGerados = [];
    contatosCliente = [];
    render();
  }

  function proximoTokenCarregamento() {
    return ++tokenCarregamento;
  }

  return {
    limpar,
    render,
    carregarDaOS,
    carregarContatosDoCliente,
    gerarViaN8n,
    enviarViaN8n,
    proximoTokenCarregamento,
  };
}
