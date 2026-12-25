import { PhoneFrame } from "@/components/home/phone";
import {
  DescribeScreen,
  RecipesScreen,
  SnapScreen,
  TodayScreen,
  TrendsScreen,
} from "@/components/home/screens";

const SCREENS = [
  { line: "Point the camera at the plate.", screen: SnapScreen, title: "Snap" },
  { line: "Or say it in your own words.", screen: DescribeScreen, title: "Describe" },
  { line: "What you ate and what is left.", screen: TodayScreen, title: "Today" },
  { line: "Save what you cook.", screen: RecipesScreen, title: "Recipes" },
  { line: "See how the week went.", screen: TrendsScreen, title: "Trends" },
];

/**
 * The app, five screens in a row, in the order a meal goes through them. A wide
 * screen has room for all of them. On a narrower one the row runs off the side
 * rather than shrinking, because a reader wants to see what the thing looks like
 * at a size where it can be read. It is scrolled, and nothing turns by itself.
 */
export function Features() {
  return (
    <section className="section" id="tour">
      <div className="wrap xl:text-center">
        <h2>See it work</h2>
      </div>

      <ul
        aria-label="Screens from the app"
        className="shelf mt-9 gap-7 pb-14 md:mt-12 md:gap-14 xl:justify-center xl:gap-7 xl:[--side:40px]"
        // It scrolls on anything narrower than the row, and nothing in it takes
        // focus, so the arrow keys need something to hold.
        tabIndex={0}
      >
        {SCREENS.map(({ line, screen: Screen, title }) => (
          <li className="shrink-0 snap-start" key={title}>
            <h3>{title}</h3>
            <p className="mb-6 text-soft">{line}</p>
            {/* A picture of the app: the caption over it is what is read out. */}
            <div aria-hidden className="phone">
              <PhoneFrame>
                <Screen />
              </PhoneFrame>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
