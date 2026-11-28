import { CartWiseApp } from "@/components/CartWiseApp";
import { compareProducts } from "@/lib/compareEngine";

export default async function HomePage() {
  const initialData = await compareProducts({
    query: "",
    pincode: "560034",
    category: "All",
    sort: "lowest-price",
  });

  return <CartWiseApp initialData={initialData} />;
}
