import { formatDistanceToNowStrict } from 'date-fns/formatDistanceToNowStrict'
import * as Haptics from 'expo-haptics'
import { Image, type ImageSource } from 'expo-image'
import { useFocusEffect, useRouter } from 'expo-router'
import {
  memo,
  type ReactElement,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { useTranslation } from 'react-i18next'
import { FlatList, type ListViewToken, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useAvatarUrl, useMealPhotoUrl, useSettings, useUserId } from '@/data'
import { toIcon } from '@/data/mappers'
import {
  type SocialAction,
  type SocialKind,
  type SocialPage,
  type SocialPost,
  type SocialProfile,
  type SocialReview,
  useSocialAction,
  useSocialOnline,
  useSocialPhoto,
  useSocialProfile,
} from '@/data/social'
import { type IconRef, REPORT_REASONS } from '@/data/types'
import { WorkoutPreview } from '@/features/workouts/cards'
import { ExerciseArt } from '@/features/workouts/ExerciseArt'
import { durationText, volumeText } from '@/features/workouts/format'
import { energyText, toEnergy } from '@/lib/energy'
import { useBack } from '@/lib/navigation'
import { energyShare } from '@/lib/nutrition'
import { unitFor } from '@/lib/units'
import { useThemeColors } from '@/theme/useTheme'
import {
  AppBar,
  Avatar,
  Badge,
  Button,
  cn,
  EmptyState,
  Icon,
  IconButton,
  ProRing,
  Sheet,
  Skeleton,
  Tappable,
  Text,
  useNavInset,
  useToast,
} from '@/ui'

export function SocialBar({ title, action }: { title: string; action?: ReactNode }) {
  const { t } = useTranslation('social')
  const back = useBack('/social')
  return <AppBar title={title} onBack={back} backLabel={t('back')} action={action} />
}

export function socialTime(value: string, justNow: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  if (Math.abs(Date.now() - date.getTime()) < 60_000) return justNow
  return formatDistanceToNowStrict(date, { addSuffix: true })
}

function SocialSkeleton({
  variant = 'cards',
  count = 3,
}: {
  variant?: 'cards' | 'feed' | 'rows' | 'grid' | 'comments'
  count?: number
}) {
  const { t } = useTranslation('social')
  const slots = ['first', 'second', 'third', 'fourth']
  if (variant === 'comments') {
    // A post's comments: face, name, a line of text, as `CommentRow` draws them.
    return (
      <View accessibilityRole="progressbar" accessibilityLabel={t('loading')}>
        {slots.slice(0, count).map((slot) => (
          <View key={slot} className="flex-row items-start gap-3 border-b-2 border-track px-5 py-3">
            <Skeleton width={44} height={44} rounded={false} className="rounded-[14px]" />
            <View className="min-w-0 flex-1 gap-2 pt-1">
              <Skeleton width={96} height={12} />
              <Skeleton width="70%" height={12} />
            </View>
          </View>
        ))}
      </View>
    )
  }
  if (variant === 'grid') {
    return (
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={t('loading')}
        className="flex-row flex-wrap p-1"
      >
        {slots.slice(0, count === 3 ? 4 : 2).map((slot) => (
          <View key={slot} className="w-1/2 p-0.5">
            <Skeleton height={170} rounded={false} />
          </View>
        ))}
      </View>
    )
  }
  if (variant === 'rows') {
    return (
      <View accessibilityRole="progressbar" accessibilityLabel={t('loading')}>
        {slots.slice(0, count).map((slot, index) => (
          <View
            key={slot}
            className={cn(
              'min-h-[68px] flex-row items-center gap-3 py-3',
              index < count - 1 && 'border-b-2 border-track',
            )}
          >
            <Skeleton width={40} height={40} rounded={false} />
            <View className="min-w-0 flex-1 gap-2">
              <Skeleton width={112} />
              <Skeleton width={78} height={10} />
            </View>
            <Skeleton width={88} height={44} rounded={false} />
          </View>
        ))}
      </View>
    )
  }
  if (variant === 'feed') {
    // A post's own shape: edge to edge, a header row, the square picture with
    // its facts card over the foot, then the actions. A padded card here made
    // the feed jump when the real posts replaced it.
    return (
      <View accessibilityRole="progressbar" accessibilityLabel={t('loading')}>
        {slots.slice(0, Math.min(count, 2)).map((slot) => (
          <View key={slot} className="border-b-2 border-track bg-surface">
            <View className="min-h-[64px] flex-row items-center gap-3 px-5 py-3">
              <Skeleton width={40} height={40} rounded={false} className="rounded-[14px]" />
              <View className="min-w-0 flex-1 gap-2">
                <Skeleton width={112} height={13} />
                <Skeleton width={84} height={10} />
              </View>
              <Skeleton width={22} height={6} />
            </View>
            <View className="aspect-square bg-track">
              <View className="absolute inset-x-3 bottom-3 gap-2.5 rounded-tile bg-surface p-3">
                <Skeleton width="45%" height={15} />
                <Skeleton height={6} />
                <Skeleton width="70%" height={12} />
              </View>
            </View>
            <View className="flex-row items-center gap-5 px-5 pb-4 pt-3">
              <Skeleton width={42} height={18} />
              <Skeleton width={42} height={18} />
            </View>
          </View>
        ))}
      </View>
    )
  }
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={t('loading')} className="gap-4 p-5">
      {slots.slice(0, count).map((slot) => (
        <View key={slot} className="gap-3 rounded-md bg-surface p-4">
          <View className="flex-row items-center gap-3">
            <Skeleton width={42} height={42} rounded={false} />
            <View className="flex-1 gap-2">
              <Skeleton width="55%" />
              <Skeleton width="30%" height={10} />
            </View>
          </View>
          <Skeleton height={180} rounded={false} />
          <Skeleton width="70%" height={12} />
        </View>
      ))}
    </View>
  )
}

const minuteListeners = new Set<() => void>()
let minuteTimer: ReturnType<typeof setInterval> | undefined
const minuteSnapshot = () => Math.floor(Date.now() / 60_000)
const subscribeMinute = (listener: () => void) => {
  minuteListeners.add(listener)
  if (!minuteTimer) {
    minuteTimer = setInterval(() => {
      for (const notify of minuteListeners) notify()
    }, 60_000)
  }
  return () => {
    minuteListeners.delete(listener)
    if (!minuteListeners.size && minuteTimer) {
      clearInterval(minuteTimer)
      minuteTimer = undefined
    }
  }
}

/** One shared clock keeps every visible relative time current without a timer per row. */
export function useSocialTime(value: string) {
  const { t } = useTranslation('social')
  useSyncExternalStore(subscribeMinute, minuteSnapshot, minuteSnapshot)
  return socialTime(value, t('justNow'))
}

