import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'
import Reanimated from 'react-native-reanimated'
import type { DayLog, Entry } from '@/data'
import { storedImageSource, useMealPhotoUrl, useRefiningEntries } from '@/data'
import { toEnergy } from '@/lib/energy'
import { eatenQuantity, portionLabel } from '@/lib/portions'
import { useThemeColors } from '@/theme/useTheme'
import { Card, cn, Icon, IconButton, Text, useFontScale } from '@/ui'
import { ItemRow, ROW_TILE_COMPACT, ROW_TILE_COMPACT_ICON } from './ItemRow'
import { MealPhoto } from './MealPhoto'
import { SwipeRow } from './SwipeRow'
import { usePortionWords } from './useMeasureText'
import { Shimmer, useWorkingStatus } from './Working'

export type EntryListProps = {
  day: DayLog
  /** Receives the whole entry: opening its detail needs the food id too. */
  onPressEntry?: (entry: Entry) => void
  /**
   * A snap the model could not read. Given a separate handler because the row
   * has no dish to open — the only thing to do with it is name it by hand.
   */
  onFixEntry?: (entry: Entry) => void
  /**
   * Swiping a row left reveals this. Rows are not swipeable without it. A delete
   * that may ask first answers whether the row went, so a kept row comes back.
   */
  onDeleteEntry?: ((entry: Entry) => void) | ((entry: Entry) => Promise<boolean>)
  /**
   * A snap the scan found no food in. Nothing was logged, so there is nothing
   * to delete — the row is dismissed and goes.
   */
  onDismissEntry?: (entry: Entry) => void
  /**
   * A row swiped open or shut. Today hides its floating add button while one
   * is open, because over the bottom of the list it covered that row's Delete.
   */
  onRowOpenChange?: (open: boolean) => void
  /** The card's heading. */
  title: string
  /** Opposite the heading: on Today, the day's steps. */
  action?: ReactNode
  /**
   * Rows that are not meals, slotted in by time: on Today, the day's workouts.
   * Passed in already drawn, because this list is shared and the rows belong to
   * the activity feature.
   */
  extras?: readonly TimedRow[]
}

/**
 * A row from somewhere else, and when it happened. See `extras`.
 *
 * Given `onDelete`, it swipes open to a delete as a meal does, and then takes
 * its tap through `onPress` rather than the node's own: a swipeable row hands
 * its tap to `SwipeRow`. The delete answers whether the row went, so one that
 * asks first and is kept slides back.
 */
export type TimedRow = {
  key: string
  at: string
  node: ReactNode
  onPress?: () => void
  onDelete?: () => Promise<boolean>
  /** What a screen reader says for a swipeable row, when the node's own text will not do. */
  label?: string
}

/**
 * Everything that happened in a day, in one list, newest first, which is why the
 * detail line carries the time: it is the only thing saying where in the day a
 * row belongs. Meals, and whatever `extras` a caller adds between them.
 *
 * Nothing here looks a dish up. `food_log_details` returns each entry with its
 * name, illustration and macros already costed.
 */
