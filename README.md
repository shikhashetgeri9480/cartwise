# CartWise

A personal, phone-first quick-commerce price comparison web application (installable PWA) that compares grocery prices, unit costs, delivery ETAs, stock availability, and **full-cart landed checkout totals** across **Blinkit**, **Zepto**, and **Swiggy Instamart**.

## How 1-Screenshot 3-App Phone Comparison Works (Option 1 — \$0/month)

1. Build your cart in **Swiggy Instamart** (or any app) on your phone and take **1 screenshot**.
2. Upload that single screenshot in **CartWise (`Phone Snap`)** on your phone.
3. **Gemini Vision** extracts every item, quantity, and price from the screenshot.
4. CartWise sends the item list via a free **Supabase** queue to your **CartWise Chrome Extension (`v2.0`)** on your Mac at home.
5. Your Mac automatically fetches **live Blinkit & Zepto prices** for every item in your cart and streams the full **3-app side-by-side comparison + landed-cost cart verdict** straight back to your phone!

## One-Time Free Setup (Supabase + Vercel + Mac Chrome Extension)

1. **Create a free Supabase project** at [supabase.com](https://supabase.com) (sign in with GitHub).
2. Open **SQL Editor** in Supabase and run [`supabase/schema.sql`](supabase/schema.sql).
3. In Supabase → **Project Settings → API**, copy **Project URL** (`SUPABASE_URL`) and **service_role secret** (`SUPABASE_SERVICE_ROLE_KEY`).
4. In **Vercel → Settings → Environment Variables**, add:
   - `GEMINI_API_KEY` (free from [aistudio.google.com/apikey](https://aistudio.google.com/apikey))
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - *(Optional)* `CARTWISE_RELAY_SECRET`
5. Redeploy Vercel, reload the Chrome extension (`extension/`, `v2.0.0`) on your Mac, click the CartWise extension icon in Chrome's toolbar, and turn ON **Listen for Phone Screenshots**!

## Running Locally

```bash
npm install
npm test
npm run dev
```
