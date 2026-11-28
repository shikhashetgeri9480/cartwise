import type { QuantityUnit } from "../types/commerce";

export interface UnitPriceResult {
  pricePerStandardUnit: number;
  standardUnitLabel: string;
}

/**
 * Normalizes a product's selling price into an apples-to-apples unit price:
 * - Weight (g / kg) -> ₹ per 100g
 * - Volume (ml / l) -> ₹ per 100ml
 * - Count (pcs)     -> ₹ per piece
 */
export function computeStandardUnitPrice(
  sellingPrice: number,
  quantityValue: number,
  quantityUnit: QuantityUnit
): UnitPriceResult {
  if (quantityValue <= 0) {
    return { pricePerStandardUnit: sellingPrice, standardUnitLabel: "unit" };
  }

  switch (quantityUnit) {
    case "kg": {
      const grams = quantityValue * 1000;
      return {
        pricePerStandardUnit: round2((sellingPrice / grams) * 100),
        standardUnitLabel: "100g",
      };
    }
    case "g": {
      return {
        pricePerStandardUnit: round2((sellingPrice / quantityValue) * 100),
        standardUnitLabel: "100g",
      };
    }
    case "l": {
      const ml = quantityValue * 1000;
      return {
        pricePerStandardUnit: round2((sellingPrice / ml) * 100),
        standardUnitLabel: "100ml",
      };
    }
    case "ml": {
      return {
        pricePerStandardUnit: round2((sellingPrice / quantityValue) * 100),
        standardUnitLabel: "100ml",
      };
    }
    case "pcs":
    default: {
      return {
        pricePerStandardUnit: round2(sellingPrice / quantityValue),
        standardUnitLabel: "pc",
      };
    }
  }
}

export function formatPackLabel(value: number, unit: QuantityUnit): string {
  switch (unit) {
    case "l":
      return `${value} L`;
    case "ml":
      return `${value} ml`;
    case "kg":
      return `${value} kg`;
    case "g":
      return `${value} g`;
    case "pcs":
      return `${value} pcs`;
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