export function useSocialTask() {
  const mutation = useSocialAction()
  const toast = useToast()
  const { t } = useTranslation('social')
  const run = async (input: SocialAction) => {
    try {
      return await mutation.mutateAsync(input)
    } catch (error) {
      toast.show({ title: t('saveFailed'), tone: 'error' })
      throw error
    }
  }
  // Event handlers must consume rejection; sheets can await run to stay open.
  const press = (input: SocialAction) => {
    void run(input).catch(() => undefined)
  }
  return { ...mutation, run, press }
}

type SocialTask = ReturnType<typeof useSocialTask>

export function SocialPhoto({
  path,
  privateUri,
  visible = true,
  avatar = false,
  size = 'sm',
  label,
  onShown,
  onFailed,
  fit = 'cover',
}: {
  path?: string | null
  privateUri?: string
  /** `contain` shows the whole picture, as a full-screen view does. */
  fit?: 'cover' | 'contain'
  /** Near the viewport, so worth authorizing. A drawn picture stays drawn either way. */
  visible?: boolean
  avatar?: boolean
  size?: 'xs' | 'sm' | 'md' | 'lg'
  label: string
  /** Whether the picture is on screen, so what sits over it can match. */
  onShown?: (shown: boolean) => void
  onFailed?: () => void
}) {
  const [focused, setFocused] = useState(false)
  useFocusEffect(
    useCallback(() => {
      setFocused(true)
      return () => setFocused(false)
    }, []),
  )
  const photo = useSocialPhoto(path, visible && focused && !privateUri)
  const signed = privateUri || photo.isError ? undefined : photo.data
  const cacheKey = signed && path ? `${path}#${signed.headers['If-Match'] ?? ''}` : undefined
  // Keep the source a picture first drew with. A fresh signature names the same
  // bytes, and handing expo-image a new URL made it load them all over again.
  const [drawn, setDrawn] = useState<{ cacheKey: string; source: ImageSource } | null>(null)
  const source =
    signed && cacheKey
      ? drawn?.cacheKey === cacheKey
        ? drawn.source
        : { uri: signed.url, headers: signed.headers, cacheKey }
      : undefined
  const shown = source !== undefined && drawn?.cacheKey === cacheKey
  const callbacks = useRef({ onShown, onFailed })
  callbacks.current = { onShown, onFailed }
  useEffect(() => {
    callbacks.current.onShown?.(shown)
  }, [shown])
  useEffect(() => {
    if (photo.isError) callbacks.current.onFailed?.()
  }, [photo.isError])
  const box = { xs: 30, sm: 40, md: 52, lg: 64 }[size]
  const style = avatar
    ? { width: box, height: box, borderRadius: box / 2.8 }
    : { width: '100%' as const, height: '100%' as const }
  if (privateUri) {
    return (
      <Image
        source={{ uri: privateUri }}
        cachePolicy="memory"
        contentFit="cover"
        style={style}
        accessibilityLabel={label}
      />
    )
  }
  if (!source || !signed) {
    return avatar ? <Avatar name={label} size={size} fallback="initial" /> : null
  }
  return (
    <Image
      // Keyed on the object's ETag, since the URL changes with every signature.
      // Bytes are cached on disk too, but only ever drawn behind a current
      // signature: the key alone never authorizes a picture.
      source={source}
      cachePolicy="memory-disk"
      recyclingKey={path ?? undefined}
      // Early resizing fits inside the box, leaving too few pixels for a crop.
      contentFit={fit}
      transition={0}
      style={style}
      accessibilityLabel={label}
      onLoad={() => {
        if (drawn?.cacheKey !== cacheKey && cacheKey) setDrawn({ cacheKey, source })
      }}
      onError={() => {
        // An uncached picture behind a lapsed signature. Sign again, or wait
        // for the signature already on its way, before calling it a failure.
        if (signed.expiresAt - Date.now() < 5_000) {
          if (!photo.isFetching) void photo.refetch()
          return
        }
        callbacks.current.onFailed?.()
      }}
    />
  )
}

/** Carbs, protein and fat, in the order and colours every chart in the app uses. */
const MACROS = [
  { key: 'carbs_g', share: 'carbs', dot: 'bg-kaya', label: 'macro.carbs' },
  { key: 'protein_g', share: 'protein', dot: 'bg-hibiscus', label: 'macro.protein' },
  { key: 'fat_g', share: 'fat', dot: 'bg-teh', label: 'macro.fat' },
] as const

type FoodFacts = Pick<SocialPost, 'kcal' | 'carbs_g' | 'protein_g' | 'fat_g'>
type Totals = { [K in keyof FoodFacts]: number }

/** The server writes all four together, so a post has every figure or none. */
function totalsOf(facts?: Partial<FoodFacts> | null): Totals | null {
  if (facts?.kcal == null || facts.carbs_g == null || facts.protein_g == null) return null
  if (facts.fat_g == null) return null
  return {
    kcal: facts.kcal,
    carbs_g: facts.carbs_g,
    protein_g: facts.protein_g,
    fat_g: facts.fat_g,
  }
}

/**
 * A post's picture read aloud. A dish is its name, then every figure the
 * picture shows. A workout is its name and what it came to: the preview is one
 * element to VoiceOver, so without this it read as the name alone while a meal
 * read its calories and macros.
 */
function usePostLabel() {
  const { t } = useTranslation(['workouts', 'common'])
  const { data: settings } = useSettings()
  const unit = unitFor(settings?.units)
  return (post: SocialPost) => {
    if (post.kind === 'workout') {
      const volumeKg = Number(post.workout_volume_kg ?? 0)
      const records = post.workout_records ?? 0
      return [
        post.workout_name ?? '',
        durationText(t, post.workout_duration_s ?? 0),
        volumeKg > 0
          ? volumeText(t, volumeKg, unit)
          : t('workouts:history.sets', { count: post.workout_sets ?? 0 }),
        records > 0 ? t('workouts:history.prs', { count: records }) : '',
      ]
        .filter(Boolean)
        .join(', ')
    }
    const name = post.food_name ?? ''
    const totals = totalsOf(post)
    if (!totals) return name
    return [
      name,
      `${toEnergy(Math.round(totals.kcal))} ${t('common:unit.kcal')}`,
      ...MACROS.map(
        (macro) =>
          `${t(`common:${macro.label}`)} ${t('common:unit.gramsLong', { count: Math.round(totals[macro.key]) })}`,
      ),
    ].join(', ')
  }
}

/**
 * Calories and the three macros on one line, the total leading at a size the
 * others do not compete with, as on the meal share card. `light` is for a dark
 * panel over a photo.
 */
