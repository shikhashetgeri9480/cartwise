# CartWise

A personal quick-commerce price comparison web application that compares grocery prices, unit costs, delivery ETAs, stock availability, and **full-cart landed checkout totals** across **Blinkit**, **Zepto**, and **Swiggy Instamart**—supporting both **Sample Data** and **Live Chrome Price Comparison**.

## What's Built

### Phase 1 — Core Price Comparison Prototype
- **Hyperlocal Location Selector:** Switch between major Indian quick-commerce hubs or enter any 6-digit pincode (saved in `localStorage`).
- **Pluggable Platform Adapters (`src/adapters/`):** Standardized `PlatformAdapter` interface for Blinkit, Zepto, and Swiggy Instamart.
- **Parallel Comparison API (`GET /api/compare`):** Fans out to enabled adapters in parallel with timeouts, normalizes unit prices (`₹/100g`, `₹/100ml`, `₹/pc`), and tags the lowest in-stock price and savings.

### Phase 2 — Multi-Item Shopping List & Full-Cart Landed-Cost Optimizer
- **Persistent Shopping List:** Add items from any product card (both Sample and Live items!) or load one of 3 one-click starter baskets.
- **Landed-Cost Cart Optimizer (`POST /api/optimize-cart` & `src/lib/cartOptimizer.ts`):** Computes real checkout totals including delivery fee, handling fee, small-cart fee, and free-delivery gaps, and compares every **single-app vs. split-cart** combination.

### Phase 3 — Live Price Comparison (Chrome Extension Companion)
- **Live Chrome Mode (`Sample` | `Live Chrome` toggle):** Switch CartWise to **Live Chrome** mode to compare real live prices directly from your own Chrome Blinkit, Zepto, and Swiggy Instamart sessions.
- **Manifest V3 Chrome Extension (`extension/`):**
  - **Compare Live:** Opens background search tabs in your Chrome browser for Blinkit, Zepto, and Swiggy Instamart, reads visible product cards, and streams results straight back to CartWise.
  - **Capture Open Tabs:** Reads product cards from Blinkit, Zepto, and Instamart tabs you already have open in Chrome.
- **Live Fuzzy Product Matcher (`POST /api/compare-live` & `src/lib/liveMatcher.ts`):** Parses messy real-world pack sizes (`1 L`, `1000 ml`, `4 x 70 g`, `Pack of 12`), normalizes unit costs, and groups equivalent items across all 3 apps automatically.

## Setting Up Live Chrome Comparison (60 seconds)

1. Open **`chrome://extensions`** in Google Chrome.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the `extension/` folder inside this repo.
4. Open [Blinkit](https://blinkit.com), [Zepto](https://www.zeptonow.com), and [Swiggy Instamart](https://www.swiggy.com/instamart) in Chrome once and set your delivery address.
5. In CartWise, switch to **Live Chrome** mode and search any grocery item!

## Running Locally

```bash
npm install
npm test
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in Google Chrome.
