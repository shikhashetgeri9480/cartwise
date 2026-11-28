"use client";

import { useEffect } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Minus,
  Plus,
  ShoppingBasket,
  Sparkles,
  Split,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { MOCK_CATALOG } from "@/adapters/mockCatalog";
import { PLATFORM_META } from "@/lib/platforms";
import { STARTER_BASKETS } from "@/lib/starterBaskets";
import type {
  CartItemInput,
  CartOptimizationResponse,
  ComparedProduct,
  PlatformBasketBreakdown,
} from "@/types/commerce";

const CATALOG_MAP = new Map(MOCK_CATALOG.map((item) => [item.canonicalId, item]));

interface ShoppingListPanelProps {
  open: boolean;
  onClose: () => void;
  cartItems: CartItemInput[];
  liveProductLookup: Record<string, ComparedProduct>;
  optimization: CartOptimizationResponse | null;
  loading: boolean;
  onUpdateQuantity: (canonicalId: string, delta: number) => void;
  onRemoveItem: (canonicalId: string) => void;
  onClearCart: () => void;
  onLoadStarterBasket: (items: CartItemInput[]) => void;
}

function SingleAppOptionCard({
  option,
  isWinner,
}: {
  option: PlatformBasketBreakdown;
  isWinner: boolean;
}) {
  const meta = PLATFORM_META[option.platform];

  return (
    <div
      className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
        isWinner
          ? "border-emerald-300 bg-emerald-50/50 ring-1 ring-emerald-200"
          : !option.isComplete
            ? "border-amber-200 bg-amber-50/30"
            : "border-slate-200 bg-white"
      }`}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className={`h-2.5 w-2.5 rounded-full ${meta.dotColor}`} />
            <span className="text-sm font-bold text-slate-900">
              {meta.shortName}
            </span>
          </div>
          {isWinner ? (
            <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
              Best Single App
            </span>
          ) : !option.isComplete ? (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
              {option.coveredCount}/{option.requestedCount} in stock
            </span>
          ) : (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
              All in stock
            </span>
          )}
        </div>

        {/* Landed Total */}
        <div className="mt-3 flex items-baseline justify-between">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
              Total Landed Cost
            </div>
            <div
              className={`text-2xl font-extrabold tracking-tight ${
                isWinner ? "text-emerald-700" : "text-slate-900"
              }`}
            >
              ₹{option.totalLandedCost}
            </div>
          </div>
          {option.estimatedEtaMinutes !== null && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-white/80 px-2 py-1 text-xs font-medium text-slate-600 ring-1 ring-slate-200/70">
              <Clock className="h-3.5 w-3.5 text-slate-400" />
              ~{option.estimatedEtaMinutes} min
            </span>
          )}
        </div>

        {/* Fee Breakdown */}
        <dl className="mt-3 space-y-1.5 border-t border-slate-200/70 pt-3 text-xs">
          <div className="flex justify-between text-slate-600">
            <dt>Items subtotal ({option.coveredCount} items)</dt>
            <dd className="font-semibold text-slate-900">
              ₹{option.itemsSubtotal}
            </dd>
          </div>
          <div className="flex justify-between text-slate-600">
            <dt>Delivery fee</dt>
            <dd>
              {option.deliveryFee === 0 ? (
                <span className="font-semibold text-emerald-700">FREE</span>
              ) : (
                <span className="font-medium text-slate-800">
                  ₹{option.deliveryFee}
                </span>
              )}
            </dd>
          </div>
          <div className="flex justify-between text-slate-600">
            <dt>Handling fee</dt>
            <dd className="font-medium text-slate-800">₹{option.handlingFee}</dd>
          </div>
          {option.smallCartFee > 0 && (
            <div className="flex justify-between text-amber-700">
              <dt>Small cart fee</dt>
              <dd className="font-semibold">₹{option.smallCartFee}</dd>
            </div>
          )}
        </dl>

        {/* Free Delivery Tip */}
        {option.freeDeliveryGap > 0 && option.itemsSubtotal > 0 && (
          <div className="mt-2.5 flex items-center gap-1.5 rounded-lg bg-slate-100/80 px-2.5 py-1.5 text-[11px] text-slate-600">
            <Truck className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            Add ₹{option.freeDeliveryGap} more to unlock free delivery
          </div>
        )}

        {/* Missing Items Warning */}
        {option.missingItems.length > 0 && (
          <div className="mt-2.5 rounded-lg bg-amber-100/70 px-2.5 py-2 text-[11px] text-amber-900">
            <div className="flex items-center gap-1 font-semibold">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              Unavailable on {meta.shortName}:
            </div>
            <ul className="mt-1 list-disc pl-4 space-y-0.5">
              {option.missingItems.map((m) => (
                <li key={m.canonicalId}>
                  {m.name} (×{m.quantity})
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="mt-3 pt-2 border-t border-slate-200/60">
        <a
          href={meta.websiteUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
            isWinner
              ? "bg-emerald-600 text-white hover:bg-emerald-700"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          Open {meta.shortName}
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    </div>
  );
}

export function ShoppingListPanel({
  open,
  onClose,
  cartItems,
  liveProductLookup,
  optimization,
  loading,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onLoadStarterBasket,
}: ShoppingListPanelProps) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const totalUnits = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const rec = optimization?.recommendation;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping List and Cart Optimizer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-4xl flex-col bg-slate-50 shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <ShoppingBasket className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                Shopping List &amp; Cart Optimizer
              </h2>
              <p className="text-xs text-slate-500">
                {cartItems.length} item{cartItems.length === 1 ? "" : "s"} ({totalUnits} unit
                {totalUnits === 1 ? "" : "s"})
                {optimization
                  ? ` • ${optimization.location.area} (${optimization.location.pincode})`
                  : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {cartItems.length > 0 && (
              <button
                type="button"
                onClick={onClearCart}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear all
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close shopping list"
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6 space-y-6">
          {/* Quick Starter Baskets */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                1-Click Starter Baskets
              </span>
              <span className="text-xs text-slate-400">
                Load a sample list to test fee optimization
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {STARTER_BASKETS.map((basket) => (
                <button
                  key={basket.id}
                  type="button"
                  onClick={() => onLoadStarterBasket(basket.items)}
                  className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:border-emerald-300 hover:bg-emerald-50/40"
                >
                  <span className="text-xl leading-none">{basket.emoji}</span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900">
                      {basket.name}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">
                      {basket.description}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {cartItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <ShoppingBasket className="mx-auto h-10 w-10 text-slate-300" />
              <h3 className="mt-3 text-base font-bold text-slate-900">
                Your shopping list is empty
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Click <strong>Add to List</strong> on any product card, or pick a
                starter basket above to compare total landed cost (including
                delivery, handling &amp; small-cart fees) across Blinkit, Zepto,
                and Instamart.
              </p>
            </div>
          ) : (
            <>
              {/* Editable Shopping List Items */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Items in Your Basket
                </h3>
                <ul className="divide-y divide-slate-100">
                  {cartItems.map((entry) => {
                    const seed = CATALOG_MAP.get(entry.canonicalId);
                    const liveItem = liveProductLookup[entry.canonicalId];
                    const displayEmoji = liveItem?.emoji ?? seed?.emoji ?? "🛒";
                    const displayName =
                      liveItem?.name ?? seed?.name ?? entry.canonicalId;
                    const displaySub = liveItem
                      ? `${liveItem.brand} • ${liveItem.packLabel} • Live`
                      : seed
                        ? `${seed.brand} • ${seed.quantityValue} ${seed.quantityUnit}`
                        : "";
                    return (
                      <li
                        key={entry.canonicalId}
                        className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-lg">
                            {displayEmoji}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-slate-900">
                              {displayName}
                            </div>
                            <div className="text-xs text-slate-500">
                              {displaySub}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                            <button
                              type="button"
                              aria-label="Decrease quantity"
                              onClick={() =>
                                onUpdateQuantity(entry.canonicalId, -1)
                              }
                              className="flex h-7 w-7 items-center justify-center rounded-md bg-white text-slate-700 hover:bg-slate-100"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="w-8 text-center text-xs font-bold text-slate-900">
                              {entry.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label="Increase quantity"
                              onClick={() =>
                                onUpdateQuantity(entry.canonicalId, 1)
                              }
                              className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-white hover:bg-slate-800"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <button
                            type="button"
                            aria-label="Remove item"
                            onClick={() => onRemoveItem(entry.canonicalId)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Recommendation Banner */}
              {loading && !optimization ? (
                <div className="h-32 animate-pulse rounded-2xl bg-slate-200" />
              ) : (
                rec && (
                  <div
                    className={`rounded-2xl p-5 text-white shadow-md ${
                      rec.strategy === "split-cart"
                        ? "bg-gradient-to-r from-indigo-900 via-slate-900 to-emerald-900"
                        : rec.strategy === "single-app"
                          ? "bg-gradient-to-r from-emerald-800 to-teal-900"
                          : "bg-gradient-to-r from-amber-800 to-slate-900"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
                        {rec.strategy === "split-cart" ? (
                          <>
                            <Split className="h-3.5 w-3.5" />
                            Smart Split-Cart Recommendation
                          </>
                        ) : rec.strategy === "single-app" ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Best Single-App Checkout
                          </>
                        ) : (
                          <>
                            <AlertCircle className="h-3.5 w-3.5" />
                            Partial Stock Warning
                          </>
                        )}
                      </span>
                      {loading && (
                        <span className="text-xs text-white/75">
                          Recalculating...
                        </span>
                      )}
                    </div>

                    <h3 className="mt-3 text-xl font-extrabold tracking-tight sm:text-2xl">
                      {rec.headline}
                    </h3>
                    <p className="mt-1.5 text-sm text-white/85">
                      {rec.explanation}
                    </p>
                  </div>
                )
              )}

              {/* Single-App Full Cost Comparison Grid */}
              {optimization && optimization.singleAppOptions.length > 0 && (
                <div>
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Single-App Landed Cost Breakdown
                  </h3>
                  <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
                    {optimization.singleAppOptions.map((option) => (
                      <SingleAppOptionCard
                        key={option.platform}
                        option={option}
                        isWinner={
                          option.isComplete &&
                          optimization.bestSingleApp?.platform ===
                            option.platform
                        }
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Split-Cart Strategy Breakdown */}
              {optimization?.bestSplitPlan && (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-indigo-600" />
                        <h3 className="text-sm font-bold text-slate-900">
                          Best Split-Cart Option (
                          {optimization.bestSplitPlan.platforms
                            .map((p) => PLATFORM_META[p].shortName)
                            .join(" + ")}
                          )
                        </h3>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Assigns each item to the cheapest available app, then
                        adds every app&apos;s delivery &amp; handling fees so
                        the comparison is apples-to-apples.
                      </p>
                    </div>

                    <div className="text-right">
                      <div className="text-xl font-extrabold text-slate-900">
                        ₹{optimization.bestSplitPlan.totalLandedCost}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        ₹{optimization.bestSplitPlan.totalItemsSubtotal} items +
                        ₹{optimization.bestSplitPlan.totalFees} total fees
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                    {optimization.bestSplitPlan.baskets.map((basket) => {
                      const meta = PLATFORM_META[basket.platform];
                      return (
                        <div
                          key={basket.platform}
                          className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-2.5 w-2.5 rounded-full ${meta.dotColor}`}
                              />
                              <span className="text-sm font-bold text-slate-900">
                                Order from {meta.shortName}
                              </span>
                            </div>
                            <span className="text-sm font-extrabold text-slate-900">
                              ₹{basket.totalLandedCost}
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] text-slate-500">
                            Items: ₹{basket.itemsSubtotal} • Delivery:{" "}
                            {basket.deliveryFee === 0
                              ? "FREE"
                              : `₹${basket.deliveryFee}`}{" "}
                            • Handling: ₹{basket.handlingFee}
                            {basket.smallCartFee > 0
                              ? ` • Small cart: ₹${basket.smallCartFee}`
                              : ""}
                          </div>

                          <ul className="mt-3 space-y-1.5 border-t border-slate-200/70 pt-2.5">
                            {basket.items.map((item) => (
                              <li
                                key={item.canonicalId}
                                className="flex items-center justify-between gap-2 text-xs"
                              >
                                <a
                                  href={item.deepLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 truncate text-slate-700 hover:text-emerald-700 hover:underline"
                                >
                                  <span>{item.emoji}</span>
                                  <span className="truncate">
                                    {item.name} ×{item.quantity}
                                  </span>
                                  <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
                                </a>
                                <span className="font-semibold text-slate-900 shrink-0">
                                  ₹{item.lineTotal}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
