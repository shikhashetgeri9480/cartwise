// Injected on-demand into Blinkit, Zepto, or Swiggy Instamart tabs to read visible product cards.
// Never bypasses logins, location gates, or human-verification challenges; reports them honestly.

(() => {
  const MAX_ITEMS_PER_PLATFORM = 20;

  function detectPlatform(hostname, pathname) {
    if (hostname.includes("blinkit.com")) return "blinkit";
    if (hostname.includes("zepto.com") || hostname.includes("zeptonow.com")) {
      return "zepto";
    }
    if (hostname.includes("swiggy.com") && pathname.includes("instamart")) {
      return "instamart";
    }
    if (hostname.includes("swiggy.com")) return "instamart";
    return null;
  }

  function hasVisibleRupeeOrPriceSignal(text) {
    return /₹\s*\d+/.test(text) || /\badd\b/i.test(text);
  }

  function detectActionGate(platform) {
    const bodyText = (document.body?.innerText || "").toLowerCase();
    const titleText = (document.title || "").toLowerCase();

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

    if (
      !hasVisibleRupeeOrPriceSignal(bodyText) &&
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

  function isStrikethrough(node) {
    if (!node || node.nodeType !== 1) return false;
    const tag = node.tagName;
    if (tag === "S" || tag === "DEL" || tag === "STRIKE") return true;
    try {
      const style = window.getComputedStyle(node);
      if (
        style.textDecorationLine?.includes("line-through") ||
        style.textDecoration?.includes("line-through")
      ) {
        return true;
      }
    } catch {
      // ignore
    }
    return false;
  }

  function hasRupeePseudo(node) {
    try {
      const before = window.getComputedStyle(node, "::before").content || "";
      return before.includes("₹") || before.includes("\u20b9");
    } catch {
      return false;
    }
  }

  function parseCleanRupeeNumber(raw) {
    const cleaned = String(raw || "")
      .replace(/,/g, "")
      .trim();
    const match = cleaned.match(/^₹?\s*(\d{1,6}(?:\.\d{1,2})?)$/);
    if (!match) return null;
    const num = parseFloat(match[1]);
    return Number.isFinite(num) && num >= 5 && num < 500000 ? num : null;
  }

  /**
   * Extracts exact sellingPrice and MRP from a product card while strictly ignoring
   * promo badges ("SAVE ₹5", "₹10 OFF") and unit-price labels ("₹5.40 / 100ml").
   * Also supports Swiggy Instamart where ₹ is rendered via SVG or CSS pseudo-elements.
   */
  function parsePricesFromCard(card, platform) {
    const sellingCandidates = [];
    const mrpCandidates = [];

    const nodes = card.querySelectorAll(
      '[data-testid*="price"], [aria-label*="₹"], [aria-label*="price" i], [aria-label*="rupee" i], s, del, span, div, p'
    );

    for (const node of nodes) {
      if (node.children.length > 2) continue;

      const text = (node.innerText || "").trim();
      const aria = (node.getAttribute("aria-label") || "").trim();
      const testId = (node.getAttribute("data-testid") || "").toLowerCase();

      const combinedLower = `${text} ${aria}`.toLowerCase();
      if (
        /\b(save|off|cashback|free|above|min|per|\/\s*\d|100\s*g|100\s*ml|kg|ltr|ml|gm|mins?)\b/.test(
          combinedLower
        )
      ) {
        continue;
      }

      let value = null;

      if (/^₹\s*[\d,]{1,8}(?:\.\d{1,2})?$/.test(text)) {
        value = parseCleanRupeeNumber(text);
      } else if (
        (testId.includes("price") || hasRupeePseudo(node)) &&
        /^[\d,]{1,8}(?:\.\d{1,2})?$/.test(text)
      ) {
        value = parseCleanRupeeNumber(text);
      } else if (aria) {
        const ariaMatch = aria.match(/(?:₹|rs\.?|rupees?)\s*([\d,]{1,8}(?:\.\d{1,2})?)/i);
        if (ariaMatch) {
          value = parseCleanRupeeNumber(ariaMatch[1]);
        }
      }

      if (value === null) continue;

      if (testId.includes("mrp") || isStrikethrough(node)) {
        mrpCandidates.push(value);
      } else {
        sellingCandidates.push(value);
      }
    }

    if (sellingCandidates.length > 0) {
      const sellingPrice = sellingCandidates[0];
      const maxMrp =
        mrpCandidates.length > 0
          ? Math.max(...mrpCandidates)
          : sellingCandidates.length > 1
            ? Math.max(...sellingCandidates)
            : sellingPrice;
      return {
        sellingPrice,
        mrp: Math.max(sellingPrice, maxMrp),
      };
    }

    // Strategy 2: Line-by-line ₹ fallback
    const lines = (card.innerText || "")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    const fallbackPrices = [];
    for (const line of lines) {
      const lower = line.toLowerCase();
      if (
        /\b(save|off|cashback|free|above|per|\/\s*\d|100\s*g|100\s*ml|mins?)\b/.test(
          lower
        )
      ) {
        continue;
      }
      const matches = [...line.matchAll(/₹\s*([\d,]{1,8}(?:\.\d{1,2})?)/g)];
      for (const m of matches) {
        const num = parseFloat(m[1].replace(/,/g, ""));
        if (Number.isFinite(num) && num >= 5 && num < 500000) {
          fallbackPrices.push(num);
        }
      }
    }

    if (fallbackPrices.length > 0) {
      const unique = Array.from(new Set(fallbackPrices));
      return {
        sellingPrice: Math.min(...unique),
        mrp: Math.max(...unique),
      };
    }

    // Strategy 3 (Swiggy Instamart SVG-rupee fallback): standalone integers near bottom of card
    if (platform === "instamart") {
      const standaloneNums = [];
      for (const line of lines) {
        if (/^\d{2,4}$/.test(line)) {
          const val = parseInt(line, 10);
          if (val >= 10 && val <= 9999) {
            standaloneNums.push(val);
          }
        }
      }
      if (standaloneNums.length > 0) {
        const unique = Array.from(new Set(standaloneNums));
        return {
          sellingPrice: Math.min(...unique),
          mrp: Math.max(...unique),
        };
      }
    }

    return null;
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
    if (/^(save\s+)?₹?\d+%?\s*off$/i.test(trimmed)) return true;
    if (/^save\s+₹?\d+/i.test(trimmed)) return true;
    if (
      /^(add|notify|notify me|out of stock|sold out|currently unavailable|best seller|bestseller|ad|sponsored|options|view all|\+\d+\s*options?|more options)$/i.test(
        trimmed
      )
    ) {
      return true;
    }
    if (/^\d+\s*(?:min|mins|minute|minutes)$/i.test(trimmed)) return true;
    if (
      /^\d+(?:\.\d+)?\s*(?:kg|kgs|g|gm|gms|ml|l|ltr|pcs|pc|pack)$/i.test(trimmed)
    ) {
      return true;
    }
    if (/^[0-9.,₹\s()/-]+$/.test(trimmed)) return true;
    if (/^\d+(?:\.\d+)?\s*\(\d+[k+]?\)$/i.test(trimmed)) return true;
    return false;
  }

  function pickTitle(lines, el) {
    const titleNode = el.querySelector(
      '[data-testid="item-name"], [data-testid="product-card-name"], h3, h4, h5'
    );
    const explicit = titleNode?.innerText?.trim();
    if (
      explicit &&
      explicit.length >= 4 &&
      explicit.length <= 120 &&
      !isNoiseLine(explicit)
    ) {
      return explicit;
    }

    const candidates = lines.filter((line) => !isNoiseLine(line));
    const cleanLines = candidates
      .filter((line) => line.length >= 4 && line.length <= 120)
      .sort((a, b) => b.length - a.length);

    if (cleanLines.length > 0) return cleanLines[0];

    const imgAlt = el.querySelector("img[alt]")?.getAttribute("alt")?.trim();
    if (
      imgAlt &&
      imgAlt.length >= 4 &&
      imgAlt.length <= 120 &&
      !/^icon|logo|banner|ad$/i.test(imgAlt)
    ) {
      return imgAlt;
    }
    return "";
  }

  function extractDeepLink(el) {
    const anchor = el.tagName === "A" ? el : el.querySelector("a[href]");
    if (anchor && anchor.href && anchor.href.startsWith("http")) {
      return anchor.href;
    }
    return window.location.href;
  }

  function cardHasPriceOrAdd(node) {
    const text = node.innerText || "";
    if (text.length < 12 || text.length > 650) return false;
    if (text.includes("₹")) return true;
    if (node.querySelector('[data-testid*="price"]')) return true;
    if (/\badd\b/i.test(text) && /\b\d{2,4}\b/.test(text)) return true;
    return false;
  }

  /**
   * Walks upward from every visible "ADD" / "NOTIFY" button to locate its enclosing product card.
   * Works reliably on Swiggy Instamart even when classnames change or ₹ is rendered as an SVG.
   */
  function findCardsViaAddButtons() {
    const found = new Set();
    const clickables = document.querySelectorAll(
      'button, [role="button"], [data-testid*="add" i]'
    );

    for (const btn of clickables) {
      if (btn.closest("header, nav, footer")) continue;
      const text = (btn.innerText || "").trim();
      const aria = (btn.getAttribute("aria-label") || "").trim();
      const isAddControl =
        /^(add|\+|notify|notify me|out of stock)$/i.test(text) ||
        /^add\b/i.test(aria);
      if (!isAddControl) continue;

      let parent = btn.parentElement;
      for (let depth = 0; depth < 7 && parent; depth++) {
        const rect = parent.getBoundingClientRect();
        const hasImg = Boolean(parent.querySelector("img"));
        const pText = (parent.innerText || "").trim();
        if (
          hasImg &&
          pText.length >= 12 &&
          pText.length <= 550 &&
          rect.width >= 110 &&
          rect.width <= 460 &&
          rect.height >= 120 &&
          rect.height <= 560
        ) {
          found.add(parent);
          break;
        }
        parent = parent.parentElement;
      }
    }

    return Array.from(found);
  }

  function findCandidateCards(platform) {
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
        'div[data-testid*="product-card"]',
      ],
      instamart: [
        '[data-testid="default_container_ux4"]',
        '[data-testid="item-widget"]',
        '[data-testid*="item-card"]',
        'div[data-testid*="product"]',
        'a[href*="/instamart/item/"]',
      ],
    };

    const collected = new Set();
    const selectors = selectorGroups[platform] || [];
    for (const sel of selectors) {
      document.querySelectorAll(sel).forEach((node) => {
        if (cardHasPriceOrAdd(node)) {
          collected.add(node);
        }
      });
    }

    // Strategy 2: Walk upward from ADD buttons (especially effective for Swiggy Instamart)
    if (collected.size < 3) {
      for (const card of findCardsViaAddButtons()) {
        collected.add(card);
      }
    }

    // Strategy 3: General structural card fallback
    if (collected.size < 3) {
      const allNodes = document.querySelectorAll("a, article, div, li");
      for (const node of allNodes) {
        if (node.closest("header, nav, footer")) continue;
        if (!cardHasPriceOrAdd(node)) continue;
        const rect = node.getBoundingClientRect();
        if (
          rect.width < 110 ||
          rect.width > 440 ||
          rect.height < 120 ||
          rect.height > 540
        ) {
          continue;
        }
        if (!node.querySelector("img")) continue;
        collected.add(node);
      }
    }

    const list = Array.from(collected);
    return list.filter(
      (node) => !list.some((other) => other !== node && node.contains(other))
    );
  }

  function extractListings() {
    const platform = detectPlatform(
      window.location.hostname,
      window.location.pathname
    );
    if (!platform) {
      return {
        platform: null,
        listings: [],
        error:
          "Not on a supported grocery site (Blinkit, Zepto, or Swiggy Instamart).",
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

    const pageEta = extractEta(
      (document.body?.innerText || "").slice(0, 600).split("\n")
    );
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

      const priceInfo = parsePricesFromCard(card, platform);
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
      const deepLink = extractDeepLink(card);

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

    const bodySnippet = (document.body?.innerText || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 140);

    return {
      platform,
      listings,
      pageUrl: window.location.href,
      debug:
        listings.length === 0
          ? {
              title: document.title,
              candidateCards: cards.length,
              rupeeCount: ((document.body?.innerText || "").match(/₹/g) || [])
                .length,
              snippet: bodySnippet,
            }
          : undefined,
    };
  }

  return extractListings();
})();
