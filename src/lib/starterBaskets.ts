import type { CartItemInput } from "@/types/commerce";

export interface StarterBasket {
  id: string;
  name: string;
  description: string;
  emoji: string;
  items: CartItemInput[];
}

export const STARTER_BASKETS: StarterBasket[] = [
  {
    id: "weekly-staples",
    name: "Weekly Staples",
    description: "Milk, Atta, Eggs, Onion, Tomato & Butter",
    emoji: "🥬",
    items: [
      { canonicalId: "amul-taaza-milk-1l", quantity: 2 },
      { canonicalId: "aashirvaad-shudh-atta-5kg", quantity: 1 },
      { canonicalId: "eggoz-white-eggs-12", quantity: 1 },
      { canonicalId: "fresh-onion-1kg", quantity: 1 },
      { canonicalId: "fresh-tomato-1kg", quantity: 1 },
      { canonicalId: "amul-butter-500g", quantity: 1 },
    ],
  },
  {
    id: "chai-snacks",
    name: "Chai & Snacks",
    description: "Tea, Milk, Cookies, Maggi & Chips (tests stockouts)",
    emoji: "☕",
    items: [
      { canonicalId: "red-label-tea-500g", quantity: 1 },
      { canonicalId: "amul-taaza-milk-1l", quantity: 1 },
      { canonicalId: "britannia-good-day-200g", quantity: 1 },
      { canonicalId: "maggi-masala-pack4", quantity: 1 },
      { canonicalId: "lays-magic-masala-90g", quantity: 1 },
    ],
  },
  {
    id: "monthly-pantry",
    name: "Monthly Pantry",
    description: "Rice, Dal, Sunflower Oil, Salt, Surf Excel & Vim",
    emoji: "🧺",
    items: [
      { canonicalId: "daawat-basmati-rice-5kg", quantity: 1 },
      { canonicalId: "tata-sampann-toor-dal-1kg", quantity: 1 },
      { canonicalId: "fortune-sunflower-oil-1l", quantity: 2 },
      { canonicalId: "tata-iodised-salt-1kg", quantity: 1 },
      { canonicalId: "surf-excel-easy-wash-1kg", quantity: 1 },
      { canonicalId: "vim-dishwash-gel-750ml", quantity: 1 },
    ],
  },
];
