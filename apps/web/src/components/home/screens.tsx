"use client";

import {
  AppCard,
  AppRow,
  Fab,
  Glyph,
  MICRO,
  NavBar,
  ScreenHead,
  SCREEN_TOP,
  Squish,
} from "@/components/home/phone";
import { perServing, previewFor } from "@/lib/region-preview";
import { useRegion } from "@/lib/use-region";

/*
 * The five screens on the home page, drawn as the app draws them.
 *
 * The arithmetic on screen holds: one budget is declared here, the entries are
 * the region's own dishes, and everything else — what is left, the ring's
 * sweep, the macro grams — is worked out from those two. Somebody will check.
 *
 * Every screen is one flex column the height of the display, so nothing
 * scrolls and nothing is cut off mid-row. If a screen stops fitting, something
 * on it has to go, which is the rule the app is built under too.
 */

/** The day's allowance. One number, read by all five screens. */
const BUDGET = 2100;

/** A 2,100 kcal day's macro targets, in grams. */
const TARGETS = { carbs: 236, fat: 65, protein: 116 };

const KCAL_PER_GRAM = { carbs: 4, fat: 9, protein: 4 };

/** Half the energy from carbs, a fifth from protein, the rest fat. */
const SPLIT = { carbs: 0.5, fat: 0.28, protein: 0.22 };

function day(rows: readonly { kcal: number }[]) {
  const eaten = rows.reduce((sum, row) => sum + row.kcal, 0);

  return {
    eaten,
    left: BUDGET - eaten,
    macros: {
      carbs: Math.round((eaten * SPLIT.carbs) / KCAL_PER_GRAM.carbs),
      fat: Math.round((eaten * SPLIT.fat) / KCAL_PER_GRAM.fat),
      protein: Math.round((eaten * SPLIT.protein) / KCAL_PER_GRAM.protein),
    },
  };
}

/* ------------------------------------------------------------------ Today */

type WeekCell = {
  day: number;
  initial: string;
  mark?: "over" | "under";
  today?: boolean;
};

const WEEK: WeekCell[] = [
  { day: 4, initial: "M", mark: "under" },
  { day: 5, initial: "T", mark: "under" },
  { day: 6, initial: "W", mark: "over" },
  { day: 7, initial: "T", mark: "under" },
  { day: 8, initial: "F", mark: "under", today: true },
  { day: 9, initial: "S" },
  { day: 10, initial: "S" },
];

const MARK_TINT = { over: "bg-kaya", under: "bg-pandan" } as const;

/** How much of the day is spent. */
function CalorieRing({ eaten }: { eaten: number }) {
  const size = 98;
  const thickness = 10;
  const radius = (size - thickness) / 2;
  const length = 2 * Math.PI * radius;
  const swept = Math.min(1, eaten / BUDGET);

  return (
    <div className="relative mx-auto" style={{ height: size, width: size }}>
      <svg height={size} viewBox={`0 0 ${size} ${size}`} width={size}>
        <circle
          cx={size / 2}
          cy={size / 2}
          fill="none"
          r={radius}
          stroke="var(--surface-sunk)"
          strokeWidth={thickness}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          fill="none"
          r={radius}
          stroke="var(--pandan)"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - swept)}
          strokeWidth={thickness}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>

      <span className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-[23px] font-extrabold leading-none text-heading">
          {(BUDGET - eaten).toLocaleString("en-US")}
        </span>
        <span className="mt-1 font-sans text-[8px] font-extrabold tracking-[0.1em] text-muted">
          KCAL LEFT
        </span>
      </span>
    </div>
  );
}

function MacroBar({
  grams,
  label,
  target,
  tint,
}: {
  grams: number;
  label: string;
  target: number;
  tint: string;
}) {
  return (
    <div className="mt-2">
      <div className="flex items-baseline justify-between leading-none">
        <span className="font-sans text-[11px] font-extrabold text-ink">
          {label}
        </span>
        <span className="font-sans text-[10.5px] font-bold text-muted">
          {grams}/{target}g
        </span>
      </div>
      <div className="mt-1 h-[6px] overflow-hidden rounded-pill bg-surface-sunk">
        <div
          className={`h-full rounded-pill ${tint}`}
          style={{
            width: `${Math.min(100, (grams / target) * 100)}%`,
          }}
        />
      </div>
    </div>
  );
}

