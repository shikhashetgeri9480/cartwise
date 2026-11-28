// Content script injected into CartWise web app pages (localhost:3000 & *.vercel.app).
// Provides a zero-config window.postMessage bridge to the extension service worker.

(() => {
  const EXTENSION_VERSION = "1.6.0";

  function announceReady() {
    window.postMessage(
      {
        source: "cartwise-extension",
        type: "CARTWISE_EXTENSION_READY",
        version: EXTENSION_VERSION,
      },
      window.location.origin
    );
  }

  // Announce immediately and respond to pings from the web app
  announceReady();

  // Relay incoming progress events from background.js to the CartWise page
  chrome.runtime.onMessage.addListener((message) => {
    if (!message || message.source !== "cartwise-extension-bg") return;
    window.postMessage(
      {
        source: "cartwise-extension",
        ...message.payload,
      },
      window.location.origin
    );
  });

  // Listen for requests from the CartWise web app
  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.source !== "cartwise-webapp") return;

    if (data.type === "CARTWISE_PING") {
      announceReady();
      return;
    }

    if (
      data.type === "CARTWISE_LIVE_SEARCH" ||
      data.type === "CARTWISE_CAPTURE_OPEN_TABS"
    ) {
      chrome.runtime.sendMessage(
        {
          type: data.type,
          requestId: data.requestId,
          query: data.query || "",
          platforms: data.platforms || ["blinkit", "zepto", "instamart"],
          autoCloseTabs: data.autoCloseTabs !== false,
        },
        (response) => {
          if (chrome.runtime.lastError) {
            window.postMessage(
              {
                source: "cartwise-extension",
                type: "CARTWISE_LIVE_ERROR",
                requestId: data.requestId,
                error: chrome.runtime.lastError.message,
              },
              window.location.origin
            );
            return;
          }

          if (response) {
            window.postMessage(
              {
                source: "cartwise-extension",
                type: "CARTWISE_LIVE_RESULT",
                requestId: data.requestId,
                ...response,
              },
              window.location.origin
            );
          }
        }
      );
    }
  });
})();
