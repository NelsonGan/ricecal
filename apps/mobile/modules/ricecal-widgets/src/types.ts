/**
 * What a home screen widget is allowed to know, and the shape it arrives in.
 *
 * A widget process is not the app: a few milliseconds, no session, no network
 * worth relying on and no react-query cache, so everything it draws has to be in
 * shared storage before it wakes up.
 *
 * Two rules shaped it, and they are the same rule from different ends.
 *
 * 1. The widget does no arithmetic. Every bar arrives as a `fraction` already
 *    clamped to 0..1 and every figure as the string to print, or a ring would be
 *    a second implementation of the sum on Today, in another language.
 * 2. The widget does no formatting. `toLocaleString`, the pounds/kilograms
 *    preference and the real minus sign are decided in the app, or native code
 *    would be an English-only copy of `features/progress/units.ts`.
 *
 * The one number the widget reads rather than prints is `water.ml`, because the
 * preset buttons add to it in place. See `WidgetAction`.
 *
 * The same rule covers colour and copy: a widget is handed the palette it draws
 * in (`styles`) and every word it prints (`words`), so the design tokens and the
 * thirteen languages stay in one place.
 */

/** A bar, as the widget draws it: how full, and what to write beside it. */
export type WidgetBar = {
  /** 0..1, clamped in the app. Over budget is a full bar, never a longer one. */
  fraction: number
  /** The figure, already formatted. */
  label: string
}

/** One line of the large widget's meal list. */
export type WidgetEntry = {
  name: string
  /** "640", without the unit: the widget draws "kcal" in its own small type. */
  kcal: string
}

export type WidgetSnapshot = {
  /**
   * Bumped when a field changes shape. The store outlives the build that wrote
   * it, since a widget keeps rendering the last snapshot while the app updates,
   * so native code checks this and draws the placeholder instead.
   */
  version: 1
  /** When the app last wrote this, as milliseconds since the epoch. */
  updatedAt: number
  /**
   * The day the figures describe, `yyyy-MM-dd`, in the phone's own zone. The
   * widget compares it against the current date and shows its placeholder once
   * they differ, so a phone left alone overnight does not present yesterday's
   * total as today's.
   */
  date: string
  /**
   * The palette to draw in, following the app's own choice rather than the
   * system's. `system` means "whatever the phone is doing", which is what a
   * widget does by default anyway.
   */
  theme: 'light' | 'dark' | 'system'
  /**
   * False until onboarding computes a budget. Every widget that draws against
   * one says so instead of drawing a ring around nothing — the same decision
   * Today makes with `targets === null`.
   */
  hasBudget: boolean

  kcal: {
    /** "613", or "148" when over: the sign is in `over`, not in the figure. */
    left: string
    /** "1,847" — what has been eaten. */
    eaten: string
    /** "2,100" — the budget, movement included. */
    budget: string
    /** Eaten against the budget, 0..1. */
    fraction: number
    /** Past the budget. The ring turns and the copy changes; the bar stays full. */
    over: boolean
  }

  macros: {
    carbs: WidgetBar
    protein: WidgetBar
    fat: WidgetBar
  }

  water: {
    /** Millilitres on the day. READ, not printed: the presets add to it. */
    ml: number
    /** The goal in millilitres, for the same reason. */
    goalMl: number
    /** "1,250" */
    label: string
    /** "of 2,000 ml" */
    goalLabel: string
    fraction: number
    /** What the two buttons add. Absent on an old document: 250 and 500. */
    presets?: number[]
  }

  /**
   * Null on an account that has never been weighed, which is not an error: the
   * widget offers to record one instead of drawing an empty chart.
   */
  weight: {
    /** "68.4", in whichever unit the account prefers. */
    value: string
    /** "kg" or "lb". */
    unit: string
    /** "−1.8 kg", with a real minus sign. Empty when nothing has moved. */
    change: string
    /**
     * Whether that change is a gain, which decides the pill's colour. A colour
     * the app owns, like every other verdict here: Trends paints a gain in kaya
     * and a loss in pandan, and the widget could not work it out anyway, since
     * `change` is a formatted string by the time it arrives.
     *
     * Meaningless when `change` is empty, since nothing is drawn then.
     */
    up: boolean
    /**
     * Eight weekly averages, oldest first, each 0..1 against the range they
     * span. The last is the current week and is drawn in pandan.
     *
     * Fewer than eight when the history is shorter. Never more.
     */
    weeks: number[]
  } | null

  /** The day's meals, newest last, capped at what the large widget can show. */
  entries: WidgetEntry[]

  /*
   * Everything below arrived with the Pro widgets. Optional, because the store
   * outlives the build that wrote it: a phone that updated overnight draws the
   * old document until the app is next opened.
   */

  /**
   * Whether the Pro widgets draw. Absent means nobody has worked it out (an old
   * document, or an entitlement check that is offline), which draws them: a lock
   * shown to somebody who has paid is the worse mistake.
   */
  pro?: boolean
  words?: WidgetWords
  styles?: Record<WidgetKind, WidgetStyle>
  bowl?: WidgetBowl
  streak?: WidgetStreak
  rhythm?: WidgetRhythm | null
  plate?: WidgetPlate | null
  /** When today's meals happened, each as 0..1 of the day. */
  meals?: number[]
  calendar?: WidgetCalendar | null
  /** The quick log widget's four doors, in order. */
  actions?: WidgetDoor[]
  /**
   * What replaces the fields above once this day ends, so a phone nobody opened
   * overnight starts the morning on a full budget rather than on "open the app".
   * Good for one day: a second midnight draws the placeholder.
   */
  fresh?: Partial<WidgetSnapshot>
}