export function TodayScreen() {
  const { log } = previewFor(useRegion().region);
  const { eaten, macros } = day(log.rows);

  return (
    <div className={`flex h-full flex-col ${SCREEN_TOP}`}>
      <div className="flex flex-1 flex-col gap-2.5 px-3.5 pt-1">
        <ScreenHead
          leading={
            <span className="flex h-8 w-8 items-center justify-center rounded-[12px] bg-surface shadow-[0_3px_0_var(--line)]">
              <Glyph
                className="h-[17px] w-[17px]"
                src="/dishes/phone/calendar-view.webp"
              />
            </span>
          }
          title="Today"
          trailing={
            <span className="flex items-center gap-1 rounded-pill bg-kaya-soft px-2.5 py-1.5">
              <Glyph
                className="h-[15px] w-[15px]"
                src="/dishes/phone/flame-burn.webp"
              />
              <span className="font-sans text-[11px] font-extrabold leading-none text-ink">
                12 day streak
              </span>
            </span>
          }
        />

        <div className="flex gap-1.5">
          {WEEK.map((cell, index) => {
            const on = Boolean(cell.today);
            const ahead = index > 4;

            return (
              <Squish
                key={cell.day}
                className={`flex flex-1 flex-col items-center gap-0.5 rounded-[13px] py-1.5 ${
                  on ? "bg-pandan" : "bg-surface"
                } ${ahead ? "opacity-40" : ""}`}
                depth={3}
                slab={on ? "var(--pandan-deep)" : "var(--line)"}
              >
                <span
                  className={`font-sans text-[9px] font-extrabold leading-tight ${
                    on ? "text-on-fill/80" : "text-faint"
                  }`}
                >
                  {cell.initial}
                </span>
                <span
                  className={`font-display text-[15px] font-extrabold leading-none ${
                    on ? "text-on-fill" : "text-ink"
                  }`}
                >
                  {cell.day}
                </span>
                <span
                  className={`h-1 w-1 rounded-full ${
                    on
                      ? "bg-on-fill"
                      : cell.mark
                        ? MARK_TINT[cell.mark]
                        : "bg-transparent"
                  }`}
                />
              </Squish>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <AppCard className="h-full px-3 pb-3.5 pt-3">
            <CalorieRing eaten={eaten} />
            <MacroBar
              grams={macros.carbs}
              label="Carbs"
              target={TARGETS.carbs}
              tint="bg-kaya"
            />
            <MacroBar
              grams={macros.protein}
              label="Protein"
              target={TARGETS.protein}
              tint="bg-hibiscus"
            />
            <MacroBar
              grams={macros.fat}
              label="Fat"
              target={TARGETS.fat}
              tint="bg-teh"
            />
          </AppCard>

          <div className="flex flex-col gap-2.5">
            {/* The tank IS the card: one silhouette, filling up. Not so full that
                the water cuts through its name. */}
            <AppCard className="relative h-[88px] overflow-hidden p-0">
              <span className="absolute inset-x-0 bottom-0 top-[35%] overflow-hidden">
                <span className="block h-full w-full rounded-t-[50%_9px] bg-water" />
              </span>
              <span className="absolute inset-0 flex flex-col justify-between px-3 py-2.5 text-[#1c2321]">
                <span className="flex items-center gap-1 font-display text-[13px] font-extrabold leading-none text-ink">
                  <Glyph className="h-[15px] w-[15px]" src="/dishes/phone/water-drop.webp" />
                  <span className="flex-1">Water</span>
                  <Glyph className="h-[14px] w-[14px]" src="/dishes/phone/plus.webp" />
                </span>
                <span>
                  <span className="block font-display text-[19px] font-extrabold leading-none">
                    1,300 <span className="text-[12px]">ml</span>
                  </span>
                  <span className="mt-1 block font-sans text-[10px] font-extrabold leading-none">
                    Goal 2,000 ml
                  </span>
                </span>
              </span>
            </AppCard>

            <div className="flex-1">
              <AppCard className="flex h-full flex-col justify-between px-3 py-2.5">
                <span className="flex items-center gap-1 font-display text-[13px] font-extrabold leading-none text-ink">
                  <Glyph className="h-[16px] w-[16px]" src="/dishes/phone/running-shoe.webp" />
                  Activity
                </span>
                <span className="font-display text-[19px] font-extrabold leading-none text-heading">
                  8,426{" "}
                  <span className="font-sans text-[11px] text-muted">steps</span>
                </span>
                <span className="flex h-[30px] items-center justify-center gap-1.5 rounded-[11px] border-2 border-pandan-soft-line font-display text-[12px] font-extrabold text-pandan-deep">
                  <Glyph className="h-[14px] w-[14px]" src="/dishes/phone/dumbbell.webp" />
                  Workouts
                </span>
              </AppCard>
            </div>
          </div>
        </div>

        <AppCard className="flex flex-col gap-2 px-3.5 pb-3 pt-3">
          <span className="font-display text-[15px] font-extrabold leading-none text-heading">
            Your day
          </span>
          {log.rows.map((row) => (
            <AppRow
              key={row.title}
              className="border-t border-line pt-2"
              detail={row.detail}
              icon={row.icon}
              small
              title={row.title}
              value={String(row.kcal)}
            />
          ))}
        </AppCard>
      </div>

      <Fab />
      <NavBar active="Today" />
    </div>
  );
}

/* ------------------------------------------------------- The log sheet */

const TILES = [
  {
    fill: "bg-pandan-soft",
    icon: "/dishes/phone/camera.webp",
    label: "Snap",
    slab: "var(--pandan-soft-line)",
  },
  {
    fill: "bg-kaya-soft",
    icon: "/dishes/phone/sparkle.webp",
    label: "Describe",
    slab: "var(--kaya-soft-line)",
  },
  {
    fill: "bg-surface-sunk",
    icon: "/dishes/phone/search.webp",
    label: "Search",
    slab: "var(--line-strong)",
  },
];

/** The three ways in. The one whose panel is open is pressed flat. */
function QuickActions({ open }: { open: string }) {
  return (
    <div className="flex gap-2">
      {TILES.map((tile) => {
        const on = tile.label === open;

        return (
          <Squish
            key={tile.label}
            className={`flex flex-1 flex-col items-center justify-center gap-1.5 rounded-[16px] py-2.5 ${
              tile.fill
            } ${on ? "border-[2.5px] border-ink" : ""}`}
            depth={on ? 0 : 4}
            slab={tile.slab}
          >
            <Glyph className="h-[22px] w-[22px]" src={tile.icon} />
            <span className="font-sans text-[10px] font-extrabold text-ink">
              {tile.label}
            </span>
          </Squish>
        );
      })}
    </div>
  );
}

/**
 * The sheet, and the day it came up over.
 *
 * The day behind is the heading and nothing else — a sheet this tall covers the
 * rest of it, and drawing a screen nobody can see would be two screens to keep
 * in step for the sake of 40 pixels.
 */
function LogSheet({
  children,
  left,
}: {
  children: React.ReactNode;
  left: number;
}) {
  return (
    <div className="relative h-full">
      <div className={`px-4 pt-1 ${SCREEN_TOP}`}>
        <ScreenHead title="Today" />
      </div>

      <span className="absolute inset-0 bg-[#0c1310]/55" />

      <div className="absolute inset-x-0 bottom-0 top-[72px] flex flex-col gap-3 rounded-t-[28px] bg-surface px-4 pb-4 pt-2.5">
        <span className="mx-auto h-1 w-9 rounded-pill bg-line-strong" />

        <div className="flex items-baseline justify-between gap-2">
          <span className="font-display text-[18px] font-extrabold text-heading">
            Log a dish
          </span>
          <span className="font-sans text-[12px] font-bold text-muted">
            {left.toLocaleString("en-US")} kcal left
          </span>
        </div>

        {children}
      </div>
    </div>
  );
}

export function SnapScreen() {
  const { log, scan } = previewFor(useRegion().region);
  const { left } = day(log.rows);

  return (
    <LogSheet left={left}>
      <QuickActions open="Snap" />

      <div className="mx-auto flex gap-1 rounded-pill bg-canvas p-1">
        {["Meal", "Barcode"].map((tab, index) => (
          <span
            key={tab}
            className={`rounded-pill px-4 py-1 font-sans text-[12px] font-extrabold ${
              index === 0
                ? "bg-surface text-ink shadow-[0_2px_0_var(--line)]"
                : "text-muted"
            }`}
          >
            {tab}
          </span>
        ))}
      </div>

      <div
        className="relative h-[208px] overflow-hidden rounded-[20px] bg-surface-sunk"
      >
        <span className="absolute inset-0 flex items-center justify-center">
          <Glyph className="h-[100px] w-[100px]" src={scan.icon} />
        </span>

        {[
          "left-3 top-3 border-l-2 border-t-2 rounded-tl-[8px]",
          "right-3 top-3 border-r-2 border-t-2 rounded-tr-[8px]",
          "bottom-3 left-3 border-b-2 border-l-2 rounded-bl-[8px]",
          "bottom-3 right-3 border-b-2 border-r-2 rounded-br-[8px]",
        ].map((corner) => (
          <span
            key={corner}
            className={`absolute h-5 w-5 border-pandan ${corner}`}
          />
        ))}
      </div>

      <div
        className="flex items-center gap-2 rounded-[16px] bg-pandan-soft px-3 py-2.5"
      >
        <Glyph className="h-[18px] w-[18px]" src="/dishes/phone/sparkle.webp" />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 font-sans text-[13px] font-extrabold leading-tight text-ink">
            Looks like {scan.dish}
          </span>
          <span className="block truncate font-sans text-[11.5px] text-body">
            {scan.portion} · {scan.kcal} kcal
          </span>
        </span>
        <span className="shrink-0 font-sans text-[12px] font-extrabold text-pandan-deep">
          92%
        </span>
      </div>

      <div className="mt-auto flex justify-center">
        <span className="flex h-[58px] w-[58px] items-center justify-center rounded-full border-[3px] border-line-strong">
          <span className="h-[44px] w-[44px] rounded-full bg-pandan shadow-[0_3px_0_var(--color-pandan-deep)]" />
        </span>
      </div>
    </LogSheet>
  );
}

export function DescribeScreen() {
  const { describe, log } = previewFor(useRegion().region);
  const { left } = day(log.rows);

  return (
    <LogSheet left={left}>
      <QuickActions open="Describe" />

      <p className="rounded-[18px] bg-canvas px-3 py-2.5 font-sans text-[13px] leading-[1.45] text-ink">
        {describe.sentence}
      </p>

      <div
        className="flex items-center gap-2"
      >
        <Glyph className="h-[17px] w-[17px]" src="/dishes/phone/sparkle.webp" />
        <span className="font-sans text-[12px] font-extrabold text-pandan-deep">
          {describe.rows.length} ingredients, {describe.servings} servings
        </span>
      </div>

      <div className="flex flex-col gap-4">
        {describe.rows.map((row) => (
          <AppRow
            key={row.title}
            detail={row.detail}
            icon={row.icon}
            title={row.title}
            value={String(row.kcal)}
          />
        ))}
      </div>

      <div className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-3">
        <div>
          <div className="font-display text-[22px] font-extrabold leading-none text-ink">
            {perServing(describe)}
          </div>
          <div className={`${MICRO} mt-1`}>kcal a serving</div>
        </div>
        <span className="flex h-[44px] items-center rounded-[16px] bg-pandan px-5 font-display text-[15px] font-extrabold text-on-fill shadow-[0_4px_0_var(--color-pandan-deep)]">
          Add
        </span>
      </div>
    </LogSheet>
  );
}

/* ---------------------------------------------------------------- Recipes */

/**
 * "4 servings, 9 ingredients, 272 kcal each", taken apart. How many things
 * went in matters when you are cooking it, not when you are picking it off a
 * shelf, so the card has no place for it.
 */
function onTheShelf(detail: string) {
  const [servings, , each] = detail.split(", ");
  return { kcal: each?.replace(" each", "") ?? "", servings };
}

/**
 * The food somebody wrote themselves, on the shelf the app keeps it on. The
 * plus on each card is the argument: a pot written down once is one tap from
 * the day, for as long as it is cooked.
 */
export function RecipesScreen() {
  const { recipes } = previewFor(useRegion().region);

  return (
    <div className={`flex h-full flex-col ${SCREEN_TOP}`}>
      <div className="flex flex-1 flex-col gap-3 px-3.5 pt-1">
        <ScreenHead
          title="Recipes"
          trailing={
            <span className="flex gap-1.5">
              {["/dishes/phone/search.webp", "/dishes/phone/plus.webp"].map((src) => (
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-[12px] bg-pandan shadow-[0_3px_0_var(--color-pandan-deep)]"
                  key={src}
                >
                  <Glyph className="h-[15px] w-[15px]" src={src} />
                </span>
              ))}
            </span>
          }
        />

        <div className="flex rounded-[15px] bg-surface-sunk p-1">
          {["Mine", "Community"].map((tab, index) => (
            <span
              className={`flex-1 rounded-[12px] py-2 text-center font-sans text-[12px] font-extrabold leading-none ${
                index === 0 ? "bg-surface text-ink" : "text-muted"
              }`}
              key={tab}
            >
              {tab}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-x-2.5 gap-y-3.5">
          {recipes.map((recipe) => {
            const { kcal, servings } = onTheShelf(recipe.detail);

            return (
              <div key={recipe.title}>
                <span className="relative flex h-[118px] items-center justify-center rounded-[18px] bg-surface shadow-[0_4px_0_var(--line)]">
                  <Glyph className="h-[92px] w-[92px]" src={recipe.icon} />
                  <span className="absolute bottom-1.5 right-1.5 rounded-pill bg-[#1c2321] px-2 py-1 font-sans text-[10px] font-extrabold leading-none text-white">
                    {kcal}
                  </span>
                </span>
                <span className="mt-2 flex items-start gap-1.5">
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 font-sans text-[13px] font-extrabold leading-tight text-ink">
                      {recipe.title}
                    </span>
                    <span className="block font-sans text-[11px] leading-tight text-muted">
                      {servings}
                    </span>
                  </span>
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[10px] bg-pandan shadow-[0_3px_0_var(--color-pandan-deep)]">
                    <Glyph className="h-[12px] w-[12px]" src="/dishes/phone/plus.webp" />
                  </span>
                </span>
              </div>
            );
          })}

          <span
            className="flex h-[118px] flex-col items-center justify-center gap-2 rounded-[18px] border-2 border-dashed border-line-strong font-sans text-[12px] font-extrabold leading-none text-pandan-deep"
          >
            <Glyph className="h-[20px] w-[20px]" src="/dishes/phone/plus.webp" />
            New recipe
          </span>
        </div>
      </div>

      <NavBar active="Recipes" />
    </div>
  );
}

/* ----------------------------------------------------------------- Trends */

/** Seven days that average 1,828 kcal, which is the figure printed above them. */
const WEEK_KCAL = [
  { kcal: 2210, label: "Sat" },
  { kcal: 1668, label: "Sun" },
  { kcal: 1690, label: "Mon" },
  { kcal: 1980, label: "Tue" },
  { kcal: 2262, label: "Wed" },
  { kcal: 1552, label: "Thu" },
  { kcal: 1434, label: "Fri" },
];

const AVERAGE = Math.round(
  WEEK_KCAL.reduce((sum, one) => sum + one.kcal, 0) / WEEK_KCAL.length,
);

/** The chart's box, and the calories its top and bottom stand for. */
const CHART = { bottom: 1200, height: 128, top: 2400, width: 236 };

const chartX = (index: number) => 14 + (index * (CHART.width - 28)) / (WEEK_KCAL.length - 1);
const chartY = (kcal: number) =>
  CHART.height * (1 - (kcal - CHART.bottom) / (CHART.top - CHART.bottom));

const LINE = WEEK_KCAL.map(
  ({ kcal }, index) => `${chartX(index).toFixed(1)} ${chartY(kcal).toFixed(1)}`,
).join("L");

const SHARES = [
  { label: "Carbs", share: 44, tint: "bg-kaya" },
  { label: "Protein", share: 20, tint: "bg-hibiscus" },
  { label: "Fat", share: 36, tint: "bg-teh" },
];

export function TrendsScreen() {
  return (
    <div className={`flex h-full flex-col ${SCREEN_TOP}`}>
      <div className="flex flex-1 flex-col gap-3 px-3.5 pt-1">
        <ScreenHead
          title="Trends"
          trailing={
            <span className="flex gap-0.5 rounded-[14px] bg-surface-sunk p-1">
              {["7D", "30D", "1Y"].map((range, index) => (
                <span
                  key={range}
                  className={`rounded-[11px] px-2.5 py-1.5 font-sans text-[11px] font-extrabold leading-none ${
                    index === 0
                      ? "bg-surface text-ink shadow-[0_2px_0_var(--line)]"
                      : "text-muted"
                  }`}
                >
                  {range}
                </span>
              ))}
            </span>
          }
        />

        <AppCard className="p-3.5">
          <span className="inline-flex rounded-[13px] bg-surface-sunk p-1">
            {["Calories", "Protein"].map((metric, index) => (
              <span
                className={`rounded-[10px] px-3.5 py-1.5 font-sans text-[11px] font-extrabold leading-none ${
                  index === 0
                    ? "bg-surface text-ink shadow-[0_2px_0_var(--line)]"
                    : "text-muted"
                }`}
                key={metric}
              >
                {metric}
              </span>
            ))}
          </span>

          <div className="mt-3 flex items-center justify-between">
            <span className="font-display text-[25px] font-extrabold leading-none text-heading">
              {AVERAGE.toLocaleString("en-US")}{" "}
              <span className="font-sans text-[12px] text-muted">kcal a day</span>
            </span>
            <span className="flex items-center gap-1 rounded-pill bg-pandan-soft px-2 py-1">
              <Glyph
                className="h-[13px] w-[13px]"
                src="/dishes/phone/trend-down.webp"
              />
              <span className="font-sans text-[11px] font-extrabold leading-none text-pandan-deep">
                {BUDGET - AVERAGE} under
              </span>
            </span>
          </div>

          <svg
            className="mt-3 w-full overflow-visible"
            viewBox={`0 0 ${CHART.width} ${CHART.height + 18}`}
          >
            <defs>
              <linearGradient id="trend-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="var(--pandan)" stopOpacity=".3" />
                <stop offset="1" stopColor="var(--pandan)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <g>
              <path
                d={`M${LINE}L${chartX(6)} ${CHART.height}L${chartX(0)} ${CHART.height}Z`}
                fill="url(#trend-fill)"
              />
              <path
                d={`M${LINE}`}
                fill="none"
                stroke="var(--pandan)"
                strokeLinejoin="round"
                strokeWidth="2.6"
              />
              {WEEK_KCAL.map(({ kcal, label }, index) => (
                <circle
                  cx={chartX(index)}
                  cy={chartY(kcal)}
                  fill={index === 6 ? "var(--pandan-deep)" : "var(--surface)"}
                  key={label}
                  r={index === 6 ? 4.4 : 3.4}
                  stroke={kcal > BUDGET ? "var(--kaya)" : "var(--pandan)"}
                  strokeWidth={index === 6 ? 0 : 2.4}
                />
              ))}
            </g>
            <path
              d={`M0 ${chartY(BUDGET)}H${CHART.width}`}
              stroke="var(--faint)"
              strokeDasharray="5 5"
              strokeWidth="1.4"
            />
            {WEEK_KCAL.map(({ label }, index) => (
              <text
                className="fill-faint font-sans text-[9.5px] font-extrabold"
                key={label}
                textAnchor="middle"
                x={chartX(index)}
                y={CHART.height + 15}
              >
                {label}
              </text>
            ))}
          </svg>

          <span className="mt-3 flex h-[7px] overflow-hidden rounded-pill">
            {SHARES.map((macro) => (
              <span
                className={macro.tint}
                key={macro.label}
                style={{ width: `${macro.share}%` }}
              />
            ))}
          </span>
          <span className="mt-2.5 flex justify-between">
            {SHARES.map((macro) => (
              <span key={macro.label} className="flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-[2px] ${macro.tint}`} />
                <span className="font-sans text-[10.5px] font-extrabold leading-none text-muted">
                  {macro.label} {macro.share}%
                </span>
              </span>
            ))}
          </span>
        </AppCard>

        <AppCard className="flex items-center gap-2.5 p-3">
          <Glyph
            className="h-[26px] w-[26px]"
            src="/dishes/phone/calendar-view.webp"
          />
          <span className="min-w-0 flex-1">
            <span className="block font-sans text-[13px] font-extrabold leading-tight text-ink">
              Weekly reviews
            </span>
            <span className="block font-sans text-[11px] leading-tight text-muted">
              Every finished week
            </span>
          </span>
          <Glyph
            className="h-[14px] w-[14px]"
            src="/dishes/phone/chevron-right.webp"
          />
        </AppCard>
      </div>

      <NavBar active="Trends" />
    </div>
  );
}
