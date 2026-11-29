// CartWise Live Price Companion — Manifest V3 Background Service Worker

const PLATFORM_SEARCH_URLS = {
  blinkit: (q) => `https://blinkit.com/s/?q=${encodeURIComponent(q)}`,
  zepto: (q) => `https://www.zepto.com/search?query=${encodeURIComponent(q)}`,
  // Swiggy Instamart requires loading its SPA root (/instamart) and navigating via its
  // in-app search bar rather than hitting /instamart/search?custom_back=true directly.
  instamart: () => `https://www.swiggy.com/instamart`,
};

const PLATFORM_URL_PATTERNS = {
  blinkit: ["https://blinkit.com/*", "https://*.blinkit.com/*"],
  zepto: [
    "https://www.zepto.com/*",
    "https://zepto.com/*",
    "https://*.zepto.com/*",
    "https://www.zeptonow.com/*",
    "https://zeptonow.com/*",
    "https://*.zeptonow.com/*",
  ],
  instamart: ["https://www.swiggy.com/instamart*"],
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sendProgress(sourceTabId, payload) {
  if (!sourceTabId) return;
  chrome.tabs.sendMessage(
    sourceTabId,
    {
      source: "cartwise-extension-bg",
      payload,
    },
    () => {
      // Ignore if tab closed
      void chrome.runtime.lastError;
    }
  );
}

function waitForTabComplete(tabId, timeoutMs = 15000) {
  return new Promise((resolve) => {
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        chrome.tabs.onUpdated.removeListener(onUpdated);
        resolve();
      }
    }, timeoutMs);

    function onUpdated(updatedTabId, info) {
      if (updatedTabId === tabId && info.status === "complete") {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          chrome.tabs.onUpdated.removeListener(onUpdated);
          resolve();
        }
      }
    }

    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.get(tabId, (tab) => {
      if (chrome.runtime.lastError) return;
      if (tab && tab.status === "complete" && !settled) {
        settled = true;
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(onUpdated);
        resolve();
      }
    });
  });
}

async function runExtractorOnTab(tabId) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    files: ["extractor.js"],
  });
  return results?.[0]?.result ?? null;
}

/**
 * Navigates Swiggy Instamart's SPA search bar from /instamart, types the query, and submits.
 */
async function performInstamartSpaSearch(tabId, query) {
  try {
    // Step 1: Click the search entry bar on /instamart if no search input is visible yet
    await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const existingInput = document.querySelector(
          'input[type="search"], input[placeholder*="Search" i]'
        );
        if (existingInput) {
          existingInput.focus();
          return;
        }

        const searchTriggers = Array.from(
          document.querySelectorAll(
            'a[href*="/instamart/search"], button, [role="button"], [data-testid*="search" i], div'
          )
        );
        for (const el of searchTriggers) {
          const text = (el.innerText || "").trim();
          const aria = (el.getAttribute("aria-label") || "").trim();
          const rect = el.getBoundingClientRect();
          if (rect.width < 40 || rect.height < 16 || rect.top > 320) continue;
          if (
            /^search(\s+for)?\b/i.test(text) ||
            /^search\b/i.test(aria) ||
            (el.tagName === "A" && el.getAttribute("href")?.includes("search"))
          ) {
            el.click();
            return;
          }
        }
      },
    });

    await sleep(900);

    // Step 2: Type into the mounted search input and press Enter
    await chrome.scripting.executeScript({
      target: { tabId },
      args: [query],
      func: (searchQuery) => {
        const inputs = Array.from(
          document.querySelectorAll(
            'input[type="search"], input[type="text"], input[placeholder*="Search" i], input[aria-label*="Search" i], input'
          )
        ).filter((el) => {
          const rect = el.getBoundingClientRect();
          return rect.width > 80 && rect.height > 15;
        });

        const input = inputs[0];
        if (!input) return;

        input.focus();
        const nativeSetter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype,
          "value"
        )?.set;
        if (nativeSetter) {
          nativeSetter.call(input, searchQuery);
        } else {
          input.value = searchQuery;
        }
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));

        setTimeout(() => {
          input.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "Enter",
              code: "Enter",
              keyCode: 13,
              which: 13,
              bubbles: true,
            })
          );
          input.dispatchEvent(
            new KeyboardEvent("keyup", {
              key: "Enter",
              code: "Enter",
              keyCode: 13,
              which: 13,
              bubbles: true,
            })
          );
        }, 250);
      },
    });
  } catch {
    // ignore script errors
  }
}

