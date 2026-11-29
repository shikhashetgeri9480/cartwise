"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpDown,
  Camera,
  Chrome,
  FlaskConical,
  Loader2,
  Radio,
  Search,
  ShoppingBasket,
  Sparkles,
  TrendingDown,
  X,
  Zap,
} from "lucide-react";
import { CATALOG_CATEGORIES, QUICK_SEARCH_CHIPS } from "@/adapters/mockCatalog";
import { PLATFORM_META, PLATFORM_ORDER } from "@/lib/platforms";
import type {
  CartItemInput,
  CartOptimizationResponse,
  ComparedProduct,
  CompareResponse,
  ExtractedCartItem,
  LivePlatformFetchReport,
  PlatformId,
  RawLiveListing,
  RelayStatusResponse,
  SortOption,
} from "@/types/commerce";
import {
  LiveExtensionPanel,
  type PlatformProgressStage,
} from "./LiveExtensionPanel";
import { LocationSelector } from "./LocationSelector";
import { PlatformStatusBar } from "./PlatformStatusBar";
import { ProductComparisonCard } from "./ProductComparisonCard";
import { ScreenshotComparePanel } from "./ScreenshotComparePanel";
import { ShoppingListPanel } from "./ShoppingListPanel";

const STORAGE_PINCODE_KEY = "cartwise_pincode_v1";
const STORAGE_CART_KEY = "cartwise_shopping_list_v1";
const STORAGE_PRICE_BOOK_KEY = "cartwise_price_book_v1";

type SourceMode = "screenshot" | "live" | "mock";

interface SavedPriceBook {
  rawListings: RawLiveListing[];
  savedAt: string;
}

interface CartWiseAppProps {
  initialData: CompareResponse;
}

