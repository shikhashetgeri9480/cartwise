import assert from "node:assert/strict";
import { calculatePlatformFees, optimizeCart } from "../lib/cartOptimizer";
import { computeStandardUnitPrice } from "../lib/units";
import type {
  ComparedProduct,
  FeePolicy,
  LocationContext,
  PlatformId,
  PlatformListing,
} from "../types/commerce";

const TEST_LOCATION: LocationContext = {
  pincode: "560034",
  area: "Koramangala",
  city: "Bengaluru",
  lat: 12.9352,
  lng: 77.6245,
};

const TEST_FEES: Record<PlatformId, FeePolicy> = {
  blinkit: {
    platform: "blinkit",
    deliveryFee: 25,
    handlingFee: 4,
    freeDeliveryAbove: 199,
    smallCartFee: 20,
    smallCartThreshold: 99,
  },
  zepto: {
    platform: "zepto",
    deliveryFee: 25,
    handlingFee: 9,
    freeDeliveryAbove: 99,
    smallCartFee: 15,
    smallCartThreshold: 99,
  },
  instamart: {
    platform: "instamart",
    deliveryFee: 30,
    handlingFee: 6,
    freeDeliveryAbove: 199,
    smallCartFee: 20,
    smallCartThreshold: 149,
  },
};

function makeListing(
  platform: PlatformId,
  canonicalId: string,
  price: number,
  inStock = true,
  etaMinutes = 10
): PlatformListing {
  return {
    platform,
    platformProductId: `${platform}_${canonicalId}`,
    canonicalId,
    rawTitle: canonicalId,
    brand: "Test",
    category: "Groceries",
    emoji: "🛒",
    packLabel: "1 kg",
    quantityValue: 1,
    quantityUnit: "kg",
    mrp: price + 10,
    sellingPrice: price,
    discountPercent: 10,
    pricePerStandardUnit: price / 10,
    standardUnitLabel: "100g",
    inStock,
    etaMinutes,
    deepLink: "https://example.com",
  };
}

function makeProduct(
  canonicalId: string,
  prices: Record<PlatformId, { price: number; inStock?: boolean }>
): ComparedProduct {
  return {
    canonicalId,
    name: canonicalId,
    brand: "Test",
    category: "Groceries",
    emoji: "🛒",
    packLabel: "1 kg",
    listings: {
      blinkit: makeListing("blinkit", canonicalId, prices.blinkit.price, prices.blinkit.inStock ?? true),
      zepto: makeListing("zepto", canonicalId, prices.zepto.price, prices.zepto.inStock ?? true),
      instamart: makeListing("instamart", canonicalId, prices.instamart.price, prices.instamart.inStock ?? true),
    },
    bestPlatform: "blinkit",
    bestPrice: prices.blinkit.price,
    highestPrice: prices.instamart.price,
    savings: 0,
    fastestPlatform: "zepto",
    fastestEtaMinutes: 10,
    bestUnitPricePlatform: "blinkit",
  };
}