function FoodFactsRow({
  facts,
  light = false,
}: {
  facts?: Partial<FoodFacts> | null
  light?: boolean
}) {
  const { t } = useTranslation('common')
  const totals = totalsOf(facts)
  if (!totals) return null
  const strong = light ? 'text-white' : 'text-ink'
  // The panel can sit over a white plate. Translucent white at this size falls
  // below 4.5:1 there even with the black scrim, so photo copy stays opaque.
  const soft = light ? 'text-white' : 'text-muted'
  return (
    <View className="flex-row flex-wrap items-baseline gap-x-3 gap-y-1">
      <View className="flex-row items-baseline gap-1">
        <Text className={cn('font-display text-[20px] leading-[26px]', strong)}>
          {energyText(Math.round(totals.kcal))}
        </Text>
        <Text className={cn('font-body-bold text-[12px] leading-[16px]', soft)}>
          {t('unit.kcal')}
        </Text>
      </View>
      {MACROS.map((macro) => (
        <View key={macro.key} className="flex-row items-center gap-1.5">
          <View className={cn('h-2 w-2 rounded-full', macro.dot)} />
          <Text className={cn('font-body-bold text-[12px] leading-[16px]', soft)}>
            {t(macro.label)}
          </Text>
          <Text className={cn('font-body-black text-[12px] leading-[16px]', strong)}>
            {t('unit.grams', { value: Math.round(totals[macro.key]) })}
          </Text>
        </View>
      ))}
    </View>
  )
}

/**
 * The dish and its figures, laid over the picture. Over a photo the panel is
 * dark and translucent, so white type stays readable on a white plate as well
 * as a dark table (the app draws no gradient or blur). Over a drawing's pale
 * tile it is the page's own surface, which a dark panel only made muddy.
 */
function FoodCaption({
  name,
  facts,
  compact,
  onPhoto,
}: {
  name: string
  facts?: Partial<FoodFacts> | null
  compact: boolean
  onPhoto: boolean
}) {
  const { t } = useTranslation('common')
  const totals = totalsOf(facts)
  // No bar for a food with nothing to split, such as black coffee: an empty
  // track reads as a chart that failed to draw.
  const split =
    totals && totals.carbs_g + totals.protein_g + totals.fat_g > 0
      ? energyShare({ carbs: totals.carbs_g, protein: totals.protein_g, fat: totals.fat_g })
      : null
  const panel = onPhoto ? 'bg-black/55' : 'bg-surface/90'
  if (compact) {
    return (
      <View className={cn('gap-0.5 rounded-[14px] px-2.5 py-1.5', panel)}>
        <Text
          numberOfLines={1}
          className={cn(
            'font-body-black text-[13px] leading-[18px]',
            onPhoto ? 'text-white' : 'text-ink',
          )}
        >
          {name}
        </Text>
        {totals ? (
          <Text
            className={cn(
              'font-body-bold text-[12px] leading-[16px]',
              onPhoto ? 'text-white' : 'text-muted',
            )}
          >
            {`${energyText(Math.round(totals.kcal))} ${t('unit.kcal')}`}
          </Text>
        ) : null}
      </View>
    )
  }
  return (
    <View className={cn('gap-2 rounded-[18px] px-4 pb-3 pt-2.5', panel)}>
      <Text
        numberOfLines={2}
        className={cn(
          'font-display text-[20px] leading-[26px]',
          onPhoto ? 'text-white' : 'text-heading',
        )}
      >
        {name}
      </Text>
      {split ? (
        <View
          className={cn(
            'h-1 flex-row overflow-hidden rounded-full',
            onPhoto ? 'bg-white/20' : 'bg-track',
          )}
        >
          {MACROS.map((macro) =>
            split[macro.share] <= 0 ? null : (
              <View
                key={macro.key}
                className={macro.dot}
                style={{ flexGrow: split[macro.share], flexBasis: 0 }}
              />
            ),
          )}
        </View>
      ) : null}
      <FoodFactsRow facts={facts} light={onPhoto} />
    </View>
  )
}

/**
 * A shared dish: the photograph, or the drawing on its tile, with the name and
 * figures over it. `card` runs edge to edge in a feed; `tile` is a rounded
 * square in a profile grid, and names the total alone.
 */
export function FoodPreview({
  name,
  photo,
  icon,
  visible = true,
  privateUri,
  hasPhoto,
  photoUnavailable = false,
  facts,
  variant = 'card',
  mediaStyle,
}: {
  name: string
  photo?: string | null
  icon?: IconRef | null
  visible?: boolean
  privateUri?: string
  /** A private photo's link arrives after the post does; this keeps its square meanwhile. */
  hasPhoto?: boolean
  photoUnavailable?: boolean
  facts?: Partial<FoodFacts> | null
  variant?: 'card' | 'tile'
  mediaStyle?: ReturnType<typeof useAnimatedStyle>
}) {
  const { t } = useTranslation('social')
  const drawing = icon ?? { set: 'food', name: 'cooking-pot' }
  const tile = variant === 'tile'
  // Keep the photo square stable while its link and bytes arrive. Use the food
  // drawing only for a post that has no photo at all.
  const [shownSource, setShownSource] = useState<string | null>(null)
  const [failedSource, setFailedSource] = useState<string | null>(null)
  const expectsPhoto = hasPhoto ?? Boolean(privateUri || photo)
  const source = privateUri || photo || ''
  const shown = Boolean(source) && shownSource === source
  const failed = photoUnavailable || (Boolean(source) && failedSource === source)
  const caption = (
    <FoodCaption name={name} facts={facts} compact={tile} onPhoto={expectsPhoto && shown} />
  )
  // A drawing cannot fill a box the way a photograph does, so a card without a
  // photo puts the panel under the drawing instead of over it.
  if (!tile && !expectsPhoto) {
    return (
      <View className="items-center bg-pandan-soft px-3 pb-3 pt-6">
        <Icon {...drawing} size={112} />
        <View className="mt-4 self-stretch">{caption}</View>
      </View>
    )
  }
  return (
    <View className={cn('aspect-square overflow-hidden bg-track', tile && 'rounded-tile')}>
      <Animated.View className="absolute inset-0" style={mediaStyle}>
        {!expectsPhoto ? (
          <View className="absolute inset-0 items-center justify-center bg-pandan-soft">
            <Icon {...drawing} size={84} />
          </View>
        ) : null}
        {expectsPhoto && !shown && !failed ? (
          <View
            className="absolute inset-0"
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={t('loading')}
          >
            <Skeleton width="100%" height="100%" rounded={false} />
          </View>
        ) : null}
        {failed ? (
          <View className="absolute inset-0 items-center justify-center">
            <Icon set="system" name="photo" size={tile ? 36 : 48} />
          </View>
        ) : null}
        {privateUri ? (
          <Image
            source={{ uri: privateUri }}
            cachePolicy="memory"
            contentFit="cover"
            style={{ width: '100%', height: '100%' }}
            accessibilityLabel={name}
            onLoad={() => {
              setShownSource(source)
              setFailedSource(null)
            }}
            onError={() => {
              setShownSource(null)
              setFailedSource(source)
            }}
          />
        ) : photo ? (
          <SocialPhoto
            path={photo}
            visible={visible}
            label={name}
            onShown={(value) => {
              setShownSource(value ? source : null)
              if (value) setFailedSource(null)
            }}
            onFailed={() => setFailedSource(source)}
          />
        ) : null}
      </Animated.View>
      <View className={cn('absolute', tile ? 'inset-x-1.5 bottom-1.5' : 'inset-x-3 bottom-3')}>
        {caption}
      </View>
    </View>
  )
}