/** Every word a widget prints, in the app's language. */
export type WidgetWords = {
  left: string
  over: string
  eaten: string
  /** "of 2,100" */
  ofBudget: string
  /** "1,847 of 2,100 kcal" */
  total: string
  /** "613 kcal left", or over: the corner of the quick log widget. */
  leftLine: string
  kcal: string
  water: string
  ml: string
  weight: string
  weightSpan: string
  carbs: string
  protein: string
  fat: string
  today: string
  verdict: string
  nothingYet: string
  snap: string
  search: string
  logSomething: string
  noBudgetTitle: string
  noBudgetBody: string
  noWeightTitle: string
  noWeightBody: string
  noPlateTitle: string
  noPlateBody: string
  lockedTitle: string
  lockedBody: string
  openTitle: string
  openBody: string
}

/**
 * The colours one widget is drawn in, for one appearance: `#RRGGBB`, or
 * `#RRGGBBAA` where it sits on a coloured card. Worked out from the design
 * tokens by `features/widgets/look.ts`.
 */
export type WidgetColours = {
  surface: string
  track: string
  ink: string
  heading: string
  muted: string
  accent: string
  onAccent: string
  soft: string
  softLine: string
  over: string
  carbs: string
  protein: string
  fat: string
  /** The rice bowl itself, which has to stand off the card and the rice. */
  bowl: string
  /** A day over budget, on a grid of days, and a number on it. */
  overDay: string
  onOverDay: string
  /** The four quick log tiles, fill then outline. */
  tiles: [string, string][]
}

export type WidgetStyle = {
  light: WidgetColours
  dark: WidgetColours
  /** The widget's own choices, such as `show: 'eaten'`. See `look.ts`. */
  options: Record<string, string>
}

export type WidgetBowl = {
  mood: 'sleepy' | 'happy' | 'full' | 'over'
  /** 0..1, how much rice is left in it. */
  fill: number
}

export type WidgetStreak = {
  days: string
  /** "DAY STREAK" */
  caption: string
  /** "Best 21" */
  best: string
  /** The picture beside it, as a key into the art store. */
  art: string
  week: { label: string; state: 'hit' | 'miss' | 'today' | 'ahead' }[]
}

export type WidgetRhythm = {
  title: string
  /** "86% on target" */
  caption: string
  /**
   * Weeks, oldest first, seven days each: -1 not here yet, 0 nothing logged,
   * 1 to 3 inside the budget and how close to it, 4 over.
   */
  weeks: number[][]
}

export type WidgetPlate = {
  name: string
  /** "640 kcal", or the day it was for a plate from before today. */
  detail: string
  /** The dish's drawing, as a key into the art store. */
  art: string
  /**
   * The photograph, which fills the frame where the drawing stands in the middle
   * of it. Empty where there is none, and the drawing is what shows until the
   * photograph has been fetched, or if it never can be.
   */
  photo: string
}

export type WidgetCalendar = {
  title: string
  weekdays: string[]
  /** Whole weeks. A cell outside the month has an empty `day`. */
  cells: { day: string; art: string; state: number; today: boolean }[]
}

export type WidgetDoor = { target: string; art: string; label: string }

/** A picture for the art store: where it is now, and how large a widget needs it. */
export type WidgetArt = {
  key: string
  uri: string
  px: number
  /** Width over height to cut the middle out at. Whole without it. */
  aspect?: number
}

/**
 * Something the user did on the widget that the app still owes the server. A
 * widget cannot reach Supabase, and a `+250` that waited for a round trip would
 * be a button that does nothing for a second and then maybe fails, so the tap
 * writes here and bumps `water.ml` in the snapshot.
 *
 * `at` is the tap rather than the drain, and `date` is the day it belonged to, so
 * a drink logged at 11pm and synced at 8am goes on the night it was drunk.
 */
export type WidgetAction = {
  /** One kind so far. The field is what keeps a second one cheap. */
  type: 'water'
  /** Millilitres added. Always positive: the widget offers no undo. */
  ml: number
  /** `yyyy-MM-dd`, in the phone's zone at the moment of the tap. */
  date: string
  /** Milliseconds since the epoch, for ordering a queue that drained late. */
  at: number
}

/**
 * The widgets this app publishes, in the app's own words. The native side has its
 * own identifiers and `installedWidgets()` translates to these first, because
 * these strings end up in PostHog and a breakdown should not read
 * `RiceCalQuickLogWidgetProvider`.
 */
export type WidgetKind =
  | 'kcal'
  | 'water'
  | 'weight'
  | 'day'
  | 'quick_log'
  | 'today'
  | 'bowl'
  | 'macros'
  | 'streak'
  | 'rhythm'
  | 'plate'
  | 'calendar'
  | 'lock'

export const WIDGET_KINDS: readonly WidgetKind[] = [
  'kcal',
  'water',
  'bowl',
  'macros',
  'streak',
  'weight',
  'day',
  'quick_log',
  'rhythm',
  'plate',
  'today',
  'calendar',
  'lock',
]

/**
 * The widgets a free account keeps: the first two. The native side has the same
 * pair (`isFree`), since a locked widget has to know it is one.
 */
export const FREE_WIDGETS: readonly WidgetKind[] = ['kcal', 'water']