export function CartWiseApp({ initialData }: CartWiseAppProps) {
  const [sourceMode, setSourceMode] = useState<SourceMode>("screenshot");
  const [query, setQuery] = useState(initialData.query);
  const [pincode, setPincode] = useState(initialData.location.pincode);
  const [category, setCategory] = useState("All");
  const [sort, setSort] = useState<SortOption>("relevance");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [enabledPlatforms, setEnabledPlatforms] =
    useState<PlatformId[]>(PLATFORM_ORDER);

  const [mockData, setMockData] = useState<CompareResponse>(initialData);
  const [liveData, setLiveData] = useState<CompareResponse | null>(null);
  const [screenshotData, setScreenshotData] = useState<CompareResponse | null>(
    null
  );
  const [lastLiveRaw, setLastLiveRaw] = useState<{
    query: string;
    rawListings: RawLiveListing[];
    reports: LivePlatformFetchReport[];
  } | null>(null);
  const [lastScreenshotRaw, setLastScreenshotRaw] = useState<RawLiveListing[]>(
    []
  );

  // Personal Price Book (saved screenshot listings persisted on the phone)
  const [priceBook, setPriceBook] = useState<SavedPriceBook>({
    rawListings: [],
    savedAt: "",
  });

  const [loading, setLoading] = useState(false);
  const [parsingScreenshots, setParsingScreenshots] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Phase 4 (Option 1): Home-Mac Phone Relay state
  const [relayStatus, setRelayStatus] = useState<RelayStatusResponse | null>(
    null
  );
  const [isRelaying, setIsRelaying] = useState(false);
  const [activeRelayMessage, setActiveRelayMessage] = useState<string | null>(
    null
  );
  const [relayCartVerdict, setRelayCartVerdict] =
    useState<CartOptimizationResponse | null>(null);
  const relayPollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Phase 3: Chrome Extension live bridge state
  const [extensionConnected, setExtensionConnected] = useState(false);
  const [extensionVersion, setExtensionVersion] = useState<string | null>(null);
  const [autoCloseTabs, setAutoCloseTabs] = useState(true);
  const [isFetchingLive, setIsFetchingLive] = useState(false);
  const [progressByPlatform, setProgressByPlatform] = useState<
    Partial<Record<PlatformId, PlatformProgressStage>>
  >({});
  const [liveProductRegistry, setLiveProductRegistry] = useState<
    Record<string, ComparedProduct>
  >({});

  // Phase 2: Multi-item Shopping List & Cart Optimizer state
  const [cartItems, setCartItems] = useState<CartItemInput[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [optimization, setOptimization] =
    useState<CartOptimizationResponse | null>(null);
  const [optimizing, setOptimizing] = useState(false);

  const hasHydrated = useRef(false);
  const hasLoadedCart = useRef(false);
  const resultsSectionRef = useRef<HTMLElement>(null);
  const activeLiveRequestId = useRef<string | null>(null);
  const activeLiveQuery = useRef<string>("");
  const streamedListingsRef = useRef<
    Partial<Record<PlatformId, RawLiveListing[]>>
  >({});
  const streamedReportsRef = useRef<
    Partial<Record<PlatformId, LivePlatformFetchReport>>
  >({});

  const activeData =
    sourceMode === "screenshot"
      ? screenshotData ?? mockData
      : sourceMode === "live"
        ? liveData ?? mockData
        : mockData;

  const pingExtension = useCallback(() => {
    window.postMessage(
      { source: "cartwise-webapp", type: "CARTWISE_PING" },
      window.location.origin
    );
  }, []);

  const cacheComparedProducts = useCallback((products: ComparedProduct[]) => {
    setLiveProductRegistry((prev) => {
      const next = { ...prev };
      for (const product of products) {
        next[product.canonicalId] = product;
      }
      return next;
    });
  }, []);

  // Process raw listings via /api/compare-live (reused for both Live Chrome & Screenshots/Price Book)
  const processRawListings = useCallback(
    async (
      rawListings: RawLiveListing[],
      reports: LivePlatformFetchReport[],
      searchQuery: string,
      pin: string,
      sortBy: SortOption,
      stockOnly: boolean,
      target: "live" | "screenshot"
    ) => {
      setError(null);
      try {
        const res = await fetch("/api/compare-live", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: searchQuery,
            pincode: pin,
            sort: sortBy,
            inStockOnly: stockOnly,
            rawListings,
            reports,
          }),
        });
        if (!res.ok) {
          throw new Error(`Comparison failed (${res.status})`);
        }
        const json = (await res.json()) as CompareResponse;
        if (target === "screenshot") {
          setScreenshotData({ ...json, sourceMode: "screenshot" });
        } else {
          setLiveData(json);
        }
        cacheComparedProducts(json.products);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to match extracted prices."
        );
      }
    },
    [cacheComparedProducts]
  );

  // Listen for Chrome extension handshake, progressive streaming, and live results
  useEffect(() => {
    function handleExtensionMessage(event: MessageEvent) {
      if (event.source !== window) return;
      const msg = event.data;
      if (!msg || msg.source !== "cartwise-extension") return;

      if (msg.type === "CARTWISE_EXTENSION_READY") {
        setExtensionConnected(true);
        setExtensionVersion(msg.version ?? "1.0.0");
        return;
      }

      if (msg.type === "CARTWISE_PLATFORM_PROGRESS") {
        if (
          msg.requestId &&
          activeLiveRequestId.current &&
          msg.requestId !== activeLiveRequestId.current
        ) {
          return;
        }
        const plat = msg.platform as PlatformId;
        const stage = msg.stage as PlatformProgressStage;
        setProgressByPlatform((prev) => ({ ...prev, [plat]: stage }));
        return;
      }

      if (msg.type === "CARTWISE_PLATFORM_RESULT") {
        if (
          msg.requestId &&
          activeLiveRequestId.current &&
          msg.requestId !== activeLiveRequestId.current
        ) {
          return;
        }
        const plat = msg.platform as PlatformId;
        const listings = Array.isArray(msg.listings)
          ? (msg.listings as RawLiveListing[])
          : [];
        const report = msg.report as LivePlatformFetchReport | undefined;

        streamedListingsRef.current[plat] = listings;
        if (report) {
          streamedReportsRef.current[plat] = report;
        }
        setProgressByPlatform((prev) => ({ ...prev, [plat]: "done" }));

        const mergedListings = Object.values(
          streamedListingsRef.current
        ).flatMap((arr) => arr ?? []);
        const mergedReports = Object.values(streamedReportsRef.current).filter(
          (r): r is LivePlatformFetchReport => Boolean(r)
        );
        const q = activeLiveQuery.current;

        setLastLiveRaw({
          query: q,
          rawListings: mergedListings,
          reports: mergedReports,
        });
        void processRawListings(
          mergedListings,
          mergedReports,
          q,
          pincode,
          sort,
          inStockOnly,
          "live"
        );
        return;
      }

      if (msg.type === "CARTWISE_LIVE_ERROR") {
        if (
          activeLiveRequestId.current &&
          msg.requestId !== activeLiveRequestId.current
        ) {
          return;
        }
        setIsFetchingLive(false);
        setError(msg.error || "Chrome extension failed to fetch live prices.");
        return;
      }

      if (msg.type === "CARTWISE_LIVE_RESULT") {
        if (
          activeLiveRequestId.current &&
          msg.requestId !== activeLiveRequestId.current
        ) {
          return;
        }
        setIsFetchingLive(false);
        if (msg.error) {
          setError(msg.error);
          return;
        }

        const rawListings = Array.isArray(msg.rawListings)
          ? (msg.rawListings as RawLiveListing[])
          : [];
        const reports = Array.isArray(msg.reports)
          ? (msg.reports as LivePlatformFetchReport[])
          : [];
        const q = activeLiveQuery.current;

        setLastLiveRaw({ query: q, rawListings, reports });
        void processRawListings(
          rawListings,
          reports,
          q,
          pincode,
          sort,
          inStockOnly,
          "live"
        );
      }
    }

    window.addEventListener("message", handleExtensionMessage);
    pingExtension();
    const retryTimer = setTimeout(pingExtension, 600);

    return () => {
      window.removeEventListener("message", handleExtensionMessage);
      clearTimeout(retryTimer);
    };
  }, [pingExtension, processRawListings, pincode, sort, inStockOnly]);

  // Restore saved pincode, shopping list, and Personal Price Book on mount
  useEffect(() => {
    try {
      const savedPin = window.localStorage.getItem(STORAGE_PINCODE_KEY);
      if (
        savedPin &&
        /^\d{6}$/.test(savedPin) &&
        savedPin !== initialData.location.pincode
      ) {
        setPincode(savedPin);
      }

      const savedCart = window.localStorage.getItem(STORAGE_CART_KEY);
      if (savedCart) {
        const parsed = JSON.parse(savedCart) as CartItemInput[];
        if (Array.isArray(parsed)) {
          setCartItems(
            parsed.filter(
              (item) =>
                item &&
                typeof item.canonicalId === "string" &&
                typeof item.quantity === "number" &&
                item.quantity > 0
            )
          );
        }
      }

      const savedBookRaw = window.localStorage.getItem(STORAGE_PRICE_BOOK_KEY);
      if (savedBookRaw) {
        const parsed = JSON.parse(savedBookRaw) as SavedPriceBook;
        if (Array.isArray(parsed.rawListings) && parsed.rawListings.length > 0) {
          setPriceBook(parsed);
          setLastScreenshotRaw(parsed.rawListings);
        }
      }
    } catch {
      // ignore storage errors
    } finally {
      hasLoadedCart.current = true;
    }
  }, [initialData.location.pincode]);

  // Persist shopping list changes
  useEffect(() => {
    if (!hasLoadedCart.current) return;
    try {
      window.localStorage.setItem(STORAGE_CART_KEY, JSON.stringify(cartItems));
    } catch {
      // ignore storage errors
    }
  }, [cartItems]);

  const fetchMockComparison = useCallback(
    async (params: {
      q: string;
      pin: string;
      cat: string;
      sortBy: SortOption;
      stockOnly: boolean;
      platforms: PlatformId[];
      signal?: AbortSignal;
    }) => {
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({
          q: params.q,
          pincode: params.pin,
          category: params.cat,
          sort: params.sortBy,
          inStockOnly: String(params.stockOnly),
          platforms: params.platforms.join(","),
        });

        const res = await fetch(`/api/compare?${qs.toString()}`, {
          signal: params.signal,
        });
        if (!res.ok) {
          throw new Error(`Comparison request failed (${res.status})`);
        }
        const json = (await res.json()) as CompareResponse;
        setMockData(json);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setError(
          err instanceof Error
            ? err.message
            : "Something went wrong while fetching prices."
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  // Debounced fetch in Sample Data mode
  useEffect(() => {
    if (sourceMode !== "mock") return;
    if (!hasHydrated.current) {
      hasHydrated.current = true;
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchMockComparison({
        q: query,
        pin: pincode,
        cat: category,
        sortBy: sort,
        stockOnly: inStockOnly,
        platforms: enabledPlatforms,
        signal: controller.signal,
      });
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    sourceMode,
    query,
    pincode,
    category,
    sort,
    inStockOnly,
    enabledPlatforms,
    fetchMockComparison,
  ]);

  // Re-sort / re-filter live results when sort or stock toggle changes
  useEffect(() => {
    if (sourceMode !== "live" || !lastLiveRaw) return;
    void processRawListings(
      lastLiveRaw.rawListings,
      lastLiveRaw.reports,
      lastLiveRaw.query,
      pincode,
      sort,
      inStockOnly,
      "live"
    );
  }, [sourceMode, lastLiveRaw, pincode, sort, inStockOnly, processRawListings]);

  // Re-sort / re-filter screenshot results (and saved Price Book) when query, sort, or stock toggle changes
  useEffect(() => {
    if (sourceMode !== "screenshot" || lastScreenshotRaw.length === 0) return;
    const reports: LivePlatformFetchReport[] = PLATFORM_ORDER.map((p) => {
      const count = lastScreenshotRaw.filter((l) => l.platform === p).length;
      return {
        platform: p,
        status: count > 0 ? "ok" : "needs-action",
        latencyMs: 0,
        resultCount: count,
      };
    });
    void processRawListings(
      lastScreenshotRaw,
      reports,
      query,
      pincode,
      sort,
      inStockOnly,
      "screenshot"
    );
  }, [
    sourceMode,
    lastScreenshotRaw,
    query,
    pincode,
    sort,
    inStockOnly,
    processRawListings,
  ]);

  // Recalculate cart landed-cost optimization (supports mock, live Chrome, AND screenshot products!)
  useEffect(() => {
    if (cartItems.length === 0) {
      setOptimization(null);
      setOptimizing(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setOptimizing(true);
      try {
        const relevantLiveProducts = cartItems
          .map((item) => liveProductRegistry[item.canonicalId])
          .filter((p): p is ComparedProduct => Boolean(p));

        const res = await fetch("/api/optimize-cart", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: cartItems,
            pincode,
            platforms: enabledPlatforms,
            liveProducts: relevantLiveProducts,
          }),
          signal: controller.signal,
        });
        if (!res.ok) return;
        const json = (await res.json()) as CartOptimizationResponse;
        setOptimization(json);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
      } finally {
        setOptimizing(false);
      }
    }, 120);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [cartItems, pincode, enabledPlatforms, liveProductRegistry]);

  // Check Home-Mac Relay online status periodically while in Phone Snap mode
  useEffect(() => {
    if (sourceMode !== "screenshot") return;
    let cancelled = false;

    async function checkRelay() {
      try {
        const res = await fetch("/api/relay/status");
        if (!res.ok) return;
        const json = (await res.json()) as RelayStatusResponse;
        if (!cancelled) setRelayStatus(json);
      } catch {
        // ignore network hiccups
      }
    }

    void checkRelay();
    const timer = setInterval(() => void checkRelay(), 15000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [sourceMode]);

  // Clean up any active relay job poll on unmount
  useEffect(() => {
    return () => {
      if (relayPollTimerRef.current) {
        clearInterval(relayPollTimerRef.current);
      }
    };
  }, []);

  async function startRelayComparison(params: {
    sourcePlatform: PlatformId;
    extractedItems: ExtractedCartItem[];
    sourceListings: RawLiveListing[];
  }) {
    if (relayPollTimerRef.current) {
      clearInterval(relayPollTimerRef.current);
      relayPollTimerRef.current = null;
    }

    setIsRelaying(true);
    setRelayCartVerdict(null);
    setActiveRelayMessage(
      `Extracted ${params.extractedItems.length} item${params.extractedItems.length === 1 ? "" : "s"} from ${PLATFORM_META[params.sourcePlatform].shortName}. Sending to your Mac to fetch live prices on the other apps...`
    );

    try {
      const createRes = await fetch("/api/relay/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourcePlatform: params.sourcePlatform,
          pincode,
          extractedItems: params.extractedItems,
          sourceListings: params.sourceListings,
        }),
      });

      const created = (await createRes.json()) as {
        jobId?: string;
        targetPlatforms?: PlatformId[];
        error?: string;
      };
      if (!createRes.ok || !created.jobId) {
        throw new Error(created.error || "Could not start Home-Mac relay job.");
      }

      const jobId = created.jobId;
      const targetNames = (created.targetPlatforms ?? ["blinkit", "zepto"])
        .map((p) => PLATFORM_META[p].shortName)
        .join(" & ");

      setActiveRelayMessage(
        `Your Mac is fetching live ${targetNames} prices for ${params.extractedItems.length} cart item${params.extractedItems.length === 1 ? "" : "s"}...`
      );

      let pollCount = 0;
      const maxPolls = 40; // up to ~60s total

      relayPollTimerRef.current = setInterval(async () => {
        pollCount++;
        try {
          const pollRes = await fetch(`/api/relay/jobs/${jobId}`);
          if (!pollRes.ok) return;
          const payload = (await pollRes.json()) as {
            job: {
              status: "pending" | "processing" | "completed" | "failed";
              errorMessage: string | null;
            };
            comparison: CompareResponse;
            cartOptimization: CartOptimizationResponse;
            autoCartItems: CartItemInput[];
            rawListings: RawLiveListing[];
          };

          setScreenshotData(payload.comparison);
          cacheComparedProducts(payload.comparison.products);
          setRelayCartVerdict(payload.cartOptimization);

          if (
            Array.isArray(payload.autoCartItems) &&
            payload.autoCartItems.length > 0
          ) {
            setCartItems(payload.autoCartItems);
          }

          if (payload.job.status === "completed") {
            if (relayPollTimerRef.current) {
              clearInterval(relayPollTimerRef.current);
              relayPollTimerRef.current = null;
            }
            setIsRelaying(false);
            setActiveRelayMessage(
              `Done! Compared all ${payload.comparison.products.length} cart items across Blinkit, Zepto & Swiggy Instamart.`
            );
            setLastScreenshotRaw(payload.rawListings);

            const nextBook: SavedPriceBook = {
              rawListings: payload.rawListings.slice(-150),
              savedAt: new Date().toISOString(),
            };
            setPriceBook(nextBook);
            try {
              window.localStorage.setItem(
                STORAGE_PRICE_BOOK_KEY,
                JSON.stringify(nextBook)
              );
            } catch {
              // ignore
            }

            setTimeout(() => {
              resultsSectionRef.current?.scrollIntoView({
                behavior: "smooth",
                block: "start",
              });
            }, 120);
          } else if (payload.job.status === "failed") {
            if (relayPollTimerRef.current) {
              clearInterval(relayPollTimerRef.current);
              relayPollTimerRef.current = null;
            }
            setIsRelaying(false);
            setError(
              payload.job.errorMessage ||
                "Home-Mac relay encountered an error while fetching prices."
            );
          } else if (pollCount >= maxPolls) {
            if (relayPollTimerRef.current) {
              clearInterval(relayPollTimerRef.current);
              relayPollTimerRef.current = null;
            }
            setIsRelaying(false);
            setError(
              "Timed out waiting for your Mac Chrome extension. Make sure Chrome is open on your Mac with Phone Relay enabled."
            );
          }
        } catch {
          // keep polling briefly on transient mobile network blip
        }
      }, 1500);
    } catch (err) {
      setIsRelaying(false);
      setError(
        err instanceof Error ? err.message : "Failed to start relay comparison."
      );
    }
  }

  async function handleCompareScreenshots(
    images: Array<{ dataUrl: string; platformHint: PlatformId | "auto" }>,
    clientApiKey?: string
  ) {
    setParsingScreenshots(true);
    setError(null);
    setActiveRelayMessage(null);
    setRelayCartVerdict(null);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      const cleanKey = clientApiKey?.replace(/[^\x21-\x7E]/g, "").trim();
      if (cleanKey) {
        headers["x-gemini-api-key"] = cleanKey;
      }

      const res = await fetch("/api/parse-screenshot", {
        method: "POST",
        headers,
        body: JSON.stringify({
          images,
          query,
          pincode,
          sort,
          inStockOnly,
        }),
      });

      const responseText = await res.text();
      let json: (CompareResponse & {
        error?: string;
        rawListings?: RawLiveListing[];
        extractedItems?: ExtractedCartItem[];
        detectedSourcePlatform?: PlatformId | null;
      }) | null = null;

      try {
        json = JSON.parse(responseText);
      } catch {
        throw new Error(
          `Server returned non-JSON (${res.status}): ${responseText.slice(0, 140) || "empty response — please try again."}`
        );
      }

      if (!res.ok || !json || json.error) {
        throw new Error(
          json?.error || `Screenshot parse failed (${res.status})`
        );
      }

      const extractedRaw = Array.isArray(json.rawListings)
        ? json.rawListings
        : [];
      const extractedItems = Array.isArray(json.extractedItems)
        ? json.extractedItems
        : [];

      if (extractedRaw.length === 0) {
        setError(
          "No product cards with prices were detected in the screenshot. Try a clearer screenshot of product cards or your cart."
        );
        return;
      }

      // If 1 single-app screenshot was uploaded AND Home-Mac Relay is online,
      // automatically trigger live lookup on Blinkit & Zepto so 1 screenshot compares all 3 apps!
      if (
        images.length === 1 &&
        json.detectedSourcePlatform &&
        extractedItems.length > 0 &&
        relayStatus?.configured &&
        relayStatus?.macOnline
      ) {
        setScreenshotData(json);
        cacheComparedProducts(json.products);
        setParsingScreenshots(false);
        await startRelayComparison({
          sourcePlatform: json.detectedSourcePlatform,
          extractedItems,
          sourceListings: extractedRaw,
        });
        return;
      }

      // Otherwise merge newly extracted items with existing screenshot/price-book items
      const mergedMap = new Map<string, RawLiveListing>();
      for (const item of lastScreenshotRaw) {
        const key = `${item.platform}|${item.rawTitle.toLowerCase()}|${(item.packText ?? "").toLowerCase()}`;
        mergedMap.set(key, item);
      }
      for (const item of extractedRaw) {
        const key = `${item.platform}|${item.rawTitle.toLowerCase()}|${(item.packText ?? "").toLowerCase()}`;
        mergedMap.set(key, item);
      }
      const combinedRaw = Array.from(mergedMap.values()).slice(-150);
      setLastScreenshotRaw(combinedRaw);

      const nextBook: SavedPriceBook = {
        rawListings: combinedRaw,
        savedAt: new Date().toISOString(),
      };
      setPriceBook(nextBook);
      try {
        window.localStorage.setItem(
          STORAGE_PRICE_BOOK_KEY,
          JSON.stringify(nextBook)
        );
      } catch {
        // ignore quota errors
      }

      setTimeout(() => {
        resultsSectionRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 120);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not read prices from screenshots."
      );
    } finally {
      setParsingScreenshots(false);
    }
  }

  function handleLoadPriceBook() {
    if (priceBook.rawListings.length === 0) return;
    setLastScreenshotRaw(priceBook.rawListings);
  }

  function handleClearPriceBook() {
    setPriceBook({ rawListings: [], savedAt: "" });
    setLastScreenshotRaw([]);
    setScreenshotData(null);
    try {
      window.localStorage.removeItem(STORAGE_PRICE_BOOK_KEY);
    } catch {
      // ignore
    }
  }

  function triggerLiveSearch(searchTerm: string) {
    const cleaned = searchTerm.trim();
    if (!cleaned) {
      setError("Enter a grocery item (e.g., Amul Taaza Milk) to compare live.");
      return;
    }
    if (!extensionConnected) {
      setError(
        "Chrome extension is not connected yet. Follow the 3-step setup above to connect it."
      );
      return;
    }

    const reqId = `live_${Date.now()}`;
    activeLiveRequestId.current = reqId;
    activeLiveQuery.current = cleaned;
    streamedListingsRef.current = {};
    streamedReportsRef.current = {};
    setLiveData(null);
    setLastLiveRaw(null);
    setError(null);
    setIsFetchingLive(true);
    setProgressByPlatform({
      blinkit: "opening",
      zepto: "opening",
      instamart: "opening",
    });

    window.postMessage(
      {
        source: "cartwise-webapp",
        type: "CARTWISE_LIVE_SEARCH",
        requestId: reqId,
        query: cleaned,
        platforms: enabledPlatforms,
        autoCloseTabs,
      },
      window.location.origin
    );
  }

  function handleCaptureOpenTabs() {
    if (!extensionConnected) return;
    const reqId = `capture_${Date.now()}`;
    activeLiveRequestId.current = reqId;
    activeLiveQuery.current = query.trim() || "Open Chrome Tabs";
    setError(null);
    setIsFetchingLive(true);
    setProgressByPlatform({
      blinkit: "reading",
      zepto: "reading",
      instamart: "reading",
    });

    window.postMessage(
      {
        source: "cartwise-webapp",
        type: "CARTWISE_CAPTURE_OPEN_TABS",
        requestId: reqId,
        platforms: enabledPlatforms,
      },
      window.location.origin
    );
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (sourceMode === "live") {
      triggerLiveSearch(query);
    }
  }

  function handleChangePincode(nextPin: string) {
    setPincode(nextPin);
    try {
      window.localStorage.setItem(STORAGE_PINCODE_KEY, nextPin);
    } catch {
      // ignore
    }
  }

  function handleTogglePlatform(platform: PlatformId) {
    setEnabledPlatforms((prev) => {
      if (prev.includes(platform)) {
        if (prev.length === 1) return prev;
        return prev.filter((p) => p !== platform);
      }
      return PLATFORM_ORDER.filter((p) => p === platform || prev.includes(p));
    });
  }

  function handleUpdateQuantity(canonicalId: string, delta: number) {
    setCartItems((prev) => {
      const existing = prev.find((item) => item.canonicalId === canonicalId);
      if (!existing) {
        return delta > 0 ? [...prev, { canonicalId, quantity: delta }] : prev;
      }
      const nextQty = existing.quantity + delta;
      if (nextQty <= 0) {
        return prev.filter((item) => item.canonicalId !== canonicalId);
      }
      return prev.map((item) =>
        item.canonicalId === canonicalId
          ? { ...item, quantity: Math.min(99, nextQty) }
          : item
      );
    });
  }

  function handleRemoveItem(canonicalId: string) {
    setCartItems((prev) =>
      prev.filter((item) => item.canonicalId !== canonicalId)
    );
  }

  function handleClearCart() {
    setCartItems([]);
  }

  function handleLoadStarterBasket(items: CartItemInput[]) {
    setCartItems(items);
  }

  const cartQuantityMap = useMemo(
    () => new Map(cartItems.map((item) => [item.canonicalId, item.quantity])),
    [cartItems]
  );

  const totalCartUnits = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems]
  );

  const bestLandedTotal = useMemo(() => {
    if (!optimization) return null;
    if (
      optimization.recommendation.strategy === "split-cart" &&
      optimization.bestSplitPlan
    ) {
      return optimization.bestSplitPlan.totalLandedCost;
    }
    return optimization.bestSingleApp?.totalLandedCost ?? null;
  }, [optimization]);

  const bestWinnerLabel = useMemo(() => {
    if (!optimization) return null;
    if (
      optimization.recommendation.strategy === "split-cart" &&
      optimization.bestSplitPlan
    ) {
      return optimization.bestSplitPlan.platforms
        .map((p) => PLATFORM_META[p].shortName)
        .join(" + ");
    }
    if (optimization.bestSingleApp) {
      return PLATFORM_META[optimization.bestSingleApp.platform].shortName;
    }
    return null;
  }, [optimization]);

  const displayedProducts =
    sourceMode === "screenshot"
      ? screenshotData?.products ?? []
      : sourceMode === "live"
        ? liveData?.products ?? []
        : mockData.products;

  const displayedStatuses =
    sourceMode === "screenshot"
      ? screenshotData?.platformStatuses ?? []
      : sourceMode === "live"
        ? liveData?.platformStatuses ?? []
        : mockData.platformStatuses;

  const totalPotentialSavings = displayedProducts.reduce(
    (sum, p) => sum + p.savings,
    0
  );
  const fastestOverallEta = displayedProducts.reduce<number | null>(
    (min, p) => {
      if (p.fastestEtaMinutes === null) return min;
      return min === null
        ? p.fastestEtaMinutes
        : Math.min(min, p.fastestEtaMinutes);
    },
    null
  );

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
              <ShoppingBasket className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-lg font-extrabold tracking-tight text-slate-900">
                  CartWise
                </span>
                {/* 3-Way Mode Toggle Pill */}
                <div
                  role="tablist"
                  aria-label="Data source mode"
                  className="inline-flex items-center rounded-full bg-slate-100 p-0.5 text-[11px] font-semibold"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={sourceMode === "screenshot"}
                    onClick={() => {
                      setSourceMode("screenshot");
                      setSort("relevance");
                      setError(null);
                    }}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition ${
                      sourceMode === "screenshot"
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    <Camera className="h-3 w-3" />
                    Phone Snap
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={sourceMode === "live"}
                    onClick={() => {
                      setSourceMode("live");
                      setSort("relevance");
                      setError(null);
                      pingExtension();
                    }}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition ${
                      sourceMode === "live"
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    <Radio className="h-3 w-3" />
                    <span className="hidden sm:inline">Live</span> Chrome
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={sourceMode === "mock"}
                    onClick={() => {
                      setSourceMode("mock");
                      if (sort === "relevance") setSort("lowest-price");
                      setError(null);
                    }}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition ${
                      sourceMode === "mock"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    <FlaskConical className="h-3 w-3" />
                    Sample
                  </button>
                </div>
              </div>
              <p className="hidden text-xs text-slate-500 sm:block">
                Blinkit • Zepto • Swiggy Instamart
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <LocationSelector
              location={activeData.location}
              onChangePincode={handleChangePincode}
            />

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className={`relative inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold shadow-sm transition ${
                totalCartUnits > 0
                  ? "bg-emerald-600 text-white hover:bg-emerald-700"
                  : "border border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
              }`}
            >
              <ShoppingBasket className="h-4 w-4" />
              <span className="hidden sm:inline">My List</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-xs font-bold leading-none ${
                  totalCartUnits > 0
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {totalCartUnits}
              </span>
              {bestLandedTotal !== null && (
                <span className="hidden lg:inline border-l border-white/25 pl-2 font-mono text-xs">
                  ₹{bestLandedTotal}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-8">
        {/* Hero Search Card */}
        <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 p-5 text-white shadow-lg sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-emerald-200">
                {sourceMode === "screenshot" ? (
                  <>
                    <Camera className="h-3.5 w-3.5 text-emerald-400" />
                    Phone-First Mode — Works with Blinkit, Zepto &amp; Swiggy
                    Instamart
                  </>
                ) : sourceMode === "live" ? (
                  <>
                    <Radio className="h-3.5 w-3.5 text-emerald-400" />
                    Live Chrome Mode — Real Prices from Desktop Chrome
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    Sample Mode — Demo Catalog + Full-Cart Optimizer
                  </>
                )}
              </div>
              <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-4xl">
                Find the lowest price across Blinkit, Zepto &amp; Instamart.
              </h1>
              <p className="mt-2 text-sm text-slate-300 sm:text-base">
                {sourceMode === "screenshot" ? (
                  <>
                    Upload screenshots from Blinkit, Zepto, or the{" "}
                    <span className="font-semibold text-white">
                      Swiggy Instamart app
                    </span>{" "}
                    on your phone to extract prices, match variants accurately,
                    and optimize your full cart.
                  </>
                ) : sourceMode === "live" ? (
                  <>
                    Search any item to pull live prices directly from your
                    desktop Chrome sessions, match products automatically, and
                    optimize your full cart.
                  </>
                ) : (
                  <>
                    Explore sample groceries or test the full-cart landed-cost
                    optimizer for{" "}
                    <span className="font-semibold text-white">
                      {activeData.location.area} ({activeData.location.pincode})
                    </span>
                    .
                  </>
                )}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="inline-flex items-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/20 px-4 py-2.5 text-xs font-semibold text-emerald-100 backdrop-blur-sm transition hover:bg-emerald-500/30"
            >
              <ShoppingBasket className="h-4 w-4" />
              {totalCartUnits > 0
                ? `Optimize Basket (${totalCartUnits} items)`
                : "Open Cart Optimizer"}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Search Form */}
          <form onSubmit={handleSearchSubmit} className="mt-5 flex flex-col gap-3">
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    sourceMode === "screenshot"
                      ? "Optional: what item are you comparing? (e.g., Slim Skimmed Milk 500ml, Tata Salt)..."
                      : sourceMode === "live"
                        ? "Type an item and press Compare Live (e.g., Amul Slim Milk, Tata Salt)..."
                        : "Search groceries (e.g., Amul Milk, Atta, Eggs, Paneer, Coffee)..."
                  }
                  aria-label="Search groceries"
                  className="w-full rounded-2xl border border-white/15 bg-white py-3.5 pl-12 pr-11 text-base text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-emerald-400 focus:outline-none focus:ring-4 focus:ring-emerald-400/25"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear search"
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {sourceMode === "live" && (
                <button
                  type="submit"
                  disabled={isFetchingLive || !query.trim()}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-6 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isFetchingLive ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Fetching Live...
                    </>
                  ) : (
                    <>
                      <Radio className="h-4 w-4" />
                      Compare Live
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Quick Search Chips */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-400">
                Popular:
              </span>
              {QUICK_SEARCH_CHIPS.map((chip) => {
                const isSelected =
                  query.trim().toLowerCase() === chip.toLowerCase();
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => {
                      const next = isSelected ? "" : chip;
                      setQuery(next);
                      if (sourceMode === "live" && next && extensionConnected) {
                        triggerLiveSearch(next);
                      }
                    }}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      isSelected
                        ? "bg-emerald-500 text-white"
                        : "bg-white/10 text-slate-200 hover:bg-white/20"
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>
          </form>
        </section>

        {/* Mode-Specific Panel: Phone Screenshot-to-Compare OR Live Chrome Bridge */}
        {sourceMode === "screenshot" && (
          <ScreenshotComparePanel
            query={query}
            parsing={parsingScreenshots}
            error={error}
            lastExtractedCount={
              screenshotData ? screenshotData.products.length : null
            }
            relayStatus={relayStatus}
            activeRelayMessage={activeRelayMessage}
            isRelaying={isRelaying}
            savedPriceBookCount={priceBook.rawListings.length}
            lastSavedAt={priceBook.savedAt || null}
            onCompareScreenshots={handleCompareScreenshots}
            onLoadPriceBook={handleLoadPriceBook}
            onClearPriceBook={handleClearPriceBook}
          />
        )}

        {/* Instant Full-Cart Verdict Banner from 1-Screenshot 3-App Relay */}
        {sourceMode === "screenshot" && relayCartVerdict && (
          <section className="mt-5 rounded-2xl bg-gradient-to-r from-emerald-800 via-teal-900 to-slate-900 p-5 text-white shadow-md">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold text-emerald-100">
                  <Sparkles className="h-3.5 w-3.5" />
                  3-App Full-Cart Verdict ({relayCartVerdict.requestedItems}{" "}
                  item{relayCartVerdict.requestedItems === 1 ? "" : "s"})
                </div>
                <h2 className="mt-2 text-lg font-extrabold tracking-tight sm:text-2xl">
                  {relayCartVerdict.recommendation.headline}
                </h2>
                <p className="mt-1 text-xs text-white/85 sm:text-sm">
                  {relayCartVerdict.recommendation.explanation}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(true)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-slate-900 shadow-sm hover:bg-emerald-50"
              >
                Full Fee Breakdown
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </section>
        )}

        {sourceMode === "live" && (
          <LiveExtensionPanel
            extensionConnected={extensionConnected}
            extensionVersion={extensionVersion}
            isFetchingLive={isFetchingLive}
            autoCloseTabs={autoCloseTabs}
            onToggleAutoCloseTabs={setAutoCloseTabs}
            onCheckConnection={pingExtension}
            onCaptureOpenTabs={handleCaptureOpenTabs}
            progressByPlatform={progressByPlatform}
            platformStatuses={displayedStatuses}
          />
        )}

        {/* Platform Status & Toggle Bar (hide misleading mock counts in Screenshot/Live mode until results exist) */}
        {(sourceMode === "mock" || displayedStatuses.length > 0) && (
          <section className="mt-6">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Connected Platforms (click to toggle)
              </h2>
              <span className="text-xs text-slate-400">
                {sourceMode === "screenshot"
                  ? "Screenshot vision"
                  : sourceMode === "live"
                    ? "Live Chrome fan-out"
                    : "Sample catalog"}{" "}
                • {displayedProducts.length} matched product
                {displayedProducts.length === 1 ? "" : "s"}
              </span>
            </div>
            <PlatformStatusBar
              statuses={displayedStatuses}
              enabledPlatforms={enabledPlatforms}
              onTogglePlatform={handleTogglePlatform}
            />
          </section>
        )}

        {/* Stats + Controls Row */}
        <section className="mt-6 flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          {sourceMode === "mock" && (
            <div className="flex flex-wrap items-center gap-2">
              {CATALOG_CATEGORIES.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          )}

          <div
            className={`flex flex-wrap items-center justify-between gap-3 ${
              sourceMode === "mock" ? "border-t border-slate-100 pt-3" : ""
            }`}
          >
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <TrendingDown className="h-4 w-4 text-emerald-600" />
                Up to{" "}
                <strong className="text-slate-900">
                  ₹{totalPotentialSavings}
                </strong>{" "}
                total savings across results
              </span>
              {fastestOverallEta !== null && (
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Zap className="h-4 w-4 text-amber-500" />
                  Fastest ETA:{" "}
                  <strong className="text-slate-900">
                    {fastestOverallEta} mins
                  </strong>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                In-stock only
              </label>

              <div className="flex items-center gap-1.5">
                <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />
                <select
                  aria-label="Sort products"
                  value={sort}
                  onChange={(e) => setSort(e.target.value as SortOption)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:border-emerald-500 focus:outline-none"
                >
                  {sourceMode !== "mock" && (
                    <option value="relevance">Sort: Best Match</option>
                  )}
                  <option value="lowest-price">Sort: Lowest Price</option>
                  <option value="highest-savings">Sort: Highest Savings</option>
                  <option value="fastest-eta">Sort: Fastest Delivery</option>
                  <option value="best-unit-price">Sort: Best Unit Price</option>
                </select>
              </div>
            </div>
          </div>
        </section>

        {/* Results Section */}
        <section ref={resultsSectionRef} className="mt-6 scroll-mt-20">
          {error && sourceMode !== "screenshot" && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          )}

          {loading ||
          parsingScreenshots ||
          (isFetchingLive && displayedProducts.length === 0) ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
                >
                  <div className="h-5 w-48 rounded bg-slate-200" />
                  <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
                    <div className="h-28 rounded-xl bg-slate-100" />
                    <div className="h-28 rounded-xl bg-slate-100" />
                    <div className="h-28 rounded-xl bg-slate-100" />
                  </div>
                </div>
              ))}
            </div>
          ) : displayedProducts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              {sourceMode === "screenshot" ? (
                <>
                  <Camera className="mx-auto h-10 w-10 text-emerald-500" />
                  <p className="mt-3 text-base font-semibold text-slate-900">
                    Upload screenshots from Blinkit, Zepto &amp; Swiggy
                    Instamart
                  </p>
                  <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
                    Snap a screenshot of your search results or cart on your
                    phone, upload them above, and CartWise will extract every
                    price and find the cheapest checkout automatically.
                  </p>
                </>
              ) : sourceMode === "live" ? (
                <>
                  <Chrome className="mx-auto h-10 w-10 text-emerald-500" />
                  <p className="mt-3 text-base font-semibold text-slate-900">
                    {liveData
                      ? `No live listings returned for "${liveData.query || query}"`
                      : "Ready for Live Chrome Comparison"}
                  </p>
                  <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
                    {extensionConnected
                      ? 'Type any item (like "Tata Salt" or "Amul Slim Milk") and click Compare Live.'
                      : "Load the CartWise Chrome Extension above to compare live prices on desktop Chrome."}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-base font-semibold text-slate-900">
                    No matching products found for &ldquo;{query}&rdquo;
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    Try searching for{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setCategory("All");
                        setQuery("Milk");
                      }}
                      className="font-semibold text-emerald-700 underline"
                    >
                      Milk
                    </button>{" "}
                    or{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setCategory("All");
                        setQuery("");
                      }}
                      className="font-semibold text-emerald-700 underline"
                    >
                      browse all items
                    </button>
                    .
                  </p>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {displayedProducts.map((product) => (
                <ProductComparisonCard
                  key={product.canonicalId}
                  product={product}
                  enabledPlatforms={enabledPlatforms}
                  cartQuantity={cartQuantityMap.get(product.canonicalId) ?? 0}
                  onUpdateQuantity={handleUpdateQuantity}
                />
              ))}
            </div>
          )}
        </section>

        {/* Footer */}
        <footer className="mt-12 border-t border-slate-200 py-6 text-center text-xs text-slate-500">
          <p>
            <strong>CartWise</strong> — Phone-first Screenshot Comparison, Live
            Chrome Comparison &amp; Landed-Cost Cart Optimizer across Blinkit,
            Zepto, and Swiggy Instamart.
          </p>
        </footer>
      </main>

      {/* Sticky Bottom Cart Optimizer Bar */}
      {totalCartUnits > 0 && (
        <div className="fixed inset-x-0 bottom-4 z-30 mx-auto max-w-3xl px-4">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="flex w-full items-center justify-between gap-4 rounded-2xl bg-slate-900 px-5 py-3.5 text-left text-white shadow-2xl ring-1 ring-white/10 transition hover:bg-slate-800"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-sm font-extrabold text-white">
                {totalCartUnits}
              </span>
              <div className="min-w-0">
                <div className="truncate text-sm font-bold">
                  {optimizing
                    ? "Calculating best landed cart total..."
                    : bestLandedTotal !== null && bestWinnerLabel
                      ? `Best Total: ₹${bestLandedTotal} on ${bestWinnerLabel}`
                      : `${cartItems.length} items in your shopping list`}
                </div>
                <div className="truncate text-xs text-slate-300">
                  {optimization?.recommendation.savingsVsWorstComplete
                    ? `Saves ₹${optimization.recommendation.savingsVsWorstComplete} incl. delivery & handling fees`
                    : "Includes delivery, handling & small-cart fees"}
                </div>
              </div>
            </div>

            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-white">
              Compare Cart
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>
        </div>
      )}

      {/* Shopping List & Landed-Cost Optimizer Slide-Over */}
      <ShoppingListPanel
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        cartItems={cartItems}
        liveProductLookup={liveProductRegistry}
        optimization={optimization}
        loading={optimizing}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveItem}
        onClearCart={handleClearCart}
        onLoadStarterBasket={handleLoadStarterBasket}
      />
    </div>
  );
}
