import type { Query, QueryClient } from '@tanstack/react-query'

/**
 * Every query key in the app.
 *
 * One file, so a mutation invalidating "the day" cannot spell it differently
 * from the query that reads it. That mistake shows up as a screen that
 * silently does not refresh, which looks like a caching bug and is a typo.
 *
 * Keys are scoped to the user even though RLS already scopes the data, so
 * the wrong account cannot read them if the sign-out cache clear regresses.
 */
export const keys = {
  social: (userId: string) => ['social', userId] as const,
  socialRead: (userId: string, name: string, params: object = {}) =>
    ['social', userId, name, params] as const,
  /** Everything under the Groups tab, so a membership change can refresh it all at once. */
  groups: (userId: string) => ['groups', userId] as const,
  groupsRead: (userId: string, name: string, params: object = {}) =>
    ['groups', userId, name, params] as const,
  profile: (userId: string) => ['profile', userId] as const,
  settings: (userId: string) => ['settings', userId] as const,
  mealTimes: (userId: string) => ['meal-times', userId] as const,
  goals: (userId: string) => ['goals', userId] as const,
  subscription: (userId: string) => ['subscription', userId] as const,
  /**
   * What the store says, as against what our own mirror says.
   *
   * A second key rather than a field on the one above, because the two answer
   * at different times: this is the RevenueCat SDK's cached receipt, ready the
   * instant a purchase settles, and `subscription` is the row a webhook writes
   * some seconds later. `useEntitlement` reads both.
   */
  storeEntitlement: (userId: string) => ['store-entitlement', userId] as const,
  /**
   * Every account's store answer, for the one reader with no session to ask
   * with (`storeSaysPaid` in `data/refusals.ts`). Only ever one entry, since
   * the cache is cleared on an account change.
   */
  storeEntitlementAll: () => ['store-entitlement'] as const,
  /**
   * How many of today's scans are left. Keyed by user, not by date: only the
   * server knows which day is the user's, so a key carrying the phone's idea of
   * today goes stale at the wrong midnight for anybody who has flown.
   */
  scanQuota: (userId: string) => ['scan-quota', userId] as const,
  scanExperiment: (userId: string) => ['scan-experiment', userId] as const,
  /**
   * What each plan costs, as the store reports it.
   *
   * Not keyed by user: the price belongs to the device's storefront, not to who
   * is signed in. Refetched rarely, since a price change takes days.
   */
  planPrices: () => ['plan-prices'] as const,

  day: (userId: string, date: string) => ['day', userId, date] as const,
  /**
   * Every day of this account, for the one writer that changes a figure on days
   * it cannot name: a recipe repriced moves every meal logged from it.
   */
  dayAll: (userId: string) => ['day', userId] as const,
  /**
   * Every entry this account tagged with a location, newest first: the food
   * map and the place picker's recent places (README: Meal locations).
   */
  located: (userId: string) => ['located', userId] as const,
  /**
   * Whether any meal is tagged, for Today's map button. Inside `located`, but
   * not refetched for every meal as that is: see `invalidateEatenTotals`.
   */
  locatedAny: (userId: string) => ['located', userId, 'any'] as const,
  /**
   * One week of dots under the strip on Today: eaten, goal and movement per day.
   */
  dayMarks: (userId: string, from: string, to: string) => ['day-marks', userId, from, to] as const,
  /**
   * Every week of them, which is what the write side wants. A logged meal moves
   * one day's dot and a health sync moves seven, and neither mutation knows
   * which week is on screen.
   */
  dayMarksAll: (userId: string) => ['day-marks', userId] as const,
  /**
   * The picture in each day's cell on the month calendar. Its own key because
   * the week strip wants the dots on every swipe while the calendar wants both
   * once a month, but still under the `day-marks` prefix so a logged meal moves
   * the picture as well as the dots.
   */
  dayPlates: (userId: string, from: string, to: string) =>
    ['day-marks', userId, 'plates', from, to] as const,
  streak: (userId: string) => ['streak', userId] as const,
  /** A free account's meal photos the sweep takes in the next fortnight. */
  photoRemovals: (userId: string) => ['photo-removals', userId] as const,

  /**
   * The parts of one scanned plate.
   *
   * Keyed by entry rather than by user. An ingredient list is only asked for
   * from the screen editing that entry, and every write to it has the id.
   */
  entryIngredients: (entryId: string) => ['entry-ingredients', entryId] as const,

  foodSearch: (userId: string, query: string) => ['food-search', userId, query] as const,
  /** Place search text + rounded location bias: never persisted, see `shouldPersistQuery`. */
  placeSearch: (query: string, language: string, nearKey = 'none') =>
    ['place-search', query, language, nearKey] as const,
  food: (id: string) => ['food', id] as const,
  /**
   * What this account has eaten before, newest first, one row per dish. Not
   * under the `day` prefix: it reads across every day, so no single day's
   * invalidation fits. The three writes that change it name it explicitly.
   */
  recentFoods: (userId: string) => ['recent-foods', userId] as const,

  /**
   * One shelf of the recipe list: mine, the RiceCal kitchen, or the community,
   * with whatever is in the search field. The shelf is part of the key because
   * the three are different queries with different ordering and visibility.
   */
  /** `language` because a search also matches the name in it (`recipes.translations`). */
  recipes: (userId: string, shelf: string, query: string, language = 'en') =>
    ['recipes', userId, shelf, query, language] as const,
  /**
   * The prefix of all of them, which is what the write side wants. Publishing a
   * recipe moves it off my shelf onto the community's and saving a copy moves
   * one the other way, and neither mutation knows which shelf is on screen.
   */
  recipesAll: (userId: string) => ['recipes', userId] as const,
  /**
   * How many recipes this account owns, which the free tier caps. Under the
   * shelves' prefix so every write that could change the count already moves
   * it; the literal segment cannot collide with a shelf name.
   */
  recipeCount: (userId: string) => ['recipes', userId, 'count'] as const,
  /**
   * This month's video imports against the allowance. Not under the shelves'
   * prefix: an import moves it, and nothing else that moves a shelf does.
   */
  videoImports: (userId: string) => ['video-imports', userId] as const,
  /** One recipe, asked for by row id inside the app or bearer slug from a shared link. */
  recipe: (reference: string) => ['recipe', reference] as const,
  recipeIngredients: (reference: string) => ['recipe-ingredients', reference] as const,

  weighIns: (userId: string) => ['weigh-ins', userId] as const,

  /**
   * The chart columns for one range of the Trends screen, at one grain. The
   * grain is in the key so a cache persisted by an app that drew weeks on 30d
   * is never laid out on an axis of days.
   */
  trendSeries: (userId: string, range: string, grain: string) =>
    ['trends', userId, range, 'series', grain] as const,
  /** The same range folded to one row: the metric tiles and the footnotes. */
  trendSummary: (userId: string, range: string) => ['trends', userId, range, 'summary'] as const,
  /**
   * The prefix of both, across all three ranges, which is what the write side
   * wants. A logged meal, a glass of water and a weigh-in each move a number on
   * every range, and no mutation knows which one is on screen.
   */
  trendsAll: (userId: string) => ['trends', userId] as const,
  /**
   * The entries behind one tab, newest first, a page at a time. Under the
   * `trends` prefix so every write that invalidates the charts reaches the list
   * too. The literal segment cannot collide with a range name.
   */
  history: (userId: string, metric: string) => ['trends', userId, 'history', metric] as const,

  /**
   * Reviews: the finished weeks or months, and the three reads one story makes
   * of a period. `reviewPeriods` is shared between Trends, the list and a
   * story's comparison chart.
   *
   * `reviewsAll` is for the rare write that reaches back into a period that
   * has ended, such as deleting an old synced workout. A backdated meal can
   * move one too, and the thirty-second stale time already covers that.
   */
  reviewsAll: (userId: string) => ['reviews', userId] as const,
  reviewPeriods: (userId: string, kind: string) => ['reviews', userId, kind, 'periods'] as const,
  reviewSummary: (userId: string, kind: string, start: string) =>
    ['reviews', userId, kind, start, 'summary'] as const,
  reviewSeries: (userId: string, kind: string, start: string) =>
    ['reviews', userId, kind, start, 'series'] as const,
  reviewMeals: (userId: string, kind: string, start: string) =>
    ['reviews', userId, kind, start, 'meals'] as const,

  /**
   * Movement: the same series and summary pair as Trends, plus the two lists
   * the Activity tab needs, a day's sessions and a day's hours.
   *
   * `activitySessions` takes a nullable date because one query serves both the
   * day's list and the whole history. The null is part of the key so the two
   * cannot overwrite each other.
   */
  activityDay: (userId: string, date: string) => ['activity', userId, 'day', date] as const,
  activitySessions: (userId: string, date: string | null) =>
    ['activity', userId, 'sessions', date ?? 'all'] as const,
  /**
   * Every day's movement, and every session list. What the sync invalidates:
   * a pass moves a week of days or a list of sessions, and it does not know
   * which date is on screen. Two prefixes because a phone reads new steps on
   * most foregrounds and a new workout on few.
   */
  activityDays: (userId: string) => ['activity', userId, 'day'] as const,
  activitySessionsAll: (userId: string) => ['activity', userId, 'sessions'] as const,
  /** The prefix of both. */
  activityAll: (userId: string) => ['activity', userId] as const,
  /** Keyed by session, since it is only asked for by id. */
  activitySession: (id: string) => ['activity-session', id] as const,
  healthConnection: (userId: string) => ['health-connection', userId] as const,

  /**
   * Workouts the user logged. Everything under one prefix, because saving a
   * workout moves the history list, a day's list on Today, the weekly bars,
   * the streak, every record and every exercise's history at once, and the
   * save does not know which of them is on screen.
   */
  workoutsAll: (userId: string) => ['workouts', userId] as const,
  workouts: (userId: string) => ['workouts', userId, 'list'] as const,
  workoutsOn: (userId: string, date: string) => ['workouts', userId, 'day', date] as const,
  workoutsOnWithRecords: (userId: string, date: string) =>
    ['workouts', userId, 'day', date, 'records'] as const,
  workout: (userId: string, id: string) => ['workouts', userId, 'one', id] as const,
  workoutOverview: (userId: string) => ['workouts', userId, 'overview'] as const,
  /**
   * `dayIds`, not the `dates` it was when it held a count per day: the cache
   * is persisted, and a phone updating would rehydrate counts into code that
   * reads ids.
   */
  workoutDates: (userId: string, from: string, to: string) =>
    ['workouts', userId, 'dayIds', from, to] as const,
  workoutWeeks: (userId: string, weeks: number) => ['workouts', userId, 'weeks', weeks] as const,
  workoutMonths: (userId: string, months: number | null) =>
    ['workouts', userId, 'months', months] as const,
  /**
   * Workouts on the Trends screen, one range at a time. Under `workouts`, not
   * `trends`: a saved, edited or imported workout invalidates `workoutsAll`,
   * and a meal does not move them.
   */
  trendWorkouts: (userId: string, range: string, grain: string) =>
    ['workouts', userId, 'trend', range, 'series', grain] as const,
  trendWorkoutSummary: (userId: string, range: string) =>
    ['workouts', userId, 'trend', range, 'summary'] as const,
  latestWorkouts: (userId: string, limit: number) => ['workouts', userId, 'latest', limit] as const,
  /** A review's training, under `workouts` so a saved workout reaches it. */
  reviewWorkouts: (userId: string, kind: string, start: string) =>
    ['workouts', userId, 'review', kind, start] as const,
  reviewWorkoutRecords: (userId: string, kind: string, start: string) =>
    ['workouts', userId, 'review', kind, start, 'records'] as const,
  reviewWorkoutPeriods: (userId: string, kind: string) =>
    ['workouts', userId, 'review-periods', kind] as const,
  exerciseTotals: (userId: string, from: string, to: string) =>
    ['workouts', userId, 'exercise-totals', from, to] as const,
  exerciseBests: (userId: string, exerciseId: string | null) =>
    ['workouts', userId, 'bests', exerciseId ?? 'all'] as const,
  exerciseHistory: (userId: string, exerciseId: string) =>
    ['workouts', userId, 'history', exerciseId] as const,
  exerciseRepBests: (userId: string, exerciseId: string) =>
    ['workouts', userId, 'rep-bests', exerciseId] as const,
  lastSets: (userId: string, exerciseIds: string) =>
    ['workouts', userId, 'last-sets', exerciseIds] as const,
  /** Not under `workouts`: a saved workout does not change a routine's plan. */
  routines: (userId: string) => ['routines', userId] as const,
  customExercises: (userId: string) => ['custom-exercises', userId] as const,

  photo: (path: string, shareSlug?: string) => ['photo', path, shareSlug ?? 'visible'] as const,
} as const