/**
 * Gently nudges React/Next.js SPA search inputs (especially Swiggy Instamart & Zepto)
 * when opening a search URL directly doesn't auto-submit or lazy cards haven't hydrated.
 */
async function triggerSearchInputIfEmpty(tabId, query) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      args: [query],
      func: (searchQuery) => {
        // Trigger a tiny scroll to wake lazy-rendered product grids
        window.scrollBy(0, 120);
        window.scrollBy(0, -120);

        const bodyText = document.body?.innerText || "";
        if (/₹\s*\d+/.test(bodyText)) return; // results already visible

        const inputs = Array.from(
          document.querySelectorAll(
            'input[type="search"], input[type="text"], input[placeholder*="Search" i], input[aria-label*="Search" i]'
          )
        ).filter((el) => {
          const rect = el.getBoundingClientRect();
          return rect.width > 80 && rect.height > 15;
        });

        const input = inputs[0];
        if (!input) return;

        input.focus();
        const nativeSetter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype,
          "value"
        )?.set;
        if (nativeSetter) {
          nativeSetter.call(input, searchQuery);
        } else {
          input.value = searchQuery;
        }
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        input.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Enter",
            code: "Enter",
            keyCode: 13,
            which: 13,
            bubbles: true,
          })
        );
        input.dispatchEvent(
          new KeyboardEvent("keyup", {
            key: "Enter",
            code: "Enter",
            keyCode: 13,
            which: 13,
            bubbles: true,
          })
        );
      },
    });
  } catch {
    // ignore script errors on restricted tabs
  }
}

async function fetchPlatformLive(
  platform,
  query,
  autoCloseTabs,
  sourceTabId,
  requestId
) {
  const start = Date.now();
  sendProgress(sourceTabId, {
    type: "CARTWISE_PLATFORM_PROGRESS",
    requestId,
    platform,
    stage: "opening",
  });

  const urlBuilder = PLATFORM_SEARCH_URLS[platform];
  if (!urlBuilder) {
    const res = {
      listings: [],
      report: {
        platform,
        status: "error",
        latencyMs: 0,
        resultCount: 0,
        errorMessage: `Unsupported platform: ${platform}`,
      },
    };
    sendProgress(sourceTabId, {
      type: "CARTWISE_PLATFORM_RESULT",
      requestId,
      platform,
      ...res,
    });
    return res;
  }

  let createdTabId = null;
  let createdWindowId = null;
  let shouldKeepOpen = !autoCloseTabs;
  const needsPaintedWindow = platform === "zepto" || platform === "instamart";

  try {
    if (needsPaintedWindow) {
      const win = await chrome.windows.create({
        url: urlBuilder(query),
        type: "popup",
        focused: false,
        // Use mobile-friendly width for Instamart (mobile-first SPA), desktop width for Zepto
        width: platform === "instamart" ? 430 : 1050,
        height: platform === "instamart" ? 840 : 760,
        left: platform === "zepto" ? 40 : 120,
        top: platform === "zepto" ? 40 : 60,
      });
      createdWindowId = win.id ?? null;
      createdTabId = win.tabs?.[0]?.id ?? null;
    } else {
      const tab = await chrome.tabs.create({
        url: urlBuilder(query),
        active: false,
      });
      createdTabId = tab.id ?? null;
    }

    if (!createdTabId) {
      throw new Error(`Could not open browser tab for ${platform}`);
    }

    await waitForTabComplete(createdTabId, 8000);

    // For Swiggy Instamart, wait briefly for /instamart home to hydrate, then drive its search bar
    if (platform === "instamart") {
      await sleep(1200);
      await performInstamartSpaSearch(createdTabId, query);
    }

    sendProgress(sourceTabId, {
      type: "CARTWISE_PLATFORM_PROGRESS",
      requestId,
      platform,
      stage: "reading",
    });

    // Snappy poll loop (~6.5s max) so slow/empty platforms never hang the UI
    let extracted = null;
    let nudgedInput = false;
    for (let attempt = 0; attempt < 6; attempt++) {
      await sleep(attempt === 0 ? 1200 : 900);
      extracted = await runExtractorOnTab(createdTabId);

      if (!extracted) continue;
      if (extracted.needsAction) {
        shouldKeepOpen = true;
        break;
      }
      if (Array.isArray(extracted.listings) && extracted.listings.length > 0) {
        break;
      }

      if (attempt === 1 && !nudgedInput) {
        nudgedInput = true;
        if (platform === "instamart") {
          await performInstamartSpaSearch(createdTabId, query);
        } else {
          await triggerSearchInputIfEmpty(createdTabId, query);
        }
      }
    }

    const latencyMs = Date.now() - start;

    let finalPayload;
    if (extracted?.needsAction) {
      finalPayload = {
        listings: [],
        report: {
          platform,
          status: "needs-action",
          latencyMs,
          resultCount: 0,
          errorMessage: extracted.error,
        },
      };
    } else {
      const listings = Array.isArray(extracted?.listings)
        ? extracted.listings
        : [];
      const debugHint = extracted?.debug
        ? ` (page: "${extracted.debug.title || "untitled"}", cards: ${extracted.debug.candidateCards}, ₹: ${extracted.debug.rupeeCount}${extracted.debug.snippet ? `, saw: "${extracted.debug.snippet}"` : ""})`
        : "";
      finalPayload = {
        listings,
        report: {
          platform,
          status: listings.length > 0 ? "ok" : "error",
          latencyMs,
          resultCount: listings.length,
          errorMessage:
            listings.length === 0
              ? `No visible product cards detected on ${platform}${debugHint}.`
              : undefined,
        },
      };
    }

    // Stream this platform's results immediately so CartWise renders without waiting for slower sites!
    sendProgress(sourceTabId, {
      type: "CARTWISE_PLATFORM_RESULT",
      requestId,
      platform,
      ...finalPayload,
    });
    return finalPayload;
  } catch (err) {
    const errPayload = {
      listings: [],
      report: {
        platform,
        status: "error",
        latencyMs: Date.now() - start,
        resultCount: 0,
        errorMessage: err instanceof Error ? err.message : String(err),
      },
    };
    sendProgress(sourceTabId, {
      type: "CARTWISE_PLATFORM_RESULT",
      requestId,
      platform,
      ...errPayload,
    });
    return errPayload;
  } finally {
    if (!shouldKeepOpen) {
      if (createdWindowId) {
        chrome.windows.remove(createdWindowId, () => {
          void chrome.runtime.lastError;
        });
      } else if (createdTabId) {
        chrome.tabs.remove(createdTabId, () => {
          void chrome.runtime.lastError;
        });
      }
    }
  }
}

