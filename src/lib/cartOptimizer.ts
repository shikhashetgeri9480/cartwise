import { PLATFORM_META, PLATFORM_ORDER } from "./platforms";
import type {
  CartItemInput,
  CartOptimizationResponse,
  ComparedProduct,
  FeePolicy,
  LocationContext,
  MissingCartItem,
  PlatformBasketBreakdown,
  PlatformCartItemDetail,
  PlatformId,
  SplitCartPlan,
} from "../types/commerce";

/**
 * Computes exact fees (delivery, handling, small-cart) for a platform basket subtotal.
 */
export function calculatePlatformFees(
  itemsSubtotal: number,
  feePolicy: FeePolicy
): {
  deliveryFee: number;
  handlingFee: number;
  smallCartFee: number;
  totalFees: number;
  freeDeliveryGap: number;
} {
  if (itemsSubtotal <= 0) {
    return {
      deliveryFee: 0,
      handlingFee: 0,
      smallCartFee: 0,
      totalFees: 0,
      freeDeliveryGap: feePolicy.freeDeliveryAbove,
    };
  }

  const freeDeliveryGap = Math.max(0, feePolicy.freeDeliveryAbove - itemsSubtotal);
  const deliveryFee = freeDeliveryGap === 0 ? 0 : feePolicy.deliveryFee;
  const handlingFee = feePolicy.handlingFee;
  const smallCartFee =
    itemsSubtotal < feePolicy.smallCartThreshold ? feePolicy.smallCartFee : 0;

  return {
    deliveryFee,
    handlingFee,
    smallCartFee,
    totalFees: deliveryFee + handlingFee + smallCartFee,
    freeDeliveryGap,
  };
}

function buildPlatformBasket(
  platform: PlatformId,
  assignedItems: Array<{ product: ComparedProduct; quantity: number }>,
  missingItems: MissingCartItem[],
  requestedCount: number,
  feePolicy: FeePolicy
): PlatformBasketBreakdown {
  const items: PlatformCartItemDetail[] = [];
  let itemsSubtotal = 0;
  let mrpSubtotal = 0;
  let estimatedEtaMinutes: number | null = null;

  for (const entry of assignedItems) {
    const listing = entry.product.listings[platform];
    if (!listing || !listing.inStock) continue;

    const lineTotal = listing.sellingPrice * entry.quantity;
    const mrpTotal = listing.mrp * entry.quantity;
    itemsSubtotal += lineTotal;
    mrpSubtotal += mrpTotal;

    estimatedEtaMinutes =
      estimatedEtaMinutes === null
        ? listing.etaMinutes
        : Math.max(estimatedEtaMinutes, listing.etaMinutes);

    items.push({
      canonicalId: entry.product.canonicalId,
      name: entry.product.name,
      emoji: entry.product.emoji,
      packLabel: listing.packLabel,
      quantity: entry.quantity,
      unitPrice: listing.sellingPrice,
      lineTotal,
      mrpTotal,
      deepLink: listing.deepLink,
    });
  }

  const fees = calculatePlatformFees(itemsSubtotal, feePolicy);

  return {
    platform,
    items,
    missingItems,
    isComplete: missingItems.length === 0 && items.length > 0,
    coveredCount: items.length,
    requestedCount,
    itemsSubtotal,
    mrpSubtotal,
    itemDiscountSavings: Math.max(0, mrpSubtotal - itemsSubtotal),
    deliveryFee: fees.deliveryFee,
    handlingFee: fees.handlingFee,
    smallCartFee: fees.smallCartFee,
    totalFees: fees.totalFees,
    totalLandedCost: itemsSubtotal + fees.totalFees,
    freeDeliveryAbove: feePolicy.freeDeliveryAbove,
    freeDeliveryGap: fees.freeDeliveryGap,
    estimatedEtaMinutes,
  };
}

/**
 * Generates all subsets of size >= 2 for split-cart evaluation.
 */
function getSplitSubsets(platforms: PlatformId[]): PlatformId[][] {
  const subsets: PlatformId[][] = [];
  const total = 1 << platforms.length;
  for (let mask = 1; mask < total; mask++) {
    const group: PlatformId[] = [];
    for (let i = 0; i < platforms.length; i++) {
      if ((mask & (1 << i)) !== 0) {
        group.push(platforms[i]);
      }
    }
    if (group.length >= 2) {
      subsets.push(group);
    }
  }
  return subsets;
}

