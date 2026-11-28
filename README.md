# CartWise

A personal, phone-first quick-commerce price comparison web application (installable PWA) that compares grocery prices, unit costs, delivery ETAs, stock availability, and **full-cart landed checkout totals** across **Blinkit**, **Zepto**, and **Swiggy Instamart**.

## Three Ways to Compare Prices

1. **Phone Snap (`Screenshots` Mode — Recommended for Phone & Swiggy Instamart):**
   - Install CartWise on your phone's Home Screen (free via Vercel).
   - Take screenshots of search results or carts inside your **Blinkit**, **Zepto**, and **Swiggy Instamart** mobile apps.
   - Upload 1–6 screenshots together—CartWise uses Gemini Vision (`POST /api/parse-screenshot`) to auto-detect each app, extract every product title, pack size, selling price, MRP, ETA, and stock status, group variants safely (*Slim Skimmed* ≠ *Toned*), and run the **Full-Cart Landed-Cost Optimizer**.
   - Automatically saves extracted prices to your **Personal Price Book** on your device.
2. **Live Chrome (`Live Chrome` Mode — Desktop Chrome Companion):**
   - Load the included Manifest V3 Chrome extension (`extension/`) in desktop Chrome to stream live Blinkit & Zepto prices directly in ~2.5–3 seconds.
3. **Sample Mode:**
   - Instant 24-item Indian grocery demo catalog + 3 starter baskets to explore all features offline.

## Free Hosting on Vercel (2 Minutes)

1. Get a free Gemini API key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
2. Sign in to [vercel.com](https://vercel.com) with GitHub and import `shikhashetgeri9480/cartwise`.
3. Under **Environment Variables**, add:
   - `GEMINI_API_KEY` = your free Gemini API key
4. Click **Deploy**!
5. Open your live `https://cartwise-....vercel.app` link on your phone and tap **Add to Home Screen** (Safari on iPhone / Chrome on Android).

## Running Locally

```bash
npm install
# Optional: create .env.local with GEMINI_API_KEY=...
npm test
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).
