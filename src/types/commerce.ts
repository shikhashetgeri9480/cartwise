export type PlatformId = "blinkit" | "zepto" | "instamart";

export type QuantityUnit = "g" | "kg" | "ml" | "l" | "pcs";

export interface LocationContext {
  pincode: string;
  area: string;
  city: string;
  lat: number;
  lng: number;
}

export interface FeePolicy {
  platform: PlatformId;
  deliveryFee: number;
  handlingFee: number;
  freeDeliveryAbove: number;
  smallCartFee: number;
  smallCartThreshold: number;
}

export interface PlatformListing {
  platform: PlatformId;
  platformProductId: string;
  canonicalId: string;
  rawTitle: string;
  brand: string;
  category: string;
  emoji: string;
  packLabel: string;
  quantityValue: number;
  quantityUnit: QuantityUnit;
  mrp: number;
  sellingPrice: number;
  discountPercent: number;
  pricePerStandardUnit: number;
  standardUnitLabel: string;
  inStock: boolean;
  etaMinutes: number;
  deepLink: string;
}

export interface PlatformStatus {
  platform: PlatformId;
  status: "ok" | "timeout" | "error" | "needs-action";
  latencyMs: number;
  resultCount: number;
  feePolicy: FeePolicy;
  errorMessage?: string;
}

export interface ComparedProduct {
  canonicalId: string;
  name: string;
  brand: string;
  category: string;
  emoji: string;
  packLabel: string;
  listings: Partial<Record<PlatformId, PlatformListing>>;
  bestPlatform: PlatformId | null;
  bestPrice: number | null;
  highestPrice: number | null;
  savings: number;
  fastestPlatform: PlatformId | null;
  fastestEtaMinutes: number | null;
  bestUnitPricePlatform: PlatformId | null;
}

export interface CompareResponse {
  query: string;
  location: LocationContext;
  products: ComparedProduct[];
  platformStatuses: PlatformStatus[];
  fetchedAt: string;
  totalMatches: number;
  sourceMode: "mock" | "live" | "screenshot";
}

export interface RawLiveListing {
  platform: PlatformId;
  rawTitle: string;
  packText?: string;
  sellingPrice: number;
  mrp?: number;
  inStock?: boolean;
  etaMinutes?: number;
  deepLink?: string;
  imageUrl?: string;
  quantity?: number;
  searchQuery?: string;
}

export interface ExtractedCartItem {
  rawTitle: string;
  searchQuery: string;
  packText: string;
  quantity: number;
  sellingPrice: number;
  mrp: number;
  inStock: boolean;
  etaMinutes?: number;
}

export interface RelayJobRecord {
  id: string;
  status: "pending" | "processing" | "completed" | "failed";
  source_platform: PlatformId;
  target_platforms: PlatformId[];
  pincode: string;
  extracted_items: ExtractedCartItem[];
  source_listings: RawLiveListing[];
  fetched_listings: RawLiveListing[];
  reports: LivePlatformFetchReport[];
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface RelayStatusResponse {
  configured: boolean;
  macOnline: boolean;
  extensionVersion: string | null;
  lastSeenSecondsAgo: number | null;
}

export interface LivePlatformFetchReport {
  platform: PlatformId;
  status: "ok" | "timeout" | "error" | "needs-action";
  latencyMs: number;
  resultCount: number;
  errorMessage?: string;
}

export interface PlatformAdapter {
  readonly platform: PlatformId;
  search(query: string, location: LocationContext): Promise<PlatformListing[]>;
  getFeePolicy(location: LocationContext): FeePolicy;
}

export type SortOption =
  | "relevance"
  | "lowest-price"
  | "highest-savings"
  | "fastest-eta"
  | "best-unit-price";

export interface CartItemInput {
  canonicalId: string;
  quantity: number;
}

export interface PlatformCartItemDetail {
  canonicalId: string;
  name: string;
  emoji: string;
  packLabel: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  mrpTotal: number;
  deepLink: string;
}

export interface MissingCartItem {
  canonicalId: string;
  name: string;
  emoji: string;
  quantity: number;
  reason: "out-of-stock" | "not-listed";
}

export interface PlatformBasketBreakdown {
  platform: PlatformId;
  items: PlatformCartItemDetail[];
  missingItems: MissingCartItem[];
  isComplete: boolean;
  coveredCount: number;
  requestedCount: number;
  itemsSubtotal: number;
  mrpSubtotal: number;
  itemDiscountSavings: number;
  deliveryFee: number;
  handlingFee: number;
  smallCartFee: number;
  totalFees: number;
  totalLandedCost: number;
  freeDeliveryAbove: number;
  freeDeliveryGap: number;
  estimatedEtaMinutes: number | null;
}

export interface SplitCartPlan {
  platforms: PlatformId[];
  baskets: PlatformBasketBreakdown[];
  missingItems: MissingCartItem[];
  isComplete: boolean;
  totalItemsSubtotal: number;
  totalFees: number;
  totalLandedCost: number;
  maxEtaMinutes: number | null;
}

export interface CartOptimizationResponse {
  location: LocationContext;
  requestedItems: number;
  totalUnits: number;
  singleAppOptions: PlatformBasketBreakdown[];
  bestSingleApp: PlatformBasketBreakdown | null;
  bestSplitPlan: SplitCartPlan | null;
  recommendation: {
    strategy: "single-app" | "split-cart" | "incomplete";
    headline: string;
    explanation: string;
    savingsVsWorstComplete: number;
    splitSavingsVsBestSingle: number;
  };
  computedAt: string;
}

