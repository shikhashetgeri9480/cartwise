# CartWise

A personal quick-commerce price comparison web application that compares grocery prices, unit costs, delivery ETAs, and stock availability across **Blinkit**, **Zepto**, and **Swiggy Instamart**.

## What's Built (Phase 1)

- **Hyperlocal Location Selector:** Switch between major Indian quick-commerce hubs or enter any 6-digit pincode (saved in `localStorage`) to see zone-adjusted prices and delivery ETAs.
- **Pluggable Platform Adapters (`src/adapters/`):** Standardized `PlatformAdapter` interface for Blinkit, Zepto, and Swiggy Instamart backed by realistic Indian grocery sample data.
- **Parallel Comparison API (`GET /api/compare`):** Fans out to enabled adapters in parallel with timeouts, groups matching SKUs across apps, normalizes unit prices (`₹/100g`, `₹/100ml`, `₹/pc`), and identifies the lowest in-stock price and savings.
- **Interactive Web UI:** Instant search, quick-search chips, category filters, platform toggles, sort options (*Lowest Price*, *Highest Savings*, *Fastest Delivery*, *Best Unit Price*), and outbound links to buy on the winning platform.

## Project Structure

```text
src/
├── adapters/
│   ├── index.ts                # Adapter registry
│   ├── mockCatalog.ts          # Curated Indian grocery seed data
│   └── mockPlatformAdapter.ts  # Pluggable PlatformAdapter implementation
├── app/
│   ├── api/compare/route.ts    # Parallel comparison API endpoint
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx                # Server-rendered entry page
├── components/
│   ├── CartWiseApp.tsx         # Main interactive search & results view
│   ├── LocationSelector.tsx    # Hub presets + custom 6-digit pincode picker
│   ├── PlatformStatusBar.tsx   # Per-platform status, latency, fee summary & toggles
│   └── ProductComparisonCard.tsx
├── lib/
│   ├── compareEngine.ts        # Fan-out orchestrator, matching & sorting
│   ├── platforms.ts            # Platform metadata, deep links & location resolver
│   └── units.ts                # Unit price normalization (₹/100g, ₹/100ml, ₹/pc)
└── types/
    └── commerce.ts             # Shared TypeScript interfaces
```

## Running Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Roadmap

- **Phase 1 (Complete):** Core prototype, pluggable adapters, parallel `/api/compare`, unit-price normalization, and interactive comparison UI.
- **Phase 2:** Multi-item shopping list & landed-cost cart optimizer (single-app vs. split-cart totals including delivery & handling fees).
- **Phase 3:** Free Vercel deployment, optional PostgreSQL cloud sync (Supabase/Neon), and personal browser-companion live price integration.