type FollowButtonProps = {
  id: string
  following: boolean
  fullWidth?: boolean
}

function FollowButtonControl({
  id,
  following,
  fullWidth = false,
  own,
  ownPending,
  ownError,
  retryOwn,
  action,
  online,
}: FollowButtonProps & {
  own: SocialProfile | null | undefined
  ownPending: boolean
  ownError: boolean
  retryOwn: () => unknown
  action: SocialTask
  online: boolean
}) {
  const { t } = useTranslation('social')
  const viewer = useUserId()
  const router = useRouter()
  if (id === viewer) return null
  const needsProfile = !following
  const retryProfile = needsProfile && own === undefined && ownError
  const waitingForProfile = needsProfile && (ownPending || (own === undefined && !ownError))
  return (
    <Button
      size="sm"
      variant={following ? 'neutral' : 'secondary'}
      fullWidth={fullWidth}
      disabled={!online || waitingForProfile}
      loading={action.isPending}
      onPress={() => {
        if (!following) {
          if (own === undefined) {
            if (ownError) retryOwn()
            return
          }
          if (own?.quarantined) {
            router.push(
              own
                ? { pathname: '/social/profile/[id]', params: { id: viewer } }
                : '/settings/account',
            )
            return
          }
        }
        action.press({ action: 'follow', id, following: !following })
      }}
    >
      {t(retryProfile ? 'retry' : following ? 'unfollow' : 'follow')}
    </Button>
  )
}

export function FollowButton(props: FollowButtonProps) {
  const own = useSocialProfile()
  const action = useSocialTask()
  const online = useSocialOnline()
  return (
    <FollowButtonControl
      {...props}
      own={own.data}
      ownPending={own.isPending}
      ownError={own.isError}
      retryOwn={own.refetch}
      action={action}
      online={online}
    />
  )
}

export function PersonRow({
  person,
  visible = true,
  navigable = true,
  trailing,
}: {
  person: SocialProfile
  visible?: boolean
  navigable?: boolean
  trailing?: ReactElement
}) {
  const router = useRouter()
  const { t } = useTranslation('social')
  const name = person.display_name || t('unknownPerson')
  const identity = (
    <>
      <ProRing pro={person.is_pro} size="sm">
        <SocialPhoto path={person.avatar_path} visible={visible} avatar label={name} />
      </ProRing>
      <View className="min-w-0 flex-1">
        <Text variant="label" numberOfLines={1}>
          {name}
        </Text>
        <Text variant="meta" numberOfLines={1}>
          {person.handle ? `@${person.handle}` : ''}
        </Text>
      </View>
    </>
  )
  return (
    <View className="flex-row items-center gap-3 py-3">
      {navigable ? (
        <Tappable
          className="min-h-sm min-w-0 flex-1 flex-row items-center gap-3"
          onPress={() =>
            router.push({ pathname: '/social/profile/[id]', params: { id: person.user_id } })
          }
          accessibilityRole="button"
          accessibilityLabel={[name, person.handle ? `@${person.handle}` : '']
            .filter(Boolean)
            .join(', ')}
        >
          {identity}
        </Tappable>
      ) : (
        <View className="min-h-sm min-w-0 flex-1 flex-row items-center gap-3">{identity}</View>
      )}
      {trailing ?? <FollowButton id={person.user_id} following={person.is_following} />}
    </View>
  )
}

export function ReviewNotice({
  status,
  reason,
  kind,
  id,
}: {
  status: SocialReview
  reason: string | null
  kind: SocialKind
  id: string
}) {
  const { t } = useTranslation(['social', 'common'])
  const action = useSocialTask()
  const online = useSocialOnline()
  const colors = useThemeColors()
  const [details, setDetails] = useState(false)
  if (status === 'approved') return null
  const explanation =
    reason === 'content_not_allowed' || reason === 'Edit the text or photo, then try again.'
      ? t('rejectedBody')
      : reason || t(status === 'rejected' ? 'rejectedBody' : 'pendingBody')
  return (
    <>
      <View className="flex-row flex-wrap items-center gap-2 rounded-md bg-kaya-soft px-3 py-2">
        <Badge tone="kaya" size="sm">
          {t(status)}
        </Badge>
        <IconButton
          size="sm"
          variant="ghost"
          accessibilityLabel={t(status)}
          accessibilityHint={explanation}
          onPress={() => setDetails(true)}
        >
          <Icon set="ui" name="info" size={20} tintColor={colors.muted} />
        </IconButton>
        {status === 'pending' && kind !== 'post' ? (
          <Button
            size="sm"
            variant="neutral"
            disabled={!online}
            loading={action.isPending}
            onPress={() => action.press({ action: 'review', kind, id })}
          >
            {t('retryReview')}
          </Button>
        ) : null}
      </View>
      <Sheet
        visible={details}
        onClose={() => setDetails(false)}
        closeLabel={t('common:action.close')}
        title={t(status)}
      >
        <Text>{explanation}</Text>
      </Sheet>
    </>
  )
}

type ContentSafetyProps = {
  kind: SocialKind
  id: string
  authorId: string
  onRemoved?: () => void
  onBlocked?: () => void
  extraAction?: {
    label: string
    title?: string
    description: string
    input: SocialAction
    disabled?: boolean
  }
}

