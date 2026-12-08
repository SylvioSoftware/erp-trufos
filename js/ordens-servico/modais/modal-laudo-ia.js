function escaparAttr(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function createModalLaudoIA({
  endpoints,
  resolverUrlWebhook,
  rodarAcaoBotao,
  obterChaveMemoria,
  obterContextoOS,
  onAplicarAprovado,
}) {
  function garantirModal() {
    let modal = document.getElementById("os-modal-laudo-ia");
    if (modal) return modal;

    modal = document.createElement("div");
    modal.id = "os-modal-laudo-ia";
    modal.style.cssText =
      "position:fixed;inset:0;background:rgba(15,23,42,0.6);display:none;align-items:center;justify-content:center;z-index:10000;padding:16px;";

    modal.innerHTML = `
      <div style="background:#fff;border-radius:12px;max-width:780px;width:100%;max-height:92vh;overflow:auto;padding:22px;box-shadow:0 24px 48px rgba(0,0,0,0.28);font-family:inherit;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;border-bottom:1px solid #e2e8f0;padding-bottom:12px;margin-bottom:14px;">
          <div>
            <h3 style="margin:0;font-size:1.15rem;color:#0f172a;">🤖 Revisão de Laudo com IA</h3>
            <div id="ia-modal-subtitulo" style="font-size:0.85rem;color:#64748b;margin-top:4px;"></div>
          </div>
          <span id="ia-modal-exemplos-badge" style="background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;border-radius:999px;padding:4px 10px;font-size:0.78rem;font-weight:600;white-space:nowrap;">
            Base: aguardando...
          </span>
        </div>

        <div id="ia-modal-status" style="display:none;padding:10px 12px;border-radius:8px;font-size:0.86rem;margin-bottom:14px;"></div>

        <div style="margin-bottom:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:8px;">
            <label for="ia-modal-constatado" style="font-weight:600;color:#1e293b;font-size:0.9rem;">
              Defeito Constatado
            </label>
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:0.85rem;color:#0f766e;font-weight:600;cursor:pointer;user-select:none;">
              <input type="checkbox" id="ia-chk-aprovado-constatado" />
              Aprovado (não revisar na IA)
            </label>
          </div>
          <textarea id="ia-modal-constatado" rows="4" class="form-control" style="width:100%;resize:vertical;" placeholder="Texto gerado/revisado para Defeito Constatado..."></textarea>
        </div>

        <div style="margin-bottom:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:8px;">
            <label for="ia-modal-solucao" style="font-weight:600;color:#1e293b;font-size:0.9rem;">
              Solução / Serviço Realizado
            </label>
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:0.85rem;color:#0f766e;font-weight:600;cursor:pointer;user-select:none;">
              <input type="checkbox" id="ia-chk-aprovado-solucao" />
              Aprovado (não revisar na IA)
            </label>
          </div>
          <textarea id="ia-modal-solucao" rows="5" class="form-control" style="width:100%;resize:vertical;" placeholder="Texto gerado/revisado para Solução / Serviço Realizado..."></textarea>
        </div>

        <div style="margin-bottom:18px;">
          <label for="ia-modal-instrucao" style="display:block;font-weight:600;color:#334155;font-size:0.85rem;margin-bottom:6px;">
            Ajuste opcional para próxima revisão na IA
          </label>
          <input type="text" id="ia-modal-instrucao" class="form-control" style="width:100%;" placeholder="Ex.: citar teste de estanqueidade, manter tom mais objetivo..." />
        </div>

        <div style="display:flex;flex-wrap:wrap;justify-content:flex-end;gap:10px;border-top:1px solid #e2e8f0;padding-top:14px;">
          <button type="button" id="ia-btn-cancelar" class="btn-secondary">Cancelar</button>
          <button type="button" id="ia-btn-revisar" class="btn-secondary">🔄 Revisar com IA</button>
          <button type="button" id="ia-btn-aprovar" class="btn-primary">✅ Aprovar e Aplicar</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    return modal;
  }

  function definirStatus(msg, tipo = "info") {
    const box = document.getElementById("ia-modal-status");
    if (!box) return;
    if (!msg) {
      box.style.display = "none";
      box.textContent = "";
      return;
    }
    const estilos = {
      info: "background:#f1f5f9;color:#1e293b;border:1px solid #cbd5e1;",
      erro: "background:#fef2f2;color:#991b1b;border:1px solid #fecaca;",
      sucesso: "background:#f0fdf4;color:#166534;border:1px solid #bbf7d0;",
    };
    box.style.cssText = `display:block;padding:10px 12px;border-radius:8px;font-size:0.86rem;margin-bottom:14px;${estilos[tipo] || estilos.info}`;
    box.textContent = msg;
  }

  function montarPayload(acao) {
    const osId = obterChaveMemoria?.() || "";
    const ctx = obterContextoOS?.() || {};

    const constatadoAprovado = Boolean(
      document.getElementById("ia-chk-aprovado-constatado")?.checked,
    );
    const solucaoAprovada = Boolean(
      document.getElementById("ia-chk-aprovado-solucao")?.checked,
    );

    const constatadoTextoModal =
      document.getElementById("ia-modal-constatado")?.value ?? "";
    const solucaoTextoModal =
      document.getElementById("ia-modal-solucao")?.value ?? "";
    const instrucaoRevisao =
      document.getElementById("ia-modal-instrucao")?.value.trim() || "";

    const base = {
      acao,
      chave_memoria: osId,
      os_id: osId,
      equipamento: ctx.equipamento || {
        tipo: "",
        fabricante: "",
        modelo: "",
        numero_serie: "",
      },
      equipamento_resumo: ctx.equipamento_resumo || "",
      defeito_relatado: ctx.defeito_relatado || "",
      observacoes_internas: ctx.observacoes_internas || "",
    };

    if (acao === "gerar") {
      return {
        ...base,
        defeito_constatado: ctx.defeito_constatado || "",
        servico_realizado: ctx.servico_realizado || "",
      };
    }

    if (acao === "revisar") {
      return {
        ...base,
        instrucao_revisao: instrucaoRevisao,
        defeito_constatado: {
          aprovado: constatadoAprovado,
          texto: constatadoAprovado ? null : constatadoTextoModal,
        },
        servico_realizado: {
          aprovado: solucaoAprovada,
          texto: solucaoAprovada ? null : solucaoTextoModal,
        },
      };
    }

    return {
      ...base,
      defeito_constatado: constatadoTextoModal.trim(),
      servico_realizado: solucaoTextoModal.trim(),
      status_revisao:
        constatadoAprovado || solucaoAprovada ? "REVISADO" : "APROVADO",
    };
  }

  function aplicarResposta(res) {
    const data = Array.isArray(res) ? res[0] : res?.data || res || {};
    const chkConst = document.getElementById("ia-chk-aprovado-constatado");
    const chkSol = document.getElementById("ia-chk-aprovado-solucao");
    const txtConst = document.getElementById("ia-modal-constatado");
    const txtSol = document.getElementById("ia-modal-solucao");
    const badgeEx = document.getElementById("ia-modal-exemplos-badge");

    if (typeof data.exemplos_utilizados === "number" && badgeEx) {
      badgeEx.textContent = `Base: ${data.exemplos_utilizados} exemplo(s) do tipo`;
    }

    if (
      txtConst &&
      !chkConst?.checked &&
      typeof data.defeito_constatado === "string"
    ) {
      txtConst.value = data.defeito_constatado;
    }
    if (
      txtSol &&
      !chkSol?.checked &&
      typeof data.servico_realizado === "string"
    ) {
      txtSol.value = data.servico_realizado;
    }
  }

  async function chamarEndpoint(payloadObj) {
    const urlIA = resolverUrlWebhook(
      endpoints,
      "melhorarLaudoIA",
      "os-laudo-ia",
    );
    if (!urlIA) throw new Error("Endpoint de IA não configurado.");
    const r = await fetch(urlIA, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payloadObj),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const txt = await r.text();
    if (!txt?.trim()) return {};
    return JSON.parse(txt);
  }

  function init() {
    const modal = garantirModal();
    const btnAbrir = document.getElementById("btn-laudo-ia");
    const btnCancelar = document.getElementById("ia-btn-cancelar");
    const btnRevisar = document.getElementById("ia-btn-revisar");
    const btnAprovar = document.getElementById("ia-btn-aprovar");

    const fecharModal = () => {
      modal.style.display = "none";
      definirStatus("");
    };

    btnCancelar?.addEventListener("click", fecharModal);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) fecharModal();
    });

    btnAbrir?.addEventListener("click", async () => {
      const ctx = obterContextoOS?.() || {};
      const relato = String(ctx.defeito_relatado || "").trim();
      const constatado = String(ctx.defeito_constatado || "").trim();
      const servico = String(ctx.servico_realizado || "").trim();
      const obs = String(ctx.observacoes_internas || "").trim();

      if (!relato && !constatado && !servico && !obs) {
        alert("Preencha ao menos um campo técnico antes de pedir ajuda à IA.");
        return;
      }

      const chaveOs = obterChaveMemoria?.() || "";
      const equipResumo = String(ctx.equipamento_resumo || "").trim();

      document.getElementById("ia-modal-subtitulo").textContent =
        `OS #${escaparAttr(chaveOs)}${equipResumo ? ` • ${escaparAttr(equipResumo)}` : ""}`;
      document.getElementById("ia-chk-aprovado-constatado").checked = false;
      document.getElementById("ia-chk-aprovado-solucao").checked = false;
      document.getElementById("ia-modal-instrucao").value = "";
      document.getElementById("ia-modal-constatado").value = constatado;
      document.getElementById("ia-modal-solucao").value = servico;
      document.getElementById("ia-modal-exemplos-badge").textContent =
        "Base: consultando...";

      modal.style.display = "flex";
      definirStatus(
        "⏳ Gerando primeira sugestão com base no histórico...",
        "info",
      );

      await rodarAcaoBotao(btnAbrir, "⏳ Gerando IA...", async () => {
        try {
          const res = await chamarEndpoint(montarPayload("gerar"));
          aplicarResposta(res);
          definirStatus(
            "Sugestão gerada. Marque 'Aprovado' nos blocos prontos ou clique em 'Revisar com IA'.",
            "sucesso",
          );
        } catch (err) {
          console.error("Erro ao gerar laudo com IA:", err);
          document.getElementById("ia-modal-exemplos-badge").textContent =
            "Base: indisponível";
          definirStatus(
            "Não foi possível obter resposta da IA agora. Você pode editar manualmente ou tentar novamente.",
            "erro",
          );
        }
      });
    });

    btnRevisar?.addEventListener("click", async () => {
      const chkConst = Boolean(
        document.getElementById("ia-chk-aprovado-constatado")?.checked,
      );
      const chkSol = Boolean(
        document.getElementById("ia-chk-aprovado-solucao")?.checked,
      );
      const instr =
        document.getElementById("ia-modal-instrucao")?.value.trim() || "";

      if (chkConst && chkSol && !instr) {
        definirStatus(
          "Ambos os campos já estão marcados como Aprovados. Desmarque um campo ou informe um ajuste para revisar.",
          "info",
        );
        return;
      }

      definirStatus("⏳ Enviando alterações para revisão da IA...", "info");
      await rodarAcaoBotao(btnRevisar, "⏳ Revisando...", async () => {
        try {
          const res = await chamarEndpoint(montarPayload("revisar"));
          aplicarResposta(res);
          document.getElementById("ia-modal-instrucao").value = "";
          definirStatus("Nova versão recebida da IA.", "sucesso");
        } catch (err) {
          console.error("Erro ao revisar laudo com IA:", err);
          definirStatus("Falha ao revisar com a IA. Tente novamente.", "erro");
        }
      });
    });

    btnAprovar?.addEventListener("click", async () => {
      const constFinal =
        document.getElementById("ia-modal-constatado")?.value ?? "";
      const solFinal = document.getElementById("ia-modal-solucao")?.value ?? "";

      onAplicarAprovado?.({
        defeito_constatado: constFinal,
        servico_realizado: solFinal,
      });

      await rodarAcaoBotao(btnAprovar, "⏳ Salvando...", async () => {
        try {
          await chamarEndpoint(montarPayload("aprovar"));
        } catch (err) {
          console.warn("Aviso ao registrar exemplo aprovado na base:", err);
        } finally {
          fecharModal();
        }
      });
    });
  }

  return { init };
}
