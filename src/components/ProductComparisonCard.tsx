"use client";

import {
  Award,
  Clock,
  ExternalLink,
  Minus,
  PackageX,
  Plus,
  ShoppingCart,
  Zap,
} from "lucide-react";
import { PLATFORM_META, PLATFORM_ORDER } from "@/lib/platforms";
import type { ComparedProduct, PlatformId } from "@/types/commerce";

interface ProductComparisonCardProps {
  product: ComparedProduct;
  enabledPlatforms: PlatformId[];
  cartQuantity: number;
  onUpdateQuantity: (canonicalId: string, delta: number) => void;
}

export function ProductComparisonCard({
  product,
  enabledPlatforms,
  cartQuantity,
  onUpdateQuantity,
}: ProductComparisonCardProps) {
  const visiblePlatforms = PLATFORM_ORDER.filter((id) =>
    enabledPlatforms.includes(id)
  );

  const winnerMeta = product.bestPlatform
    ? PLATFORM_META[product.bestPlatform]
    : null;

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md">
      {/* Product Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="flex items-start gap-3.5">
          <div
            aria-hidden="true"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-2xl"
          >
            {product.emoji}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                {product.brand}
              </span>
              <span className="text-slate-300">•</span>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                {product.packLabel}
              </span>
              <span className="hidden sm:inline-block rounded-md bg-slate-50 px-2 py-0.5 text-xs text-slate-500">
                {product.category}
              </span>
            </div>
            <h2 className="mt-0.5 text-base font-bold text-slate-900 sm:text-lg">
              {product.name}
            </h2>
          </div>
        </div>

        {/* Winner Summary + Add to Shopping List */}
        <div className="flex flex-wrap items-center gap-3">
          {winnerMeta && product.bestPrice !== null ? (
            <div className="flex flex-col items-end">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
                <Award className="h-3.5 w-3.5 text-emerald-600" />
                Best on {winnerMeta.shortName}: ₹{product.bestPrice}
              </div>
              {product.savings > 0 && (
                <span className="mt-1 text-xs font-medium text-emerald-700">
                  Save ₹{product.savings} vs highest price
                </span>
              )}
            </div>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700">
              <PackageX className="h-3.5 w-3.5" />
              Unavailable across selected apps
            </span>
          )}

          {/* Add to List / Quantity Stepper */}
          {cartQuantity > 0 ? (
            <div className="inline-flex items-center rounded-xl border border-emerald-200 bg-emerald-50 p-1">
              <button
                type="button"
                aria-label={`Decrease quantity of ${product.name}`}
                onClick={() => onUpdateQuantity(product.canonicalId, -1)}
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-emerald-700 shadow-sm transition hover:bg-emerald-100"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[2.25rem] text-center text-sm font-bold text-emerald-900">
                {cartQuantity}
              </span>
              <button
                type="button"
                aria-label={`Increase quantity of ${product.name}`}
                onClick={() => onUpdateQuantity(product.canonicalId, 1)}
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-sm transition hover:bg-emerald-700"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onUpdateQuantity(product.canonicalId, 1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              Add to List
            </button>
          )}
        </div>
      </div>

      {/* Side-by-Side Platform Listings */}
      <div
        className={`grid grid-cols-1 divide-y divide-slate-100 md:divide-x md:divide-y-0 ${
          visiblePlatforms.length === 1
            ? "md:grid-cols-1"
            : visiblePlatforms.length === 2
              ? "md:grid-cols-2"
              : "md:grid-cols-3"
        }`}
      >
        {visiblePlatforms.map((platformId) => {
          const meta = PLATFORM_META[platformId];
          const listing = product.listings[platformId];
          const isBest =
            Boolean(listing?.inStock) && product.bestPlatform === platformId;
          const isFastest =
            Boolean(listing?.inStock) && product.fastestPlatform === platformId;

          if (!listing) {
            return (
              <div
                key={platformId}
                className="flex flex-col justify-between bg-slate-50/40 p-4 text-slate-400"
              >
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${meta.dotColor}`} />
                  <span className="text-xs font-semibold text-slate-500">
                    {meta.name}
                  </span>
                </div>
                <p className="mt-4 text-sm">Not listed on {meta.shortName}</p>
              </div>
            );
          }

          return (
            <div
              key={platformId}
              className={`relative flex flex-col justify-between p-4 transition ${
                isBest
                  ? "bg-emerald-50/45"
                  : !listing.inStock
                    ? "bg-slate-50/70"
                    : "bg-white"
              }`}
            >
              <div>
                {/* Platform Header Row */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${meta.dotColor}`}
                    />
                    <span className="text-sm font-semibold text-slate-900">
                      {meta.shortName}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {isBest && (
                      <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        Best Price
                      </span>
                    )}
                    {!listing.inStock && (
                      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                        Out of Stock
                      </span>
                    )}
                  </div>
                </div>

                {/* Price + MRP + Unit Price */}
                <div className="mt-3 flex items-baseline gap-2">
                  <span
                    className={`text-2xl font-extrabold tracking-tight ${
                      !listing.inStock
                        ? "text-slate-400 line-through"
                        : isBest
                          ? "text-emerald-700"
                          : "text-slate-900"
                    }`}
                  >
                    ₹{listing.sellingPrice}
                  </span>

                  {listing.mrp > listing.sellingPrice && (
                    <>
                      <span className="text-xs text-slate-400 line-through">
                        ₹{listing.mrp}
                      </span>
                      <span className="rounded bg-emerald-100/80 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                        {listing.discountPercent}% OFF
                      </span>
                    </>
                  )}
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span>
                    ₹{listing.pricePerStandardUnit.toFixed(2)} /{" "}
                    {listing.standardUnitLabel}
                  </span>
                  <span className="text-slate-300">•</span>
                  <span
                    className={`inline-flex items-center gap-1 ${
                      isFastest
                        ? "font-semibold text-amber-700"
                        : "text-slate-500"
                    }`}
                  >
                    {isFastest ? (
                      <Zap className="h-3 w-3 fill-amber-400 text-amber-500" />
                    ) : (
                      <Clock className="h-3 w-3" />
                    )}
                    {listing.etaMinutes} mins
                  </span>
                </div>

                {/* Raw Platform Title */}
                <p
                  className="mt-2.5 line-clamp-2 text-xs text-slate-500"
                  title={listing.rawTitle}
                >
                  {listing.rawTitle}
                </p>
              </div>

              {/* Action Link */}
              <div className="mt-4">
                <a
                  href={listing.deepLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                    !listing.inStock
                      ? "pointer-events-none bg-slate-100 text-slate-400"
                      : isBest
                        ? "bg-emerald-600 text-white shadow-sm hover:bg-emerald-700"
                        : "border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  {listing.inStock ? (
                    <>
                      Buy on {meta.shortName}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </>
                  ) : (
                    "Currently Unavailable"
                  )}
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </article>
  );
}
