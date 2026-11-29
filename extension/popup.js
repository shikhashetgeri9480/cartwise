const DEFAULT_RELAY_URL = "https://cartwise-mauve.vercel.app";

const enabledEl = document.getElementById("relay-enabled");
const urlEl = document.getElementById("relay-url");
const secretEl = document.getElementById("relay-secret");
const statusEl = document.getElementById("relay-status");
const lastJobEl = document.getElementById("last-job");

function renderStatus(state) {
  const status = state.relayStatus || (state.relayEnabled ? "Connecting..." : "Paused");
  const error = state.lastRelayError || "";

  statusEl.className = "status-pill";
  if (error) {
    statusEl.classList.add("status-error");
    statusEl.textContent = `${status}: ${error}`;
  } else if (state.relayEnabled && status.toLowerCase().includes("online")) {
    statusEl.classList.add("status-online");
    statusEl.textContent = status;
  } else {
    statusEl.textContent = status;
  }

  lastJobEl.textContent = state.lastJobSummary || "";
}

async function loadState() {
  const state = await chrome.storage.local.get([
    "relayEnabled",
    "relayBaseUrl",
    "relaySecret",
    "relayStatus",
    "lastRelayError",
    "lastJobSummary",
  ]);
  enabledEl.checked = Boolean(state.relayEnabled);
  urlEl.value = state.relayBaseUrl || DEFAULT_RELAY_URL;
  secretEl.value = state.relaySecret || "";
  renderStatus(state);
}

async function saveAndSync() {
  const baseUrl = (urlEl.value || DEFAULT_RELAY_URL).trim().replace(/\/+$/, "");
  await chrome.storage.local.set({
    relayEnabled: enabledEl.checked,
    relayBaseUrl: baseUrl,
    relaySecret: (secretEl.value || "").trim(),
  });

  chrome.runtime.sendMessage({ type: "CARTWISE_RELAY_SYNC_CONFIG" }, () => {
    void chrome.runtime.lastError;
    if (enabledEl.checked) {
      chrome.runtime.sendMessage({ type: "CARTWISE_RELAY_POLL_NOW" }, () => {
        void chrome.runtime.lastError;
        setTimeout(loadState, 350);
      });
    } else {
      setTimeout(loadState, 150);
    }
  });
}

enabledEl?.addEventListener("change", () => {
  void saveAndSync();
});

document.getElementById("save-relay")?.addEventListener("click", () => {
  void saveAndSync();
});

document.getElementById("open-cartwise")?.addEventListener("click", () => {
  const target = (urlEl.value || DEFAULT_RELAY_URL).trim();
  chrome.tabs.create({ url: target });
});

chrome.storage.onChanged.addListener(() => {
  void loadState();
});

void loadState();