/**
 * Everything worked out from what was eaten, after a write that changed it: the
 * trend charts on all three ranges and the dots under the week strip. The day
 * itself is the caller's, since only it knows which days moved.
 *
 * Movement is not on the list. It was, for the Activity tab's balance, which
 * read what was eaten; that tab is retired, and what is left under `activity`
 * is the health store's days and sessions, which a meal cannot move. Every
 * log, edit and delete refetched both for Today.
 */
export function invalidateEatenTotals(queryClient: QueryClient, userId: string): void {
  queryClient.invalidateQueries({ queryKey: keys.trendsAll(userId) })
  queryClient.invalidateQueries({ queryKey: keys.dayMarksAll(userId) })
  // The food map adds up the same calories by place, and any write can move
  // one onto the map, off it, or to another day. Whether there is a map at all
  // changes only with a location, so the writes that touch one say so
  // themselves (`locatedAny`). It was asked again after every meal.
  queryClient.invalidateQueries({ queryKey: keys.located(userId), exact: true })
  // Food also moves the lists' "logged today" count.
  invalidateGroupBoards(queryClient, userId, { lists: true })
}

/** The reads a meal's own post is drawn from on the screens pushed over the tabs. */
const ENTRY_POST_READS = new Set(['social_profile_posts', 'social_post', 'entry'])