function ContentSafetyControl({
  kind,
  id,
  authorId,
  onRemoved,
  onBlocked,
  extraAction,
  action,
  online,
}: ContentSafetyProps & { action: SocialTask; online: boolean }) {
  const { t } = useTranslation(['social', 'recipes'])
  const [panel, setPanel] = useState<'menu' | 'report' | 'block' | 'extra' | null>(null)
  const afterDismiss = useRef<(() => void) | null>(null)
  const confirming = panel === 'block' || panel === 'extra'
  const confirmLabel = panel === 'extra' && extraAction ? extraAction.label : t('social:block')
  return (
    <>
      <IconButton
        size="sm"
        variant="ghost"
        disabled={!online}
        accessibilityLabel={t('social:options')}
        onPress={() => setPanel('menu')}
      >
        <Icon set="ui" name="more-horizontal" size={22} />
      </IconButton>
      <Sheet
        visible={panel !== null}
        onClose={() => setPanel(null)}
        onDismiss={() => {
          const next = afterDismiss.current
          afterDismiss.current = null
          next?.()
        }}
        dismissible={!action.isPending}
        closeLabel={t('social:cancel')}
        title={
          panel === 'report'
            ? t('social:reportTitle')
            : panel === 'block'
              ? t('social:block')
              : panel === 'extra' && extraAction
                ? (extraAction.title ?? extraAction.label)
                : t('social:options')
        }
        description={
          panel === 'block'
            ? t('social:blockBody')
            : panel === 'extra'
              ? extraAction?.description
              : undefined
        }
        scrollResetKey={panel ?? 'closed'}
        footer={
          confirming ? (
            <View className="flex-row gap-3">
              <Button
                variant="danger"
                className="flex-1"
                loading={action.isPending}
                disabled={!online || (panel === 'extra' && extraAction?.disabled)}
                onPress={() => {
                  const input =
                    panel === 'block'
                      ? ({ action: 'block', id: authorId } as const)
                      : extraAction?.input
                  if (!input) return
                  afterDismiss.current = () => {
                    void action
                      .run(input)
                      .then(() => {
                        if (panel === 'block') onBlocked?.()
                        onRemoved?.()
                      })
                      .catch(() => undefined)
                  }
                  setPanel(null)
                }}
              >
                {confirmLabel}
              </Button>
              <Button
                variant="neutral"
                className="flex-1"
                disabled={action.isPending}
                onPress={() => setPanel(null)}
              >
                {t('social:cancel')}
              </Button>
            </View>
          ) : undefined
        }
      >
        {panel === 'menu' ? (
          <>
            <Button
              fullWidth
              variant="secondary"
              leftIcon={<Icon set="system" name="flag" size={20} />}
              disabled={!online}
              onPress={() => setPanel('report')}
            >
              {t('social:report')}
            </Button>
            {extraAction ? (
              <Button
                fullWidth
                variant="danger"
                leftIcon={<Icon set="ui" name="delete" size={20} />}
                disabled={extraAction.disabled}
                onPress={() => setPanel('extra')}
              >
                {extraAction.label}
              </Button>
            ) : null}
            <Button
              fullWidth
              variant="danger"
              leftIcon={<Icon set="ui" name="close" size={20} />}
              disabled={!online}
              onPress={() => setPanel('block')}
            >
              {t('social:block')}
            </Button>
          </>
        ) : panel === 'report' ? (
          REPORT_REASONS.map((reason) => (
            <Button
              key={reason}
              variant="secondary"
              fullWidth
              loading={action.isPending}
              disabled={!online}
              onPress={() => {
                afterDismiss.current = () => {
                  void action
                    .run({ action: 'report', kind, id, reason })
                    .then(() => onRemoved?.())
                    .catch(() => undefined)
                }
                setPanel(null)
              }}
            >
              {t(`recipes:report.${reason}`)}
            </Button>
          ))
        ) : null}
      </Sheet>
    </>
  )
}

export function ContentSafety(props: ContentSafetyProps) {
  const action = useSocialTask()
  const online = useSocialOnline()
  return <ContentSafetyControl {...props} action={action} online={online} />
}

