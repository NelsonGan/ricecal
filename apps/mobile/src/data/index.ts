/**
 * The data layer. Everything the screens read and write goes through here: most
 * to Supabase, and the catalogue to the Cloudflare Worker in front of D1. Three
 * rules hold throughout, and `README.md` has the detail.
 *
 * 1. Screens never compute domain numbers. A calorie total, a macro split and a
 *    day's budget come from views, so the arithmetic is in one place, and it is
 *    the same place a reminder or report job reads.
 * 2. Every mutation is a hook, owning what it invalidates, so a screen never has
 *    to know what its write affects.
 * 3. Reads go through hooks: no screen imports `supabase` directly.
 */

export {
  type ActivityDay,
  type ActivitySession,
  burnedKcal,
  daysAgo,
  type HealthConnection,
  type ManualActivityInput,
  providerFor,
  useActivityDay,
  useActivitySession,
  useActivitySessions,
  useClearDemoActivity,
  useDeleteActivitySession,
  useDisconnectHealth,
  useHealthConnection,
  usePrefetchActivityDays,
  useSaveManualActivity,
} from './activity'
export { dateKey, today } from './client'
export {
  type DayView,
  useAddQueuedWater,
  useAddWater,
  useCachedHistory,
  useDay,
  useDayLog,
  useDayMarks,
  useDayPlates,
  usePrefetchDays,
  useStreak,
} from './day'
export {
  type EntryPatch,
  forgetRefusedPhoto,
  type LogInput,
  useLogFood,
  useRemoveEntry,
  useUpdateEntry,
} from './entries'
export {
  foldToDishes,
  rememberPickedFood,
  useFood,
  useFoodSearch,
  useLastPortion,
  useRecentFoods,
} from './foods'
export { type GoalsInput, useSetTargets, useTargets } from './goals'
export {
  type ConnectResult,
  requestHealthSync,
  type SyncProgress,
  useConnectHealth,
  useHealthAutoSync,
  useSyncHealth,
} from './health-sync'
export {
  type HistoryMetric,
  type MealDay,
  useHistory,
  useTrimHistoryOnLeave,
  type WaterDay,
  type WeightReading,
} from './history'
export { keys } from './keys'
export { type LocatedEntry, useHasLocatedEntries, useLocatedEntries } from './located'
export { toEntry, toFood, toIcon, toRecipe, toRecipeIngredient } from './mappers'
export { useBlockAuthor, useReportRecipe } from './moderation'
export {
  needsPolling,
  type PendingSnap,
  PendingSnapProvider,
  pendingAsEntry,
  usePendingSnaps,
} from './pending-snaps'
export { type PhotoRemoval, usePhotoRemovals } from './photoRemovals'
export {
  CHAT_PHOTO_MAX_BYTES,
  cachedFile,
  PhotoTooLarge,
  removeMealPhoto,
  type StoredImageSource,
  storedImageSource,
  uploadAvatar,
  uploadChatPhoto,
  uploadMealPhoto,
  useAvatarUrl,
  useMealPhotoUrl,
} from './photos'
export {
  bodyFrom,
  type OnboardingAnswers,
  type ProfilePatch,
  seeAnnouncements,
  useFinishOnboarding,
  useProfile,
  useSeeAnnouncement,
  useUpdateProfile,
} from './profile'
export {
  type ImportedRecipe,
  isRecipeLimit,
  isStorableAmount,
  isStorablePerUnit,
  type PublishResult,
  RecipeChangedError,
  type RecipeIngredientInput,
  type RecipeInput,
  type RecipeQuota,
  type RecipeShelf,
  type RecipeSource,
  removeUnsavedRecipePhoto,
  type SaveResult,
  type ScannedRecipe,
  storedAmount,
  useDeleteRecipe,
  useFavouriteRecipe,
  useImportRecipe,
  usePublishRecipe,
  useReadRecipe,
  useRecipe,
  useRecipeIngredients,
  useRecipeQuota,
  useRecipes,
  useSaveRecipe,
  useSaveRecipeCopy,
  useVideoImportQuota,
  VideoImportError,
  type VideoImportFailure,
  VideoImportLimitError,
  type VideoImportQuota,
} from './recipes'
export { RefiningProvider, useRefiningEntries } from './refining'
export {
  useReviewMeals,
  useReviewPeriods,
  useReviewSeries,
  useReviewSummary,
  useReviewWorkoutPeriods,
  useReviewWorkoutRecords,
  useReviewWorkouts,
} from './reviews'
export {
  type EntryIngredient,
  type RefineDeclined,
  useAddIngredient,
  useEntryIngredients,
  useRefineEntry,
  useRemoveIngredient,
  useSetIngredientUnit,
  useUpdateIngredient,
} from './scan'
export { SelectedDateProvider, useSelectedDate } from './selected-date'
export { SessionProvider, useIdentity, useSession, useUserId } from './session'
export {
  focusOf,
  type TrackFocus,
  UPDATE_SETTINGS_KEY,
  useMealTimes,
  useSettings,
  useUpdateMealTime,
  useUpdateSettings,
} from './settings'
export { type DescribeInput, SnapQueue, useDescribeFood, useSnapFood } from './snap'
export {
  ENTRY_FOOD_ID,
  ENTRY_SERVING_ID,
  foodFromEntry,
  type LogSnapshot,
  packetCode,
  packetFoodId,
  snapshotColumns,
  snapshotFromEntry,
  snapshotFromFood,
  snapshotFromRecipe,
  withCataloguePortions,
  withMeasures,
} from './snapshot'
export {
  type Entitlement,
  type ScanExperiment,
  type ScanQuota,
  useAwaitEntitlement,
  useEntitlement,
  useEntitlementSync,
  useFreeDailyScans,
  usePlanPrices,
  useScanExperiment,
  useScanQuota,
  useStoreEntitlement,
  useSubscription,
} from './subscription'
export {
  useTrendSeries,
  useTrendSummary,
  useTrendWorkoutSummary,
  useTrendWorkouts,
} from './trends'
export * from './types'
export { useCurrentWeight, useDeleteWeighIn, useLogWeight, useWeighIns } from './weight'
export {
  type HeartTrace,
  queueHeartTrace,
  useHeardTraces,
  useHeartRateOutbox,
  type WorkoutHeartRate,
} from './workout-heart'
export {
  findAlreadyImported,
  type ImportProgress,
  type ImportResult,
  ImportStopped,
  useWorkoutImport,
} from './workout-import'
export { useOutbox } from './workout-outbox'
export {
  type CustomExercise,
  discardQueuedWorkout,
  type ExerciseBests,
  type ExerciseSession,
  type ExportRow,
  fetchWorkoutExport,
  isDuplicateName,
  isRoutineLimit,
  type LastSet,
  type RepBest,
  type Routine,
  type RoutineExercise,
  type RoutineSet,
  retryQueuedWorkout,
  summaryFromDocument,
  useCustomExercises,
  useDeleteCustomExercise,
  useDeleteRoutine,
  useDeleteWorkout,
  useExerciseBests,
  useExerciseHistory,
  useExerciseRepBests,
  useExerciseTotals,
  useLastSets,
  useLatestWorkouts,
  useRoutines,
  useSaveCustomExercise,
  useSaveRoutine,
  useSaveWorkout,
  useWorkout,
  useWorkoutDates,
  useWorkoutMonths,
  useWorkoutOutbox,
  useWorkoutOverview,
  useWorkouts,
  useWorkoutsOn,
  useWorkoutWeeks,
  type WorkoutDetail,
  type WorkoutEntry,
  type WorkoutOverview,
  type WorkoutSummary,
  type WorkoutWeek,
} from './workouts'