/**
 * Whether every screen reading a query is behind another one. A hook says so
 * on each of its observers (`meta.shown`: the feed in `useSocialPages`, a
 * chat in `useGroupThread`); a read that says nothing is taken to be in front.
 */
const behindAnotherScreen = (query: Query): boolean =>
  query.observers.every((observer) => observer.options.meta?.shown === false)

const feedBehindAnotherTab = (query: Query): boolean =>
  query.queryKey[2] === 'social_feed' && behindAnotherScreen(query)

/** `useSocialEntry` without the entry: "is this meal on the feed?" */
const asksOnlyForPost = (query: Query): boolean =>
  query.queryKey[2] === 'entry' &&
  (query.queryKey[3] as { postOnly?: boolean } | undefined)?.postOnly === true

const chatBehindAnotherScreen = (query: Query): boolean =>
  query.queryKey[2] === 'group_messages' && behindAnotherScreen(query)

/**
 * A meal was logged or changed, and its post on the feed, if it has one, with
 * it. The screens showing that post refetch, the feed among them when it is
 * the tab in front: a scan can finish, and publish, after its sheet has closed
 * over the Feed tab. A feed behind another tab is only marked stale, as is the
 * viewer's own profile at its head, and the tab refetches a stale feed when it
 * is next shown.
 *
 * This was every social read: the tab stays mounted once visited, so each meal
 * logged and each portion changed on Today refetched every loaded page of the
 * feed behind it, as each workout saved once did.
 *
 * `edited` for a change to a meal already logged. The food page asks whether
 * the meal has a post (`postOnly`), and only logging a meal, sharing it or
 * deleting it can change that, so an edit leaves the answer alone. It was asked
 * again after every portion tap.
 */
