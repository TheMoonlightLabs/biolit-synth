const API_BASE = window.BIOLIT_API_BASE || "https://an-priya-biolit-synth.moonlightlabs.workers.dev";

const statusEl = document.getElementById("api-status");
const searchForm = document.getElementById("search-form");
const queryInput = document.getElementById("query-input");
const sortSelect = document.getElementById("sort-select");
const srcEuropePmc = document.getElementById("src-europepmc");
const srcArxiv = document.getElementById("src-arxiv");
const resultsSection = document.getElementById("results-section");
const resultsHeading = document.getElementById("results-heading");
const resultsList = document.getElementById("results-list");
const clearResultsBtn = document.getElementById("clear-results");
const briefingsSection = document.getElementById("briefings-section");
const briefingContent = document.getElementById("briefing-content");
const briefingTabs = document.getElementById("briefing-tabs");

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function checkHealth() {
  try {
    const res = await fetch(`${API_BASE}/health`);
    const data = await res.json();
    statusEl.textContent = data.ok ? `API: online (v${data.version})` : "API: degraded";
  } catch {
    statusEl.textContent = "API: offline";
  }
}

async function copyCitation(query, format, btn) {
  const original = btn.textContent;
  btn.textContent = "Fetching…";
  try {
    const res = await fetch(`${API_BASE}/api/cite?q=${encodeURIComponent(query)}&format=${format}`);
    const text = await res.text();
    await navigator.clipboard.writeText(text);
    btn.textContent = `Copied ${format.toUpperCase()}!`;
  } catch {
    btn.textContent = "Copy failed";
  }
  setTimeout(() => { btn.textContent = original; }, 1800);
}

function renderPaperCard(paper) {
  const card = document.createElement("article");
  card.className = "paper-card";
  const authors = (paper.authors || []).slice(0, 4).join(", ") + ((paper.authors || []).length > 4 ? " et al." : "");
  const citeKey = paper.doi || paper.arxiv_id || paper.title;

  card.innerHTML = `
    <h3 class="paper-title">
      <a href="${escapeHtml(paper.url || "#")}" target="_blank" rel="noopener">${escapeHtml(paper.title)}</a>
    </h3>
    <div class="paper-meta">
      ${escapeHtml(authors)} • ${escapeHtml(paper.venue || "")} (${escapeHtml(paper.year || "n.d.")})
      ${paper.citations != null ? ` • ${paper.citations} citations` : ""}
    </div>
    ${paper.abstract || paper.takeaway ? `<p class="paper-abstract">${escapeHtml(paper.takeaway || paper.abstract)}</p>` : ""}
    <div class="paper-actions">
      ${(paper.sources || [paper.source || "verified"]).map((s) => `<span class="tag">${escapeHtml(s)}</span>`).join("")}
      ${paper.open_access ? `<span class="tag">Open Access</span>` : ""}
      <button class="cite-btn" data-format="bibtex">Copy BibTeX</button>
      <button class="cite-btn" data-format="apa">Copy APA</button>
    </div>
  `;

  card.querySelectorAll(".cite-btn").forEach((btn) => {
    btn.addEventListener("click", () => copyCitation(citeKey, btn.dataset.format, btn));
  });
  return card;
}

async function runSearch(query) {
  const sources = [];
  if (srcEuropePmc.checked) sources.push("europepmc");
  if (srcArxiv.checked) sources.push("arxiv");
  if (!sources.length) sources.push("europepmc", "arxiv");

  briefingsSection.classList.add("hidden");
  resultsSection.classList.remove("hidden");
  resultsHeading.textContent = `Searching "${query}"…`;
  resultsList.innerHTML = `<p class="muted">Querying ${sources.join(" + ")}…</p>`;

  try {
    const url = `${API_BASE}/api/search?q=${encodeURIComponent(query)}&sources=${sources.join(",")}&sort=${sortSelect.value}&limit=8`;
    const res = await fetch(url);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "Search failed");
    resultsHeading.textContent = `${data.count} results for "${query}"`;
    resultsList.innerHTML = "";
    if (!data.papers.length) {
      resultsList.innerHTML = `<p class="muted">No papers found. Try broadening your terms.</p>`;
      return;
    }
    data.papers.forEach((p) => resultsList.appendChild(renderPaperCard(p)));
  } catch (err) {
    resultsList.innerHTML = `<p class="muted">Error: ${escapeHtml(err.message)}</p>`;
  }
}

async function loadBriefing(topicId) {
  briefingContent.innerHTML = `<p class="muted">Loading ${escapeHtml(topicId)} briefing…</p>`;
  try {
    const res = await fetch(`${API_BASE}/api/briefings/${encodeURIComponent(topicId)}`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "Failed to load briefing");
    const b = data.briefing;

    briefingContent.innerHTML = `
      <h3>${escapeHtml(b.title)}</h3>
      <p class="muted">${escapeHtml(b.summary)}</p>
      <div class="query-chips" id="suggested-chips"></div>
      <div class="card-grid" id="briefing-papers"></div>
    `;

    const chipsEl = document.getElementById("suggested-chips");
    (b.suggested_queries || []).forEach((q) => {
      const btn = document.createElement("button");
      btn.className = "chip";
      btn.type = "button";
      btn.textContent = `Search: ${q}`;
      btn.addEventListener("click", () => {
        queryInput.value = q;
        runSearch(q);
      });
      chipsEl.appendChild(btn);
    });

    const papersEl = document.getElementById("briefing-papers");
    (b.papers || []).forEach((p) => papersEl.appendChild(renderPaperCard(p)));
  } catch (err) {
    briefingContent.innerHTML = `<p class="muted">Could not load briefing: ${escapeHtml(err.message)}</p>`;
  }
}

searchForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const q = queryInput.value.trim();
  if (q) runSearch(q);
});

clearResultsBtn.addEventListener("click", () => {
  resultsSection.classList.add("hidden");
  briefingsSection.classList.remove("hidden");
});

briefingTabs.addEventListener("click", (e) => {
  const btn = e.target.closest(".tab");
  if (!btn) return;
  briefingTabs.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
  btn.classList.add("active");
  loadBriefing(btn.dataset.topic);
});

checkHealth();
loadBriefing("biotech-climate");
