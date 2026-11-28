"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, MapPin, Navigation } from "lucide-react";
import { LOCATION_PRESETS, resolveLocation } from "@/lib/platforms";
import type { LocationContext } from "@/types/commerce";

interface LocationSelectorProps {
  location: LocationContext;
  onChangePincode: (pincode: string) => void;
}

export function LocationSelector({
  location,
  onChangePincode,
}: LocationSelectorProps) {
  const [open, setOpen] = useState(false);
  const [customPin, setCustomPin] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  function handleCustomSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = customPin.replace(/\D/g, "").slice(0, 6);
    if (cleaned.length === 6) {
      onChangePincode(cleaned);
      setCustomPin("");
      setOpen(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-sm shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
      >
        <MapPin className="h-4 w-4 text-emerald-600 shrink-0" />
        <div className="text-left leading-tight">
          <span className="font-semibold text-slate-900">{location.area}</span>
          <span className="hidden sm:inline text-slate-500">
            , {location.city}
          </span>
          <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-600">
            {location.pincode}
          </span>
        </div>
        <ChevronDown
          className={`h-4 w-4 text-slate-400 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div className="absolute right-0 z-30 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl">
          <div className="mb-3 flex items-center gap-2">
            <Navigation className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Delivery Location
            </h3>
          </div>
          <p className="mb-3 text-xs text-slate-500">
            Quick-commerce prices and ETAs vary by local dark store. Pick a hub
            or enter your 6-digit pincode.
          </p>

          <form onSubmit={handleCustomSubmit} className="mb-3 flex gap-2">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={customPin}
              onChange={(e) =>
                setCustomPin(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              placeholder="Enter 6-digit pincode"
              className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
            />
            <button
              type="submit"
              disabled={customPin.length !== 6}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Apply
            </button>
          </form>

          <div className="space-y-1">
            <div className="px-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Popular Hubs
            </div>
            {LOCATION_PRESETS.map((preset) => {
              const active = preset.pincode === location.pincode;
              return (
                <button
                  key={preset.pincode}
                  type="button"
                  onClick={() => {
                    onChangePincode(preset.pincode);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm transition ${
                    active
                      ? "bg-emerald-50 font-semibold text-emerald-900"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span>
                    {preset.area}, {preset.city}
                  </span>
                  <span className="font-mono text-xs text-slate-500">
                    {preset.pincode}
                  </span>
                </button>
              );
            })}
          </div>
          {!LOCATION_PRESETS.some((p) => p.pincode === location.pincode) && (
            <div className="mt-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600">
              Active custom zone: <strong>{resolveLocation(location.pincode).pincode}</strong>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
