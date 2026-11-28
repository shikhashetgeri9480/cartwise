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

  return false;
});