function evaluateSplitSubset(
  subset: PlatformId[],
  resolvedCart: Array<{ product: ComparedProduct; quantity: number }>,
  feePolicies: Record<PlatformId, FeePolicy>
): SplitCartPlan | null {
  const assignments = new Map<
    PlatformId,
    Array<{ product: ComparedProduct; quantity: number }>
  >();
  for (const p of subset) {
    assignments.set(p, []);
  }

  const missingItems: MissingCartItem[] = [];

  for (const entry of resolvedCart) {
    const candidates = subset
      .map((platform) => ({
        platform,
        listing: entry.product.listings[platform],
      }))
      .filter(
        (c): c is { platform: PlatformId; listing: NonNullable<typeof c.listing> } =>
          Boolean(c.listing && c.listing.inStock)
      )
      .sort(
        (a, b) =>
          a.listing.sellingPrice - b.listing.sellingPrice ||
          a.listing.etaMinutes - b.listing.etaMinutes
      );

    if (candidates.length === 0) {
      const anyListed = subset.some((p) => Boolean(entry.product.listings[p]));
      missingItems.push({
        canonicalId: entry.product.canonicalId,
        name: entry.product.name,
        emoji: entry.product.emoji,
        quantity: entry.quantity,
        reason: anyListed ? "out-of-stock" : "not-listed",
      });
      continue;
    }

    const winner = candidates[0];
    assignments.get(winner.platform)?.push(entry);
  }

  // Only keep platforms that actually received at least 1 item
  const activePlatforms = subset.filter(
    (p) => (assignments.get(p)?.length ?? 0) > 0
  );
  if (activePlatforms.length < 2) {
    return null;
  }

  const baskets = activePlatforms.map((platform) =>
    buildPlatformBasket(
      platform,
      assignments.get(platform) ?? [],
      [],
      assignments.get(platform)?.length ?? 0,
      feePolicies[platform]
    )
  );

  const totalItemsSubtotal = baskets.reduce((s, b) => s + b.itemsSubtotal, 0);
  const totalFees = baskets.reduce((s, b) => s + b.totalFees, 0);
  const totalLandedCost = baskets.reduce((s, b) => s + b.totalLandedCost, 0);
  const maxEtaMinutes = baskets.reduce<number | null>((max, b) => {
    if (b.estimatedEtaMinutes === null) return max;
    return max === null ? b.estimatedEtaMinutes : Math.max(max, b.estimatedEtaMinutes);
  }, null);

  return {
    platforms: activePlatforms,
    baskets,
    missingItems,
    isComplete: missingItems.length === 0,
    totalItemsSubtotal,
    totalFees,
    totalLandedCost,
    maxEtaMinutes,
  };
}

