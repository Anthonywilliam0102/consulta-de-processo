const form = document.getElementById("searchForm");
const cpfInput = document.getElementById("cpfInput");
const submitButton = document.getElementById("submitButton");
const clearButton = document.getElementById("clearButton");
const demoButton = document.getElementById("demoButton");
const results = document.getElementById("results");
const feedback = document.getElementById("feedback");
const recentSearches = document.getElementById("recentSearches");
const summaryTotal = document.getElementById("summaryTotal");
const summaryCpf = document.getElementById("summaryCpf");
const statusChip = document.getElementById("statusChip");
const processCardTemplate = document.getElementById("processCardTemplate");

const RECENT_KEY = "sales_consulta_recente_v1";
const DEMO_CPF = "11072154471";

function sanitizeCpf(value = "") {
  return String(value).replace(/\D/g, "").slice(0, 11);
}

function maskCpf(value = "") {
  const digits = sanitizeCpf(value);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return digits.replace(/(\d{3})(\d+)/, "$1.$2");
  if (digits.length <= 9) return digits.replace(/(\d{3})(\d{3})(\d+)/, "$1.$2.$3");
  return digits.replace(/(\d{3})(\d{3})(\d{3})(\d{0,2}).*/, "$1.$2.$3-$4");
}

function escapeHtml(text = "") {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function setStatusChip(mode, text) {
  statusChip.className = `status-chip ${mode}`;
  statusChip.textContent = text;
}

function showFeedback(message, type = "success") {
  feedback.classList.remove("hidden", "feedback-success", "feedback-error");
  feedback.classList.add(type === "error" ? "feedback-error" : "feedback-success");
  feedback.textContent = message;
}

function hideFeedback() {
  feedback.classList.add("hidden");
  feedback.textContent = "";
}

function setLoading(isLoading) {
  submitButton.disabled = isLoading;
  submitButton.textContent = isLoading ? "Consultando..." : "Consultar";
  setStatusChip(isLoading ? "status-loading" : "status-ready", isLoading ? "Consultando ADVBOX..." : "Integração pronta");
}

function getRecentSearches() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
  } catch {
    return [];
  }
}

function saveRecentSearch(item) {
  const list = getRecentSearches();
  const withoutCurrent = list.filter((entry) => entry.cpf !== item.cpf);
  const updated = [item, ...withoutCurrent].slice(0, 6);
  localStorage.setItem(RECENT_KEY, JSON.stringify(updated));
  renderRecentSearches();
}

function renderRecentSearches() {
  const list = getRecentSearches();

  if (!list.length) {
    recentSearches.className = "recent-searches empty-state small";
    recentSearches.innerHTML = "Nenhuma consulta registrada nesta máquina.";
    return;
  }

  recentSearches.className = "recent-searches";
  recentSearches.innerHTML = list
    .map(
      (item) => `
        <article class="recent-item fade-scale">
          <div>
            <strong>${escapeHtml(item.cpf)}</strong>
            <span>${escapeHtml(item.timestamp)}</span>
          </div>
          <div>
            <strong>${escapeHtml(String(item.total))} processo(s)</strong>
            <span>${escapeHtml(item.preview || "Consulta realizada")}</span>
          </div>
        </article>
      `
    )
    .join("");
}

function renderEmptyResults(message) {
  results.className = "results-list empty-state";
  results.textContent = message;
}

function copyText(text) {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text);
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
  return Promise.resolve();
}

