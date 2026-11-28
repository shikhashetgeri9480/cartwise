import type {
  FeePolicy,
  LocationContext,
  PlatformAdapter,
  PlatformId,
  PlatformListing,
} from "@/types/commerce";
import { buildPlatformSearchUrl, resolveLocation } from "@/lib/platforms";
import { computeStandardUnitPrice, formatPackLabel } from "@/lib/units";
import { MOCK_CATALOG } from "./mockCatalog";

const BASE_FEE_POLICIES: Record<PlatformId, FeePolicy> = {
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

const SIMULATED_LATENCY_MS: Record<PlatformId, number> = {
  blinkit: 65,
  zepto: 50,
  instamart: 85,
};

/**
 * Isolated mock adapter implementing the standard PlatformAdapter contract.
 * Replacing this with a live data provider (e.g., ONDC or browser-companion feed)
 * requires implementing only search() and getFeePolicy().
 */
export class MockPlatformAdapter implements PlatformAdapter {
  readonly platform: PlatformId;

  constructor(platform: PlatformId) {
    this.platform = platform;
  }

  getFeePolicy(location: LocationContext): FeePolicy {
    const preset = resolveLocation(location.pincode);
    const base = BASE_FEE_POLICIES[this.platform];
    const extraDelivery = preset.city === "Mumbai" ? 5 : 0;
    return {
      ...base,
      deliveryFee: base.deliveryFee + extraDelivery,
    };
  }

  async search(query: string, location: LocationContext): Promise<PlatformListing[]> {
    // Simulate lightweight realistic network latency
    await new Promise((resolve) =>
      setTimeout(resolve, SIMULATED_LATENCY_MS[this.platform])
    );

    const preset = resolveLocation(location.pincode);
    const normalizedQuery = query.trim().toLowerCase();
    const tokens = normalizedQuery.split(/\s+/).filter(Boolean);

    const matched = MOCK_CATALOG.filter((item) => {
      if (tokens.length === 0) return true;
      const haystack = [
        item.name,
        item.brand,
        item.category,
        item.variants[this.platform].rawTitle,
        ...item.keywords,
      ]
        .join(" ")
        .toLowerCase();

      return tokens.every((token) => haystack.includes(token));
    });

    return matched.map((item) => {
      const variant = item.variants[this.platform];
      const quantityValue = variant.quantityValue ?? item.quantityValue;
      const quantityUnit = variant.quantityUnit ?? item.quantityUnit;

      // Apply subtle hyperlocal zone adjustment while staying <= MRP
      const zoneAdjusted = Math.min(
        item.mrp,
        Math.max(10, Math.round(variant.sellingPrice * preset.zoneFactor))
      );

      const discountPercent =
        item.mrp > zoneAdjusted
          ? Math.round(((item.mrp - zoneAdjusted) / item.mrp) * 100)
          : 0;

      const { pricePerStandardUnit, standardUnitLabel } = computeStandardUnitPrice(
        zoneAdjusted,
        quantityValue,
        quantityUnit
      );

      const etaMinutes = Math.max(6, variant.baseEtaMinutes + preset.etaShift);

      return {
        platform: this.platform,
        platformProductId: `${this.platform}_${item.canonicalId}`,
        canonicalId: item.canonicalId,
        rawTitle: variant.rawTitle,
        brand: item.brand,
        category: item.category,
        emoji: item.emoji,
        packLabel: formatPackLabel(quantityValue, quantityUnit),
        quantityValue,
        quantityUnit,
        mrp: item.mrp,
        sellingPrice: zoneAdjusted,
        discountPercent,
        pricePerStandardUnit,
        standardUnitLabel,
        inStock: variant.inStock,
        etaMinutes,
        deepLink: buildPlatformSearchUrl(this.platform, item.name),
      };
    });
  }
}
