"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Chrome,
  Copy,
  ExternalLink,
  Layers,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { PLATFORM_META, PLATFORM_ORDER } from "@/lib/platforms";
import type { PlatformId, PlatformStatus } from "@/types/commerce";

const EXTENSION_FOLDER_PATH =
  "/Users/shikhashetgeri/.gemini/antigravity/scratch/cartwise/extension";

export type PlatformProgressStage = "idle" | "opening" | "reading" | "done";

interface LiveExtensionPanelProps {
  extensionConnected: boolean;
  extensionVersion: string | null;
  isFetchingLive: boolean;
  autoCloseTabs: boolean;
  onToggleAutoCloseTabs: (next: boolean) => void;
  onCheckConnection: () => void;
  onCaptureOpenTabs: () => void;
  progressByPlatform: Partial<Record<PlatformId, PlatformProgressStage>>;
  platformStatuses: PlatformStatus[];
}

export function LiveExtensionPanel({
  extensionConnected,
  extensionVersion,
  isFetchingLive,
  autoCloseTabs,
  onToggleAutoCloseTabs,
  onCheckConnection,
  onCaptureOpenTabs,
  progressByPlatform,
  platformStatuses,
}: LiveExtensionPanelProps) {
  const [copied, setCopied] = useState(false);

  function handleCopyPath() {
    navigator.clipboard?.writeText(EXTENSION_FOLDER_PATH).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  const actionWarnings = platformStatuses.filter(
    (s) => s.status === "needs-action" || (s.status === "error" && s.errorMessage)
  );

  if (!extensionConnected) {
    return (
      <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50/80 p-5 text-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
              <Chrome className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Connect the CartWise Chrome Extension for Real Live Prices
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Runs inside your own Chrome browser so Blinkit, Zepto &amp;
                Swiggy Instamart show your exact local dark-store prices.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCheckConnection}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 shadow-sm hover:bg-amber-100/60"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Re-check Connection
          </button>
        </div>

        <ol className="mt-4 space-y-2 text-xs text-slate-700 list-decimal pl-5">
          <li>
            In Google Chrome, open{" "}
            <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-900 ring-1 ring-slate-200">
              chrome://extensions
            </code>{" "}
            and toggle <strong>Developer mode</strong> ON (top right).
          </li>
          <li>
            Click <strong>Load unpacked</strong> and select the extension folder:
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <code className="rounded-lg bg-white px-2.5 py-1 font-mono text-[11px] text-slate-800 ring-1 ring-slate-200 break-all">
                {EXTENSION_FOLDER_PATH}
              </code>
              <button
                type="button"
                onClick={handleCopyPath}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copy path
                  </>
                )}
              </button>
            </div>
          </li>
          <li>
            Set your delivery address once on{" "}
            {PLATFORM_ORDER.map((id, idx) => (
              <span key={id}>
                <a
                  href={PLATFORM_META[id].websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 font-semibold text-emerald-800 underline hover:text-emerald-950"
                >
                  {PLATFORM_META[id].shortName}
                  <ExternalLink className="h-3 w-3" />
                </a>
                {idx < PLATFORM_ORDER.length - 1 ? ", " : ""}
              </span>
            ))}{" "}
            — then refresh this page (or click <strong>Re-check Connection</strong>).
          </li>
        </ol>
      </div>
    );
  }

  return (
    <div className="mt-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 font-bold text-emerald-900">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            Chrome Extension Connected
            {extensionVersion ? ` (v${extensionVersion})` : ""}
          </span>
          <span className="hidden sm:inline text-emerald-700/80">•</span>
          <span className="text-emerald-800">
            Type any item above and press <strong>Compare Live</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
            <input
              type="checkbox"
              checked={autoCloseTabs}
              onChange={(e) => onToggleAutoCloseTabs(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            Auto-close search tabs
          </label>

          <button
            type="button"
            disabled={isFetchingLive}
            onClick={onCaptureOpenTabs}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 font-semibold text-emerald-900 shadow-sm transition hover:bg-emerald-100/60 disabled:opacity-50"
          >
            <Layers className="h-3.5 w-3.5" />
            Capture Open Tabs
          </button>
        </div>
      </div>

      {/* Live fetch progress strip */}
      {isFetchingLive && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {PLATFORM_ORDER.map((id) => {
            const stage = progressByPlatform[id] ?? "opening";
            const status = platformStatuses.find((s) => s.platform === id);
            const meta = PLATFORM_META[id];
            return (
              <div
                key={id}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-sm"
              >
                <div className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${meta.dotColor}`} />
                  <span className="font-semibold text-slate-900">
                    {meta.shortName}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5 text-slate-600">
                  {stage === "done" ? (
                    status?.status === "ok" ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {status.resultCount} items
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        No results
                      </span>
                    )
                  ) : (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                      {stage === "reading"
                        ? "Reading prices..."
                        : "Opening search..."}
                    </>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Honest action-required notices (address prompt or human check) */}
      {!isFetchingLive && actionWarnings.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
          <div className="flex items-center gap-1.5 font-bold">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Some platforms need a quick check in Chrome
          </div>
          <ul className="mt-1.5 space-y-1 pl-5 list-disc">
            {actionWarnings.map((status) => (
              <li key={status.platform}>
                <strong>{PLATFORM_META[status.platform].name}:</strong>{" "}
                {status.errorMessage}{" "}
                <a
                  href={PLATFORM_META[status.platform].websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold underline"
                >
                  Open {PLATFORM_META[status.platform].shortName}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
