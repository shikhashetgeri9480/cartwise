"use client";

import { CheckCircle2, AlertTriangle, Clock } from "lucide-react";
import { PLATFORM_META, PLATFORM_ORDER } from "@/lib/platforms";
import type { PlatformId, PlatformStatus } from "@/types/commerce";

interface PlatformStatusBarProps {
  statuses: PlatformStatus[];
  enabledPlatforms: PlatformId[];
  onTogglePlatform: (platform: PlatformId) => void;
}

export function PlatformStatusBar({
  statuses,
  enabledPlatforms,
  onTogglePlatform,
}: PlatformStatusBarProps) {
  const statusMap = new Map(statuses.map((s) => [s.platform, s]));

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {PLATFORM_ORDER.map((platformId) => {
        const meta = PLATFORM_META[platformId];
        const status = statusMap.get(platformId);
        const isEnabled = enabledPlatforms.includes(platformId);
        const isOnlyEnabled = isEnabled && enabledPlatforms.length === 1;

        return (
          <button
            key={platformId}
            type="button"
            disabled={isOnlyEnabled}
            onClick={() => onTogglePlatform(platformId)}
            title={
              isOnlyEnabled
                ? "At least one platform must remain selected"
                : isEnabled
                  ? `Hide ${meta.name}`
                  : `Include ${meta.name}`
            }
            className={`group flex flex-col justify-between rounded-xl border p-3.5 text-left transition ${
              isEnabled
                ? "border-slate-200 bg-white shadow-sm hover:border-slate-300"
                : "border-dashed border-slate-200 bg-slate-50/70 opacity-60 hover:opacity-85"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${meta.dotColor}`}
                />
                <span className="text-sm font-semibold text-slate-900">
                  {meta.name}
                </span>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  !isEnabled
                    ? "bg-slate-200 text-slate-600"
                    : status?.status === "ok"
                      ? "bg-emerald-50 text-emerald-700"
                      : status?.status === "needs-action"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-amber-50 text-amber-700"
                }`}
              >
                {!isEnabled ? (
                  "Hidden"
                ) : status?.status === "ok" ? (
                  <>
                    <CheckCircle2 className="h-3 w-3" />
                    {status.resultCount} items
                  </>
                ) : status?.status === "needs-action" ? (
                  <>
                    <AlertTriangle className="h-3 w-3" />
                    Needs action
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3 w-3" />
                    {status?.status ?? "idle"}
                  </>
                )}
              </span>
            </div>

            {status && isEnabled ? (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  Free delivery ₹{status.feePolicy.freeDeliveryAbove}+ • ₹
                  {status.feePolicy.handlingFee} handling
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400">
                  <Clock className="h-3 w-3" />
                  {status.latencyMs}ms
                </span>
              </div>
            ) : (
              <div className="mt-2 text-xs text-slate-400">
                Click to include {meta.shortName} in comparison
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}
