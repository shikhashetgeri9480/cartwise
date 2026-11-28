# CartWise

Quick-commerce price comparison web application comparing prices, unit costs, ETAs, and landed cart totals across **Blinkit**, **Zepto**, and **Swiggy Instamart**.

## Architecture Overview

- **Frontend & API:** Next.js (TypeScript) + Tailwind CSS
- **Pluggable Platform Adapters:** Standardized interface for Blinkit, Zepto, and Swiggy Instamart (with mock adapters for Phase 1 prototyping and clean swap-in for compliant live sources)
- **Normalization & Matching Engine:** Unit parsing (`g`, `kg`, `ml`, `L`, `pack`), canonical product grouping, and price-per-unit calculation
- **Landed-Cost Basket Optimizer:** Compares single-app vs. split-cart totals including delivery & handling fees

## Getting Started

Coming up in Phase 1 setup.