async function captureOpenTabs(platforms, sourceTabId) {
  const results = await Promise.all(
    platforms.map(async (platform) => {
      const start = Date.now();
      const patterns = PLATFORM_URL_PATTERNS[platform] || [];
      const matchingTabs = await chrome.tabs.query({ url: patterns });

      if (matchingTabs.length === 0) {
        return {
          listings: [],
          report: {
            platform,
            status: "needs-action",
            latencyMs: Date.now() - start,
            resultCount: 0,
            errorMessage: `No open ${platform} tab found. Open ${platform} and search an item, or use Compare Live.`,
          },
        };
      }

      // Prefer the most recently accessed / last tab
      const targetTab = matchingTabs[matchingTabs.length - 1];
      sendProgress(sourceTabId, {
        type: "CARTWISE_PLATFORM_PROGRESS",
        platform,
        stage: "reading",
      });

      try {
        const extracted = await runExtractorOnTab(targetTab.id);
        const latencyMs = Date.now() - start;
        if (extracted?.needsAction) {
          return {
            listings: [],
            report: {
              platform,
              status: "needs-action",
              latencyMs,
              resultCount: 0,
              errorMessage: extracted.error,
            },
          };
        }

        const listings = Array.isArray(extracted?.listings)
          ? extracted.listings
          : [];
        return {
          listings,
          report: {
            platform,
            status: listings.length > 0 ? "ok" : "error",
            latencyMs,
            resultCount: listings.length,
            errorMessage:
              listings.length === 0
                ? `Found an open ${platform} tab, but no product cards with ₹ prices were visible.`
                : undefined,
          },
        };
      } catch (err) {
        return {
          listings: [],
          report: {
            platform,
            status: "error",
            latencyMs: Date.now() - start,
            resultCount: 0,
            errorMessage: err instanceof Error ? err.message : String(err),
          },
        };
      }
    })
  );

  return {
    rawListings: results.flatMap((r) => r.listings),
    reports: results.map((r) => r.report),
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message) return false;

  if (message.type === "CARTWISE_LIVE_SEARCH") {
    const query = (message.query || "").trim();
    const platforms =
      Array.isArray(message.platforms) && message.platforms.length > 0
        ? message.platforms
        : ["blinkit", "zepto", "instamart"];
    const autoCloseTabs = message.autoCloseTabs !== false;
    const sourceTabId = sender.tab?.id ?? null;

    if (!query) {
      sendResponse({
        rawListings: [],
        reports: [],
        error: "Please enter a grocery item to search live.",
      });
      return false;
    }

    Promise.all(
      platforms.map((platform) =>
        fetchPlatformLive(
          platform,
          query,
          autoCloseTabs,
          sourceTabId,
          message.requestId
        )
      )
    )
      .then((results) => {
        sendResponse({
          rawListings: results.flatMap((r) => r.listings),
          reports: results.map((r) => r.report),
        });
      })
      .catch((err) => {
        sendResponse({
          rawListings: [],
          reports: [],
          error: err instanceof Error ? err.message : String(err),
        });
      });

    return true; // keep async response channel open
  }

  if (message.type === "CARTWISE_CAPTURE_OPEN_TABS") {
    const platforms =
      Array.isArray(message.platforms) && message.platforms.length > 0
        ? message.platforms
        : ["blinkit", "zepto", "instamart"];
    const sourceTabId = sender.tab?.id ?? null;

    captureOpenTabs(platforms, sourceTabId)
      .then((payload) => sendResponse(payload))
      .catch((err) =>
        sendResponse({
          rawListings: [],
          reports: [],
          error: err instanceof Error ? err.message : String(err),
        })
      );

    return true;
  }

  if (message.type === "CARTWISE_RELAY_SYNC_CONFIG") {
    syncRelayLoopFromStorage().then(() => sendResponse({ ok: true }));
    return true;
  }

  if (message.type === "CARTWISE_RELAY_POLL_NOW") {
    pollRelayOnce()
      .then((res) => sendResponse(res))
      .catch((err) =>
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        })
      );
    return true;
  }

  return false;
});

