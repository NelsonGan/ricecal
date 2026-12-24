"use client";

import { usePathname, useRouter } from "next/navigation";
import { useId } from "react";

import { EVENTS, track } from "@/lib/analytics";
import {
  isRegion,
  pathAfterRegion,
  REGION_OPTIONS,
  regionPath,
} from "@/lib/regions";
import { useRegion } from "@/lib/use-region";

/**
 * Picking where the reader eats, and going there.
 *
 * Changing the country changes the URL, so the result can be bookmarked or
 * sent to somebody — and the path after the country code is carried across,
 * because somebody reading Malaysia's dish table wants Singapore's dish table
 * rather than its front page.
 *
 * The value shown is `useRegion`'s, so the control never disagrees with the
 * page around it.
 */
export function RegionPicker() {
  const pathname = usePathname();
  const router = useRouter();
  const { locked, region, setRegion } = useRegion();
  const id = useId();

  function handleChange(next: string) {
    if (!isRegion(next)) return;

    setRegion(next);
    track(EVENTS.regionChanged, {
      from: region,
      // Whether the country was already settled by the URL or was the reader's
      // standing preference — the same control, two quite different intents.
      fromLocalisedPage: locked,
      to: next,
    });

    router.push(regionPath(next, pathAfterRegion(pathname)));
  }

  return (
    <div className="flex items-center gap-3">
      <label htmlFor={id}>Food from</label>

      <div className="relative">
        <select
          id={id}
          value={region}
          onChange={(event) => handleChange(event.target.value)}
          className="h-11 appearance-none rounded-[10px] bg-panel pt-0.5 pr-10 pl-4 font-[600] text-fore"
        >
          {REGION_OPTIONS.map((option) => (
            <option key={option.slug} value={option.slug}>
              {option.label}
            </option>
          ))}
        </select>

        {/* The native arrow is dropped above so it can sit inside the box. */}
        <svg
          viewBox="0 0 24 24"
          className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fore"
          fill="none"
          aria-hidden
        >
          <path
            d="m6 9 6 6 6-6"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </div>
  );
}
