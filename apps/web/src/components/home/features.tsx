import type { CSSProperties } from "react";

import { PhoneFrame } from "@/components/home/phone";
import {
  DescribeScreen,
  RecipesScreen,
  SnapScreen,
  TodayScreen,
  TrendsScreen,
} from "@/components/home/screens";

/** `step` is how far down the row each one stands: a shallow arc. */
const SCREENS = [
  { line: "What you ate and what is left.", screen: TodayScreen, step: 72, title: "Today" },
  { line: "Point the camera at the plate.", screen: SnapScreen, step: 24, title: "Snap" },
  { line: "Or say it in your own words.", screen: DescribeScreen, step: 0, title: "Describe" },
  { line: "Save what you cook.", screen: RecipesScreen, step: 24, title: "Recipes" },
  { line: "See how the week went.", screen: TrendsScreen, step: 72, title: "Trends" },
];

/**
 * The app, five screens side by side. What a reader wants before installing is
 * to see what the thing looks like, so all of it is on show at once and nothing
 * turns by itself. Narrower than the row, it scrolls.
 */
export function Features() {
  return (
    <section className="section" id="tour">
      <div className="leaf overflow-hidden pt-12 pb-10 md:mx-5 md:rounded-[36px] md:pt-20 md:pb-16">
        <div className="mx-auto max-w-[1400px]">
          <h2 className="px-[18px] md:px-10">See it work</h2>

          <ul
            aria-label="Screens from the app"
            className="mt-8 flex snap-x snap-proximity gap-6 overflow-x-auto px-[18px] pb-2 [scrollbar-width:none] md:px-10 md:pt-3 xl:-mt-4 xl:justify-between xl:gap-0 xl:overflow-visible"
            // It scrolls on anything narrower than the row, and nothing in it
            // takes focus, so the arrow keys need something to hold.
            tabIndex={0}
          >
            {SCREENS.map(({ line, screen: Screen, step, title }) => (
              <li
                className="shrink-0 snap-center xl:mt-[var(--step)]"
                key={title}
                style={{ "--step": `${step}px` } as CSSProperties}
              >
                {/* A picture of the app: the caption under it is what is read out. */}
                <div aria-hidden className="phone">
                  <PhoneFrame>
                    <Screen />
                  </PhoneFrame>
                </div>
                <h3 className="mt-6">{title}</h3>
                <p className="text-[17px] text-soft">{line}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
