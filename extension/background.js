// CartWise Live Price Companion — Manifest V3 Background Service Worker

const PLATFORM_SEARCH_URLS = {
  blinkit: (q) => `https://blinkit.com/s/?q=${encodeURIComponent(q)}`,
  zepto: (q) => `https://www.zepto.com/search?query=${encodeURIComponent(q)}`,
  instamart: (q) =>
    `https://www.swiggy.com/instamart/search?custom_back=true&query=${encodeURIComponent(q)}`,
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

async function fetchPlatformLive(platform, query, autoCloseTabs, sourceTabId) {
  const start = Date.now();
  sendProgress(sourceTabId, {
    type: "CARTWISE_PLATFORM_PROGRESS",
    platform,
    stage: "opening",
  });

  const urlBuilder = PLATFORM_SEARCH_URLS[platform];
  if (!urlBuilder) {
    return {
      listings: [],
      report: {
        platform,
        status: "error",
        latencyMs: 0,
        resultCount: 0,
        errorMessage: `Unsupported platform: ${platform}`,
      },
    };
  }

  let createdTab = null;
  let shouldKeepOpen = !autoCloseTabs;

  try {
    createdTab = await chrome.tabs.create({
      url: urlBuilder(query),
      active: false,
    });

    await waitForTabComplete(createdTab.id, 14000);

    sendProgress(sourceTabId, {
      type: "CARTWISE_PLATFORM_PROGRESS",
      platform,
      stage: "reading",
    });

    // Poll briefly for SPA product cards to render (up to ~8 seconds)
    let extracted = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      await sleep(attempt === 0 ? 1200 : 900);
      extracted = await runExtractorOnTab(createdTab.id);

      if (!extracted) continue;
      if (extracted.needsAction) {
        shouldKeepOpen = true;
        break;
      }
      if (Array.isArray(extracted.listings) && extracted.listings.length > 0) {
        break;
      }
    }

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

    const listings = Array.isArray(extracted?.listings) ? extracted.listings : [];
    const debugHint = extracted?.debug
      ? ` (page: "${extracted.debug.title || "untitled"}", cards: ${extracted.debug.candidateCards}, ₹ symbols: ${extracted.debug.rupeeCount})`
      : "";
    return {
      listings,
      report: {
        platform,
        status: listings.length > 0 ? "ok" : "error",
        latencyMs,
        resultCount: listings.length,
        errorMessage:
          listings.length === 0
            ? `No visible product cards detected on ${platform}${debugHint}. Try unchecking Auto-close search tabs or clicking Capture Open Tabs.`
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
  } finally {
    if (createdTab?.id && !shouldKeepOpen) {
      chrome.tabs.remove(createdTab.id, () => {
        void chrome.runtime.lastError;
      });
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
        fetchPlatformLive(platform, query, autoCloseTabs, sourceTabId)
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

  return false;
});