// ============================================================================
// Phase 4 (Option 1): Home-Mac Phone Relay Worker
// Listens for 1-screenshot cart jobs sent from your phone via Vercel/Supabase,
// automatically fetches live Blinkit & Zepto prices, and streams them back.
// ============================================================================

const RELAY_EXTENSION_VERSION = "2.0.0";
const DEFAULT_RELAY_URL = "https://cartwise-mauve.vercel.app";
const RELAY_ALARM_NAME = "cartwise_phone_relay_keepalive";
let relayLoopTimer = null;
let relayJobInFlight = false;

async function getRelayConfig() {
  const stored = await chrome.storage.local.get([
    "relayEnabled",
    "relayBaseUrl",
    "relaySecret",
  ]);
  return {
    enabled: Boolean(stored.relayEnabled),
    baseUrl: (stored.relayBaseUrl || DEFAULT_RELAY_URL).replace(/\/+$/, ""),
    secret: (stored.relaySecret || "").trim(),
  };
}

async function setRelayState(patch) {
  await chrome.storage.local.set(patch);
}

async function relayPost(baseUrl, secret, path, body) {
  const headers = { "Content-Type": "application/json" };
  if (secret) headers["x-relay-secret"] = secret;

  const res = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Relay HTTP ${res.status}`);
  }
  return data;
}

async function processRelayJob(job, config) {
  const items = Array.isArray(job.extractedItems)
    ? job.extractedItems.slice(0, 6)
    : [];
  const targetPlatforms =
    Array.isArray(job.targetPlatforms) && job.targetPlatforms.length > 0
      ? job.targetPlatforms
      : ["blinkit", "zepto"];

  const allFetchedListings = [];
  const latestReportsByPlatform = {};

  await setRelayState({
    relayStatus: `Fetching ${items.length} cart item${items.length === 1 ? "" : "s"} from phone...`,
  });

  try {
    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx];
      const searchQuery = (item.searchQuery || item.rawTitle || "").trim();
      if (!searchQuery) continue;

      await setRelayState({
        relayStatus: `Item ${idx + 1}/${items.length}: "${searchQuery}"`,
      });

      const results = await Promise.all(
        targetPlatforms.map((platform) =>
          fetchPlatformLive(platform, searchQuery, true, null, `relay_${job.id}_${idx}`)
        )
      );

      for (const res of results) {
        if (Array.isArray(res.listings)) {
          // Keep top 8 most relevant results per item/platform to keep payload fast & clean
          allFetchedListings.push(...res.listings.slice(0, 8));
        }
        if (res.report?.platform) {
          const prev = latestReportsByPlatform[res.report.platform];
          latestReportsByPlatform[res.report.platform] = {
            ...res.report,
            resultCount:
              (prev?.resultCount ?? 0) + (res.report.resultCount ?? 0),
          };
        }
      }

      // Push progressive update back to Vercel/Supabase so the phone updates item-by-item!
      await relayPost(config.baseUrl, config.secret, "/api/relay/complete", {
        jobId: job.id,
        status: idx === items.length - 1 ? "completed" : "processing",
        fetchedListings: allFetchedListings,
        reports: Object.values(latestReportsByPlatform),
        extensionVersion: RELAY_EXTENSION_VERSION,
      });
    }

    if (items.length === 0) {
      await relayPost(config.baseUrl, config.secret, "/api/relay/complete", {
        jobId: job.id,
        status: "completed",
        fetchedListings: [],
        reports: [],
        extensionVersion: RELAY_EXTENSION_VERSION,
      });
    }

    await setRelayState({
      relayStatus: "Online — Listening for phone screenshots",
      lastJobSummary: `Completed ${items.length} item${items.length === 1 ? "" : "s"} (${allFetchedListings.length} live prices) at ${new Date().toLocaleTimeString()}`,
      lastRelayError: "",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await setRelayState({
      relayStatus: "Online — Last job had an error",
      lastRelayError: message,
    });
    try {
      await relayPost(config.baseUrl, config.secret, "/api/relay/complete", {
        jobId: job.id,
        status: "failed",
        fetchedListings: allFetchedListings,
        reports: Object.values(latestReportsByPlatform),
        errorMessage: message,
        extensionVersion: RELAY_EXTENSION_VERSION,
      });
    } catch {
      // ignore
    }
  }
}

async function pollRelayOnce() {
  const config = await getRelayConfig();
  if (!config.enabled) {
    await setRelayState({ relayStatus: "Paused" });
    return { ok: true, skipped: true };
  }
  if (relayJobInFlight) {
    return { ok: true, busy: true };
  }

  try {
    const data = await relayPost(
      config.baseUrl,
      config.secret,
      "/api/relay/poll",
      { extensionVersion: RELAY_EXTENSION_VERSION }
    );

    if (data.configured === false) {
      await setRelayState({
        relayStatus: "Waiting for Supabase setup in Vercel",
        lastRelayError: "Add SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY in Vercel.",
        lastHeartbeatAt: new Date().toISOString(),
      });
      return { ok: true, configured: false };
    }

    await setRelayState({
      relayStatus: "Online — Listening for phone screenshots",
      lastHeartbeatAt: new Date().toISOString(),
      lastRelayError: "",
    });

    if (data.job) {
      relayJobInFlight = true;
      try {
        await processRelayJob(data.job, config);
      } finally {
        relayJobInFlight = false;
      }
    }

    return { ok: true, hasJob: Boolean(data.job) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await setRelayState({
      relayStatus: "Connection error",
      lastRelayError: message,
    });
    return { ok: false, error: message };
  }
}

async function syncRelayLoopFromStorage() {
  const config = await getRelayConfig();
  if (relayLoopTimer) {
    clearInterval(relayLoopTimer);
    relayLoopTimer = null;
  }

  if (!config.enabled) {
    chrome.alarms.clear(RELAY_ALARM_NAME);
    await setRelayState({ relayStatus: "Paused", lastRelayError: "" });
    return;
  }

  // Keep MV3 service worker waking regularly + fast 5s polling while awake
  chrome.alarms.create(RELAY_ALARM_NAME, { periodInMinutes: 1 });
  void pollRelayOnce();
  relayLoopTimer = setInterval(() => {
    void pollRelayOnce();
  }, 5000);
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === RELAY_ALARM_NAME) {
    void syncRelayLoopFromStorage();
  }
});

chrome.runtime.onStartup.addListener(() => {
  void syncRelayLoopFromStorage();
});

chrome.runtime.onInstalled.addListener(() => {
  void syncRelayLoopFromStorage();
});

// Kick off on service worker wake
void syncRelayLoopFromStorage();

