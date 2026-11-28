# CartWise

A personal quick-commerce price comparison web application that compares grocery prices, unit costs, delivery ETAs, stock availability, and **full-cart landed checkout totals** across **Blinkit**, **Zepto**, and **Swiggy Instamart**.

## What's Built

### Phase 1 — Core Price Comparison Prototype
- **Hyperlocal Location Selector:** Switch between major Indian quick-commerce hubs or enter any 6-digit pincode (saved in `localStorage`) to see zone-adjusted prices and delivery ETAs.
- **Pluggable Platform Adapters (`src/adapters/`):** Standardized `PlatformAdapter` interface for Blinkit, Zepto, and Swiggy Instamart backed by realistic Indian grocery sample data.
- **Parallel Comparison API (`GET /api/compare`):** Fans out to enabled adapters in parallel with timeouts, groups matching SKUs across apps, normalizes unit prices (`₹/100g`, `₹/100ml`, `₹/pc`), and identifies the lowest in-stock price and savings.
- **Interactive Web UI:** Instant search, quick-search chips, category filters, platform toggles, sort options (*Lowest Price*, *Highest Savings*, *Fastest Delivery*, *Best Unit Price*), and outbound buy links.

### Phase 2 — Multi-Item Shopping List & Full-Cart Landed-Cost Optimizer
- **Persistent Shopping List:** Add items from any product card with `−/+` quantity steppers, or load one of 3 one-click starter baskets (*Weekly Staples*, *Chai & Snacks*, *Monthly Pantry*).
- **Landed-Cost Cart Optimizer (`POST /api/optimize-cart` & `src/lib/cartOptimizer.ts`):**
  - Calculates real checkout totals per platform including **delivery fee**, **handling fee**, **small-cart fee**, and **free-delivery thresholds** (plus `"Add ₹X more for free delivery"` hints).
  - Handles stockouts fairly so incomplete apps don't misleadingly win on price.
  - Evaluates **every single-app vs. 2-app / 3-app split-cart combination** and clearly recommends whether ordering everything from one app beats splitting across multiple apps after accounting for extra fees.

## Project Structure

```text
src/
├── adapters/
│   ├── index.ts                  # Adapter registry
│   ├── mockCatalog.ts            # Curated Indian grocery seed data
│   └── mockPlatformAdapter.ts    # Pluggable PlatformAdapter implementation
├── app/
│   ├── api/
│   │   ├── compare/route.ts      # Parallel product comparison API
│   │   └── optimize-cart/route.ts# Full-cart landed-cost optimization API
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx                  # Server-rendered entry page
├── components/
│   ├── CartWiseApp.tsx           # Main interactive search, list & bar shell
│   ├── LocationSelector.tsx      # Hub presets + custom 6-digit pincode picker
│   ├── PlatformStatusBar.tsx     # Per-platform status, latency, fee summary & toggles
│   ├── ProductComparisonCard.tsx # Side-by-side comparison card + Add to List stepper
│   └── ShoppingListPanel.tsx     # Slide-over shopping list & landed-cost optimizer
├── lib/
│   ├── cartOptimizer.ts          # Single-app vs split-cart landed-cost optimizer
│   ├── compareEngine.ts          # Fan-out orchestrator, matching & sorting
│   ├── platforms.ts              # Platform metadata, deep links & location resolver
│   ├── starterBaskets.ts         # 1-click starter grocery lists
│   └── units.ts                  # Unit price normalization (₹/100g, ₹/100ml, ₹/pc)
├── scripts/
│   └── verifyOptimizer.ts        # Unit tests for unit math & cart optimization
└── types/
    └── commerce.ts               # Shared TypeScript interfaces
```

## Running Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Roadmap

- **Phase 1 (Complete):** Core prototype, pluggable adapters, parallel `/api/compare`, unit-price normalization, and interactive comparison UI.
- **Phase 2 (Complete):** Multi-item shopping list & landed-cost cart optimizer (single-app vs. split-cart with delivery, handling & small-cart fees).
- **Phase 3 (Next):** Free Vercel deployment, optional PostgreSQL cloud sync (Supabase/Neon), and personal Chrome extension companion for live personal prices.