export const PostCard = memo(function PostCard({
  post,
  visible = true,
  detail = false,
}: {
  post: SocialPost
  visible?: boolean
  detail?: boolean
}) {
  const { t } = useTranslation('social')
  const viewer = useUserId()
  const ownProfile = useSocialProfile()
  const router = useRouter()
  const leavePost = useCallback(() => router.dismissTo('/social'), [router])
  const likeAction = useSocialTask()
  const followAction = useSocialTask()
  const menuAction = useSocialTask()
  const online = useSocialOnline()
  const colors = useThemeColors()
  const [panel, setPanel] = useState<'options' | 'delete' | null>(null)
  const afterDismiss = useRef<(() => void) | null>(null)
  const mine = post.author_id === viewer
  const authorName = post.display_name.trim() || t('unknownPerson')
  const own = ownProfile.data
  const privatePhoto =
    mine && (post.review_status !== 'approved' || post.quarantined)
      ? (post.photo_path ?? undefined)
      : undefined
  const ownPhoto = useMealPhotoUrl(privatePhoto)
  const ownAvatar = useAvatarUrl(mine ? (post.avatar_path ?? undefined) : undefined)
  const open = () => router.push({ pathname: '/social/post/[id]', params: { id: post.id } })
  const time = useSocialTime(post.published_at ?? post.created_at)
  const postLabel = usePostLabel()
  const zoom = useSharedValue(1)
  const zoomX = useSharedValue(0)
  const zoomY = useSharedValue(0)
  const mediaSize = useSharedValue(0)
  const heartScale = useSharedValue(0.5)
  const heartOpacity = useSharedValue(0)
  const mediaStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: zoomX.value }, { translateY: zoomY.value }, { scale: zoom.value }],
  }))
  const heartStyle = useAnimatedStyle(() => ({
    opacity: heartOpacity.value,
    transform: [{ scale: heartScale.value }],
  }))
  const toggleLike = () => {
    if (!post.is_liked) {
      if (own === undefined) return
      if (own?.quarantined) {
        router.push(
          own ? { pathname: '/social/profile/[id]', params: { id: viewer } } : '/settings/account',
        )
        return
      }
    }
    likeAction.press({ action: 'like', id: post.id, liked: !post.is_liked })
  }
  const doubleLike = () => {
    if (!online || post.review_status !== 'approved' || likeAction.isPending) return
    if (!post.is_liked && own === undefined) return
    if (!post.is_liked && own?.quarantined) {
      toggleLike()
      return
    }
    heartScale.value = 0.5
    heartOpacity.value = 1
    heartScale.value = withSpring(1, { damping: 12, stiffness: 220 })
    heartOpacity.value = withDelay(550, withTiming(0, { duration: 260 }))
    if (!post.is_liked) toggleLike()
  }
  const isWorkout = post.kind === 'workout'
  const openWorkout = () => router.push({ pathname: '/social/workout', params: { post: post.id } })
  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    // A workout's single tap waits this long for a second one, so it is kept
    // to the chat's quarter second rather than the default half.
    .maxDelay(isWorkout ? 250 : 500)
    .runOnJS(true)
    .onEnd(doubleLike)
    .withTestId(`post-double-tap-${post.id}`)
  // A tap on a workout opens it, every exercise and set, as a tap on one in a
  // group's chat does. It dims under the finger at once; the page itself
  // waits out the double tap, which still likes it, as on a meal.
  const pressed = useSharedValue(0)
  const pressedStyle = useAnimatedStyle(() => ({ opacity: 1 - pressed.value * 0.3 }))
  const singleTap = Gesture.Tap()
    .enabled(isWorkout)
    .onBegin(() => {
      pressed.value = withTiming(1, { duration: 80 })
    })
    .onFinalize(() => {
      pressed.value = withTiming(0, { duration: 160 })
    })
    .runOnJS(true)
    .onEnd((_event, success) => {
      if (success) openWorkout()
    })
    .withTestId(`post-tap-${post.id}`)
  const pinch = Gesture.Pinch()
    .enabled(Boolean(post.photo_path))
    .onUpdate((event) => {
      const scale = Math.min(3, Math.max(1, event.scale))
      zoom.value = scale
      zoomX.value = (mediaSize.value / 2 - event.focalX) * (scale - 1)
      zoomY.value = (mediaSize.value / 2 - event.focalY) * (scale - 1)
    })
    .onFinalize(() => {
      zoom.value = withSpring(1)
      zoomX.value = withSpring(0)
      zoomY.value = withSpring(0)
    })
    .withTestId(`post-pinch-${post.id}`)
  const mediaGesture = Gesture.Simultaneous(Gesture.Exclusive(doubleTap, singleTap), pinch)
  const preview =
    post.kind === 'workout' ? (
      <WorkoutPostPreview post={post} opens />
    ) : (
      <FoodPreview
        name={post.food_name ?? ''}
        photo={privatePhoto ? null : post.photo_path}
        icon={toIcon(post.icon_set, post.icon_name)}
        visible={visible}
        privateUri={ownPhoto.data}
        hasPhoto={Boolean(post.photo_path)}
        photoUnavailable={Boolean(
          privatePhoto && (ownPhoto.isError || (ownPhoto.isSuccess && !ownPhoto.data)),
        )}
        facts={post}
        mediaStyle={mediaStyle}
      />
    )
  return (
    <View className="overflow-hidden border-b-2 border-track bg-surface">
      <View className="flex-row items-center gap-3 px-5 py-3">
        <Tappable
          className="min-h-sm min-w-0 flex-1 flex-row items-center gap-3"
          onPress={() =>
            router.push({ pathname: '/social/profile/[id]', params: { id: post.author_id } })
          }
          accessibilityRole="button"
          accessibilityLabel={[authorName, post.handle ? `@${post.handle}` : '', time]
            .filter(Boolean)
            .join(', ')}
        >
          <ProRing pro={post.author_is_pro} size="sm">
            <SocialPhoto
              path={mine ? null : post.avatar_path}
              privateUri={ownAvatar.data}
              visible={visible}
              avatar
              label={authorName}
            />
          </ProRing>
          <View className="min-w-0 flex-1">
            <Text variant="label" numberOfLines={1}>
              {authorName}
            </Text>
            <Text variant="meta" numberOfLines={1}>
              {[post.handle ? `@${post.handle}` : '', time].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </Tappable>
        {!mine && !post.is_following ? (
          <FollowButtonControl
            id={post.author_id}
            following={false}
            own={ownProfile.data}
            ownPending={ownProfile.isPending}
            ownError={ownProfile.isError}
            retryOwn={ownProfile.refetch}
            action={followAction}
            online={online}
          />
        ) : null}
        {mine ? (
          <IconButton
            size="sm"
            variant="ghost"
            accessibilityLabel={t('options')}
            onPress={() => setPanel('options')}
          >
            <Icon set="ui" name="more-horizontal" size={22} />
          </IconButton>
        ) : (
          <ContentSafetyControl
            kind="post"
            id={post.id}
            authorId={post.author_id}
            onRemoved={detail ? leavePost : undefined}
            action={menuAction}
            online={online}
          />
        )}
      </View>
      <GestureDetector gesture={mediaGesture}>
        <Animated.View
          style={isWorkout ? pressedStyle : undefined}
          accessible
          accessibilityRole={isWorkout ? 'button' : 'image'}
          accessibilityLabel={postLabel(post)}
          accessibilityActions={isWorkout ? [{ name: 'activate' }] : undefined}
          onAccessibilityAction={isWorkout ? openWorkout : undefined}
          onLayout={(event) => {
            mediaSize.value = event.nativeEvent.layout.width
          }}
        >
          {preview}
          <Animated.View
            pointerEvents="none"
            className="absolute inset-0 items-center justify-center"
            style={heartStyle}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Icon set="system" name="heart-filled" size={96} tintColor={colors.hibiscus} />
          </Animated.View>
        </Animated.View>
      </GestureDetector>
      <View className="gap-2 px-5 pb-4 pt-2">
        <View className="flex-row items-center gap-5">
          <Tappable
            className="min-h-sm min-w-[44px] flex-row items-center justify-center gap-1.5"
            disabled={
              !online ||
              post.review_status !== 'approved' ||
              likeAction.isPending ||
              (!post.is_liked && ownProfile.data === undefined)
            }
            accessibilityRole="button"
            accessibilityLabel={`${t(post.is_liked ? 'unlike' : 'like')}, ${t('likes', { count: post.like_count })}`}
            accessibilityState={{
              disabled:
                !online ||
                post.review_status !== 'approved' ||
                likeAction.isPending ||
                (!post.is_liked && ownProfile.data === undefined),
              selected: post.is_liked,
            }}
            onPress={toggleLike}
          >
            <Icon set="system" name={post.is_liked ? 'heart-filled' : 'heart'} size={24} />
            <Text variant="meta">{post.like_count}</Text>
          </Tappable>
          {detail ? (
            <View
              className="min-h-sm min-w-[44px] flex-row items-center justify-center gap-1.5"
              accessible
              accessibilityLabel={t('comments', { count: post.comment_count })}
            >
              <Icon set="system" name="chat" size={24} />
              <Text variant="meta">{post.comment_count}</Text>
            </View>
          ) : (
            <Tappable
              className="min-h-sm min-w-[44px] flex-row items-center justify-center gap-1.5"
              accessibilityRole="button"
              accessibilityLabel={t('comments', { count: post.comment_count })}
              onPress={open}
            >
              <Icon set="system" name="chat" size={24} />
              <Text variant="meta">{post.comment_count}</Text>
            </Tappable>
          )}
        </View>
        {post.caption ? <Text numberOfLines={detail ? undefined : 2}>{post.caption}</Text> : null}
        {post.audience === 'followers' ? (
          <View className="flex-row items-center gap-1.5">
            <Icon set="system" name="lock" size={17} />
            <Text variant="meta">{t('followersOnly')}</Text>
          </View>
        ) : null}
        {mine ? (
          <ReviewNotice
            status={post.quarantined ? 'quarantined' : post.review_status}
            reason={post.review_reason}
            kind="post"
            id={post.id}
          />
        ) : null}
      </View>
      <Sheet
        visible={panel !== null}
        onClose={() => setPanel(null)}
        onDismiss={() => {
          const next = afterDismiss.current
          afterDismiss.current = null
          next?.()
        }}
        dismissible={!menuAction.isPending}
        closeLabel={t('cancel')}
        title={t(panel === 'delete' ? 'deletePost' : 'options')}
        description={panel === 'delete' ? t('deletePostBody') : undefined}
        scrollResetKey={panel ?? 'closed'}
        footer={
          panel === 'delete' ? (
            <View className="flex-row gap-3">
              <Button
                variant="danger"
                className="flex-1"
                loading={menuAction.isPending}
                disabled={!online}
                onPress={() => {
                  afterDismiss.current = () => {
                    void menuAction
                      .run({ action: 'deletePost', id: post.id })
                      .then(() => {
                        if (detail) leavePost()
                      })
                      .catch(() => undefined)
                  }
                  setPanel(null)
                }}
              >
                {t('deletePost')}
              </Button>
              <Button
                variant="neutral"
                className="flex-1"
                disabled={menuAction.isPending}
                onPress={() => setPanel(null)}
              >
                {t('cancel')}
              </Button>
            </View>
          ) : undefined
        }
      >
        {panel === 'options' ? (
          <>
            <Button
              fullWidth
              variant="secondary"
              leftIcon={<Icon set="ui" name="edit" size={20} />}
              onPress={() => {
                afterDismiss.current = () =>
                  router.push({ pathname: '/social/compose', params: { postId: post.id } })
                setPanel(null)
              }}
            >
              {t('editPost')}
            </Button>
            <Button
              fullWidth
              variant="danger"
              leftIcon={<Icon set="ui" name="delete" size={20} />}
              disabled={!online}
              onPress={() => setPanel('delete')}
            >
              {t('deletePost')}
            </Button>
          </>
        ) : null}
      </Sheet>
    </View>
  )
})

