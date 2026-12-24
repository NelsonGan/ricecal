import { PhoneFrame } from "@/components/home/phone";
import {
  DescribeScreen,
  RecipesScreen,
  SnapScreen,
  TodayScreen,
  TrendsScreen,
} from "@/components/home/screens";

const SCREENS = [
  { line: "What you ate and what is left.", screen: TodayScreen, title: "Today" },
  { line: "Point the camera at the plate.", screen: SnapScreen, title: "Snap" },
  { line: "Or say it in your own words.", screen: DescribeScreen, title: "Describe" },
  { line: "Save what you cook.", screen: RecipesScreen, title: "Recipes" },
  { line: "See how the week went.", screen: TrendsScreen, title: "Trends" },
];

/**
 * The app, five screens side by side. What a reader wants before installing is
 * to see what the thing looks like, so all of it is on show at once and nothing
 * turns by itself. Narrower than the row, it scrolls.
 */
export function Features() {
  return (
    <section className="section" id="tour">
      <div className="wrap">
        <h2>See it work</h2>
      </div>

      <ul
        aria-label="Screens from the app"
        className="wrap mt-8 flex snap-x snap-proximity gap-6 overflow-x-auto pb-2 [scrollbar-width:none] md:mt-12 xl:justify-between xl:gap-0 xl:overflow-visible"
        // It scrolls on anything narrower than the row, and nothing in it takes
        // focus, so the arrow keys need something to hold.
        tabIndex={0}
      >
        {SCREENS.map(({ line, screen: Screen, title }) => (
          <li className="shrink-0 snap-center" key={title}>
            {/* A picture of the app: the caption under it is what is read out. */}
            <div aria-hidden className="phone">
              <PhoneFrame>
                <Screen />
              </PhoneFrame>
            </div>
            <h3 className="mt-5">{title}</h3>
            <p className="text-[17px] text-soft">{line}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
