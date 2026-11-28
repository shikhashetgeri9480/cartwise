# CartWise Live Price Companion (Chrome Extension)

A lightweight, personal-use Manifest V3 Chrome extension that connects your own Blinkit, Zepto, and Swiggy Instamart Chrome sessions to CartWise for **real live price comparison**.

## 3-Step Setup (takes ~60 seconds)

1. Open **`chrome://extensions`** in Google Chrome.
2. Turn on **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select this folder:
   ```text
   /Users/shikhashetgeri/.gemini/antigravity/scratch/cartwise/extension
   ```

## First-Time Tip
Open [Blinkit](https://blinkit.com), [Zepto](https://www.zeptonow.com), and [Swiggy Instamart](https://www.swiggy.com/instamart) in Chrome once and set your delivery address/pincode so each site displays prices from your local dark store.

## How It Works
- **Compare Live:** In CartWise, switch to **Live Chrome** mode, enter an item (e.g. `Amul Taaza Milk 1L`), and click **Compare Live**. The extension briefly opens background search tabs in your Chrome browser, reads the visible product cards, and sends them to CartWise for cross-app matching and landed-cost cart optimization.
- **Capture Open Tabs:** Prefer opening the 3 sites yourself? Click **Capture Open Tabs** in CartWise to read whatever product results are already open in your Chrome tabs.
- **Privacy:** Zero external tracking, zero password storage, and runs strictly on demand when you click Compare Live or Capture Open Tabs.
