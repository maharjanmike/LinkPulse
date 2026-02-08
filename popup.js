/* ============================================
   LinkPulse — Popup Controller
   Reconnectable view — scan state lives in
   background.js and survives popup close.
   ============================================ */

const state = {
  links: [],
  filter: "all",
  sort: "order",
  searchQuery: "",
  scanning: false,
  completed: 0,
  total: 0,
};

// DOM references
const $ = (id) => document.getElementById(id);
const scanBtn = $("scanBtn");
const statsBar = $("statsBar");
const statTotal = $("statTotal");
const statOk = $("statOk");
const statBroken = $("statBroken");
const statRedirect = $("statRedirect");
const progressContainer = $("progressContainer");
const progressBar = $("progressBar");
const progressText = $("progressText");
const searchInput = $("searchInput");
const filterSelect = $("filterSelect");
const sortSelect = $("sortSelect");
const openTabBtn = $("openTabBtn");
const exportBtn = $("exportBtn");
const resultsList = $("resultsList");
const emptyState = $("emptyState");
const errorBanner = $("errorBanner");

let port = null;

// ============================================
// Init — connect to background, restore state
// ============================================

document.addEventListener("DOMContentLoaded", () => {
  if (scanBtn) scanBtn.addEventListener("click", startScan);
  searchInput.addEventListener("input", onSearchChange);
  filterSelect.addEventListener("change", onFilterChange);
  sortSelect.addEventListener("change", onSortChange);
  statsBar.addEventListener("click", onStatClick);
  if (openTabBtn) openTabBtn.addEventListener("click", openInTab);
  exportBtn.addEventListener("click", exportCSV);

  connectToBackground();
});

function connectToBackground() {
  port = chrome.runtime.connect({ name: "linkcheck" });

  port.onMessage.addListener((msg) => {
    // Full state snapshot (on connect or scan start)
    if (msg.type === "state") {
      loadState(msg.data);
      return;
    }

    // Incremental result during scan
    if (msg.type === "result") {
      const { indices, classification, result } = msg.data;

      indices.forEach((idx) => {
        if (state.links[idx]) {
          state.links[idx].statusCode = result.status;
          state.links[idx].statusText = result.statusText;
          state.links[idx].redirected = result.redirected;
          state.links[idx].finalUrl = result.finalUrl;
          state.links[idx].error = result.error;
          state.links[idx].status = classification;
        }
      });

      state.completed += indices.length;
      updateProgress();
      updateStats();
      scheduleRender();
      return;
    }

    // Error from background
    if (msg.type === "error") {
      showError(msg.message);
      return;
    }

    // Scan complete
    if (msg.done) {
      state.scanning = false;
      setScanningUI(false);
      hideProgress();
      scheduleRender();
    }
  });

  port.onDisconnect.addListener(() => {
    port = null;
  });

  // Request current state from background
  port.postMessage({ action: "getState" });
}

// ============================================
// Load State from Background
// ============================================

function loadState(bgState) {
  state.links = bgState.links || [];
  state.completed = bgState.completed || 0;
  state.total = bgState.total || 0;
  state.scanning = bgState.scanning || false;

  setScanningUI(state.scanning);

  if (state.scanning) {
    showProgress();
  } else {
    hideProgress();
  }

  updateProgress();
  updateStats();
  renderResults();
}

// ============================================
// Start Scan — delegate to background
// ============================================

async function startScan() {
  if (state.scanning) return;
  if (!port) connectToBackground();

  hideError();

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab || tab.url.startsWith("chrome://") || tab.url.startsWith("about:") || tab.url.startsWith("chrome-extension://")) {
      showError("Cannot scan this page. Try a regular webpage.");
      return;
    }

    // Tell background to start — it handles everything
    port.postMessage({ action: "startScan", tabId: tab.id });
  } catch (err) {
    showError("Failed to start scan: " + err.message);
  }
}

// ============================================
// Open in Tab
// ============================================

function openInTab() {
  chrome.tabs.create({ url: chrome.runtime.getURL("results.html") });
}

// ============================================
// Rendering
// ============================================

let renderScheduled = false;

function scheduleRender() {
  if (renderScheduled) return;
  renderScheduled = true;
  requestAnimationFrame(() => {
    renderResults();
    renderScheduled = false;
  });
}

function renderResults() {
  let filtered = getFilteredLinks();

  resultsList.innerHTML = "";

  if (state.links.length === 0 && !state.scanning) {
    resultsList.appendChild(emptyState);
    emptyState.style.display = "";
    return;
  }

  if (filtered.length === 0) {
    const noResults = document.createElement("div");
    noResults.className = "no-results";
    noResults.innerHTML = "<p>No links match your filters.</p>";
    resultsList.appendChild(noResults);
    return;
  }

  const fragment = document.createDocumentFragment();
  filtered.forEach((link, i) => {
    const el = createResultElement(link, i);
    fragment.appendChild(el);
  });
  resultsList.appendChild(fragment);
}

