"use client";

import { useEffect, useRef, useState } from "react";
import {
  BookMarked,
  Camera,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Laptop,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import {
  buildPlatformSearchUrl,
  PLATFORM_META,
  PLATFORM_ORDER,
} from "@/lib/platforms";
import type { PlatformId, RelayStatusResponse } from "@/types/commerce";

const STORAGE_API_KEY = "cartwise_gemini_key_v1";

export interface QueuedScreenshot {
  id: string;
  name: string;
  dataUrl: string;
  platformHint: PlatformId | "auto";
}

interface ScreenshotComparePanelProps {
  query: string;
  parsing: boolean;
  error: string | null;
  lastExtractedCount: number | null;
  relayStatus: RelayStatusResponse | null;
  activeRelayMessage: string | null;
  isRelaying: boolean;
  savedPriceBookCount: number;
  lastSavedAt: string | null;
  onCompareScreenshots: (
    images: Array<{ dataUrl: string; platformHint: PlatformId | "auto" }>,
    clientApiKey?: string
  ) => Promise<void>;
  onLoadPriceBook: () => void;
  onClearPriceBook: () => void;
}

/**
 * Compresses large mobile Retina screenshots down to max 1280px JPEG (0.82 quality)
 * so 3 phone screenshots upload in <1s and stay well under serverless body limits.
 */
async function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file"));
    reader.onload = () => {
      const src = String(reader.result || "");
      const img = new Image();
      img.onerror = () => resolve(src);
      img.onload = () => {
        const maxWidth = 1280;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const width = Math.round(img.width * scale);
        const height = Math.round(img.height * scale);

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export function ScreenshotComparePanel({
  query,
  parsing,
  error,
  lastExtractedCount,
  relayStatus,
  activeRelayMessage,
  isRelaying,
  savedPriceBookCount,
  lastSavedAt,
  onCompareScreenshots,
  onLoadPriceBook,
  onClearPriceBook,
}: ScreenshotComparePanelProps) {
  const [queued, setQueued] = useState<QueuedScreenshot[]>([]);
  const [serverKeyConfigured, setServerKeyConfigured] = useState<boolean | null>(
    null
  );
  const [clientApiKey, setClientApiKey] = useState("");
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/parse-screenshot")
      .then((res) => res.json())
      .then((data: { serverKeyConfigured?: boolean }) => {
        setServerKeyConfigured(Boolean(data.serverKeyConfigured));
      })
      .catch(() => setServerKeyConfigured(false));

    try {
      const saved = window.localStorage.getItem(STORAGE_API_KEY);
      if (saved) setClientApiKey(saved);
    } catch {
      // ignore
    }
  }, []);

  async function addFiles(files: FileList | File[]) {
    const fileArray = Array.from(files).filter((f) =>
      f.type.startsWith("image/")
    );
    if (fileArray.length === 0) return;

    setCompressing(true);
    try {
      const prepared: QueuedScreenshot[] = [];
      for (const file of fileArray.slice(0, 6)) {
        const dataUrl = await compressImageFile(file);
        const lowerName = file.name.toLowerCase();
        const inferredHint: PlatformId | "auto" = lowerName.includes("blinkit")
          ? "blinkit"
          : lowerName.includes("zepto")
            ? "zepto"
            : lowerName.includes("instamart") || lowerName.includes("swiggy")
              ? "instamart"
              : "auto";

        prepared.push({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          name: file.name || "Screenshot",
          dataUrl,
          platformHint: inferredHint,
        });
      }

      setQueued((prev) => [...prev, ...prepared].slice(0, 6));
    } finally {
      setCompressing(false);
    }
  }

  // Support pasting screenshots directly from clipboard (great on desktop + iPad)
  useEffect(() => {
    function handlePaste(event: ClipboardEvent) {
      const items = event.clipboardData?.items;
      if (!items) return;
      const pastedFiles: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) pastedFiles.push(f);
        }
      }
      if (pastedFiles.length > 0) {
        void addFiles(pastedFiles);
      }
    }
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, []);

  function handleSaveClientKey(next: string) {
    setClientApiKey(next);
    try {
      if (next.trim()) {
        window.localStorage.setItem(STORAGE_API_KEY, next.trim());
      } else {
        window.localStorage.removeItem(STORAGE_API_KEY);
      }
    } catch {
      // ignore
    }
  }

  function handleRemove(id: string) {
    setQueued((prev) => prev.filter((item) => item.id !== id));
  }

  function handleChangeHint(id: string, platformHint: PlatformId | "auto") {
    setQueued((prev) =>
      prev.map((item) => (item.id === id ? { ...item, platformHint } : item))
    );
  }

  async function handleRunCompare() {
    if (queued.length === 0) return;
    await onCompareScreenshots(
      queued.map((q) => ({
        dataUrl: q.dataUrl,
        platformHint: q.platformHint,
      })),
      serverKeyConfigured ? undefined : clientApiKey.trim() || undefined
    );
  }

  const hasReadyKey = Boolean(serverKeyConfigured || clientApiKey.trim());

  return (
    <div className="mt-5 space-y-4">
      {/* Home-Mac Live Relay Status Banner */}
      {relayStatus && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs ${
            relayStatus.macOnline
              ? "border-emerald-200 bg-emerald-50/80 text-emerald-950"
              : relayStatus.configured
                ? "border-amber-200 bg-amber-50/70 text-amber-950"
                : "border-slate-200 bg-white text-slate-700"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {relayStatus.macOnline ? (
              <Wifi className="h-4 w-4 text-emerald-600 shrink-0" />
            ) : relayStatus.configured ? (
              <WifiOff className="h-4 w-4 text-amber-600 shrink-0" />
            ) : (
              <Laptop className="h-4 w-4 text-slate-500 shrink-0" />
            )}
            <div>
              {relayStatus.macOnline ? (
                <>
                  <span className="font-bold text-emerald-900">
                    Home-Mac Relay Online
                  </span>
                  <span className="text-emerald-800">
                    {" "}
                    — Upload <strong>1 cart screenshot</strong> (e.g., Swiggy
                    Instamart) and your Mac automatically fetches live Blinkit
                    &amp; Zepto prices!
                  </span>
                </>
              ) : relayStatus.configured ? (
                <>
                  <span className="font-bold text-amber-900">
                    Home-Mac Relay Offline
                  </span>
                  <span className="text-amber-800">
                    {" "}
                    — Enable <em>Listen for Phone Screenshots</em> in your Mac
                    Chrome extension popup for automatic 1-screenshot 3-app
                    lookup (or upload screenshots from multiple apps manually).
                  </span>
                </>
              ) : (
                <>
                  <span className="font-bold text-slate-900">
                    1-Screenshot Auto-Compare Ready for Supabase
                  </span>
                  <span className="text-slate-600">
                    {" "}
                    — Connect free Supabase in Vercel + turn on your Mac
                    extension relay to compare all 3 apps from 1 screenshot.
                  </span>
                </>
              )}
            </div>
          </div>
          {relayStatus.macOnline && relayStatus.lastSeenSecondsAgo !== null && (
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
              Mac active {relayStatus.lastSeenSecondsAgo}s ago
            </span>
          )}
        </div>
      )}

      {/* Step 1: Quick-Launch Buttons for Phone */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              1. Snap a screenshot of your cart (or search results)
            </h3>
            <p className="text-xs text-slate-500">
              {relayStatus?.macOnline
                ? "Build your cart in Swiggy Instamart (or any app), take 1 screenshot, and CartWise will compare all 3 apps automatically."
                : "Take a screenshot in Blinkit, Zepto, or the Swiggy Instamart app on your phone."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {PLATFORM_ORDER.map((id) => {
              const meta = PLATFORM_META[id];
              const url = query.trim()
                ? buildPlatformSearchUrl(id, query.trim())
                : meta.websiteUrl;
              return (
                <a
                  key={id}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:border-slate-300 hover:bg-slate-100"
                >
                  <span className={`h-2 w-2 rounded-full ${meta.dotColor}`} />
                  {meta.shortName}
                  <ExternalLink className="h-3 w-3 text-slate-400" />
                </a>
              );
            })}
          </div>
        </div>
      </div>

      {/* Gemini API Key notice (only if server GEMINI_API_KEY is not configured yet) */}
      {serverKeyConfigured === false && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/90 p-4 text-xs text-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-amber-950">
              <KeyRound className="h-4 w-4 text-amber-600 shrink-0" />
              {clientApiKey.trim() ? (
                <span className="inline-flex items-center gap-1 text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Free Gemini API key saved on this device
                </span>
              ) : (
                <span>One-time setup: Add your free Gemini API key</span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowKeyInput((prev) => !prev)}
              className="font-semibold text-amber-900 underline"
            >
              {showKeyInput || !clientApiKey.trim() ? "Hide" : "Change key"}
            </button>
          </div>

          {(showKeyInput || !clientApiKey.trim()) && (
            <div className="mt-2.5 space-y-2">
              <p className="text-slate-600">
                Get a free key in 30 seconds at{" "}
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-emerald-800 underline"
                >
                  aistudio.google.com/apikey
                </a>{" "}
                and paste it below (or set{" "}
                <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px]">
                  GEMINI_API_KEY
                </code>{" "}
                in Vercel so it works automatically across all your devices).
              </p>
              <input
                type="password"
                value={clientApiKey}
                onChange={(e) => handleSaveClientKey(e.target.value)}
                placeholder="Paste your Gemini API key (AIza...)"
                className="w-full max-w-md rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
              />
            </div>
          )}
        </div>
      )}

      {/* Step 2: Upload Screenshots Zone */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              2. Upload Screenshots to Extract &amp; Compare Prices
            </h3>
            <p className="text-xs text-slate-500">
              Pick 1–6 screenshots from Blinkit, Zepto, and Swiggy Instamart at
              once (or paste with ⌘V). CartWise auto-detects each app, reads all
              prices, and compares them side-by-side.
            </p>
          </div>

          {savedPriceBookCount > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onLoadPriceBook}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <BookMarked className="h-3.5 w-3.5" />
                Saved Price Book ({savedPriceBookCount})
              </button>
              <button
                type="button"
                onClick={onClearPriceBook}
                title="Clear saved price book"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) {
              void addFiles(e.target.files);
              e.target.value = "";
            }
          }}
        />

        {/* Dropzone / Mobile Photo Picker Button */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files) {
              void addFiles(e.dataTransfer.files);
            }
          }}
          className="mt-4 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center transition hover:border-emerald-300 hover:bg-emerald-50/30"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
            {compressing ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Camera className="h-5 w-5" />
            )}
          </div>
          <p className="mt-2.5 text-sm font-semibold text-slate-900">
            Select screenshots from your phone gallery or computer
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Search results or full cart screens from Blinkit, Zepto &amp; Swiggy
            Instamart
          </p>
          <button
            type="button"
            disabled={compressing || parsing}
            onClick={() => fileInputRef.current?.click()}
            className="mt-3.5 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50"
          >
            <Upload className="h-4 w-4" />
            Choose Screenshots
          </button>
        </div>

        {/* Queued Screenshot Thumbnails */}
        {queued.length > 0 && (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {queued.map((item) => (
                <div
                  key={item.id}
                  className="relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
                >
                  <button
                    type="button"
                    aria-label="Remove screenshot"
                    onClick={() => handleRemove(item.id)}
                    className="absolute right-1.5 top-1.5 z-10 rounded-full bg-slate-900/75 p-1 text-white hover:bg-rose-600"
                  >
                    <X className="h-3 w-3" />
                  </button>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.dataUrl}
                    alt={item.name}
                    className="h-32 w-full object-cover object-top"
                  />
                  <div className="border-t border-slate-100 p-2">
                    <select
                      aria-label="App for screenshot"
                      value={item.platformHint}
                      onChange={(e) =>
                        handleChangeHint(
                          item.id,
                          e.target.value as PlatformId | "auto"
                        )
                      }
                      className="w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 focus:border-emerald-500 focus:outline-none"
                    >
                      <option value="auto">App: Auto-detect</option>
                      <option value="blinkit">Blinkit</option>
                      <option value="zepto">Zepto</option>
                      <option value="instamart">Swiggy Instamart</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setQueued([])}
                className="text-xs font-medium text-slate-500 hover:text-rose-600"
              >
                Clear selected ({queued.length})
              </button>

              <button
                type="button"
                disabled={parsing || isRelaying || !hasReadyKey}
                onClick={handleRunCompare}
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {parsing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Reading Cart from {queued.length} Screenshot
                    {queued.length === 1 ? "" : "s"}...
                  </>
                ) : isRelaying ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Checking Blinkit &amp; Zepto via Mac...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    {queued.length === 1 && relayStatus?.macOnline
                      ? "Extract Cart & Compare All 3 Apps"
                      : `Extract & Compare (${queued.length} Screenshot${queued.length === 1 ? "" : "s"})`}
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Live Relay Progress Banner */}
        {isRelaying && activeRelayMessage && (
          <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-xs font-semibold text-indigo-900">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-600 shrink-0" />
            <span>{activeRelayMessage}</span>
          </div>
        )}

        {/* Immediate inline error or success status right under the button (visible on mobile!) */}
        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 break-words">
            {error}
          </div>
        )}

        {!error &&
          !parsing &&
          !isRelaying &&
          lastExtractedCount !== null &&
          lastExtractedCount > 0 && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              {activeRelayMessage ||
                `Extracted ${lastExtractedCount} item${lastExtractedCount === 1 ? "" : "s"}! Scroll down to compare & inspect your cart total.`}
            </div>
          )}

        {lastSavedAt && (
          <p className="mt-3 text-[11px] text-slate-400">
            Personal Price Book last updated:{" "}
            {new Date(lastSavedAt).toLocaleString()}
          </p>
        )}
      </div>
    </div>
  );
}
