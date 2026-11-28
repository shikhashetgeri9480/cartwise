import type { PlatformAdapter, PlatformId } from "@/types/commerce";
import { MockPlatformAdapter } from "./mockPlatformAdapter";

const ADAPTER_REGISTRY: Record<PlatformId, PlatformAdapter> = {
  blinkit: new MockPlatformAdapter("blinkit"),
  zepto: new MockPlatformAdapter("zepto"),
  instamart: new MockPlatformAdapter("instamart"),
};

export function getPlatformAdapters(platforms?: PlatformId[]): PlatformAdapter[] {
  const selected =
    platforms && platforms.length > 0
      ? platforms
      : (["blinkit", "zepto", "instamart"] as PlatformId[]);

  return selected.map((id) => ADAPTER_REGISTRY[id]).filter(Boolean);
}
