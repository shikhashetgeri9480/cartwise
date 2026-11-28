"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpDown,
  FlaskConical,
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
  CompareResponse,
  PlatformId,
  SortOption,
} from "@/types/commerce";
import { LocationSelector } from "./LocationSelector";
import { PlatformStatusBar } from "./PlatformStatusBar";
import { ProductComparisonCard } from "./ProductComparisonCard";
import { ShoppingListPanel } from "./ShoppingListPanel";

const STORAGE_PINCODE_KEY = "cartwise_pincode_v1";
const STORAGE_CART_KEY = "cartwise_shopping_list_v1";

interface CartWiseAppProps {
  initialData: CompareResponse;
}

export function CartWiseApp({ initialData }: CartWiseAppProps) {
  const [query, setQuery] = useState(initialData.query);
  const [pincode, setPincode] = useState(initialData.location.pincode);
  const [category, setCategory] = useState("All");
  const [sort, setSort] = useState<SortOption>("lowest-price");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [enabledPlatforms, setEnabledPlatforms] =
    useState<PlatformId[]>(PLATFORM_ORDER);

  const [data, setData] = useState<CompareResponse>(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Phase 2: Multi-item Shopping List & Cart Optimizer state
  const [cartItems, setCartItems] = useState<CartItemInput[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [optimization, setOptimization] =
    useState<CartOptimizationResponse | null>(null);
  const [optimizing, setOptimizing] = useState(false);

  const hasHydrated = useRef(false);
  const hasLoadedCart = useRef(false);

  // Restore saved pincode and shopping list on mount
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

  const fetchComparison = useCallback(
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
        setData(json);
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

  // Debounced live fetch for product search
  useEffect(() => {
    if (!hasHydrated.current) {
      hasHydrated.current = true;
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchComparison({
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
  }, [query, pincode, category, sort, inStockOnly, enabledPlatforms, fetchComparison]);

  // Recalculate cart landed-cost optimization whenever cart, pincode, or enabled platforms change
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
        const res = await fetch("/api/optimize-cart", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: cartItems,
            pincode,
            platforms: enabledPlatforms,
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
  }, [cartItems, pincode, enabledPlatforms]);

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

  // Best landed cost preview for header / floating bar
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

  // Summary metrics
  const totalPotentialSavings = data.products.reduce(
    (sum, p) => sum + p.savings,
    0
  );
  const fastestOverallEta = data.products.reduce<number | null>((min, p) => {
    if (p.fastestEtaMinutes === null) return min;
    return min === null ? p.fastestEtaMinutes : Math.min(min, p.fastestEtaMinutes);
  }, null);

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
              <ShoppingBasket className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-extrabold tracking-tight text-slate-900">
                  CartWise
                </span>
                <span className="hidden md:inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">
                  <FlaskConical className="h-3 w-3" />
                  Phase 2 • Sample Data
                </span>
              </div>
              <p className="hidden text-xs text-slate-500 sm:block">
                Blinkit • Zepto • Swiggy Instamart
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <LocationSelector
              location={data.location}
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

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Hero Search Card */}
        <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 p-6 text-white shadow-lg sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-emerald-200">
                <Sparkles className="h-3.5 w-3.5" />
                3-App Price Check + Full-Cart Landed Cost Optimizer
              </div>
              <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-4xl">
                Find the lowest price across Blinkit, Zepto &amp; Instamart.
              </h1>
              <p className="mt-2 text-sm text-slate-300 sm:text-base">
                Compare single items or build a full grocery list to calculate
                real checkout totals—including delivery, handling &amp;
                small-cart fees—for{" "}
                <span className="font-semibold text-white">
                  {data.location.area} ({data.location.pincode})
                </span>
                .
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
                : "Try Starter Grocery Baskets"}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Search Input */}
          <div className="mt-5 flex flex-col gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search groceries (e.g., Amul Milk, Atta, Eggs, Paneer, Coffee)..."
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
                    onClick={() => setQuery(isSelected ? "" : chip)}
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
          </div>
        </section>

        {/* Platform Status & Toggle Bar */}
        <section className="mt-6">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Connected Platforms (click to toggle)
            </h2>
            <span className="text-xs text-slate-400">
              Parallel fan-out • {data.totalMatches} matched product
              {data.totalMatches === 1 ? "" : "s"}
            </span>
          </div>
          <PlatformStatusBar
            statuses={data.platformStatuses}
            enabledPlatforms={enabledPlatforms}
            onTogglePlatform={handleTogglePlatform}
          />
        </section>

        {/* Stats + Controls Row */}
        <section className="mt-6 flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          {/* Categories */}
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

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
            {/* Quick Metrics */}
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

            {/* Sort & Stock Filter */}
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
        <section className="mt-6">
          {error && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </div>
          )}

          {loading ? (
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
          ) : data.products.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
              <p className="text-base font-semibold text-slate-900">
                No matching products found for &ldquo;{query}&rdquo;
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Try searching for everyday groceries like{" "}
                <button
                  type="button"
                  onClick={() => {
                    setCategory("All");
                    setQuery("Milk");
                  }}
                  className="font-semibold text-emerald-700 underline"
                >
                  Milk
                </button>
                ,{" "}
                <button
                  type="button"
                  onClick={() => {
                    setCategory("All");
                    setQuery("Atta");
                  }}
                  className="font-semibold text-emerald-700 underline"
                >
                  Atta
                </button>
                , or{" "}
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
            </div>
          ) : (
            <div className="space-y-4">
              {data.products.map((product) => (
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

        {/* Transparent Phase 2 Footer */}
        <footer className="mt-12 border-t border-slate-200 py-6 text-center text-xs text-slate-500">
          <p>
            <strong>CartWise (Phase 2 — Full-Cart Landed Cost Optimizer)</strong>{" "}
            — Powered by pluggable mock adapters for Blinkit, Zepto, and Swiggy
            Instamart.
          </p>
          <p className="mt-1 text-slate-400">
            Next up: Phase 3 — Free Vercel Deployment &amp; Live Personal Data
            Companion.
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