/**
 * A workout post's workout, in the viewer's own weight unit. On the feed it
 * `opens` the whole workout; in the composer it is only a preview.
 */
export function WorkoutPostPreview({ post, opens = false }: { post: SocialPost; opens?: boolean }) {
  const { data: settings } = useSettings()
  return (
    <WorkoutPreview
      name={post.workout_name ?? ''}
      startedAt={post.workout_started_at ?? post.created_at}
      durationS={post.workout_duration_s ?? 0}
      volumeKg={Number(post.workout_volume_kg ?? 0)}
      sets={post.workout_sets ?? 0}
      records={post.workout_records ?? 0}
      exercises={(post.workout_exercises ?? []).map((exercise) => ({
        exerciseId: exercise.exercise_id,
        name: exercise.exercise_name,
        sets: exercise.sets,
      }))}
      unit={unitFor(settings?.units)}
      opens={opens}
    />
  )
}

export const PostTile = memo(function PostTile({
  post,
  visible = true,
}: {
  post: SocialPost
  visible?: boolean
}) {
  const { t } = useTranslation('social')
  const viewer = useUserId()
  const router = useRouter()
  const mine = post.author_id === viewer
  const status = post.quarantined ? 'quarantined' : post.review_status
  const privatePhoto = mine && status !== 'approved' ? (post.photo_path ?? undefined) : undefined
  const ownPhoto = useMealPhotoUrl(privatePhoto)
  const postLabel = usePostLabel()
  return (
    <Tappable
      className="overflow-hidden rounded-md bg-surface p-1"
      accessibilityRole="button"
      accessibilityLabel={[postLabel(post), mine && status !== 'approved' ? t(status) : '']
        .filter(Boolean)
        .join(', ')}
      onPress={() => router.push({ pathname: '/social/post/[id]', params: { id: post.id } })}
    >
      {post.kind === 'workout' ? (
        <WorkoutTile post={post} />
      ) : (
        <FoodPreview
          name={post.food_name ?? ''}
          photo={privatePhoto ? null : post.photo_path}
          icon={toIcon(post.icon_set, post.icon_name)}
          visible={visible}
          privateUri={ownPhoto.data}
          hasPhoto={Boolean(post.photo_path)}
          photoUnavailable={Boolean(
            privatePhoto && (ownPhoto.isError || (ownPhoto.isSuccess && !ownPhoto.data)),
          )}
          facts={post}
          variant="tile"
        />
      )}
      {mine && status !== 'approved' ? (
        <Badge className="absolute left-3 top-3" tone="kaya" size="sm">
          {t(status)}
        </Badge>
      ) : null}
    </Tappable>
  )
})

/**
 * A shared workout in a profile's grid, cut down to what a half-width square
 * holds: the first exercise's drawing, the name and how long it took. The post
 * it opens has the rest.
 */
function WorkoutTile({ post }: { post: SocialPost }) {
  const { t } = useTranslation(['workouts', 'common'])
  const first = post.workout_exercises?.[0]
  return (
    <View className="aspect-square overflow-hidden rounded-tile bg-exercise-tile">
      <View className="absolute inset-0 items-center justify-center pb-10">
        {first ? (
          <ExerciseArt exerciseId={first.exercise_id} size={112} />
        ) : (
          <Icon set="body" name="dumbbell" size={72} />
        )}
      </View>
      <View className="absolute inset-x-1.5 bottom-1.5 gap-0.5 rounded-[14px] bg-surface/90 px-2.5 py-1.5">
        <Text numberOfLines={1} className="font-body-black text-[13px] leading-[18px] text-ink">
          {post.workout_name ?? ''}
        </Text>
        <Text className="font-body-bold text-[12px] leading-[16px] text-muted">
          {durationText(t, post.workout_duration_s ?? 0)}
        </Text>
      </View>
    </View>
  )
}