function renderResults(payload) {
  const processos = Array.isArray(payload.processos) ? payload.processos : [];
  summaryTotal.textContent = String(payload.totalProcessos ?? processos.length ?? 0);
  summaryCpf.textContent = payload.cpf || "—";

  if (!processos.length) {
    renderEmptyResults("Nenhum processo encontrado para o CPF informado.");
    return;
  }

  results.className = "results-list";
  results.innerHTML = "";

  processos.forEach((processo) => {
    const fragment = processCardTemplate.content.cloneNode(true);
    fragment.querySelector('[data-field="cliente"]').textContent = processo.cliente || "Cliente não informado";
    fragment.querySelector('[data-field="situacao"]').textContent = processo.situacao || "Sem situação";
    fragment.querySelector('[data-field="numeroProcesso"]').textContent = processo.numeroProcesso || "Sem número";
    fragment.querySelector('[data-field="fase"]').textContent = processo.fase || "Sem fase";
    fragment.querySelector('[data-field="etapa"]').textContent = processo.etapa || "Sem etapa";
    fragment.querySelector('[data-field="responsavel"]').textContent = processo.responsavel || "Não informado";
    fragment.querySelector('[data-field="tipo"]').textContent = processo.tipo || "Não informado";
    fragment.querySelector('[data-field="protocolo"]').textContent = processo.protocolo || "Sem protocolo";

    const card = fragment.querySelector(".process-card");
    const copyButton = fragment.querySelector('[data-action="copy"]');

    const resumo = [
      `Cliente: ${processo.cliente || "Cliente não informado"}`,
      `Processo: ${processo.numeroProcesso || "Sem número"}`,
      `Fase: ${processo.fase || "Sem fase"}`,
      `Etapa: ${processo.etapa || "Sem etapa"}`,
      `Situação: ${processo.situacao || "Sem situação"}`,
      `Responsável: ${processo.responsavel || "Não informado"}`
    ].join("\n");

    copyButton.addEventListener("click", async () => {
      try {
        await copyText(resumo);
        copyButton.textContent = "Resumo copiado";
        setTimeout(() => {
          copyButton.textContent = "Copiar resumo";
        }, 1500);
      } catch {
        copyButton.textContent = "Falha ao copiar";
        setTimeout(() => {
          copyButton.textContent = "Copiar resumo";
        }, 1500);
      }
    });

    results.appendChild(card);
  });

  const primeiro = processos[0];
  saveRecentSearch({
    cpf: payload.cpf || "—",
    total: payload.totalProcessos || processos.length,
    preview: primeiro ? `${primeiro.fase || "Sem fase"} • ${primeiro.etapa || "Sem etapa"}` : "Sem resultado",
    timestamp: new Date().toLocaleString("pt-BR")
  });
}

async function consultarCpf(cpf) {
  hideFeedback();
  renderEmptyResults("Consultando processos na ADVBOX...");
  setLoading(true);

  try {
    const response = await fetch(`/api/processos?cpf=${encodeURIComponent(cpf)}`, {
      method: "GET",
      headers: { Accept: "application/json" }
    });

    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(payload.message || "Não foi possível concluir a consulta.");
    }

    renderResults(payload);

    if ((payload.totalProcessos || 0) > 0) {
      showFeedback(`Consulta concluída. ${payload.totalProcessos} processo(s) localizado(s) para ${payload.cpf}.`, "success");
    } else {
      showFeedback(`Consulta concluída. Nenhum processo localizado para ${payload.cpf}.`, "success");
    }

    setStatusChip("status-ready", "Integração pronta");
  } catch (error) {
    renderEmptyResults("Não foi possível carregar os processos.");
    showFeedback(error.message || "Erro inesperado ao consultar a ADVBOX.", "error");
    setStatusChip("status-error", "Falha na consulta");
  } finally {
    setLoading(false);
  }
}

cpfInput.addEventListener("input", (event) => {
  event.target.value = maskCpf(event.target.value);
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const cpf = sanitizeCpf(cpfInput.value);

  if (cpf.length !== 11) {
    showFeedback("Informe um CPF válido com 11 dígitos.", "error");
    cpfInput.focus();
    return;
  }

  await consultarCpf(cpf);
});

clearButton.addEventListener("click", () => {
  cpfInput.value = "";
  summaryTotal.textContent = "—";
  summaryCpf.textContent = "—";
  hideFeedback();
  setStatusChip("status-ready", "Integração pronta");
  renderEmptyResults("Faça uma consulta para visualizar os processos do cliente.");
  cpfInput.focus();
});

demoButton.addEventListener("click", () => {
  cpfInput.value = maskCpf(DEMO_CPF);
  cpfInput.focus();
});

renderRecentSearches();
renderEmptyResults("Faça uma consulta para visualizar os processos do cliente.");
setStatusChip("status-ready", "Integração pronta");