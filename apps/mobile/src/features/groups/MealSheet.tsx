import { format } from 'date-fns/format'
import { parseISO } from 'date-fns/parseISO'
import * as Haptics from 'expo-haptics'
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  Easing,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useUserId } from '@/data'
import { type BoardEntry, type BoardMember, GROUP_MEALS, type GroupMeal } from '@/data/groups'
import { usePortionWords } from '@/features/shared/useMeasureText'
import { track } from '@/lib/analytics'
import { datePattern } from '@/lib/dates'
import { energyText } from '@/lib/energy'
import { portionLabel } from '@/lib/portions'
import { cn, Icon, SegmentedControl, Sheet, Tappable, Text } from '@/ui'
import { EntryPicture, MEAL_TINT, useGroupTask } from './parts'

/**
 * One member's meal: every food in it, with its numbers. A friend's food takes
 * a like or a dislike; your own can move to another column, which moves it in
 * every group you are in.
 */
export function MealSheet({
  meal,
  member,
  onClose,
}: {
  meal: GroupMeal | null
  member: BoardMember | null
  onClose: () => void
}) {
  const { t } = useTranslation(['groups', 'common'])
  const viewer = useUserId()
  const visible = meal !== null && member !== null
  // What the sheet was showing, kept while it slides away so its cards do not
  // empty out on the way down.
  const shown = useRef<{ meal: GroupMeal; member: BoardMember } | null>(null)
  if (visible) shown.current = { meal, member }
  const current = shown.current
  const entries = current?.member.entries.filter((entry) => entry.meal === current.meal) ?? []
  const isSelf = current?.member.person.id === viewer

  // Moving the last food out of this meal, or it being deleted, leaves
  // nothing to show: close rather than sit open and empty.
  const empty = visible && entries.length === 0
  useEffect(() => {
    if (empty) onClose()
  }, [empty, onClose])

  // No title or total: the tile just tapped says whose meal it is, and each
  // card carries its own figures.
  return (
    <Sheet visible={visible} onClose={onClose} closeLabel={t('common:action.close')}>
      <View className="gap-3">
        {entries.map((entry) => (
          <EntryRow
            key={entry.id}
            entry={entry}
            ownerId={current?.member.person.id ?? ''}
            isSelf={isSelf}
          />
        ))}
      </View>
    </Sheet>
  )
}

/** Carbs, protein and fat, in the order and colours every chart in the app uses. */
const MACROS = [
  { key: 'carbs_g', label: 'macro.carbs', chip: 'bg-kaya-soft', dot: 'bg-kaya' },
  { key: 'protein_g', label: 'macro.protein', chip: 'bg-hibiscus-soft', dot: 'bg-hibiscus' },
  { key: 'fat_g', label: 'macro.fat', chip: 'bg-teh-soft', dot: 'bg-teh' },
] as const

/** A food's three macros as soft chips, as the meal sheet and a chat food card draw them. */
export function MacroChips({
  food,
  compact = false,
}: {
  food: Record<(typeof MACROS)[number]['key'], number>
  /** Narrower, for a chat card a bubble wide. */
  compact?: boolean
}) {
  const { t } = useTranslation('common')
  const size = compact ? 'text-[12px] leading-[16px]' : 'text-[13px] leading-[17px]'
  return (
    <View className={cn('flex-row', compact ? 'gap-1' : 'gap-2')}>
      {MACROS.map((macro) => (
        <View
          key={macro.key}
          className={cn(
            'min-w-0 flex-1 flex-row items-center justify-center rounded-full py-1.5',
            compact ? 'gap-1 px-1.5' : 'gap-1.5 px-2',
            macro.chip,
          )}
        >
          <View className={cn('h-2 w-2 rounded-full', macro.dot)} />
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            className={cn('shrink font-body-semibold text-body', size)}
          >
            {t(macro.label)}{' '}
            <Text className={cn('font-body-bold text-ink', size)}>
              {t('unit.grams', { value: Math.round(food[macro.key]) })}
            </Text>
          </Text>
        </View>
      ))}
    </View>
  )
}