type PageQuery<T> = {
  data?: { pages: SocialPage<T>[] }
  isPending: boolean
  isError: boolean
  isFetching: boolean
  isFetchingNextPage: boolean
  isFetchNextPageError: boolean
  hasNextPage: boolean
  fetchStatus: string
  fetchNextPage: () => Promise<unknown>
  refetch: () => Promise<unknown>
}
export function SocialList<T>({
  query,
  rowKey,
  renderRow,
  empty,
  end,
  header,
  variant = 'cards',
  skeleton,
  columns = 1,
  onRefresh,
  onHeaderShown,
}: {
  query: PageQuery<T>
  rowKey: (row: T) => string
  renderRow: (row: T, visible: boolean) => ReactElement
  /** What an empty list says; null says nothing, for a list with rows drawn above it. */
  empty: string | null
  /** Said under the last row once there are no more pages. */
  end?: string
  header?: ReactElement
  variant?: 'cards' | 'feed' | 'rows' | 'grid'
  /** The loading shape, when the rows are not the variant's usual ones. */
  skeleton?: 'comments'
  columns?: number
  /** What a pull refreshes, when it is more than the list: Social's groups too. */
  onRefresh?: () => Promise<unknown>
  /**
   * Told whether the header can still be on screen, which is while no row
   * below the first is the first one showing. Social's group card polls only
   * then, rather than all the while someone reads the feed far beneath it.
   */
  onHeaderShown?: (shown: boolean) => void
}) {
  const { t } = useTranslation('social')
  const [viewport, setViewport] = useState({ first: 0, last: columns - 1 })
  const [refreshing, setRefreshing] = useState(false)
  const navInset = useNavInset()
  // The newest callback, read by the viewability handler FlatList keeps from its first render.
  const headerShown = useRef(onHeaderShown)
  headerShown.current = onHeaderShown
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const indices = viewableItems.flatMap((item) =>
      typeof item.index === 'number' ? [item.index] : [],
    )
    const first = indices.length ? Math.min(...indices) : -1
    const last = indices.length ? Math.max(...indices) : -1
    headerShown.current?.(first <= 0)
    setViewport((previous) =>
      previous.first === first && previous.last === last ? previous : { first, last },
    )
  }).current
  const seen = new Set<string>()
  const rows = (query.data?.pages.flatMap((page) => page.rows) ?? []).filter((row) => {
    const id = rowKey(row)
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
  const next = () => {
    if (query.hasNextPage && !query.isFetching) void query.fetchNextPage()
  }
  const refresh = async () => {
    setRefreshing(true)
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
    try {
      await (onRefresh ?? query.refetch)()
    } finally {
      setRefreshing(false)
    }
  }
  // On a tab the nav bar floats over the end of the list, so the last row needs
  // that much more room to scroll clear of it. Zero on a pushed page.
  const bottom = 32 + navInset
  const contentContainerStyle =
    variant === 'feed'
      ? { paddingBottom: bottom }
      : variant === 'rows'
        ? { paddingHorizontal: 20, paddingBottom: bottom }
        : variant === 'grid'
          ? { padding: 2, paddingBottom: bottom }
          : { padding: 20, gap: 16, paddingBottom: bottom }
  return (
    <FlatList
      data={rows}
      keyExtractor={rowKey}
      extraData={viewport}
      renderItem={({ item, index }) => {
        // Authorize and decode two nearby rows before a scroll reveals them.
        // Keep the window bounded, including both directions and grid columns.
        const nearby =
          viewport.first >= 0 &&
          index >= viewport.first - 2 * columns &&
          index <= viewport.last + 2 * columns
        const row = renderRow(item, nearby)
        return variant === 'grid' ? (
          <View style={{ flex: 1 / columns }} className="p-0.5">
            {row}
          </View>
        ) : (
          row
        )
      }}
      numColumns={columns}
      onViewableItemsChanged={onViewableItemsChanged}
      viewabilityConfig={{ itemVisiblePercentThreshold: 5 }}
      contentContainerStyle={contentContainerStyle}
      style={{ flex: 1 }}
      ListHeaderComponent={header}
      ListHeaderComponentStyle={
        header ? { marginBottom: variant === 'feed' ? 0 : variant === 'grid' ? 12 : 16 } : undefined
      }
      ItemSeparatorComponent={
        variant === 'rows' ? () => <View className="h-[2px] bg-track" /> : undefined
      }
      keyboardShouldPersistTaps="handled"
      // Counted in items, so a grid needs a row's worth per step to keep up.
      initialNumToRender={4 * columns}
      maxToRenderPerBatch={4 * columns}
      windowSize={5}
      // Background invalidation, such as a completed Like, must not open the
      // native pull-to-refresh control and move the viewport.
      refreshing={refreshing}
      onRefresh={() => {
        void refresh()
      }}
      onEndReached={next}
      // Photo lists fetch the next page two viewports ahead, so the rows after
      // it can authorize and decode before a fling reaches them.
      onEndReachedThreshold={variant === 'feed' || variant === 'grid' ? 2 : 0.6}
      ListEmptyComponent={
        query.isPending && query.fetchStatus !== 'paused' ? (
          <SocialSkeleton variant={skeleton ?? variant} />
        ) : query.fetchStatus === 'paused' || query.isError || empty !== null ? (
          <EmptyState
            title={
              query.fetchStatus === 'paused'
                ? t('offline')
                : query.isError
                  ? t('failed')
                  : (empty ?? '')
            }
          />
        ) : undefined
      }
      ListFooterComponent={
        query.isFetchNextPageError && rows.length > 0 ? (
          <Button
            size="sm"
            variant="ghost"
            onPress={() => {
              void query.fetchNextPage()
            }}
          >
            {t('retry')}
          </Button>
        ) : query.isError && rows.length === 0 ? (
          <Button
            variant="neutral"
            onPress={() => {
              void query.refetch()
            }}
          >
            {t('retry')}
          </Button>
        ) : query.isFetchingNextPage ? (
          <SocialSkeleton variant={skeleton ?? variant} count={1} />
        ) : query.hasNextPage ? (
          <Button
            size="sm"
            variant="ghost"
            onPress={() => {
              void query.fetchNextPage()
            }}
          >
            {t('loadMore')}
          </Button>
        ) : end && rows.length > 0 ? (
          <Text variant="meta" className="text-center">
            {end}
          </Text>
        ) : undefined
      }
      ListFooterComponentStyle={{ padding: 16 }}
    />
  )
}

export function QueryNotice({
  pending,
  error,
  paused,
  unavailable,
  retry,
}: {
  pending?: boolean
  error?: boolean
  paused?: boolean
  unavailable?: boolean
  retry: () => unknown
}) {
  const { t } = useTranslation('social')
  if (pending && !paused) return <SocialSkeleton />
  return (
    <View className="gap-3">
      <EmptyState
        title={
          paused
            ? t('offline')
            : error
              ? t('failed')
              : unavailable
                ? t('unavailable')
                : t('emptyPosts')
        }
      />
      {error ? (
        <Button
          variant="neutral"
          onPress={() => {
            retry()
          }}
        >
          {t('retry')}
        </Button>
      ) : null}
    </View>
  )
}
