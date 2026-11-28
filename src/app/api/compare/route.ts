import { NextRequest, NextResponse } from "next/server";
import { compareProducts } from "@/lib/compareEngine";
import type { PlatformId, SortOption } from "@/types/commerce";

const VALID_PLATFORMS = new Set<PlatformId>(["blinkit", "zepto", "instamart"]);
const VALID_SORTS = new Set<SortOption>([
  "lowest-price",
  "highest-savings",
  "fastest-eta",
  "best-unit-price",
]);

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;

  const query = searchParams.get("q") ?? "";
  const pincode = searchParams.get("pincode") ?? "560034";
  const category = searchParams.get("category") ?? "All";
  const inStockOnly = searchParams.get("inStockOnly") === "true";

  const sortParam = searchParams.get("sort") as SortOption | null;
  const sort: SortOption =
    sortParam && VALID_SORTS.has(sortParam) ? sortParam : "lowest-price";

  const platformsParam = searchParams.get("platforms");
  let platforms: PlatformId[] | undefined;
  if (platformsParam) {
    const parsed = platformsParam
      .split(",")
      .map((p) => p.trim() as PlatformId)
      .filter((p) => VALID_PLATFORMS.has(p));
    if (parsed.length > 0) {
      platforms = parsed;
    }
  }

  const response = await compareProducts({
    query,
    pincode,
    platforms,
    category,
    inStockOnly,
    sort,
  });

  return NextResponse.json(response);
}
