/* ============================================
   LinkPulse — Background Service Worker
   Source of truth for scan state.
   Scan survives popup close/reopen.
   ============================================ */

const MAX_CONCURRENT = 6;
const TIMEOUT_MS = 10000;

// ============================================
// Scan State (persists across popup lifecycle)
// ============================================

let scanState = {
  links: [],
  completed: 0,
  total: 0,
  scanning: false,
  tabId: null,
};

let urlToIndices = {};
const connectedPorts = new Set();

// ============================================
// Port Management
// ============================================

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "linkcheck") return;

  connectedPorts.add(port);

  port.onDisconnect.addListener(() => {
    connectedPorts.delete(port);
    // Scan keeps running — state stays in scanState
  });

  port.onMessage.addListener(async (msg) => {
    if (msg.action === "getState") {
      port.postMessage({ type: "state", data: scanState });
    }

    if (msg.action === "startScan") {
      await startScan(msg.tabId);
    }

  });
});

function broadcast(message) {
  for (const port of connectedPorts) {
    try {
      port.postMessage(message);
    } catch {
      connectedPorts.delete(port);
    }
  }
}

// ============================================
// Scan Orchestration
// ============================================

async function startScan(tabId) {
  // Reset state
  scanState = {
    links: [],
    completed: 0,
    total: 0,
    scanning: true,
    tabId: tabId,
  };
  urlToIndices = {};

  broadcast({ type: "state", data: scanState });

  // Inject content script to extract links
  let extractedLinks;
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      files: ["content.js"],
    });
    extractedLinks = results?.[0]?.result;
  } catch (err) {
    scanState.scanning = false;
    broadcast({ type: "error", message: "Cannot scan this page. Try a regular webpage." });
    broadcast({ type: "state", data: scanState });
    return;
  }

  if (!extractedLinks || extractedLinks.length === 0) {
    scanState.scanning = false;
    broadcast({ type: "error", message: "No links found on this page." });
    broadcast({ type: "state", data: scanState });
    return;
  }

  // Build links with pending status
  scanState.total = extractedLinks.length;
  scanState.links = extractedLinks.map((link, i) => ({
    ...link,
    index: i,
    status: "pending",
    statusCode: null,
    statusText: "",
    redirected: false,
    finalUrl: "",
    error: null,
  }));

  // Build dedup map
  urlToIndices = {};
  scanState.links.forEach((link, i) => {
    if (!urlToIndices[link.url]) urlToIndices[link.url] = [];
    urlToIndices[link.url].push(i);
  });

  const uniqueUrls = Object.keys(urlToIndices);

  // Send initial state with all pending links
  broadcast({ type: "state", data: scanState });

  // Process with concurrency pool
  let fetchIndex = 0;
  let brokenCount = 0;

  const workers = Array.from(
    { length: Math.min(MAX_CONCURRENT, uniqueUrls.length) },
    async () => {
      while (fetchIndex < uniqueUrls.length) {
        const current = fetchIndex++;
        const url = uniqueUrls[current];
        const result = await checkSingleLink(url);
        const classification = classifyStatus(result);
        const indices = urlToIndices[url] || [];

        // Update scanState
        indices.forEach((idx) => {
          scanState.links[idx].statusCode = result.status;
          scanState.links[idx].statusText = result.statusText;
          scanState.links[idx].redirected = result.redirected;
          scanState.links[idx].finalUrl = result.finalUrl;
          scanState.links[idx].error = result.error;
          scanState.links[idx].status = classification;
        });

        scanState.completed += indices.length;

        if (classification === "broken") {
          brokenCount += indices.length;
        }

        // Broadcast incremental result
        broadcast({
          type: "result",
          data: { url, indices, classification, result },
        });
      }
    }
  );

  await Promise.all(workers);

  // Done
  scanState.scanning = false;

  // Update badge
  chrome.action.setBadgeText({
    text: brokenCount > 0 ? String(brokenCount) : "",
  });
  chrome.action.setBadgeBackgroundColor({
    color: brokenCount > 0 ? "#ff5252" : "#00e676",
  });

  broadcast({ done: true, brokenCount });
}

// ============================================
// Status Classification
// ============================================

function classifyStatus(result) {
  if (result.error) return "broken";
  if (result.status === 0) return "broken";
  if (result.redirected || (result.status >= 300 && result.status < 400)) return "redirect";
  if (result.status >= 200 && result.status < 300) return "ok";
  return "broken";
}

// ============================================
// HTTP Checking
// ============================================

async function checkSingleLink(url) {
  const result = await attemptFetch(url, "HEAD");
  if (result.error && result.error !== "Timeout") {
    return await attemptFetch(url, "GET");
  }
  return result;
}

async function attemptFetch(url, method) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method,
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; LinkPulse/1.0)",
      },
    });

    clearTimeout(timeout);

    return {
      url,
      status: response.status,
      statusText: response.statusText,
      redirected: response.redirected,
      finalUrl: response.url,
      error: null,
    };
  } catch (err) {
    clearTimeout(timeout);

    return {
      url,
      status: 0,
      statusText: "Error",
      redirected: false,
      finalUrl: url,
      error: err.name === "AbortError" ? "Timeout" : err.message,
    };
  }
}
