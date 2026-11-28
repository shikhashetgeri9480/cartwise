import assert from "node:assert/strict";
import { calculatePlatformFees, optimizeCart } from "../lib/cartOptimizer";
import { matchLiveListings, parsePackQuantity } from "../lib/liveMatcher";
import { computeStandardUnitPrice } from "../lib/units";
import type {
  ComparedProduct,
  FeePolicy,
  LocationContext,
  PlatformId,
  PlatformListing,
  RawLiveListing,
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

  // 2. Live pack-size parser (messy real-world quick-commerce strings)
  const p1 = parsePackQuantity("Amul Taaza Milk 1 L");
  assert.equal(p1.baseType, "volume");
  assert.equal(p1.baseAmount, 1000);

  const p2 = parsePackQuantity("1000 ml");
  assert.equal(p2.baseType, "volume");
  assert.equal(p2.baseAmount, 1000);

  const p3 = parsePackQuantity("Maggi 4 x 70 g");
  assert.equal(p3.baseType, "weight");
  assert.equal(p3.baseAmount, 280);

  const p4 = parsePackQuantity("Farm Eggs Pack of 12");
  assert.equal(p4.baseType, "count");
  assert.equal(p4.baseAmount, 12);

  // 3. Live fuzzy cross-platform product matching
  const messyLive: RawLiveListing[] = [
    {
      platform: "blinkit",
      rawTitle: "Amul Taaza Toned Fresh Milk (Tetra Pack)",
      packText: "1 L",
      sellingPrice: 72,
      mrp: 74,
      inStock: true,
      etaMinutes: 11,
    },
    {
      platform: "zepto",
      rawTitle: "Amul Taaza Homogenised Toned Milk 1L",
      packText: "1 l",
      sellingPrice: 69,
      mrp: 74,
      inStock: true,
      etaMinutes: 9,
    },
    {
      platform: "instamart",
      rawTitle: "Amul Taaza Toned Milk",
      packText: "1000 ml",
      sellingPrice: 73,
      mrp: 74,
      inStock: true,
      etaMinutes: 14,
    },
    // Smaller 500ml pack must NOT merge into the 1L cluster!
    {
      platform: "blinkit",
      rawTitle: "Amul Taaza Toned Milk",
      packText: "500 ml",
      sellingPrice: 38,
      mrp: 40,
      inStock: true,
      etaMinutes: 11,
    },
  ];

  const matchedLive = matchLiveListings(messyLive, "lowest-price");
  assert.equal(matchedLive.length, 2, "1L/1000ml across 3 apps should cluster together; 500ml stays separate");
  const milk1LCluster = matchedLive[0];
  assert.equal(Object.keys(milk1LCluster.listings).length, 3);
  assert.equal(milk1LCluster.bestPlatform, "zepto");
  assert.equal(milk1LCluster.bestPrice, 69);
  assert.equal(milk1LCluster.savings, 4);

  // 3b. Query relevance ranking keeps exact match at #1 even when unrelated items are cheaper
  const relevanceItems: RawLiveListing[] = [
    {
      platform: "blinkit",
      rawTitle: "Nandini Toned Milk",
      packText: "500 ml",
      sellingPrice: 27,
      inStock: true,
    },
    {
      platform: "blinkit",
      rawTitle: "Nandini Slim Skimmed Milk",
      packText: "500 ml",
      sellingPrice: 44,
      inStock: true,
    },
    {
      platform: "blinkit",
      rawTitle: "Nandini Slim Skimmed Milk",
      packText: "1 ltr",
      sellingPrice: 83,
      inStock: true,
    },
  ];
  const ranked = matchLiveListings(
    relevanceItems,
    "relevance",
    false,
    "slim milk skimmed 500ml"
  );
  assert.equal(ranked[0].name, "Nandini Slim Skimmed Milk");
  assert.equal(ranked[0].packLabel, "500 ml");

  // 3c. Variant-conflict guard: "Goodlife Toned Milk" must NEVER merge with "Goodlife Slim Skimmed Milk"
  const variantConflictItems: RawLiveListing[] = [
    {
      platform: "blinkit",
      rawTitle: "Nandini Goodlife Toned Milk",
      packText: "500 ml",
      sellingPrice: 41,
      inStock: true,
    },
    {
      platform: "zepto",
      rawTitle: "Nandini Goodlife Slim Skimmed Milk UHT (Tetra Pack)",
      packText: "500 ml",
      sellingPrice: 42,
      inStock: true,
    },
    {
      platform: "blinkit",
      rawTitle: "Nandini Goodlife Slim Skimmed Milk",
      packText: "500 ml",
      sellingPrice: 44,
      inStock: true,
    },
  ];
  const guarded = matchLiveListings(
    variantConflictItems,
    "relevance",
    false,
    "slim milk skimmed 500ml"
  );
  assert.equal(guarded.length, 2, "Toned milk and Slim Skimmed milk must remain separate clusters");
  assert.equal(guarded[0].name.toLowerCase().includes("slim"), true);
  assert.equal(Object.keys(guarded[0].listings).length, 2, "Slim Skimmed should match across Blinkit + Zepto");
  assert.equal(guarded[0].bestPlatform, "zepto");
  assert.equal(guarded[0].bestPrice, 42);

  // 4. Fee calculation (small cart + delivery + handling vs free delivery)
  const smallFees = calculatePlatformFees(60, TEST_FEES.blinkit);
  assert.equal(smallFees.totalFees, 49);
  assert.equal(smallFees.freeDeliveryGap, 139);

  const freeFees = calculatePlatformFees(250, TEST_FEES.blinkit);
  assert.equal(freeFees.totalFees, 4);

  // 5. Single-app beats split-cart when second delivery fee outweighs ₹5 item savings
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

  assert.equal(singleWin.recommendation.strategy, "single-app");
  assert.equal(singleWin.bestSingleApp?.platform, "blinkit");
  assert.equal(singleWin.bestSingleApp?.totalLandedCost, 214);

  // 6. Split-cart beats single-app when both baskets hit free delivery & savings beat extra handling fee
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

  assert.equal(splitWin.recommendation.strategy, "split-cart");
  assert.equal(splitWin.bestSplitPlan?.totalLandedCost, 513);
  assert.equal(splitWin.recommendation.splitSavingsVsBestSingle, 61);

  // 7. Stockout forces split-cart when no single app has all items in stock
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

  console.log("All CartWise unit, live-matching & landed-cost optimizer tests passed!");
}

runTests();
