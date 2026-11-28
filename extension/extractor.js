// Injected on-demand into Blinkit, Zepto, or Swiggy Instamart tabs to read visible product cards.
// Never bypasses logins, location gates, or human-verification challenges; reports them honestly.

(() => {
  const MAX_ITEMS_PER_PLATFORM = 16;

  function detectPlatform(hostname, pathname) {
    if (hostname.includes("blinkit.com")) return "blinkit";
    if (hostname.includes("zeptonow.com")) return "zepto";
    if (hostname.includes("swiggy.com") && pathname.includes("instamart")) {
      return "instamart";
    }
    if (hostname.includes("swiggy.com")) return "instamart";
    return null;
  }

  function detectActionGate(platform) {
    const bodyText = (document.body?.innerText || "").toLowerCase();
    const titleText = (document.title || "").toLowerCase();

    // Detect human-verification / access gates without attempting to bypass them
    if (
      titleText.includes("just a moment") ||
      titleText.includes("attention required") ||
      bodyText.includes("verify you are human") ||
      bodyText.includes("checking your browser") ||
      bodyText.includes("please complete the security check")
    ) {
      return {
        needsAction: "verification",
        message: `${platform} is asking for a human verification check in Chrome. Open the tab to complete it, then click Capture Open Tabs.`,
      };
    }

    // Detect empty location / address gate (only when no ₹ prices are rendered on page)
    const hasPrices = /₹\s*\d+/.test(bodyText);
    if (
      !hasPrices &&
      (bodyText.includes("select your location") ||
        bodyText.includes("detect my location") ||
        bodyText.includes("enter your delivery location") ||
        bodyText.includes("set your location") ||
        bodyText.includes("we are not serviceable"))
    ) {
      return {
        needsAction: "location",
        message: `Please set your delivery address once on ${platform} in Chrome so it shows local dark-store prices.`,
      };
    }

    return null;
  }

  function parsePricesFromCard(el) {
    // Prefer text nodes containing ₹; also look for strikethrough MRP elements
    const text = el.innerText || "";
    const rupeeMatches = [...text.matchAll(/₹\s*([0-9]{1,5}(?:\.[0-9]{1,2})?)/g)]
      .map((m) => parseFloat(m[1]))
      .filter((n) => Number.isFinite(n) && n > 0 && n < 50000);

    if (rupeeMatches.length === 0) return null;

    // Deduplicate identical numbers while preserving order
    const unique = Array.from(new Set(rupeeMatches));
    // Selling price is typically the lowest price shown on the card; MRP is higher (if shown)
    const sellingPrice = Math.min(...unique);
    const mrp = Math.max(...unique);
    return { sellingPrice, mrp };
  }

  function extractPackText(lines) {
    const packRegex =
      /\b\d+\s*[x×*]\s*\d+(?:\.\d+)?\s*(?:kg|kgs|g|gm|gms|ml|l|ltr|litre|litres|pc|pcs|piece|pieces)\b|\b\d+(?:\.\d+)?\s*(?:kg|kgs|g|gm|gms|ml|l|ltr|litre|litres|pc|pcs|piece|pieces|dozen)\b|\b(?:pack|set)\s+of\s+\d+\b/i;

    for (const line of lines) {
      const match = line.match(packRegex);
      if (match) {
        return match[0].trim();
      }
    }
    return "";
  }

  function extractEta(lines) {
    for (const line of lines) {
      const m = line.match(/\b(\d{1,2})\s*(?:min|mins|minute|minutes)\b/i);
      if (m) {
        const val = parseInt(m[1], 10);
        if (val >= 3 && val <= 90) return val;
      }
    }
    return undefined;
  }

  function isNoiseLine(line) {
    const trimmed = line.trim();
    if (trimmed.length < 3) return true;
    if (/^₹/.test(trimmed)) return true;
    if (/^\d+%?\s*off$/i.test(trimmed)) return true;
    if (/^(add|notify|notify me|out of stock|sold out|currently unavailable|best seller|bestseller|ad|sponsored)$/i.test(trimmed)) {
      return true;
    }
    if (/^\d+\s*(?:min|mins|minute|minutes)$/i.test(trimmed)) return true;
    if (/^\d+(?:\.\d+)?\s*(?:kg|g|gm|gms|ml|l|ltr|pcs|pc|pack)$/i.test(trimmed)) {
      return true;
    }
    if (/^[0-9.\s()]+$/.test(trimmed)) return true;
    return false;
  }

  function pickTitle(lines, el) {
    // Check explicit heading or img alt first if clean
    const imgAlt = el.querySelector("img[alt]")?.getAttribute("alt")?.trim();
    const candidates = lines.filter((line) => !isNoiseLine(line));

    // Prefer the longest meaningful line that looks like a product name (not a long paragraph)
    const cleanLines = candidates
      .filter((line) => line.length >= 4 && line.length <= 120)
      .sort((a, b) => b.length - a.length);

    if (cleanLines.length > 0) return cleanLines[0];
    if (imgAlt && imgAlt.length >= 4 && imgAlt.length <= 120 && !/^icon|logo|banner/i.test(imgAlt)) {
      return imgAlt;
    }
    return "";
  }

  function extractDeepLink(el, platform) {
    const anchor = el.tagName === "A" ? el : el.querySelector("a[href]");
    if (anchor && anchor.href && anchor.href.startsWith("http")) {
      return anchor.href;
    }
    if (platform === "blinkit") return window.location.href;
    if (platform === "zepto") return window.location.href;
    return window.location.href;
  }

  function findCandidateCards(platform) {
    // 1. Platform-specific product card selectors first
    const selectorGroups = {
      blinkit: [
        '[role="button"][id]',
        'a[href*="/prn/"]',
        'div[class*="Product__UpdatedPlpProductContainer"]',
        'div[data-pf="reset"]',
      ],
      zepto: [
        'a[href*="/pn/"]',
        '[data-testid="product-card"]',
        'a[data-testid*="product"]',
      ],
      instamart: [
        '[data-testid="default_container_ux4"]',
        '[data-testid*="item-card"]',
        'div[data-testid*="product"]',
        'a[href*="/instamart/item/"]',
      ],
    };

    const collected = new Set();
    const selectors = selectorGroups[platform] || [];
    for (const sel of selectors) {
      document.querySelectorAll(sel).forEach((node) => {
        const text = node.innerText || "";
        if (text.includes("₹") && text.length >= 12 && text.length <= 600) {
          collected.add(node);
        }
      });
    }

    // 2. Resilient structural fallback: find compact card elements containing ₹ + ADD / Out of stock / img
    if (collected.size < 3) {
      const allNodes = document.querySelectorAll("a, article, div, li");
      for (const node of allNodes) {
        if (node.closest("header, nav, footer")) continue;
        const text = node.innerText || "";
        if (!text.includes("₹") || text.length < 15 || text.length > 420) {
          continue;
        }
        const rect = node.getBoundingClientRect();
        if (rect.width < 110 || rect.width > 420 || rect.height < 120 || rect.height > 520) {
          continue;
        }
        if (!node.querySelector("img")) continue;
        collected.add(node);
      }
    }

    // Filter out ancestor containers that wrap other candidate cards
    const list = Array.from(collected);
    return list.filter(
      (node) => !list.some((other) => other !== node && node.contains(other))
    );
  }

  function extractListings() {
    const platform = detectPlatform(window.location.hostname, window.location.pathname);
    if (!platform) {
      return {
        platform: null,
        listings: [],
        error: "Not on a supported grocery site (Blinkit, Zepto, or Swiggy Instamart).",
      };
    }

    const gate = detectActionGate(platform);
    if (gate) {
      return {
        platform,
        listings: [],
        needsAction: gate.needsAction,
        error: gate.message,
      };
    }

    const pageEta = extractEta((document.body?.innerText || "").slice(0, 600).split("\n"));
    const cards = findCandidateCards(platform);
    const seenKeys = new Set();
    const listings = [];

    for (const card of cards) {
      if (listings.length >= MAX_ITEMS_PER_PLATFORM) break;

      const rawText = card.innerText || "";
      const lines = rawText
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);

      const priceInfo = parsePricesFromCard(card);
      if (!priceInfo) continue;

      const rawTitle = pickTitle(lines, card);
      if (!rawTitle) continue;

      const packText = extractPackText(lines);
      const dedupeKey = `${rawTitle.toLowerCase()}|${packText.toLowerCase()}|${priceInfo.sellingPrice}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      const lowerCard = rawText.toLowerCase();
      const inStock = !(
        lowerCard.includes("out of stock") ||
        lowerCard.includes("sold out") ||
        lowerCard.includes("currently unavailable") ||
        lowerCard.includes("notify me")
      );

      const etaMinutes = extractEta(lines) ?? pageEta;
      const deepLink = extractDeepLink(card, platform);

      listings.push({
        platform,
        rawTitle,
        packText,
        sellingPrice: priceInfo.sellingPrice,
        mrp: priceInfo.mrp,
        inStock,
        etaMinutes,
        deepLink,
      });
    }

    return {
      platform,
      listings,
      pageUrl: window.location.href,
    };
  }

  return extractListings();
})();