export function invalidateEntryPosts(
  queryClient: QueryClient,
  userId: string,
  { edited = false }: { edited?: boolean } = {},
): Promise<void> {
  queryClient.invalidateQueries({
    queryKey: keys.social(userId),
    predicate: (query) => query.queryKey[2] === 'social_profile' || feedBehindAnotherTab(query),
    refetchType: 'none',
  })
  return queryClient.invalidateQueries({
    queryKey: keys.social(userId),
    predicate: (query) =>
      (ENTRY_POST_READS.has(String(query.queryKey[2])) && !(edited && asksOnlyForPost(query))) ||
      (query.queryKey[2] === 'social_feed' && !feedBehindAnotherTab(query)),
  })
}

/**
 * The group reads drawn from the diary, the workouts and the recipes as they
 * are now, the chat's + picker of the viewer's own food posts among them.
 */
const GROUP_LIVE_READS = new Set([
  'group_board',
  'group_messages',
  'group_chat_summary',
  'recent_food_posts',
])

/**
 * A group board reads the diary and the workouts live, so a meal or a workout
 * logged, edited or deleted, a synced health workout or a repriced recipe
 * shows on the viewer's own row without waiting for the board's next poll.
 * The chat's cards, and what a shared thing's message says (a reply's quote,
 * the chat bar), read them live too. Only the reads on screen refetch; the
 * rest are marked stale. A chat under the meal opened from its card is only
 * marked stale and reads again when it is shown (`useGroupThread`): left to its
 * three-minute poll it came back with the figure from before the edit, and
 * refetched on each write it reread its page once per portion tap. `lists`
 * also refreshes the group list, whose "logged today" counts food and nothing
 * else.
 */
