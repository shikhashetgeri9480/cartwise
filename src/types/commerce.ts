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
  status: "ok" | "timeout" | "error";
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
  sourceMode: "mock";
}

export interface PlatformAdapter {
  readonly platform: PlatformId;
  search(query: string, location: LocationContext): Promise<PlatformListing[]>;
  getFeePolicy(location: LocationContext): FeePolicy;
}

export type SortOption = "lowest-price" | "highest-savings" | "fastest-eta" | "best-unit-price";