export function optimizeCart(params: {
  items: CartItemInput[];
  products: ComparedProduct[];
  feePolicies: Record<PlatformId, FeePolicy>;
  location: LocationContext;
  enabledPlatforms?: PlatformId[];
}): CartOptimizationResponse {
  const activePlatforms =
    params.enabledPlatforms && params.enabledPlatforms.length > 0
      ? PLATFORM_ORDER.filter((p) => params.enabledPlatforms?.includes(p))
      : PLATFORM_ORDER;

  const productMap = new Map(params.products.map((p) => [p.canonicalId, p]));

  const resolvedCart: Array<{ product: ComparedProduct; quantity: number }> = [];
  for (const input of params.items) {
    if (input.quantity <= 0) continue;
    const product = productMap.get(input.canonicalId);
    if (!product) continue;
    resolvedCart.push({
      product,
      quantity: Math.floor(input.quantity),
    });
  }

  const totalUnits = resolvedCart.reduce((sum, entry) => sum + entry.quantity, 0);

  if (resolvedCart.length === 0) {
    return {
      location: params.location,
      requestedItems: 0,
      totalUnits: 0,
      singleAppOptions: [],
      bestSingleApp: null,
      bestSplitPlan: null,
      recommendation: {
        strategy: "incomplete",
        headline: "Add items to compare total cart cost",
        explanation:
          "Add groceries to your shopping list to compare full landed cost including delivery, handling, and small-cart fees.",
        savingsVsWorstComplete: 0,
        splitSavingsVsBestSingle: 0,
      },
      computedAt: new Date().toISOString(),
    };
  }

  // 1. Evaluate every single-app checkout option
  const singleAppOptions: PlatformBasketBreakdown[] = activePlatforms.map(
    (platform) => {
      const available: Array<{ product: ComparedProduct; quantity: number }> = [];
      const missing: MissingCartItem[] = [];

      for (const entry of resolvedCart) {
        const listing = entry.product.listings[platform];
        if (listing && listing.inStock) {
          available.push(entry);
        } else {
          missing.push({
            canonicalId: entry.product.canonicalId,
            name: entry.product.name,
            emoji: entry.product.emoji,
            quantity: entry.quantity,
            reason: listing ? "out-of-stock" : "not-listed",
          });
        }
      }

      return buildPlatformBasket(
        platform,
        available,
        missing,
        resolvedCart.length,
        params.feePolicies[platform]
      );
    }
  );

  // Sort single-app options: complete baskets first, then lowest landed cost
  singleAppOptions.sort((a, b) => {
    if (a.isComplete !== b.isComplete) return a.isComplete ? -1 : 1;
    if (a.coveredCount !== b.coveredCount) return b.coveredCount - a.coveredCount;
    return a.totalLandedCost - b.totalLandedCost;
  });

  const completeSingleApps = singleAppOptions.filter((opt) => opt.isComplete);
  const bestSingleApp = completeSingleApps[0] ?? singleAppOptions[0] ?? null;
  const worstCompleteSingle =
    completeSingleApps.length > 1
      ? completeSingleApps[completeSingleApps.length - 1]
      : null;

  // 2. Evaluate all multi-app split-cart plans (2-app and 3-app combinations)
  const splitSubsets = getSplitSubsets(activePlatforms);
  const splitPlans = splitSubsets
    .map((subset) => evaluateSplitSubset(subset, resolvedCart, params.feePolicies))
    .filter((plan): plan is SplitCartPlan => plan !== null);

  splitPlans.sort((a, b) => {
    if (a.isComplete !== b.isComplete) return a.isComplete ? -1 : 1;
    if (a.missingItems.length !== b.missingItems.length) {
      return a.missingItems.length - b.missingItems.length;
    }
    return a.totalLandedCost - b.totalLandedCost;
  });

  const bestSplitPlan = splitPlans[0] ?? null;

  // 3. Determine final checkout recommendation (Single App vs Split Cart)
  let strategy: "single-app" | "split-cart" | "incomplete" = "incomplete";
  let headline = "No single app has all items in stock";
  let explanation =
    "Some items in your list are out of stock across selected apps.";
  let splitSavingsVsBestSingle = 0;
  let savingsVsWorstComplete = 0;

  if (bestSingleApp && bestSingleApp.isComplete) {
    const bestSingleName = PLATFORM_META[bestSingleApp.platform].name;
    const splitIsCompleteAndCheaper =
      bestSplitPlan !== null &&
      bestSplitPlan.isComplete &&
      bestSplitPlan.totalLandedCost < bestSingleApp.totalLandedCost;

    if (splitIsCompleteAndCheaper && bestSplitPlan) {
      strategy = "split-cart";
      splitSavingsVsBestSingle =
        bestSingleApp.totalLandedCost - bestSplitPlan.totalLandedCost;
      const splitNames = bestSplitPlan.platforms
        .map((p) => PLATFORM_META[p].shortName)
        .join(" + ");
      headline = `Split across ${splitNames} for ₹${bestSplitPlan.totalLandedCost}`;
      explanation = `Splitting your basket saves ₹${splitSavingsVsBestSingle} vs ordering everything on ${bestSingleName} (₹${bestSingleApp.totalLandedCost}), even after all delivery & handling fees.`;
      savingsVsWorstComplete = worstCompleteSingle
        ? Math.max(
            0,
            worstCompleteSingle.totalLandedCost - bestSplitPlan.totalLandedCost
          )
        : splitSavingsVsBestSingle;
    } else {
      strategy = "single-app";
      headline = `Order all on ${bestSingleName} for ₹${bestSingleApp.totalLandedCost}`;
      savingsVsWorstComplete = worstCompleteSingle
        ? Math.max(
            0,
            worstCompleteSingle.totalLandedCost - bestSingleApp.totalLandedCost
          )
        : 0;

      if (bestSplitPlan && bestSplitPlan.isComplete) {
        const extraSplitCost =
          bestSplitPlan.totalLandedCost - bestSingleApp.totalLandedCost;
        explanation =
          extraSplitCost > 0
            ? `Ordering on ${bestSingleName} alone saves ₹${extraSplitCost} compared to splitting across apps because you avoid paying extra delivery/handling fees.`
            : `${bestSingleName} matches or beats every split-cart combination with a single checkout.`;
      } else {
        explanation =
          savingsVsWorstComplete > 0
            ? `${bestSingleName} has all ${resolvedCart.length} items in stock and saves ₹${savingsVsWorstComplete} vs the priciest complete app.`
            : `${bestSingleName} has all ${resolvedCart.length} items in stock at the lowest landed cost.`;
      }
    }
  } else if (bestSplitPlan && bestSplitPlan.isComplete) {
    strategy = "split-cart";
    const splitNames = bestSplitPlan.platforms
      .map((p) => PLATFORM_META[p].shortName)
      .join(" + ");
    headline = `Split across ${splitNames} for ₹${bestSplitPlan.totalLandedCost}`;
    explanation = `No single platform has all ${resolvedCart.length} items in stock right now, so splitting across ${splitNames} gets your entire list delivered.`;
  }

  return {
    location: params.location,
    requestedItems: resolvedCart.length,
    totalUnits,
    singleAppOptions,
    bestSingleApp,
    bestSplitPlan,
    recommendation: {
      strategy,
      headline,
      explanation,
      savingsVsWorstComplete,
      splitSavingsVsBestSingle,
    },
    computedAt: new Date().toISOString(),
  };
}