export function invalidateGroupBoards(
  queryClient: QueryClient,
  userId: string,
  { lists = false }: { lists?: boolean } = {},
): void {
  const listBehindAnotherScreen = (query: Query) =>
    lists && query.queryKey[2] === 'my_groups' && behindAnotherScreen(query)
  queryClient.invalidateQueries({
    queryKey: keys.groups(userId),
    predicate: (query) => chatBehindAnotherScreen(query) || listBehindAnotherScreen(query),
    refetchType: 'none',
  })
  queryClient.invalidateQueries({
    queryKey: keys.groups(userId),
    predicate: (query) =>
      (GROUP_LIVE_READS.has(String(query.queryKey[2])) && !chatBehindAnotherScreen(query)) ||
      (lists && query.queryKey[2] === 'my_groups' && !behindAnotherScreen(query)),
  })
}

/**
 * Takes somebody just blocked out of everything but the social feed, which each
 * caller clears itself.
 *
 * The boards and chats are cleared rather than marked stale, or going back to
 * one drew the blocked person again until its refetch landed.
 */
export async function clearBlockedAuthor(queryClient: QueryClient, userId: string): Promise<void> {
  queryClient.invalidateQueries({ queryKey: keys.recipesAll(userId) })
  queryClient.invalidateQueries({ queryKey: ['recipe'] })
  const live = (query: Query) =>
    query.queryKey[2] === 'group_board' ||
    query.queryKey[2] === 'group_messages' ||
    query.queryKey[2] === 'group_chat_summary'
  await queryClient.cancelQueries({ queryKey: keys.groups(userId), predicate: live })
  await queryClient.resetQueries({ queryKey: keys.groups(userId), predicate: live })
  queryClient.invalidateQueries({
    queryKey: keys.groups(userId),
    predicate: (query) => !live(query),
  })
}