function EntryRow({
  entry,
  ownerId,
  isSelf,
}: {
  entry: BoardEntry
  ownerId: string
  isSelf: boolean
}) {
  const { t } = useTranslation(['groups', 'common', 'logging'])
  const words = usePortionWords()
  const task = useGroupTask()
  // How much, as the diary says it: "350 g", "2 plates", nothing for one
  // serving. An older server sends no quantity, and then the label stands on
  // its own as it always did.
  const portion =
    entry.serving_label && entry.quantity !== undefined
      ? portionLabel(entry.quantity, entry.serving_label, words)
      : entry.serving_label
  const meals = GROUP_MEALS.map((meal) => ({ value: meal, label: t(`common:meal.${meal}`) }))
  // A photo opens to the card's full width, so a friend's plate can be seen
  // rather than guessed at from a thumbnail; the figures stay under it. A
  // drawing is the same drawing at any size, so it does not open.
  const [expanded, setExpanded] = useState(false)
  const canExpand = Boolean(entry.photo_path)
  return (
    <Animated.View
      layout={LinearTransition.duration(220)}
      className="gap-3 rounded-tile border border-line bg-surface p-3"
    >
      {expanded ? (
        <Tappable
          onPress={() => setExpanded(false)}
          accessibilityRole="button"
          accessibilityLabel={t('shrinkPhoto')}
          className="aspect-square w-full overflow-hidden rounded-[14px]"
        >
          <EntryPicture entry={entry} ownerId={ownerId} iconSize={120} />
          <View className="absolute right-2 top-2 h-9 w-9 items-center justify-center rounded-full bg-surface/90">
            <Icon set="ui" name="chevron-up" size={18} />
          </View>
        </Tappable>
      ) : null}
      <View className="flex-row gap-3">
        {expanded ? null : (
          <Tappable
            disabled={!canExpand}
            onPress={() => setExpanded(true)}
            accessibilityRole={canExpand ? 'button' : undefined}
            accessibilityLabel={canExpand ? t('enlargePhoto') : undefined}
            className={cn(
              'h-[72px] w-[72px] overflow-hidden rounded-[14px]',
              !entry.photo_path && MEAL_TINT[entry.meal],
            )}
          >
            <EntryPicture entry={entry} ownerId={ownerId} iconSize={44} />
          </Tappable>
        )}
        <View className="min-w-0 flex-1 gap-0.5">
          <Text variant="label" numberOfLines={2}>
            {entry.name}
          </Text>
          <Text variant="meta" numberOfLines={1}>
            {[portion, format(parseISO(entry.logged_at), datePattern('time'))]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-row items-baseline gap-1">
              <Text className="font-display text-[20px] leading-[26px] text-heading">
                {energyText(Math.round(entry.kcal))}
              </Text>
              <Text variant="caption">{t('common:unit.kcal')}</Text>
            </View>
            {/* Beside the figure rather than on a row of their own, which left
                half the card empty. Your own food cannot be reacted to, so
                there it is what friends said instead. */}
            <Thumbs
              entryId={entry.id}
              likes={entry.likes}
              dislikes={entry.dislikes}
              mine={entry.mine}
              isSelf={isSelf}
            />
          </View>
        </View>
      </View>
      <MacroChips food={entry} />
      {isSelf ? (
        // No "Move to" label: the meal it is in is the raised segment, and the
        // others are where it can go. A screen reader still hears the label.
        <SegmentedControl
          options={meals}
          value={entry.meal}
          onChange={(meal) =>
            meal !== entry.meal && task.press({ action: 'move', entryId: entry.id, meal })
          }
          accessibilityLabel={t('moveTo')}
          size="sm"
        />
      ) : null}
    </Animated.View>
  )
}

/**
 * When a pill inside a chat bubble last took a touch, which the bubble reads
 * before its own tap opens the food: two taps in nested gesture detectors are
 * not ordered against each other, so a vote could open the page as well.
 * Both sides run on the JS thread, whose queue keeps the pill's stamp (sent
 * when the finger lands) ahead of the bubble's check (sent when it lifts); a
 * shared value read on the UI thread could still be 0 under a busy JS thread.
 */
export const PillTouch = createContext<{ current: number } | null>(null)

/**
 * A food's like and dislike. A friend's takes either, and a second tap on the
 * same one takes it back; your own cannot be reacted to, so there it is what
 * friends said instead. The board's meal sheet and a chat food card both draw it.
 * `pills` draws your own as the same two pills, disabled, so a card of yours in
 * the chat looks like everyone else's.
 */
export function Thumbs({
  isSelf,
  pills = false,
  ...votes
}: {
  entryId: string
  likes: number
  dislikes: number
  mine: -1 | 0 | 1
  isSelf: boolean
  pills?: boolean
  /** Inside a chat bubble's gestures; see `Reaction`. */
  inGesture?: boolean
}) {
  if (isSelf && pills) return <Vote {...votes} mine={0} disabled />
  return isSelf ? <Tally likes={votes.likes} dislikes={votes.dislikes} /> : <Vote {...votes} />
}

/**
 * A like or a dislike on a friend's food; the same one again takes it back.
 * The pills use it, and a chat bubble's screen-reader actions, since the pills
 * inside a bubble are hidden from a screen reader by the bubble itself.
 */
export function useVote() {
  const task = useGroupTask()
  const { press } = task
  return useCallback(
    (entryId: string, mine: -1 | 0 | 1, value: -1 | 1) => {
      const next = mine === value ? 0 : value
      press({ action: 'react', entryId, value: next })
      if (next !== 0) track('Group Reaction Set', { reaction: next === 1 ? 'like' : 'dislike' })
    },
    [press],
  )
}

/** A friend's food's two pills, which are the only ones that write. */
function Vote({
  entryId,
  likes,
  dislikes,
  mine,
  inGesture = false,
  disabled = false,
}: {
  entryId: string
  likes: number
  dislikes: number
  mine: -1 | 0 | 1
  inGesture?: boolean
  disabled?: boolean
}) {
  const { t } = useTranslation('groups')
  const vote = useVote()
  const react = (value: -1 | 1) => vote(entryId, mine, value)
  return (
    <View className="flex-row gap-2">
      <Reaction
        label={t('like')}
        kind="up"
        count={likes}
        selected={mine === 1}
        onPress={() => react(1)}
        inGesture={inGesture}
        disabled={disabled}
      />
      <Reaction
        label={t('dislike')}
        kind="down"
        count={dislikes}
        selected={mine === -1}
        onPress={() => react(-1)}
        inGesture={inGesture}
        disabled={disabled}
      />
    </View>
  )
}

/** Likes and dislikes on your own food, only the ones there are. */
function Tally({ likes, dislikes }: { likes: number; dislikes: number }) {
  const { t } = useTranslation('groups')
  const parts = [
    { kind: 'up' as const, count: likes, label: t('like') },
    { kind: 'down' as const, count: dislikes, label: t('dislike') },
  ].filter((part) => part.count > 0)
  if (parts.length === 0) return null
  return (
    <View
      className="flex-row items-center gap-2"
      accessible
      accessibilityLabel={parts.map((part) => `${part.label}, ${part.count}`).join(', ')}
    >
      {parts.map((part) => (
        <View key={part.kind} className="flex-row items-center gap-1">
          <Icon set="system" name={`thumbs-${part.kind}`} size={18} />
          <Text variant="caption" className="text-ink">
            {part.count}
          </Text>
        </View>
      ))}
    </View>
  )
}

/**
 * A compact pill: the hand and the count. The word is for screen readers; a
 * thumb up or down says it on screen.
 *
 * Tapping it bounces the hand, tipping it the way it points, so a reaction
 * reads as given rather than as a number that changed. Taking one back only
 * dips it. Still for anyone who has asked the system for less motion.
 */
function Reaction({
  label,
  kind,
  count,
  selected,
  onPress,
  inGesture,
  disabled = false,
}: {
  label: string
  kind: 'up' | 'down'
  count: number
  selected: boolean
  onPress: () => void
  /**
   * A gesture-handler tap rather than a Pressable, for a pill inside a chat
   * bubble. Its tap claims the touch, which cancels the bubble's double tap
   * (a heart) instead of giving both: a Pressable is invisible to the
   * bubble's gestures, so tapping twice liked, unliked and hearted it too.
   */
  inGesture: boolean
  /** Your own food's: the count, with nothing to press. */
  disabled?: boolean
}) {
  const reduceMotion = useReducedMotion()
  const pillTouch = useContext(PillTouch)
  const scale = useSharedValue(1)
  const tilt = useSharedValue(0)
  const hand = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }, { rotate: `${tilt.value}deg` }],
  }))
  const press = () => {
    if (!reduceMotion) {
      const giving = !selected
      scale.value = withSequence(
        withTiming(giving ? 1.4 : 0.8, { duration: 110, easing: Easing.out(Easing.quad) }),
        withSpring(1, { damping: 7, stiffness: 260 }),
      )
      if (giving) {
        const lean = kind === 'up' ? -18 : 18
        tilt.value = withSequence(
          withTiming(lean, { duration: 110 }),
          withSpring(0, { damping: 6, stiffness: 220 }),
        )
      }
    }
    onPress()
  }
  const className = cn(
    'min-h-[36px] min-w-[60px] flex-row items-center justify-center gap-1.5 rounded-full border-[1.5px] px-3',
    selected ? 'border-pandan bg-pandan-soft' : 'border-line bg-surface',
    disabled && 'opacity-60',
  )
  const a11y = {
    accessibilityRole: 'button' as const,
    accessibilityState: { selected, disabled },
    accessibilityLabel: `${label}, ${count}`,
  }
  const inside = (
    <>
      <Animated.View style={hand}>
        <Icon set="system" name={`thumbs-${kind}`} size={24} />
      </Animated.View>
      <Text
        className={cn(
          'font-body-bold text-[15px] leading-[20px]',
          selected ? 'text-pandan-ink' : 'text-ink',
        )}
      >
        {count}
      </Text>
    </>
  )
  if (disabled) {
    return (
      <View className={className} accessible {...a11y}>
        {inside}
      </View>
    )
  }
  if (inGesture) {
    const tap = Gesture.Tap()
      // 36pt drawn, 44pt to a finger.
      .hitSlop(4)
      .runOnJS(true)
      .onBegin(() => {
        if (pillTouch) pillTouch.current = Date.now()
      })
      // A touch that became a scroll was never a vote, so it does not hold
      // back the next tap on the card.
      .onFinalize((_event, success) => {
        if (pillTouch && !success) pillTouch.current = 0
      })
      // Felt when the tap lands rather than when the finger does, so a scroll
      // that starts on a pill does not buzz.
      .onEnd((_event, success) => {
        if (!success) return
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
        press()
      })
    return (
      <GestureDetector gesture={tap}>
        <View
          className={className}
          accessible
          {...a11y}
          accessibilityActions={[{ name: 'activate' }]}
          onAccessibilityAction={press}
        >
          {inside}
        </View>
      </GestureDetector>
    )
  }
  return (
    <Tappable
      haptics
      // 36pt drawn, 44pt to a finger.
      hitSlop={4}
      className={className}
      onPress={press}
      {...a11y}
    >
      {inside}
    </Tappable>
  )
}