export function EntryList({
  day,
  onPressEntry,
  onFixEntry,
  onDeleteEntry,
  onDismissEntry,
  onRowOpenChange,
  title,
  action,
  extras = [],
}: EntryListProps) {
  const fontScale = useFontScale()
  const wideText = fontScale > 1.3
  // Newest first. The day used to read in the order it happened, which put the
  // meal just logged at the bottom of a growing list — and the thing a user
  // looks at right after logging is the thing they just logged. By evening it
  // was a scroll away, under breakfast.
  //
  // Compared as instants rather than as strings: an entry's time comes from
  // Postgres and a workout's from the health store, and the two do not write
  // their offsets the same way.
  const rows: TimedRow[] = [
    ...day.entries.map((entry) => ({
      key: entry.id,
      at: entry.loggedAt,
      node: (
        <EntryRow
          entry={entry}
          onPress={onPressEntry}
          onFix={onFixEntry}
          onDelete={onDeleteEntry}
          onDismiss={onDismissEntry}
          onOpenChange={onRowOpenChange}
        />
      ),
    })),
    ...extras.map(({ onDelete, ...row }) =>
      onDelete
        ? {
            ...row,
            node: <SwipeableExtra row={row} onDelete={onDelete} onOpenChange={onRowOpenChange} />,
          }
        : row,
    ),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  // A heading with something beside it is still worth a card on its own: on
  // Today that is a morning's steps before the first meal.
  if (rows.length === 0 && !action) return null

  return (
    // A heading in words rather than an overline, and a hairline under it and
    // between rows: the list is the day read top to bottom, and the dividers
    // are what let compact rows sit close without running together.
    <Card contentClassName="gap-0 px-4 pb-2 pt-4">
      <View
        className={cn(
          'border-track border-b-2 pb-3',
          wideText ? 'items-start gap-2' : 'flex-row items-center justify-between gap-3',
        )}
      >
        <Text variant="subtitle" className="shrink" numberOfLines={wideText ? undefined : 1}>
          {title}
        </Text>
        {action ? <View className="max-w-full">{action}</View> : null}
      </View>
      {rows.map((row, index) => (
        <View key={row.key} className={cn('py-2.5', index > 0 && 'border-track border-t-2')}>
          {row.node}
        </View>
      ))}
    </Card>
  )
}

/**
 * One logged item.
 *
 * Its own component so the photo can be resolved per row — a stored plate needs
 * a signed URL, which is a query, and a hook cannot run inside a `.map`.
 */
function EntryRow({
  entry,
  onPress,
  onFix,
  onDelete,
  onDismiss,
  onOpenChange,
}: {
  entry: Entry
  onPress?: (entry: Entry) => void
  onFix?: (entry: Entry) => void
  onDelete?: ((entry: Entry) => void) | ((entry: Entry) => Promise<boolean>)
  onDismiss?: (entry: Entry) => void
  onOpenChange?: (open: boolean) => void
}) {
  const { t } = useTranslation(['logging', 'common'])
  const words = usePortionWords()

  // A fix-by-typing correction in flight: the entry exists but is being
  // reworked on the server, so its row shows the work instead of stale
  // numbers. Checked before everything else — a refining row is not tappable.
  const refining = useRefiningEntries()
  if (refining.ids.includes(entry.id)) {
    return <AnalysingRow entry={entry} mode="refine" />
  }

  // A snap in flight has no dish yet. It still gets a row — written the moment
  // the shutter fired — so the day is complete while the model is thinking.
  if (entry.status === 'analysing' || entry.status === 'waiting') {
    // A row read back from storage — or one whose request timed out — is still
    // working, but its progress bar would be starting over for a scan that
    // began before the app did. `resumed` is the honest spinner for both: the
    // work is real and its progress is not something this process can know.
    return (
      <AnalysingRow
        entry={entry}
        mode={
          entry.restored || entry.status === 'waiting'
            ? 'resumed'
            : entry.source === 'text'
              ? 'describe'
              : 'scan'
        }
      />
    )
  }
  if (entry.status === 'nofood') {
    return (
      <ItemRow
        title={
          entry.source === 'text'
            ? t('logging:today.noFoodTypedTitle')
            : t('logging:today.noFoodTitle')
        }
        icon={{ set: 'system', name: entry.source === 'text' ? 'sparkle' : 'camera' }}
        photoUri={entry.localPhotoUri}
        value=""
        compact
        detail={t('logging:today.noFoodHint')}
        trailing={
          <IconButton
            size="sm"
            variant="neutral"
            accessibilityLabel={t('logging:today.noFoodDismiss')}
            onPress={() => onDismiss?.(entry)}
          >
            <Icon set="ui" name="close" size={16} />
          </IconButton>
        }
      />
    )
  }
  // Taken with no connection and not sent yet. The photo stays on the day,
  // nothing is counted, and it goes by itself once the phone is online
  // (`SnapQueue`). The close button is the only thing to do with it: taking
  // the meal back.
  if (entry.status === 'queued') {
    return (
      <ItemRow
        title={t('logging:today.queuedTitle')}
        icon={{ set: 'ui', name: 'offline' }}
        photoUri={entry.localPhotoUri}
        value=""
        compact
        detail={entry.source === 'text' ? entry.foodName : t('logging:today.queuedHint')}
        trailing={
          <IconButton
            size="sm"
            variant="neutral"
            accessibilityLabel={t('logging:today.queuedDismiss')}
            onPress={() => onDismiss?.(entry)}
          >
            <Icon set="ui" name="close" size={16} />
          </IconButton>
        }
      />
    )
  }
  if (entry.status === 'failed') {
    return (
      <ItemRow
        title={t('logging:today.analysisFailedTitle')}
        icon={{ set: 'system', name: entry.source === 'text' ? 'sparkle' : 'camera' }}
        photoUri={entry.localPhotoUri}
        value="—"
        compact
        // A failed typed meal still has the sentence on it, which is the one
        // thing worth showing: it is what the user would have to type again.
        detail={entry.foodName || t('logging:today.analysisFailedHint')}
        onPress={onFix ? () => onFix(entry) : undefined}
      />
    )
  }

  // Said the way a person would, because the label is whatever the catalogue
  // import carried. See `portionLabel`. The amount is what was eaten, so half
  // a photographed plate reads as half. One plain serving is left out.
  const portion = portionLabel(eatenQuantity(entry), entry.servingLabel, words)

  const row = (open?: () => void) => (
    <ItemRow
      title={entry.foodName}
      icon={entry.icon}
      photoPath={entry.photoPath}
      value={toEnergy(entry.macros.kcal)}
      unit={t('common:unit.kcal')}
      // When, and how much. Each answers a question the other does not: the
      // time is where in the day this was, the portion is what the calories
      // are for. One plain serving has no pill, so the ones that do stand out.
      // No place here: the list is the day at a glance, and where a meal was
      // eaten is on the entry's own page and the food map.
      detail={formatTime(entry.loggedAt)}
      tags={portion ? [portion] : undefined}
      compact
      onPress={open}
    />
  )

  // Swiping is the shortcut, not the only way: the detail screen still has a
  // delete, for anyone who wants to look before removing, and `SwipeRow` offers
  // Delete as an accessibility action.
  // A swipeable row hands its tap to `SwipeRow` and renders as a plain view,
  // so one gesture decides between the press and the drag — see the note there.
  if (!onDelete) return row(onPress ? () => onPress(entry) : undefined)
  return (
    <SwipeRow
      actions={[
        {
          label: t('logging:today.deleteEntry'),
          icon: 'delete',
          tone: 'hibiscus',
          exits: true,
          onPress: () => onDelete(entry),
        },
      ]}
      onPress={onPress ? () => onPress(entry) : undefined}
      onOpenChange={onOpenChange}
    >
      {row()}
    </SwipeRow>
  )
}

/** A row from `extras` that can be swiped to its delete, as a meal can. */
function SwipeableExtra({
  row,
  onDelete,
  onOpenChange,
}: {
  row: TimedRow
  onDelete: () => Promise<boolean>
  onOpenChange?: (open: boolean) => void
}) {
  const { t } = useTranslation('logging')
  return (
    <SwipeRow
      actions={[
        {
          label: t('today.deleteEntry'),
          icon: 'delete',
          tone: 'hibiscus',
          exits: true,
          onPress: onDelete,
        },
      ]}
      onPress={row.onPress}
      accessibilityLabel={row.label}
      onOpenChange={onOpenChange}
    >
      {row.node}
    </SwipeRow>
  )
}

/** How often the status line changes while a scan runs. */
const PHRASE_MS = 4200

/**
 * How long the bar takes to reach its ceiling, paced for the slow end of a real
 * scan: twenty seconds is ordinary and thirty happens. At eighteen the bar was
 * parked at the ceiling for the half of the wait that felt longest.
 */
const FILL_MS = 45000

/**
 * A snap being scanned: the photo, a line of rotating status text, and a bar that
 * fills most of the way and waits.
 *
 * The progress is honest theatre. The client cannot observe the scan's timing, so
 * the bar eases toward full without reaching it, which says "working, not stuck"
 * more strongly than a spinner. The row is replaced wholesale when the scan
 * lands, so the bar never has to finish.
 */
function AnalysingRow({
  entry,
  mode = 'scan',
}: {
  entry: Entry
  mode?: 'scan' | 'refine' | 'resumed' | 'describe'
}) {
  const { t } = useTranslation(['logging'])
  const colors = useThemeColors()
  // A refining entry's photo is already in the bucket, not on disk.
  const { data: photoUrl } = useMealPhotoUrl(entry.photoPath)
  const photo = storedImageSource(entry.photoPath, photoUrl, entry.localPhotoUri)

  /**
   * Whether this row is a typed meal, asked of the entry rather than `mode`.
   * `mode` is about the progress bar, and `resumed` answers that for a row read
   * back from storage whichever way it was logged, so asking it what the row is
   * put "Reading your plate" over a sentence somebody typed.
   */
  const typed = entry.source === 'text'

  const phrases =
    mode === 'refine'
      ? [t('logging:today.refiningApply'), t('logging:today.refiningCount')]
      : mode === 'resumed'
        ? [typed ? t('logging:today.describing') : t('logging:today.analysing')]
        : mode === 'describe'
          ? [
              // The same cascade, so the same three stages after the first —
              // only the reading is of words rather than of a photograph.
              t('logging:today.describingRead'),
              t('logging:today.scanningMatch'),
              t('logging:today.scanningPortion'),
              t('logging:today.scanningCount'),
            ]
          : [
              t('logging:today.scanningRead'),
              t('logging:today.scanningMatch'),
              t('logging:today.scanningPortion'),
              t('logging:today.scanningCount'),
            ]
  const { label, barStyle } = useWorkingStatus(phrases, {
    phraseMs: PHRASE_MS,
    fillMs: FILL_MS,
    from: '6%',
  })

  return (
    <View
      className="flex-row items-center gap-3"
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
    >
      {/* ItemRow's own tile, so this row sits flush with the ones around it. */}
      <View
        className={cn(
          ROW_TILE_COMPACT,
          'items-center justify-center overflow-hidden rounded-sm bg-track',
        )}
      >
        {photo ? (
          // Dimmed the whole time rather than only while busy: this row IS the
          // busy one, and the plate under it has no dish yet.
          <MealPhoto source={photo} dimmed />
        ) : (
          <Icon set="system" name={typed ? 'sparkle' : 'camera'} size={ROW_TILE_COMPACT_ICON} />
        )}
      </View>

      <View className="min-w-0 flex-1 gap-2">
        {/* Shimmering rather than merely swapping. The line changes every few
            seconds and a hard cut between two sentences reads as a glitch; a
            slow breath through it says the same thing as "still working" that
            the bar underneath does, in the one place the eye already is. */}
        <Shimmer>
          <Text variant="bodyStrong" numberOfLines={1}>
            {label}
          </Text>
        </Shimmer>
        {/* What the user typed, while it is being read. A snapped plate has
            its photograph in the tile to the left and needs no caption; a
            typed one has nothing on the row at all until the dish lands, and
            a spinner over an empty line reads as the app having lost it. A
            resumed row needs it most of all — it has no progress bar either. */}
        {typed && entry.foodName ? (
          <Text variant="meta" numberOfLines={1}>
            {entry.foodName}
          </Text>
        ) : null}
        {/* A resumed row has no bar. The bar is timed from the shutter, and
            this scan started before the app did — restarting it at zero would
            be a progress indicator that is certainly wrong. */}
        {mode === 'resumed' ? null : (
          <View className="h-[6px] overflow-hidden rounded-full bg-track">
            <Reanimated.View
              style={[
                { height: '100%', borderRadius: 999, backgroundColor: colors.pandan },
                barStyle,
              ]}
            />
          </View>
        )}
      </View>
    </View>
  )
}

/** "8:20 am". Locale-independent on purpose: the interface is English. */
function formatTime(iso: string): string {
  const date = new Date(iso)
  const hours = date.getHours()
  const minutes = date.getMinutes().toString().padStart(2, '0')
  const suffix = hours < 12 ? 'am' : 'pm'
  const twelve = hours % 12 === 0 ? 12 : hours % 12
  return `${twelve}:${minutes} ${suffix}`
}

export { formatTime }
