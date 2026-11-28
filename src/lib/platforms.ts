import type { LocationContext, PlatformId } from "../types/commerce";

export interface PlatformMeta {
  id: PlatformId;
  name: string;
  shortName: string;
  tagline: string;
  websiteUrl: string;
  searchUrlTemplate: string;
  dotColor: string;
  badgeBg: string;
  badgeText: string;
  ringColor: string;
}

export const PLATFORM_ORDER: PlatformId[] = ["blinkit", "zepto", "instamart"];

export const PLATFORM_META: Record<PlatformId, PlatformMeta> = {
  blinkit: {
    id: "blinkit",
    name: "Blinkit",
    shortName: "Blinkit",
    tagline: "India's last minute app",
    websiteUrl: "https://blinkit.com",
    searchUrlTemplate: "https://blinkit.com/s/?q={query}",
    dotColor: "bg-amber-400",
    badgeBg: "bg-amber-50",
    badgeText: "text-amber-900",
    ringColor: "ring-amber-300",
  },
  zepto: {
    id: "zepto",
    name: "Zepto",
    shortName: "Zepto",
    tagline: "10-minute grocery delivery",
    websiteUrl: "https://www.zeptonow.com",
    searchUrlTemplate: "https://www.zeptonow.com/search?query={query}",
    dotColor: "bg-purple-600",
    badgeBg: "bg-purple-50",
    badgeText: "text-purple-900",
    ringColor: "ring-purple-300",
  },
  instamart: {
    id: "instamart",
    name: "Swiggy Instamart",
    shortName: "Instamart",
    tagline: "Instant groceries by Swiggy",
    websiteUrl: "https://www.swiggy.com/instamart",
    searchUrlTemplate: "https://www.swiggy.com/instamart/search?custom_back=true&query={query}",
    dotColor: "bg-orange-500",
    badgeBg: "bg-orange-50",
    badgeText: "text-orange-900",
    ringColor: "ring-orange-300",
  },
};

export const LOCATION_PRESETS: LocationPreset[] = [
  {
    pincode: "560034",
    area: "Koramangala",
    city: "Bengaluru",
    lat: 12.9352,
    lng: 77.6245,
    zoneFactor: 1.0,
    etaShift: 0,
  },
  {
    pincode: "560038",
    area: "Indiranagar",
    city: "Bengaluru",
    lat: 12.9784,
    lng: 77.6408,
    zoneFactor: 1.01,
    etaShift: -1,
  },
  {
    pincode: "400050",
    area: "Bandra West",
    city: "Mumbai",
    lat: 19.0596,
    lng: 72.8295,
    zoneFactor: 1.03,
    etaShift: 2,
  },
  {
    pincode: "122002",
    area: "DLF Phase 2",
    city: "Gurugram",
    lat: 28.4917,
    lng: 77.0878,
    zoneFactor: 0.98,
    etaShift: 1,
  },
  {
    pincode: "110017",
    area: "Saket",
    city: "New Delhi",
    lat: 28.5245,
    lng: 77.2066,
    zoneFactor: 0.99,
    etaShift: 1,
  },
  {
    pincode: "500081",
    area: "HITEC City",
    city: "Hyderabad",
    lat: 17.4435,
    lng: 78.3772,
    zoneFactor: 0.97,
    etaShift: 0,
  },
];

export interface LocationPreset extends LocationContext {
  zoneFactor: number;
  etaShift: number;
}

export function resolveLocation(pincode: string): LocationPreset {
  const cleaned = pincode.trim();
  const preset = LOCATION_PRESETS.find((loc) => loc.pincode === cleaned);
  if (preset) return preset;

  // Deterministic hyperlocal fallback for any 6-digit Indian pincode
  const numeric = parseInt(cleaned.replace(/\D/g, ""), 10) || 560034;
  const mod = numeric % 5;
  return {
    pincode: cleaned || "560034",
    area: `Zone ${cleaned || "560034"}`,
    city: "Custom Pincode",
    lat: 12.9352 + mod * 0.05,
    lng: 77.6245 + mod * 0.05,
    zoneFactor: 0.97 + mod * 0.015,
    etaShift: mod - 1,
  };
}

export function buildPlatformSearchUrl(platform: PlatformId, query: string): string {
  return PLATFORM_META[platform].searchUrlTemplate.replace(
    "{query}",
    encodeURIComponent(query)
  );
}