function createResultElement(link, animIndex) {
  const div = document.createElement("div");
  div.className = `result-item status-${link.status}`;
  div.style.animationDelay = `${Math.min(animIndex * 0.03, 0.5)}s`;

  const statusLabel = getStatusLabel(link);
  const codeDisplay = link.statusCode !== null ? link.statusCode : "...";
  const codeClass = link.status;

  div.innerHTML = `
    <div class="result-row">
      <span class="status-dot ${link.status}"></span>
      <span class="result-url" title="${escapeHtml(link.url)}">${escapeHtml(truncateUrl(link.url, 48))}</span>
      <span class="result-code ${codeClass}">${codeDisplay}</span>
    </div>
    <div class="result-meta">
      <span class="result-text" title="${escapeHtml(link.text)}">${escapeHtml(truncate(link.text, 50))}</span>
      <span class="result-status-label ${link.status}">${statusLabel}</span>
    </div>
  `;

  div.addEventListener("click", () => {
    chrome.tabs.create({ url: link.url });
  });

  return div;
}

function getStatusLabel(link) {
  if (link.status === "ok") return "OK";
  if (link.status === "broken") return link.error || "Broken";
  if (link.status === "redirect") return "Redirect";
  if (link.status === "skipped") return "Skipped";
  return "Pending";
}

// ============================================
// Filtering, Sorting, Searching
// ============================================

function getFilteredLinks() {
  let links = [...state.links];

  if (state.filter !== "all") {
    links = links.filter((l) => l.status === state.filter);
  }

  if (state.searchQuery) {
    const q = state.searchQuery.toLowerCase();
    links = links.filter(
      (l) =>
        l.url.toLowerCase().includes(q) ||
        l.text.toLowerCase().includes(q)
    );
  }

  switch (state.sort) {
    case "status":
      const order = { broken: 0, redirect: 1, pending: 2, ok: 3, skipped: 4 };
      links.sort((a, b) => (order[a.status] ?? 5) - (order[b.status] ?? 5));
      break;
    case "url":
      links.sort((a, b) => a.url.localeCompare(b.url));
      break;
  }

  return links;
}

function onSearchChange() {
  state.searchQuery = searchInput.value;
  scheduleRender();
}

function onFilterChange() {
  state.filter = filterSelect.value;
  updateActiveStatChip();
  scheduleRender();
}

function onStatClick(e) {
  const stat = e.target.closest("[data-filter]");
  if (!stat) return;

  state.filter = stat.dataset.filter;
  filterSelect.value = state.filter;
  updateActiveStatChip();
  scheduleRender();
}

function updateActiveStatChip() {
  statsBar.querySelectorAll(".stat").forEach((el) => {
    el.classList.toggle("active", el.dataset.filter === state.filter);
  });
}

function onSortChange() {
  state.sort = sortSelect.value;
  scheduleRender();
}

// ============================================
// Stats
// ============================================

function updateStats() {
  const total = state.links.length;
  const ok = state.links.filter((l) => l.status === "ok").length;
  const broken = state.links.filter((l) => l.status === "broken").length;
  const redirect = state.links.filter((l) => l.status === "redirect").length;

  statTotal.textContent = total;
  statOk.textContent = ok;
  statBroken.textContent = broken;
  statRedirect.textContent = redirect;
}

// ============================================
// Progress
// ============================================

function showProgress() {
  progressContainer.classList.add("visible");
}

function hideProgress() {
  progressContainer.classList.remove("visible");
}

function updateProgress() {
  const pct = state.total > 0 ? Math.round((state.completed / state.total) * 100) : 0;
  progressBar.style.width = pct + "%";
  progressText.textContent = `${state.completed} / ${state.total}`;
}

// ============================================
// CSV Export
// ============================================

function exportCSV() {
  if (state.links.length === 0) return;

  const header = "URL,Link Text,Status Code,Status,Redirected,Final URL,Error\n";
  const rows = state.links
    .map(
      (l) =>
        `"${csvEscape(l.url)}","${csvEscape(l.text)}",${l.statusCode ?? ""},"${l.status}",${l.redirected},"${csvEscape(l.finalUrl || "")}","${csvEscape(l.error || "")}"`
    )
    .join("\n");

  const csv = header + rows;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = `linktester-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ============================================
// UI Helpers
// ============================================

function setScanningUI(scanning) {
  if (!scanBtn) return;
  scanBtn.classList.toggle("scanning", scanning);
  scanBtn.innerHTML = scanning
    ? `<svg class="btn-icon" width="14" height="14" viewBox="0 0 24 24" fill="none">
         <path d="M23 4v6h-6M1 20v-6h6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
         <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"
               stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
       </svg> Scanning...`
    : `<svg class="btn-icon" width="14" height="14" viewBox="0 0 24 24" fill="none">
         <path d="M23 4v6h-6M1 20v-6h6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
         <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"
               stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
       </svg> Scan Page`;
}

function showError(msg) {
  errorBanner.textContent = msg;
  errorBanner.classList.add("visible");
}

function hideError() {
  errorBanner.classList.remove("visible");
  errorBanner.textContent = "";
}

// ============================================
// Utilities
// ============================================

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function truncate(str, max) {
  if (!str) return "";
  return str.length > max ? str.substring(0, max) + "..." : str;
}

function truncateUrl(url, max) {
  try {
    const u = new URL(url);
    let display = u.hostname + u.pathname;
    if (u.search) display += u.search;
    if (display.length > max) {
      return display.substring(0, max) + "...";
    }
    return display;
  } catch {
    return truncate(url, max);
  }
}

function csvEscape(str) {
  if (!str) return "";
  return str.replace(/"/g, '""');
}