function runTests() {
  // 1. Unit price normalization
  const milk1L = computeStandardUnitPrice(70, 1, "l");
  assert.equal(milk1L.pricePerStandardUnit, 7);
  assert.equal(milk1L.standardUnitLabel, "100ml");

  const milk1000ml = computeStandardUnitPrice(70, 1000, "ml");
  assert.equal(milk1000ml.pricePerStandardUnit, 7);
  assert.equal(milk1000ml.standardUnitLabel, "100ml");

  const atta5kg = computeStandardUnitPrice(250, 5, "kg");
  assert.equal(atta5kg.pricePerStandardUnit, 5);
  assert.equal(atta5kg.standardUnitLabel, "100g");

  // 2. Fee calculation (small cart + delivery + handling vs free delivery)
  const smallFees = calculatePlatformFees(60, TEST_FEES.blinkit);
  assert.equal(smallFees.deliveryFee, 25);
  assert.equal(smallFees.handlingFee, 4);
  assert.equal(smallFees.smallCartFee, 20);
  assert.equal(smallFees.totalFees, 49);
  assert.equal(smallFees.freeDeliveryGap, 139);

  const freeFees = calculatePlatformFees(250, TEST_FEES.blinkit);
  assert.equal(freeFees.deliveryFee, 0);
  assert.equal(freeFees.handlingFee, 4);
  assert.equal(freeFees.smallCartFee, 0);
  assert.equal(freeFees.totalFees, 4);

  // 3. Single-app beats split-cart when second delivery fee outweighs ₹5 item savings
  const productsSingleWin = [
    makeProduct("item-a", { blinkit: { price: 100 }, zepto: { price: 105 }, instamart: { price: 115 } }),
    makeProduct("item-b", { blinkit: { price: 110 }, zepto: { price: 105 }, instamart: { price: 115 } }),
  ];

  const singleWin = optimizeCart({
    items: [
      { canonicalId: "item-a", quantity: 1 },
      { canonicalId: "item-b", quantity: 1 },
    ],
    products: productsSingleWin,
    feePolicies: TEST_FEES,
    location: TEST_LOCATION,
  });

  // Blinkit single: 210 + 4 handling = 214. Zepto single: 210 + 9 handling = 219.
  // Split Blinkit(100 + 25 del + 4 hand = 129) + Zepto(105 + 0 del + 9 hand = 114) = 243!
  assert.equal(singleWin.recommendation.strategy, "single-app");
  assert.equal(singleWin.bestSingleApp?.platform, "blinkit");
  assert.equal(singleWin.bestSingleApp?.totalLandedCost, 214);

  // 4. Split-cart beats single-app when both baskets hit free delivery & savings beat extra handling fee
  const productsSplitWin = [
    makeProduct("rice", { blinkit: { price: 250 }, zepto: { price: 320 }, instamart: { price: 310 } }),
    makeProduct("coffee", { blinkit: { price: 320 }, zepto: { price: 250 }, instamart: { price: 310 } }),
  ];

  const splitWin = optimizeCart({
    items: [
      { canonicalId: "rice", quantity: 1 },
      { canonicalId: "coffee", quantity: 1 },
    ],
    products: productsSplitWin,
    feePolicies: TEST_FEES,
    location: TEST_LOCATION,
  });

  // Single best: Blinkit 570 + 4 = 574.
  // Split Blinkit(250 + 4) + Zepto(250 + 9) = 513 (saves ₹61!).
  assert.equal(splitWin.recommendation.strategy, "split-cart");
  assert.equal(splitWin.bestSplitPlan?.totalLandedCost, 513);
  assert.equal(splitWin.recommendation.splitSavingsVsBestSingle, 61);

  // 5. Stockout forces split-cart when no single app has all items in stock
  const productsStockout = [
    makeProduct("tea", { blinkit: { price: 250, inStock: false }, zepto: { price: 260 }, instamart: { price: 255 } }),
    makeProduct("dal", { blinkit: { price: 180 }, zepto: { price: 190, inStock: false }, instamart: { price: 185 } }),
    makeProduct("paneer", { blinkit: { price: 100 }, zepto: { price: 95 }, instamart: { price: 98, inStock: false } }),
  ];

  const stockoutSplit = optimizeCart({
    items: [
      { canonicalId: "tea", quantity: 1 },
      { canonicalId: "dal", quantity: 1 },
      { canonicalId: "paneer", quantity: 1 },
    ],
    products: productsStockout,
    feePolicies: TEST_FEES,
    location: TEST_LOCATION,
  });

  assert.equal(stockoutSplit.singleAppOptions.some((o) => o.isComplete), false);
  assert.equal(stockoutSplit.recommendation.strategy, "split-cart");
  assert.equal(stockoutSplit.bestSplitPlan?.isComplete, true);

  console.log("All CartWise unit & landed-cost optimizer tests passed!");
}

runTests();
