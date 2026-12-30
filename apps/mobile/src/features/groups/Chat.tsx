import { useIsMutating } from '@tanstack/react-query'
import { format } from 'date-fns/format'
import { isToday } from 'date-fns/isToday'
import { isYesterday } from 'date-fns/isYesterday'
import { parseISO } from 'date-fns/parseISO'
import * as Haptics from 'expo-haptics'
import { Image } from 'expo-image'
import * as ImagePicker from 'expo-image-picker'
import { useFocusEffect, useIsFocused, useNavigation, useRouter } from 'expo-router'
import {
  createContext,
  Fragment,
  memo,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  AppState,
  FlatList,
  Keyboard,
  Modal,
  Text as PlainText,
  Platform,
  ScrollView,
  type ScrollViewProps,
  TextInput,
  useWindowDimensions,
  View,
  type ViewInstance,
} from 'react-native'
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardChatScrollView } from 'react-native-keyboard-controller'
import Animated, {
  cubicBezier,
  Easing,
  interpolate,
  runOnJS,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  PhotoTooLarge,
  type Recipe,
  storedImageSource,
  UPDATE_SETTINGS_KEY,
  uploadChatPhoto,
  useMealPhotoUrl,
  useRecipes,
  useUserId,
} from '@/data'
import {
  type ChatEvent,
  type ChatFood,
  type ChatPhoto,
  type ChatQuote,
  type ChatRecipe,
  type ChatWorkout,
  type GroupMessage,
  type GroupPerson,
  MESSAGE_REACTIONS,
  type MessageReaction,
  ownMessage,
  PHOTO_CAPTION_MAX,
  photoCaption,
  type RecentFoodPost,
  useGroupAction,
  useGroupChatLive,
  useGroupChatPresence,
  useGroupDetails,
  useGroupThread,
  useMessageReactors,
  useMyGroups,
  useReadAsItArrives,
  useRecentFoodPosts,
  useRecentWorkouts,
} from '@/data/groups'
import { useBlockAuthor } from '@/data/moderation'
import { REPORT_REASONS, type ReportReason } from '@/data/types'
import { count, distance, duration } from '@/features/activity/format'
import { showsDistance, workoutIcon, workoutKindKey } from '@/features/activity/workoutKind'
import { AvatarStage, type Outfit, parseOutfit, useAvatar } from '@/features/avatar'
import { useCopyRecipe } from '@/features/recipes'
import { MealPhoto, type Outgoing, useOutbox } from '@/features/shared'
import { QueryNotice, SocialPhoto } from '@/features/social/components'
import { track } from '@/lib/analytics'
import { datePattern } from '@/lib/dates'
import { energyText } from '@/lib/energy'
import { showTabUnder, useBack } from '@/lib/navigation'
import { dismissGroupChatNotifications, showingGroupChat } from '@/lib/notifications'
import { useTheme, useThemeColors } from '@/theme/useTheme'
import {
  AppBar,
  Button,
  cn,
  footerKeyboardOffset,
  Icon,
  IconButton,
  type IconProps,
  RadioGroup,
  Screen,
  SegmentedControl,
  Sheet,
  Skeleton,
  SkeletonRow,
  Spinner,
  Tappable,
  TEXT_SCALES,
  Text,
  useToast,
} from '@/ui'
import { MacroChips, PillTouch, Thumbs, useVote } from './MealSheet'
import { MENTION, MENTION_ALL, mentionChoices, mentionedHandle, mentionQuery } from './mentions'
import {
  EntryPicture,
  PersonAvatar,
  PersonAvatarLink,
  useGroupTask,
  useOpenGroupFood,
  useOpenGroupWorkout,
  useOpenProfile,
} from './parts'
import { quoteText, shareText } from './shareText'

const ONLINE_PULSE = { from: { opacity: 1 }, to: { opacity: 0.45 } }

/** Whether the app is in front, rather than behind the notification shade or in the background. */
function useAppActive(): boolean {
  const [active, setActive] = useState(() => AppState.currentState === 'active')
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setActive(state === 'active'),
    )
    return () => subscription.remove()
  }, [])
  return active
}

/** What a send carries besides its text, drawn with it while it is on its way. */
type SendMeta = {
  replyTo?: ChatQuote
  food?: ChatFood
  workout?: ChatWorkout
  recipe?: ChatRecipe
  /** A picked photo, by its local file until it is uploaded. */
  photo?: ChatPhoto
  /** The viewer's avatar, as drawn while it is on its way: the outfit others are shown. */
  avatar?: Outfit
}

/**
 * The key each outgoing photo was uploaded under, and when, by request id, so
 * a send retried after its upload landed does not upload the photo a second
 * time. Memory only, as the outbox is.
 */
const uploadedPhotos = new Map<string, { path: string; at: number }>()

/**
 * How long an uploaded key is worth reusing. The jobs Worker deletes a chat
 * photo no message names once it is a day old (`ORPHAN_AFTER_MS` in
 * `workers/jobs/src/jobs/chat-photos.ts`), so a retry later than this uploads
 * again rather than naming bytes that may be gone.
 */
const REUSE_UPLOAD_MS = 20 * 60 * 60 * 1000

/**
 * What a message says when quoted: a photo's camera and caption, as the
 * server stores it, even for a photo the server has not answered for yet.
 */
const quotedBody = (message: GroupMessage): string =>
  message.photo ? ['📷', photoCaption(message.body)].filter(Boolean).join(' ') : message.body

/** A message's own words. Only a shared thing's are ours to put in another unit. */
const bodyText = (message: GroupMessage): string =>
  shareText(message.body, Boolean(message.food || message.recipe))

/** The quote a reply draws of the message it answers. */
const quoteOf = (message: GroupMessage): ChatQuote => ({
  id: message.id,
  author: message.author,
  body: quotedBody(message),
  is_food: Boolean(message.food),
  is_recipe: Boolean(message.recipe),
  is_photo: Boolean(message.photo),
  is_avatar: Boolean(message.avatar),
})

/**
 * The handles of the group's members, for drawing "@handle" as a mention, and
 * the viewer's own, drawn stronger. Read from the group's details, so a
 * handle of someone who left is drawn as plain text.
 */
const Mentions = createContext<{ handles: ReadonlySet<string>; mine: string | null }>({
  handles: new Set(),
  mine: null,
})

/** One of the viewer's posts as the card it becomes once sent. */
const foodOf = (post: RecentFoodPost): ChatFood => ({
  post_id: post.id,
  name: post.food_name ?? '',
  icon_set: post.icon_set,
  icon_name: post.icon_name,
  photo_path: post.photo_path,
  serving_label: null,
  logged_at: post.created_at,
  kcal: post.kcal ?? 0,
  carbs_g: post.carbs_g ?? 0,
  protein_g: post.protein_g ?? 0,
  fat_g: post.fat_g ?? 0,
})

/** One of the viewer's own foods (recipes) as the card it becomes once sent. */
const recipeOf = (recipe: Recipe): ChatRecipe => ({
  id: recipe.id,
  name: recipe.name,
  photo_path: recipe.photoPath ?? null,
  icon_set: recipe.icon?.set ?? null,
  icon_name: recipe.icon?.name ?? null,
  servings: recipe.servings,
  share_slug: recipe.shareSlug,
  kcal: recipe.perServing.kcal,
  carbs_g: recipe.perServing.carbs,
  protein_g: recipe.perServing.protein,
  fat_g: recipe.perServing.fat,
})

/**
 * A group's chat, as a screen of its own laid out the way every messenger is:
 * the thread fills the page from the bottom and the composer sits on the
 * keyboard. A sheet put the composer under the keyboard, since a sheet's body
 * does not move for it; `Screen` lifts its footer with the keyboard and the
 * thread scrolls itself out of the way in the same frames.
 *
 * One thread for the group, as any group chat is. It opens on the newest page
 * and reads the one before as the viewer scrolls up; a chip marks where each
 * day starts. A message is answered by swiping it right, as on WhatsApp, and
 * reacted to with a double tap (a heart), as on Instagram, or from the emoji
 * bar a long press opens over it, as on WhatsApp. The + beside the field shares one of the viewer's recent
 * food posts as a card.
 */
export function ChatScreen({
  groupId,
  reply = false,
}: {
  groupId: string
  /** Opened from its notification, so the keyboard comes up to answer it. */
  reply?: boolean
}) {
  const { t } = useTranslation(['groups', 'common', 'social'])
  const back = useBack('/social')
  const viewer = useUserId()
  const name = useMyGroups().data?.find((group) => group.id === groupId)?.name ?? ''
  const focused = useIsFocused()
  const reduceMotion = useReducedMotion()
  const colors = useThemeColors()
  const online = useGroupChatPresence(groupId, focused)
  const live = useGroupChatLive(groupId)
  const { thread, loadOlder, loadingOlder } = useGroupThread(groupId, live, focused)
  const messages = thread.data?.messages
  const task = useGroupTask()
  const toast = useToast()
  // The emoji bar a long press opens over the thread, and the sheet its ⋯ opens.
  const [picked, setPicked] = useState<Picked | null>(null)
  const [menu, setMenu] = useState<GroupMessage | null>(null)
  // The message whose reactions are being listed, by id so its counts follow the thread.
  const [reactorsOf, setReactorsOf] = useState<string | null>(null)
  // The ⋯ sheet waits for the dimmed layer to finish closing: two native
  // modals at once is one too many on iOS.
  const menuNext = useRef<GroupMessage | null>(null)
  // The message being answered, drawn from the thread as it is now rather
  // than as it was swiped: a shared food's portion corrected meanwhile is
  // quoted corrected, as its card already shows it.
  const [answering, setAnswering] = useState<GroupMessage | null>(null)
  const replying = useMemo(
    () => (answering && messages?.find((message) => message.id === answering.id)) ?? answering,
    [answering, messages],
  )
  const [picking, setPicking] = useState(false)
  const block = useBlockAuthor()
  const field = useRef<React.ComponentRef<typeof TextInput>>(null)
  const list = useRef<FlatList<ChatItem>>(null)
  // Sending lands the viewer on what they sent, as a messenger does, however
  // far up the thread they had scrolled. Inverted, so the newest is offset 0,
  // except on iOS with the keyboard up: the keyboard is a top inset there and
  // the newest sits at minus its height. Scrolling to 0 dropped the thread
  // behind the keyboard on every send, which read as the chat jumping away.
  const inset = useRef(0)
  const onInset = useCallback((insets: { top: number }) => {
    inset.current = insets.top
  }, [])
  const toNewest = useCallback(
    () =>
      list.current?.scrollToOffset({
        offset: Platform.OS === 'ios' ? -inset.current : 0,
        animated: true,
      }),
    [],
  )
  // The same two switches as the group's settings: chat messages (with
  // nudges), and the foods and workouts members share. Unknown until the
  // details load, and the bell waits for them rather than guess.
  const details = useGroupDetails(groupId).data
  // Everyone the viewer may mention: the group's members but themselves.
  // Only those with a handle: someone who never set one up for the feed has
  // none, and cannot be written as a mention.
  const members = useMemo(
    () =>
      (details?.members ?? []).filter((member) => member.id !== viewer && Boolean(member.handle)),
    [details?.members, viewer],
  )
  const mentions = useMemo(
    () => ({
      handles: new Set([
        MENTION_ALL,
        ...(details?.members ?? []).flatMap((member) =>
          member.handle ? [member.handle.toLowerCase()] : [],
        ),
      ]),
      mine: details?.members.find((member) => member.id === viewer)?.handle?.toLowerCase() ?? null,
    }),
    [details?.members, viewer],
  )
  const notify = details?.notify
  const notifyUpdates = details?.notify_updates ?? notify
  const [muting, setMuting] = useState(false)

  // Pushes for this thread stay quiet while it is on screen.
  useFocusEffect(useCallback(() => showingGroupChat(groupId), [groupId]))

  // Once the screen has slid in: a chat opened from its notification, which
  // is pushed over whatever tab was showing, puts Social under itself so back
  // lands on the group's card, and only then brings up the keyboard. The
  // keyboard rising during the push, and the board drawn under it, were the
  // dropped frames of opening a chat from a notification.
  const navigation = useNavigation()
  useEffect(() => {
    let settled = false
    const settle = () => {
      if (settled) return
      settled = true
      showTabUnder(navigation as unknown as Parameters<typeof showTabUnder>[0], 'social')
      if (reply) field.current?.focus()
    }
    const unsubscribe = navigation.addListener('transitionEnd' as never, settle)
    // A screen that is not pushed (the first one of a deep link) has no
    // transition to end. Well past any push, so a slow phone's slide is not
    // cut into by the keyboard.
    const fallback = setTimeout(settle, 1500)
    return () => {
      unsubscribe()
      clearTimeout(fallback)
    }
  }, [navigation, reply])

  // Opening the chat reads it once the thread is on screen, which clears the
  // bar's count: read before the first page landed, a message written in
  // between would be shown and still be pushed. Leaving reads it
  // again only if the thread changed while it was open, judged from the thread
  // as it first loaded rather than the empty one at mount, and then rereads the
  // board's chat bar so its preview is the latest message rather than the one before.
  const action = useGroupAction()
  const markRead = action.mutate
  const latest = messages?.at(-1)?.id ?? null
  const seen = useRef<{ first?: string | null; now: string | null }>({ now: null })
  if (messages) {
    if (seen.current.first === undefined) seen.current.first = latest
    seen.current.now = latest
  }
  const loaded = messages !== undefined
  useEffect(() => {
    if (loaded) markRead({ action: 'read', groupId })
  }, [loaded, groupId, markRead])
  useEffect(() => {
    void dismissGroupChatNotifications(groupId)
    const opened = seen.current
    return () => {
      if (opened.first !== undefined && opened.now !== opened.first) {
        markRead({ action: 'read', groupId, refresh: true })
      }
    }
  }, [groupId, markRead])

  // A message from someone else that lands while the thread is in front of the
  // viewer is read there and then, so its push, sent a few seconds later, does
  // not ring this phone about what its owner just watched arrive.
  const active = useAppActive()
  useReadAsItArrives(
    groupId,
    messages?.at(-1)?.mine === false ? latest : null,
    seen.current.first,
    focused && active,
  )
  // Back in front with this chat open, anything it rang for meanwhile has been read.
  useEffect(() => {
    if (focused && active) void dismissGroupChatNotifications(groupId)
  }, [focused, active, groupId])

  // Sent messages are drawn at once from the outbox and swapped for the
  // server's rows as they arrive; the field never waits.
  const serverIds = useMemo(() => new Set((messages ?? []).map((m) => m.id)), [messages])
  const outbox = useOutbox<SendMeta>(
    `group:${groupId}`,
    async (item) => {
      // A photo goes up first, under the sender's own folder, and the message
      // names the key it was given.
      const photo = item.meta?.photo
      const uploaded = uploadedPhotos.get(item.requestId)
      let photoPath =
        uploaded && Date.now() - uploaded.at < REUSE_UPLOAD_MS ? uploaded.path : undefined
      if (photo && !photoPath && photo.local_uri) {
        try {
          photoPath = await uploadChatPhoto(photo.local_uri)
        } catch (error) {
          if (error instanceof PhotoTooLarge) {
            toast.show({ title: t('photoTooLarge'), tone: 'error' })
            // Every retry would encode the same picture and fail the same
            // way, so the message is taken away rather than left failed.
            throw Object.assign(error, { discard: true })
          }
          throw error
        }
        uploadedPhotos.set(item.requestId, { path: photoPath, at: Date.now() })
      }
      const id = await action.mutateAsync({
        action: 'message',
        groupId,
        body: item.body,
        requestId: item.requestId,
        replyTo: item.meta?.replyTo?.id,
        postId: item.meta?.food?.post_id,
        workout: item.meta?.workout,
        recipeId: item.meta?.recipe?.id,
        photoPath,
        avatar: Boolean(item.meta?.avatar),
        sent: {
          reply_to: item.meta?.replyTo ?? null,
          food: item.meta?.food ?? null,
          workout: item.meta?.workout ?? null,
          recipe: item.meta?.recipe ?? null,
          photo: photo && photoPath ? { path: photoPath, local_uri: photo.local_uri } : null,
          avatar: item.meta?.avatar ?? null,
        },
      })
      uploadedPhotos.delete(item.requestId)
      track('Group Message Sent', {})
      return typeof id === 'string' ? id : null
    },
    serverIds,
  )
  const { send, retry } = outbox
  // A photo picked from the library, waiting above the field for its caption.
  const [attached, setAttached] = useState<string | null>(null)
  const sendText = useCallback(
    (body: string) => {
      const meta: SendMeta = {
        ...(replying ? { replyTo: quoteOf(replying) } : {}),
        ...(attached ? { photo: { path: '', local_uri: attached } } : {}),
      }
      send(body, Object.keys(meta).length > 0 ? meta : undefined)
      setAnswering(null)
      setAttached(null)
      toNewest()
    },
    [send, replying, attached, toNewest],
  )
  const pickPhoto = useCallback(async () => {
    let result: ImagePicker.ImagePickerResult
    try {
      result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 })
    } catch {
      // Most often a HEIC still in iCloud that iOS will not hand over.
      toast.show({ title: t('photoUnavailable'), tone: 'error' })
      return
    }
    const uri = result.canceled ? undefined : result.assets[0]?.uri
    if (uri) {
      setAttached(uri)
      field.current?.focus()
    }
  }, [toast, t])
  const clearPhoto = useCallback(() => setAttached(null), [])
  // The server writes a shared thing's body (its name and its calories or
  // minutes), which is what a push and an older app read. A reply being
  // written is answered by what is shared, rather than left to quote whatever
  // is typed next.
  const share = useCallback(
    (shared: Pick<SendMeta, 'food' | 'workout' | 'recipe'>) => {
      setPicking(false)
      send('', { ...shared, ...(replying ? { replyTo: quoteOf(replying) } : {}) })
      setAnswering(null)
      toNewest()
    },
    [send, replying, toNewest],
  )
  const sendFood = useCallback((post: RecentFoodPost) => share({ food: foodOf(post) }), [share])
  const sendWorkout = useCallback((workout: ChatWorkout) => share({ workout }), [share])
  const sendRecipe = useCallback((recipe: Recipe) => share({ recipe: recipeOf(recipe) }), [share])
  const router = useRouter()
  const dressAvatar = useCallback(() => {
    setPicking(false)
    router.push('/avatar')
  }, [router])
  // The server reads the outfit itself; this one is only drawn meanwhile.
  const sendAvatar = useCallback(
    (outfit: Outfit) => {
      setPicking(false)
      send('👋', {
        avatar: outfit,
        ...(replying ? { replyTo: quoteOf(replying) } : {}),
      })
      setAnswering(null)
      toNewest()
    },
    [send, replying, toNewest],
  )

  const openPicker = useCallback(() => setPicking(true), [])
  const cancelReply = useCallback(() => setAnswering(null), [])
  const startReply = useCallback((message: GroupMessage) => {
    setAnswering(message)
    field.current?.focus()
  }, [])
  const react = useCallback(
    (message: GroupMessage, emoji: MessageReaction | null) => {
      task.press({ action: 'reactMessage', groupId, messageId: message.id, emoji })
    },
    [task.press, groupId],
  )
  // A double tap gives a heart, and a second double tap takes it back.
  const heart = useCallback(
    (message: GroupMessage) => react(message, message.my_reaction === '❤️' ? null : '❤️'),
    [react],
  )
  const closePicker = useCallback(() => setPicked(null), [])
  const vote = useVote()

  // Newest first, for the inverted list: the outbox is newer than anything sent.
  // A chip goes above the first message of each day; above the oldest one held
  // only once there is nothing older, since the page before may continue its day.
  const more = thread.data?.more ?? false
  const rows = useMemo<ChatItem[]>(() => {
    const newestFirst: ChatRow[] = [
      ...[...outbox.pending].reverse().map((item) => ({
        ...ownMessage(viewer, item.requestId, item.body, item.createdAt, {
          reply_to: item.meta?.replyTo ?? null,
          food: item.meta?.food ?? null,
          workout: item.meta?.workout ?? null,
          recipe: item.meta?.recipe ?? null,
          photo: item.meta?.photo ?? null,
          avatar: item.meta?.avatar ?? null,
        }),
        outgoing: item,
      })),
      // A kind of line this app does not know is left out rather than drawn
      // as a like, which is how an app from before dislikes misread them.
      ...[...(messages ?? [])]
        .reverse()
        .filter((message) => !message.event || knownEvent(message.event)),
    ]
    const items: ChatItem[] = []
    newestFirst.forEach((message, index) => {
      items.push(message)
      const day = localDay(message.created_at)
      const older = newestFirst[index + 1]
      if (older ? localDay(older.created_at) !== day : !more) {
        items.push({ id: `day:${day}`, day })
      }
    })
    return items
  }, [outbox.pending, messages, viewer, more])
  // A tap on a reply's quote scrolls to the message it answers and lights it
  // up for a moment, reading older pages first when it is further back than
  // the thread has loaded, as WhatsApp does.
  const [flash, setFlash] = useState<{ id: string; at: number } | null>(null)
  const [seeking, setSeeking] = useState<{ id: string; pages: number } | null>(null)
  const jumpTo = useCallback((id: string) => setSeeking({ id, pages: 0 }), [])
  useEffect(() => {
    if (!seeking) return
    const index = rows.findIndex((row) => row.id === seeking.id)
    if (index >= 0) {
      setSeeking(null)
      list.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true })
      setFlash({ id: seeking.id, at: Date.now() })
      return
    }
    // Twenty pages is a thousand messages back; past that, or once there is
    // nothing older, the message is gone (deleted, hidden or reported).
    if (!more || seeking.pages >= 20) {
      setSeeking(null)
      toast.show({ title: t('replyGone') })
      return
    }
    if (loadingOlder) return
    void loadOlder().then((outcome) => {
      // A page that did not load says nothing about whether the message is
      // there, so it is not counted towards giving up: the walk stops instead.
      if (outcome === 'failed') {
        setSeeking(null)
        toast.show({ title: t('olderFailed'), tone: 'error' })
        return
      }
      if (outcome !== 'loaded') return
      setSeeking((current) =>
        current?.id === seeking.id ? { id: current.id, pages: current.pages + 1 } : current,
      )
    })
  }, [seeking, rows, more, loadingOlder, loadOlder, toast, t])
  // A row not yet measured cannot be scrolled to by index: go near it by the
  // average height, then again once it is drawn.
  const onScrollToIndexFailed = useCallback(
    (info: { index: number; averageItemLength: number }) => {
      list.current?.scrollToOffset({
        offset: info.averageItemLength * info.index,
        animated: false,
      })
      setTimeout(
        () => list.current?.scrollToIndex({ index: info.index, viewPosition: 0.5, animated: true }),
        80,
      )
    },
    [],
  )
  // The photo opened full screen, with who sent it.
  const [viewing, setViewing] = useState<GroupMessage | null>(null)

  const renderItem = useCallback(
    ({ item, index }: { item: ChatItem; index: number }) =>
      'day' in item ? (
        <DayChip day={item.day} />
      ) : item.event ? (
        <EventLine
          message={item}
          event={item.event}
          afterEvent={isEvent(rows[index + 1])}
          beforeEvent={isEvent(rows[index - 1])}
        />
      ) : (
        // Inverted: the row above is the next one in the array. A day chip
        // between two messages starts a new run, as it has no author.
        <MessageRow
          message={item}
          first={authorOf(rows[index + 1]) !== item.author.id}
          last={authorOf(rows[index - 1]) !== item.author.id}
          onPick={setPicked}
          onRetry={retry}
          onReply={startReply}
          onHeart={heart}
          onVote={vote}
          onReactors={setReactorsOf}
          onJump={jumpTo}
          onViewPhoto={setViewing}
          flashAt={flash?.id === item.id ? flash.at : undefined}
          groupId={groupId}
        />
      ),
    [rows, retry, startReply, heart, vote, groupId, jumpTo, flash],
  )
  // The thread rises with the composer as a scroll offset rather than a smaller
  // frame. The shell's padding relaid the screen out every frame, and the
  // composer followed the keys a beat behind them.
  const bottomInset = useSafeAreaInsets().bottom
  const renderScrollComponent = useCallback(
    (props: ScrollViewProps) => (
      <KeyboardChatScrollView
        {...props}
        inverted
        offset={footerKeyboardOffset(bottomInset)}
        onContentInsetChange={onInset}
      />
    ),
    [bottomInset, onInset],
  )
  return (
    <Mentions.Provider value={mentions}>
      <Screen
        scroll={false}
        keyboardAvoid="footer"
        flush
        headerGap={false}
        headerTopGap={false}
        header={
          <AppBar
            className="pt-0"
            onBack={back}
            backLabel={t('common:action.back')}
            action={
              notify === undefined || notifyUpdates === undefined ? undefined : (
                <IconButton
                  size="sm"
                  variant="ghost"
                  accessibilityLabel={t('notifications')}
                  onPress={() => setMuting(true)}
                >
                  <Icon
                    set="system"
                    name={notify || notifyUpdates ? 'bell' : 'bell-off'}
                    size={22}
                  />
                </IconButton>
              )
            }
            titleContent={
              <View className="items-center">
                <Text variant="label" numberOfLines={1}>
                  {name || t('chat')}
                </Text>
                {online !== null ? (
                  <View className="flex-row items-center gap-1.5">
                    {online > 0 ? (
                      <Animated.View
                        accessible={false}
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: 4,
                          backgroundColor: colors.pandan,
                          animationName: reduceMotion ? 'none' : ONLINE_PULSE,
                          animationDuration: '900ms',
                          animationDirection: 'alternate',
                          animationIterationCount: 'infinite',
                          animationTimingFunction: cubicBezier(0.77, 0, 0.175, 1),
                          animationPlayState: active ? 'running' : 'paused',
                        }}
                      />
                    ) : null}
                    <Text variant="micro" accessibilityLiveRegion="polite">
                      {t('online', { count: online })}
                    </Text>
                  </View>
                ) : null}
              </View>
            }
          />
        }
        footer={
          <Composer
            ref={field}
            groupName={name}
            onSend={sendText}
            onAttach={openPicker}
            replying={replying}
            onCancelReply={cancelReply}
            photo={attached}
            onPickPhoto={pickPhoto}
            onClearPhoto={clearPhoto}
            members={members}
          />
        }
      >
        {thread.isLoading ? (
          <View className="flex-1 items-center justify-center">
            <Spinner />
          </View>
        ) : !messages && (thread.isError || thread.fetchStatus === 'paused') ? (
          <View className="flex-1 justify-center px-gutter">
            <QueryNotice
              error={thread.isError}
              paused={thread.fetchStatus === 'paused'}
              retry={() => thread.refetch()}
            />
          </View>
        ) : (
          <FlatList
            ref={list}
            className="flex-1"
            inverted
            onScrollToIndexFailed={onScrollToIndexFailed}
            renderScrollComponent={renderScrollComponent}
            data={rows}
            keyExtractor={(item) => item.id}
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            keyboardShouldPersistTaps="handled"
            contentContainerClassName="px-gutter py-3"
            // Inverted, so the end is the top of the thread: scrolling up reads
            // the page before, with a spinner while it comes.
            onEndReached={more ? loadOlder : undefined}
            onEndReachedThreshold={0.5}
            ListFooterComponent={
              loadingOlder ? (
                <View className="items-center py-3">
                  <Spinner />
                </View>
              ) : undefined
            }
            ListEmptyComponent={
              // The list flips this itself, on both platforms.
              <View className="items-center py-xl">
                <Text variant="meta">{t('chatEmpty')}</Text>
              </View>
            }
            renderItem={renderItem}
          />
        )}
        <ReactionBar
          picked={picked}
          onClose={closePicker}
          onReact={(message, emoji) => {
            react(message, message.my_reaction === emoji ? null : emoji)
            setPicked(null)
          }}
          onMore={(message) => {
            setPicked(null)
            // Android has no onDismiss, and no trouble with one modal after another.
            if (Platform.OS === 'ios') menuNext.current = message
            else setMenu(message)
          }}
          onClosed={() => {
            if (menuNext.current) setMenu(menuNext.current)
            menuNext.current = null
          }}
        />
        <MessageMenu
          message={menu}
          onClose={() => setMenu(null)}
          onReply={() => {
            if (menu) startReply(menu)
            setMenu(null)
          }}
          onDelete={() => {
            if (menu) task.press({ action: 'deleteMessage', groupId, messageId: menu.id })
            setMenu(null)
          }}
          onReport={(reason) => {
            if (menu) task.press({ action: 'reportMessage', groupId, messageId: menu.id, reason })
            setMenu(null)
          }}
          onBlock={() => {
            if (menu) block.mutate(menu.author.id)
            setMenu(null)
          }}
        />
        <ReactorsSheet
          groupId={groupId}
          message={messages?.find((message) => message.id === reactorsOf) ?? null}
          onClose={() => setReactorsOf(null)}
          onRemove={(message) => {
            react(message, null)
            // Theirs was the only one left: nothing to list.
            if ((message.reactions ?? []).reduce((sum, r) => sum + r.count, 0) <= 1) {
              setReactorsOf(null)
            }
          }}
        />
        <NotifySheet
          visible={muting}
          notify={notify ?? true}
          notifyUpdates={notifyUpdates ?? true}
          onClose={() => setMuting(false)}
          onChange={(next) => {
            task.press({ action: 'preferences', groupId, ...next })
            setMuting(false)
          }}
        />
        <PhotoViewer message={viewing} onClose={() => setViewing(null)} />
        <SharePicker
          visible={picking}
          onClose={() => setPicking(false)}
          onPickFood={sendFood}
          onPickWorkout={sendWorkout}
          onPickRecipe={sendRecipe}
          onPickAvatar={sendAvatar}
          onDressAvatar={dressAvatar}
        />
      </Screen>
    </Mentions.Provider>
  )
}

/** The phone's own calendar day a message was written on, as `yyyy-MM-dd`. */
function localDay(createdAt: string): string {
  return format(parseISO(createdAt), 'yyyy-MM-dd')
}

/** "Today", "Yesterday" or the date, as the thread names a day. */
function dayLabel(at: Date, today: string, yesterday: string): string {
  if (isToday(at)) return today
  if (isYesterday(at)) return yesterday
  return format(at, datePattern('weekdayDayMonth'))
}

function DayChip({ day }: { day: string }) {
  const { t } = useTranslation('common')
  const label = dayLabel(parseISO(day), t('date.today'), t('date.yesterday'))
  return (
    <View className="items-center pb-3 pt-1">
      <View className="rounded-full bg-surface-alt px-3 py-1">
        <Text variant="micro">{label}</Text>
      </View>
    </View>
  )
}

/** Where the actor's name and the food fall in a notice, so each can be drawn apart without a second string per language. */
const NAME_MARK = '\u2063'
const FOOD_MARK = '\u2064'

/** The liked food's picture, in the sentence just before its name. */
const EVENT_FOOD = 16
/**
 * The actor's face: the chat's own avatar, shrunk to the food's size so the two
 * pictures in a line weigh the same and neither outgrows the caption.
 */
const EVENT_FACE = EVENT_FOOD
/** The thumbs-up or wave tucked into the face's corner. */
const EVENT_BADGE = 10
/**
 * Lowers the picture onto the line's middle. A view inside text sits on the
 * baseline, which left it riding above the letters beside it.
 */
const EVENT_FOOD_DROP = 3

/**
 * Something that happened rather than something said: a member joining, or
 * liking a fellow member's food. A quiet line in the middle of the thread, as
 * a messenger draws its own notices, with nothing to reply to or react to.
 *
 * No chip behind it: a filled shape read as one more message. The face says who
 * at a glance and its badge says what; a like shows the food's own picture
 * before its name, wherever the language puts the name. One line at most, cut
 * short with an ellipsis, so a long food name never turns a notice into a
 * paragraph.
 */
function EventLine({
  message,
  event,
  afterEvent,
  beforeEvent,
}: {
  message: GroupMessage
  event: ChatEvent
  afterEvent: boolean
  beforeEvent: boolean
}) {
  const { t } = useTranslation('groups')
  const viewer = useUserId()
  const actor = message.mine ? t('you') : message.author.name
  const name = NAME_MARK
  const food = event.kind === 'liked' ? event.food : null
  const text =
    event.kind === 'joined'
      ? message.mine
        ? t('eventJoinedYou')
        : t('eventJoined', { name })
      : !food
        ? t('eventLikedGone', { name })
        : food.owner.id === viewer
          ? t('eventLikedYours', { name, food: FOOD_MARK })
          : message.mine
            ? t('eventLikedByYou', { owner: food.owner.name, food: FOOD_MARK })
            : t('eventLiked', { name, owner: food.owner.name, food: FOOD_MARK })
  const label = text
    .split(NAME_MARK)
    .join(actor)
    .split(FOOD_MARK)
    .join(food?.name ?? '')
  // The actor and the food stand out from the muted rest. Your own notices write
  // "You" into the string itself, so only another member's name is marked.
  const parts = text.split(/([\u2063\u2064])/).filter(Boolean)
  // A run of notices reads as one block, with more room around the block than a
  // new run of messages gets, so it never sits tight under a time. Inside it,
  // enough room that one line's badge does not crowd the next line's face.
  return (
    <View
      className={cn(
        // Barely inset inside the thread's gutter: a face and a photo leave the
        // words less room, and a wide inset cut most food names short.
        'flex-row items-center justify-center gap-2 px-2',
        afterEvent ? 'mt-2.5' : 'mt-4',
        !beforeEvent && 'mb-1',
      )}
      accessible
      accessibilityLabel={label}
    >
      <EventFace person={message.author} kind={event.kind} />
      <Text
        variant="caption"
        numberOfLines={1}
        ellipsizeMode="tail"
        className="shrink font-body-semibold"
      >
        {parts.map((part) =>
          part === NAME_MARK ? (
            <Text key="name" variant="caption" className="text-body">
              {actor}
            </Text>
          ) : part === FOOD_MARK && food ? (
            <Fragment key="food">
              <EventFood food={food} />{' '}
              <Text variant="caption" className="text-body">
                {food.name}
              </Text>
            </Fragment>
          ) : (
            part
          ),
        )}
      </Text>
    </View>
  )
}

/** The actor's avatar with a small badge for what they did. */
function EventFace({ person, kind }: { person: GroupPerson; kind: ChatEvent['kind'] }) {
  return (
    <View style={{ width: EVENT_FACE, height: EVENT_FACE }}>
      {/* The chat's smallest avatar, scaled, so a photo, an initial and the Pro
          frame all come out as they do beside a message. */}
      <View style={EVENT_FACE_SCALE}>
        <PersonAvatar person={person} size="xs" />
      </View>
      <View className="absolute" style={{ right: -EVENT_BADGE / 3, bottom: -EVENT_BADGE / 3 }}>
        <Icon
          set="system"
          name={kind === 'joined' ? 'wave-cute' : 'thumbs-up-cute'}
          size={EVENT_BADGE}
        />
      </View>
    </View>
  )
}

/** `PersonAvatar` at `xs` is 30pt; this draws it at `EVENT_FACE` around the same centre. */
const EVENT_FACE_SCALE = {
  position: 'absolute' as const,
  left: (EVENT_FACE - 30) / 2,
  top: (EVENT_FACE - 30) / 2,
  transform: [{ scale: EVENT_FACE / 30 }],
}

/**
 * The liked food's photo, or its drawing. The drawing sits under the photo, so
 * it shows while the photo is signed and stays when signing is refused, as it
 * is for a member's meal older than the board's sixty days.
 */
function EventFood({ food }: { food: NonNullable<Extract<ChatEvent, { kind: 'liked' }>['food']> }) {
  return (
    <View
      className="items-center justify-center overflow-hidden rounded-full bg-surface-alt"
      style={{
        width: EVENT_FOOD,
        height: EVENT_FOOD,
        transform: [{ translateY: EVENT_FOOD_DROP }],
      }}
    >
      <Icon
        {...((food.icon_set && food.icon_name
          ? { set: food.icon_set, name: food.icon_name }
          : { set: 'food', name: 'cooking-pot' }) as IconProps)}
        size={EVENT_FOOD - 2}
      />
      {food.photo_path ? (
        <View className="absolute inset-0">
          <EntryPicture
            entry={{
              name: food.name,
              photo_path: food.photo_path,
              icon_set: null,
              icon_name: null,
            }}
            ownerId={food.owner.id}
          />
        </View>
      ) : null}
    </View>
  )
}

/** The send button's size, larger than the field's height so a thumb finds it. */
const SEND = 48

/**
 * A draft cut to a caption's length by code points, as Postgres counts them,
 * so an emoji at the cut is kept or dropped whole: half of one is not valid
 * text and would fail the send on every retry.
 */
const toCaption = (text: string) => [...text].slice(0, PHOTO_CAPTION_MAX).join('')

/** The picked photo's thumbnail above the field. */
const THUMB = 56

/** A soft shadow cast up over the thread, so the panel reads as lifted off it. */
const PANEL_SHADOW = {
  shadowColor: '#000',
  shadowOpacity: 0.08,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: -4 },
  elevation: 6,
}

/** A row of the mention list, tall enough for a face and two lines. */
const MENTION_ROW = 60
/** About three and a half rows show, so the half row says there is more to scroll. */
const MENTION_PANEL_MAX = MENTION_ROW * 3.5

/**
 * The members a mention could mean, laid out as WhatsApp's: a panel the
 * width of the screen sitting on the composer, "@all" first, then each member
 * with their face and name over their handle, a hairline under each from the
 * text on. It scrolls past three and a half rows, and a chevron tucks it away
 * until the next "@".
 */
function MentionPanel({
  members,
  offerAll,
  onPick,
  onTuck,
}: {
  members: GroupPerson[]
  offerAll: boolean
  onPick: (handle: string) => void
  onTuck: () => void
}) {
  const { t } = useTranslation('groups')
  const rows = [
    ...(offerAll ? [{ key: MENTION_ALL, all: true as const }] : []),
    ...members.map((member) => ({ key: member.id, all: false as const, member })),
  ]
  return (
    // Out to the screen's edges, past the footer's gutter, and up to the
    // thread, as WhatsApp's sits flush on the composer.
    <View
      className="-mx-gutter -mt-md rounded-t-[22px] border-t border-line bg-surface"
      style={[{ maxHeight: MENTION_PANEL_MAX }, PANEL_SHADOW]}
    >
      <ScrollView keyboardShouldPersistTaps="always" bounces={false}>
        {rows.map((row, index) => (
          <Tappable
            key={row.key}
            className="flex-row items-center gap-3 pl-gutter"
            style={{ minHeight: MENTION_ROW }}
            onPress={() => onPick(row.all ? MENTION_ALL : row.member.handle)}
            accessibilityRole="button"
            accessibilityLabel={
              row.all ? t('mentionAllHint') : t('mention', { name: row.member.name })
            }
          >
            {row.all ? (
              <View className="h-[40px] w-[40px] items-center justify-center rounded-full bg-surface-alt">
                <Icon set="system" name="users-group" size={26} />
              </View>
            ) : (
              <PersonAvatar person={row.member} size="sm" />
            )}
            <View
              className={cn(
                'min-w-0 flex-1 justify-center self-stretch py-2 pr-14',
                index < rows.length - 1 && 'border-b border-line',
              )}
            >
              <Text variant="label" numberOfLines={1}>
                {row.all ? `@${MENTION_ALL}` : row.member.name}
              </Text>
              <Text variant="caption" numberOfLines={1}>
                {row.all ? t('mentionAllHint') : `@${row.member.handle}`}
              </Text>
            </View>
          </Tappable>
        ))}
      </ScrollView>
      {/* A small round button floating on the list's corner, as WhatsApp's. */}
      <Tappable
        className="absolute bottom-2.5 right-3 h-[36px] w-[36px] items-center justify-center rounded-full border border-line bg-surface"
        style={PILL_SHADOW}
        hitSlop={6}
        onPress={onTuck}
        accessibilityRole="button"
        accessibilityLabel={t('hideMentions')}
      >
        <Icon set="ui" name="chevron-down" size={18} />
      </Tappable>
    </View>
  )
}

/**
 * A pill field that grows to a few lines, a + on its left that shares a food,
 * a photo button inside its right end, and a round send button level with its
 * last line. It holds its own draft, so typing redraws the field and not the
 * thread above it. A reply being written shows what it answers above the
 * field; a picked photo waits there too, and the text becomes its caption.
 * Typing "@" lists the group's members, and picking one writes their handle.
 */
const Composer = memo(function Composer({
  ref,
  groupName,
  onSend,
  onAttach,
  replying,
  onCancelReply,
  photo,
  onPickPhoto,
  onClearPhoto,
  members,
}: {
  ref: React.Ref<React.ComponentRef<typeof TextInput>>
  groupName: string
  onSend: (body: string) => void
  onAttach: () => void
  replying: GroupMessage | null
  onCancelReply: () => void
  /** A picked photo's local file, sent with whatever is typed as its caption. */
  photo: string | null
  onPickPhoto: () => void
  onClearPhoto: () => void
  /** Who can be mentioned: the group's members, less the viewer. */
  members: GroupPerson[]
}) {
  const { t } = useTranslation('groups')
  const colors = useThemeColors()
  const [value, onChange] = useState('')
  const [caret, setCaret] = useState(0)
  // Where to put the caret after a mention is written, held for the one
  // render that moves it; otherwise iOS sends it to the end of the text.
  const [placed, setPlaced] = useState<{ start: number; end: number } | undefined>()
  // A draft longer than a caption may be, written before a photo was picked:
  // `maxLength` does not cut what is already there, and the server would
  // refuse it on every retry.
  useEffect(() => {
    if (photo && [...value].length > PHOTO_CAPTION_MAX) onChange(toCaption(value))
  }, [photo, value])
  const ready = value.trim().length > 0 || Boolean(photo)
  const send = () => {
    const body = (photo ? toCaption(value) : value).trim()
    if (!body && !photo) return
    onChange('')
    onSend(body)
  }
  const typing = mentionQuery(value, caret)
  // Tucked away with the chevron, until the next "@" is typed.
  const [tucked, setTucked] = useState<number | null>(null)
  const open = typing !== null && typing.start !== tucked
  const choices = open ? mentionChoices(members, typing.query) : []
  // "@all" first, as WhatsApp offers it, while what is typed could still be it.
  const offerAll = open && members.length > 0 && MENTION_ALL.startsWith(typing.query)
  const mention = (handle: string) => {
    if (!typing) return
    const before = value.slice(0, typing.start)
    const after = value.slice(caret).replace(/^[a-z0-9_.]*/i, '')
    const written = `@${handle} `
    onChange(`${before}${written}${after.replace(/^ /, '')}`)
    const at = before.length + written.length
    setCaret(at)
    setPlaced({ start: at, end: at })
  }
  const placeholder = photo
    ? t('addCaption')
    : groupName
      ? t('message', { name: groupName })
      : t('send')
  return (
    <View className="gap-2">
      {choices.length > 0 || offerAll ? (
        <MentionPanel
          members={choices}
          offerAll={offerAll}
          onPick={mention}
          onTuck={() => setTucked(typing?.start ?? null)}
        />
      ) : null}
      {replying ? (
        <View className="flex-row items-center gap-2 rounded-[16px] bg-surface-alt py-2 pl-3 pr-1">
          <View className="w-[3px] self-stretch rounded-full bg-pandan" />
          <View className="min-w-0 flex-1">
            <Text variant="micro" className="text-pandan-ink" numberOfLines={1}>
              {replying.mine
                ? t('replyingToSelf')
                : t('replyingTo', { name: replying.author.name })}
            </Text>
            <Text variant="caption" numberOfLines={1}>
              {quoteText(quoteOf(replying))}
            </Text>
          </View>
          <IconButton
            size="xs"
            variant="ghost"
            hitSlop={8}
            onPress={onCancelReply}
            accessibilityLabel={t('cancelReply')}
          >
            <Icon set="ui" name="close" size={16} tintColor={colors.muted} />
          </IconButton>
        </View>
      ) : null}
      {photo ? (
        <View className="flex-row items-center gap-3 pl-1 pt-1">
          <View style={{ width: THUMB, height: THUMB }}>
            <Image
              source={{ uri: photo }}
              contentFit="cover"
              style={{ width: THUMB, height: THUMB, borderRadius: 14 }}
              accessibilityLabel={t('photo')}
            />
            <Tappable
              className="absolute items-center justify-center rounded-full border-2 border-canvas bg-ink"
              style={{ top: -6, right: -6, width: 24, height: 24 }}
              hitSlop={10}
              onPress={onClearPhoto}
              accessibilityRole="button"
              accessibilityLabel={t('removePhoto')}
            >
              <Icon set="ui" name="close" size={12} tintColor={colors.canvas} />
            </Tappable>
          </View>
          <Text variant="caption">{t('photo')}</Text>
        </View>
      ) : null}
      <View className="flex-row items-end gap-2">
        {/* A plain +, as WhatsApp draws it: no circle, so the field gets the
            width. Narrow to look at, a full 44pt to a thumb. */}
        <Tappable
          className="h-[44px] w-[28px] items-center justify-center"
          // Level with the send button's middle, which is taller.
          style={{ marginBottom: (SEND - 44) / 2 }}
          hitSlop={{ top: 6, bottom: 6, left: 10, right: 4 }}
          onPress={onAttach}
          accessibilityRole="button"
          accessibilityLabel={t('share')}
        >
          <Icon set="ui" name="plus" size={20} tintColor={colors.muted} />
        </Tappable>
        <View
          className="min-h-[44px] min-w-0 flex-1 flex-row items-end rounded-[22px] border border-line bg-surface pl-4 pr-1"
          style={{ marginBottom: (SEND - 44) / 2 }}
        >
          <View className="min-w-0 flex-1">
            {/* Drawn here rather than as the input's placeholder, which wraps
                in a multiline field: a long group name made an empty field
                two lines tall. One line, cut with an ellipsis. A plain Text,
                not the app's, which opens the leading for CJK and tall
                scripts and drops Android's font padding: either would put it
                off the line the typed text sits on. */}
            {value ? null : (
              <PlainText
                allowFontScaling={TEXT_SCALES}
                pointerEvents="none"
                numberOfLines={1}
                importantForAccessibility="no"
                accessibilityElementsHidden
                className="absolute inset-x-0 top-2.5 font-body text-[16px] leading-[21px] text-faint"
              >
                {placeholder}
              </PlainText>
            )}
            <TextInput
              allowFontScaling={TEXT_SCALES}
              ref={ref}
              value={value}
              onChangeText={onChange}
              selection={placed}
              onSelectionChange={(event) => {
                setCaret(event.nativeEvent.selection.end)
                setPlaced(undefined)
              }}
              multiline
              // The server puts a camera and a space in front of a caption.
              maxLength={photo ? PHOTO_CAPTION_MAX : 500}
              accessibilityLabel={placeholder}
              // No side padding, which Android adds and iOS does not, so
              // the text starts where the placeholder above is drawn.
              className="max-h-[120px] px-0 py-2.5 font-body text-[16px] leading-[21px] text-ink"
            />
          </View>
          {/* Inside the field's end, as messengers keep the camera: 42pt, so
              it sits in the field's height and still takes a thumb. */}
          <Tappable
            className="h-[42px] w-[40px] items-center justify-center"
            hitSlop={{ top: 2, bottom: 2, left: 2, right: 4 }}
            onPress={onPickPhoto}
            accessibilityRole="button"
            accessibilityLabel={t('attachPhoto')}
          >
            <Icon set="system" name="photo" size={24} />
          </Tappable>
        </View>
        {/* Bigger than the field is tall and with slop all round, since a
            44pt circle at the screen's corner was easy to miss. */}
        <Tappable
          className={cn(
            'items-center justify-center rounded-full',
            ready ? 'bg-pandan' : 'bg-disabled',
          )}
          style={{ width: SEND, height: SEND }}
          hitSlop={{ top: 10, bottom: 10, left: 6, right: 10 }}
          disabled={!ready}
          onPress={send}
          accessibilityRole="button"
          accessibilityLabel={t('send')}
          accessibilityState={{ disabled: !ready }}
        >
          {/* The plane points up and right; nudged so it sits in the middle. */}
          <View style={{ marginLeft: -2, marginTop: 1 }}>
            <Icon
              set="ui"
              name="send"
              size={24}
              tintColor={ready ? colors.onPandan : colors.onDisabled}
            />
          </View>
        </Tappable>
      </View>
    </View>
  )
})

/**
 * One message. The author's picture and name show once at the start of a run
 * of their messages, and the time once at its end, as messengers do, so a
 * burst of short messages reads as one thought rather than a column of stamps.
 */
type ChatRow = GroupMessage & { outgoing?: Outgoing<SendMeta> }
/** A message, or the chip that starts a day. */
type ChatItem = ChatRow | { id: string; day: string }

const EVENT_KINDS: ReadonlySet<string> = new Set<ChatEvent['kind']>(['joined', 'liked'])
const knownEvent = (event: ChatEvent) => EVENT_KINDS.has(event.kind)
// A day chip or an event line has no author of a run, so either side of one
// starts a new run.
const authorOf = (item: ChatItem | undefined) =>
  item && 'author' in item && !item.event ? item.author.id : null
const isEvent = (item: ChatItem | undefined) => Boolean(item && 'author' in item && item.event)

/** The thread's side padding (`px-gutter`), and how much of a row a bubble may take (`max-w-[78%]`). */
const GUTTER = 20
const BUBBLE_MAX = 0.78

/** The small face beside a bubble, and where the bubble starts after it. */
const AVATAR = 30
const BUBBLE_INDENT = AVATAR + 8

/** Where something is drawn on screen. */
type Box = { x: number; y: number; width: number; height: number }
/**
 * A long-pressed message: where its bubble is on screen, where its row (its
 * reactions and time) ends, and whether it ends its run, which shapes the
 * bubble's corner.
 */
type Picked = { message: GroupMessage; bubble: Box; rowBottom: number; last: boolean }

/** Swiped and let go, a row glides back rather than springing past its place. */
const SETTLE = { duration: 180, easing: Easing.out(Easing.cubic) }

const MessageRow = memo(function MessageRow({
  message,
  first,
  last,
  onPick,
  onRetry,
  onReply,
  onHeart,
  onVote,
  onReactors,
  onJump,
  onViewPhoto,
  flashAt,
  groupId,
}: {
  message: ChatRow
  groupId: string
  /** A tap on the reactions under the bubble: who reacted, with what. */
  onReactors: (messageId: string) => void
  /** A tap on the quote of a reply: the message it answers, in the thread. */
  onJump: (messageId: string) => void
  /** A tap on an attached photo: the photo, full screen. */
  onViewPhoto: (message: GroupMessage) => void
  /** When this row was last jumped to, which lights it up for a moment. */
  flashAt?: number
  first: boolean
  last: boolean
  onPick: (picked: Picked) => void
  onRetry: (requestId: string) => void
  onReply: (message: GroupMessage) => void
  onHeart: (message: GroupMessage) => void
  onVote: (entryId: string, mine: -1 | 0 | 1, value: -1 | 1) => void
}) {
  const { t } = useTranslation(['groups', 'common'])
  const colors = useThemeColors()
  const openProfile = useOpenProfile()
  const openWorkout = useOpenGroupWorkout(groupId)
  const openFood = useOpenGroupFood(groupId)
  const router = useRouter()
  const shared = message.workout
  const food = message.food
  const recipe = message.recipe
  const time = format(parseISO(message.created_at), datePattern('time'))
  const outgoing = message.outgoing
  const state = outgoing?.state
  const reactions = message.reactions ?? []
  const gap = first ? 'mt-3' : 'mt-1'
  // A sent avatar takes a spoonful of rice when tapped, with a tap of the
  // phone, as the avatar on Today does when a meal lands.
  const [eating, setEating] = useState(false)
  const eat = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
    setEating(true)
  }, [])
  const ate = useCallback(() => setEating(false), [])
  // A row still on its way, or failed, answers a tap with a retry, not a jump.
  const content = (
    <MessageContent
      message={message}
      last={last}
      faded={state}
      onJump={outgoing ? undefined : onJump}
      eating={eating}
      onEaten={ate}
    />
  )
  // Jumped to from a reply's quote: the row's background glows and fades, as
  // messengers mark the message a quote points at.
  const reduceMotion = useReducedMotion()
  const glow = useSharedValue(0)
  useEffect(() => {
    if (!flashAt) return
    glow.value = withSequence(
      withTiming(1, { duration: reduceMotion ? 0 : 180 }),
      withTiming(1, { duration: 700 }),
      withTiming(0, { duration: reduceMotion ? 0 : 600 }),
    )
  }, [flashAt, glow, reduceMotion])
  const glowing = useAnimatedStyle(() => ({ opacity: glow.value }))
  const highlight = (
    <Animated.View
      pointerEvents="none"
      className="absolute -bottom-1 -top-1 rounded-[12px] bg-pandan-soft"
      style={[{ left: -GUTTER / 2, right: -GUTTER / 2 }, glowing]}
    />
  )
  const photo = message.photo
  // The whole row slides, face and name with the bubble, as WhatsApp's does,
  // and the reply arrow comes in on its left. Moving only the bubble slid it
  // over the face, with the arrow drawn on top of both. Your own bubbles sit
  // against the right edge, where a short one left no room to drag right, so
  // they slide left instead and the arrow comes in on their right.
  const shift = useSharedValue(0)
  const sliding = useAnimatedStyle(() => ({ transform: [{ translateX: shift.value }] }))
  // The bar lines up with the bubble's side and sits above its top, or below
  // the whole row (its reactions and time too) when there is no room above.
  const bubbleBox = useRef<ViewInstance>(null)
  const rowBox = useRef<ViewInstance>(null)
  // The layer is a window of its own, which takes the keyboard down with it;
  // the thread then slid down under a copy left where the message had been.
  // So the keyboard goes first, as WhatsApp's does, and the message is
  // measured once the thread has settled.
  const pick = useCallback(() => {
    const measure = () =>
      bubbleBox.current?.measureInWindow((x, y, width, height) =>
        rowBox.current?.measureInWindow((_rx, rowY, _rw, rowHeight) =>
          onPick({ message, bubble: { x, y, width, height }, rowBottom: rowY + rowHeight, last }),
        ),
      )
    if (!Keyboard.isVisible()) {
      measure()
      return
    }
    let done = false
    const settle = () => {
      if (done) return
      done = true
      hidden.remove()
      clearTimeout(fallback)
      // A frame for the list's own scroll to land with the keyboard.
      requestAnimationFrame(measure)
    }
    const hidden = Keyboard.addListener('keyboardDidHide', settle)
    const fallback = setTimeout(settle, 500)
    Keyboard.dismiss()
  }, [message, onPick, last])
  const pop = usePop(message.my_reaction ?? null, reactions.length > 0)
  // A message still on its way has no actions: it has no id to act on yet.
  const actionable = !outgoing
  const bubble = actionable ? (
    <MessageGestures
      message={message}
      shift={shift}
      onMenu={pick}
      onReply={onReply}
      onHeart={onHeart}
      onOpen={
        message.avatar
          ? eat
          : photo
            ? () => onViewPhoto(message)
            : shared
              ? () => openWorkout(shared, message.author.id)
              : food?.entry_id
                ? () => openFood({ ...food, entry_id: food.entry_id as string }, message.author.id)
                : recipe
                  ? // Your own by its id; anyone else's by its link, which is what
                    // lets a member read a food that is not public.
                    () =>
                      router.push({
                        pathname: '/recipe/[id]',
                        params: { id: message.mine ? recipe.id : recipe.share_slug },
                      })
                  : undefined
      }
      onVote={
        food?.entry_id && !message.mine
          ? (value) => onVote(food.entry_id as string, food.mine ?? 0, value)
          : undefined
      }
      label={[
        message.mine ? t('you') : message.author.name,
        message.avatar
          ? t('tabAvatar')
          : photo
            ? [t('photo'), photoCaption(message.body)].filter(Boolean).join(', ')
            : bodyText(message),
        time,
      ].join(', ')}
      onJump={message.reply_to ? () => onJump(message.reply_to?.id as string) : undefined}
    >
      {content}
    </MessageGestures>
  ) : state === 'failed' && outgoing ? (
    <Tappable
      onPress={() => onRetry(outgoing.requestId)}
      accessibilityRole="button"
      accessibilityLabel={quotedBody(message)}
      accessibilityHint={t('common:delivery.failed')}
    >
      {content}
    </Tappable>
  ) : (
    content
  )
  // The reactions sit on the bubble's lower corner toward the middle of the
  // screen, half over it, as messengers tuck them; a strip of page colour
  // round the chip cuts it out of the bubble. Drawn over the bubble rather than
  // in a row of their own, which left them floating loose under a tall card.
  const pill =
    reactions.length > 0 ? (
      <Animated.View
        className="absolute"
        style={[{ bottom: -PILL_TUCK }, message.mine ? { left: 6 } : { right: 6 }, pop]}
      >
        <ReactionPill
          reactions={reactions}
          mine={message.my_reaction ?? null}
          onPress={() => onReactors(message.id)}
        />
      </Animated.View>
    ) : null
  // The room the tucked chip takes under the bubble, kept clear of the time.
  const tucked = pill ? { marginTop: PILL_TUCK + 2 } : undefined
  if (message.mine) {
    return (
      <Animated.View className={cn('items-end', gap)} style={sliding}>
        {highlight}
        <View ref={rowBox} collapsable={false} className="items-end">
          <View ref={bubbleBox} collapsable={false} className="max-w-[78%]">
            <ReplyArrow shift={shift} side="right" />
            {bubble}
            {pill}
          </View>
          {state === 'failed' ? (
            <View className="mr-1 mt-1 flex-row items-center gap-1" style={tucked}>
              <Icon set="ui" name="warning" size={12} tintColor={colors.hibiscusInk} />
              <Text variant="micro" className="text-hibiscus-ink">
                {t('common:delivery.failed')}
              </Text>
            </View>
          ) : state === 'sending' ? (
            <Text variant="micro" className="mr-1 mt-1" style={tucked}>
              {t('common:delivery.sending')}
            </Text>
          ) : last ? (
            <Text variant="micro" className="mr-1 mt-1" style={tucked}>
              {time}
            </Text>
          ) : tucked ? (
            <View style={tucked} />
          ) : null}
        </View>
      </Animated.View>
    )
  }
  // The face sits level with the bottom of its bubble, as messengers draw it,
  // so the name above and the time below are set off the row rather than
  // inside it; inside, the time pushed the face below the bubble it belongs to.
  // The face and the name open the author's feed.
  return (
    <Animated.View className={gap} style={sliding}>
      {highlight}
      <View ref={rowBox} collapsable={false}>
        {first ? (
          <Tappable
            className="mb-1 self-start"
            style={{ marginLeft: BUBBLE_INDENT + 6 }}
            onPress={() => openProfile(message.author.id)}
            accessibilityRole="button"
            accessibilityLabel={t('openProfile', { name: message.author.name })}
          >
            <Text variant="micro" className="text-ink">
              {message.author.name}
            </Text>
          </Tappable>
        ) : null}
        <View className="flex-row items-end gap-2">
          <ReplyArrow shift={shift} side="left" />
          <View style={{ width: AVATAR }}>
            {last ? <PersonAvatarLink person={message.author} size="xs" /> : null}
          </View>
          <View ref={bubbleBox} collapsable={false} className="max-w-[78%]">
            {bubble}
            {pill}
          </View>
        </View>
        {last ? (
          <Text
            variant="micro"
            className="mt-1"
            style={[{ marginLeft: BUBBLE_INDENT + 6 }, tucked]}
          >
            {time}
          </Text>
        ) : tucked ? (
          <View style={tucked} />
        ) : null}
      </View>
    </Animated.View>
  )
})

/**
 * The reaction pill's pop when the viewer's own reaction lands, as a double
 * tap or the bar gives it: it grows in from small when it is new, or swells
 * and settles when it was already there. A big heart drawn over the bubble
 * used to do this job, and it was clipped by the rows around it, covered the
 * text it was reacting to and sprang about; Instagram's own chat pops the
 * reaction under the bubble instead.
 */
function usePop(mine: string | null, shown: boolean) {
  const reduceMotion = useReducedMotion()
  const scale = useSharedValue(1)
  const before = useRef({ mine, shown })
  // Before paint, so a pill that has just appeared is never drawn full size
  // for a frame before it shrinks to grow in.
  useLayoutEffect(() => {
    const was = before.current
    before.current = { mine, shown }
    if (reduceMotion || !mine || mine === was.mine) return
    scale.value = withSequence(
      withTiming(was.shown ? 1.25 : 0.4, { duration: 0 }),
      withTiming(was.shown ? 1.25 : 1.15, { duration: 140, easing: Easing.out(Easing.quad) }),
      withTiming(1, { duration: 140, easing: Easing.inOut(Easing.quad) }),
    )
  }, [mine, shown, reduceMotion, scale])
  return useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }))
}

/**
 * The arrow a swipe to reply uncovers: left of someone else's face, or right of
 * your own bubble, whichever side the row slides away from. It rides with the
 * row and fades in as the swipe nears the point where letting go answers.
 */
function ReplyArrow({ shift, side }: { shift: SharedValue<number>; side: 'left' | 'right' }) {
  const shown = useAnimatedStyle(() => {
    const pulled = Math.abs(shift.value)
    return {
      opacity: interpolate(pulled, [16, REPLY_AT], [0, 1], 'clamp'),
      transform: [{ scale: interpolate(pulled, [16, REPLY_AT], [0.7, 1], 'clamp') }],
    }
  })
  return (
    <Animated.View
      className="absolute bottom-0 top-0 justify-center"
      style={[{ [side]: -(ARROW + 8) }, shown]}
      pointerEvents="none"
    >
      <View
        className="items-center justify-center rounded-full bg-surface-alt"
        style={{ width: ARROW, height: ARROW }}
      >
        <Icon set="ui" name="reply" size={18} />
      </View>
    </Animated.View>
  )
}
const ARROW = 32

/** A bubble's inside: the quote it answers, then its text, or a food's card. */
function MessageContent({
  message,
  last,
  faded,
  onJump,
  eating = false,
  onEaten,
}: {
  message: GroupMessage
  last: boolean
  faded?: 'sending' | 'failed'
  /** Missing on the copy drawn over the dimmed thread, which takes no taps. */
  onJump?: (messageId: string) => void
  /** A sent avatar plays a bite while this is on. */
  eating?: boolean
  onEaten?: () => void
}) {
  const fade = faded === 'sending' ? 'opacity-70' : faded === 'failed' ? 'opacity-50' : undefined
  if (message.avatar) {
    // No bubble and no backdrop: the figure stands in the thread on its own
    // floor's shadow, as a sticker does.
    return (
      <View className={cn('gap-1', message.mine ? 'items-end' : 'items-start', fade)}>
        {message.reply_to ? <Quote quote={message.reply_to} mine={false} onJump={onJump} /> : null}
        <ChatAvatar
          outfit={message.avatar}
          name={message.author.name}
          seed={message.id}
          eating={eating}
          onEaten={onEaten}
        />
      </View>
    )
  }
  if (message.workout) {
    return (
      <View className={cn('gap-1', fade)}>
        {message.reply_to ? <Quote quote={message.reply_to} mine={false} onJump={onJump} /> : null}
        <WorkoutCard workout={message.workout} />
      </View>
    )
  }
  if (message.recipe) {
    return (
      <View className={cn('gap-1', fade)}>
        {message.reply_to ? <Quote quote={message.reply_to} mine={false} onJump={onJump} /> : null}
        <RecipeCard recipe={message.recipe} mine={message.mine} />
      </View>
    )
  }
  if (message.food) {
    // A food card has no bubble around it, so its quote is drawn on the page
    // in the plain colours whoever sent it.
    return (
      <View className={cn('gap-1', fade)}>
        {message.reply_to ? <Quote quote={message.reply_to} mine={false} onJump={onJump} /> : null}
        <FoodCard food={message.food} ownerId={message.author.id} mine={message.mine} />
      </View>
    )
  }
  const quote = message.reply_to ? (
    <Quote quote={message.reply_to} mine={message.mine} onJump={onJump} />
  ) : null
  // ChatPicture's corners are these radii minus the photo bubble's p-1, so a
  // change to either here needs the same change there.
  const bubble = cn(
    message.mine ? 'bg-pandan' : 'bg-surface',
    last && (message.mine ? 'rounded-br-[6px]' : 'rounded-bl-[6px]'),
    fade,
  )
  if (message.photo) {
    const caption = photoCaption(message.body)
    return (
      <View className={cn('rounded-[18px] p-1', bubble)}>
        {quote ? <View className="px-1.5 pt-0.5">{quote}</View> : null}
        <ChatPicture
          photo={message.photo}
          mine={message.mine}
          name={message.author.name}
          tail={last && !caption}
        />
        {caption ? (
          <MessageText mine={message.mine} className="px-2.5 pb-1 pt-1.5">
            {caption}
          </MessageText>
        ) : null}
      </View>
    )
  }
  return (
    <View className={cn('rounded-[18px] px-3.5 py-2', bubble)}>
      {quote}
      <MessageText mine={message.mine}>{message.body}</MessageText>
    </View>
  )
}

/**
 * A message's words, with every "@handle" of a member drawn as a mention, and
 * one of the viewer bolder still, as messengers draw a mention of you.
 */
function MessageText({
  mine,
  className,
  children,
}: {
  mine: boolean
  className?: string
  children: string
}) {
  const { handles, mine: me } = useContext(Mentions)
  const parts: ReactNode[] = []
  let at = 0
  for (const match of children.matchAll(MENTION)) {
    const handle = mentionedHandle(match[2], handles)
    if (!handle) continue
    const start = (match.index ?? 0) + match[1].length
    if (start > at) parts.push(children.slice(at, start))
    // Only the handle is drawn bold, not a full stop that ends the sentence.
    const end = start + 1 + handle.length
    parts.push(
      <Text
        key={start}
        className={cn(
          'font-body-semibold',
          mine ? 'text-on-pandan underline' : 'text-pandan-ink',
          (handle === me || handle === MENTION_ALL) && !mine && 'bg-pandan-soft',
        )}
      >
        {children.slice(start, end)}
      </Text>,
    )
    at = end
  }
  if (at < children.length) parts.push(children.slice(at))
  return (
    <Text
      variant="body"
      className={cn('text-[16px] leading-[22px]', mine ? 'text-on-pandan' : 'text-ink', className)}
    >
      {parts}
    </Text>
  )
}

/** How tall a sent avatar stands in the thread. */
const CHAT_AVATAR_HEIGHT = 168

/**
 * A sent avatar, drawn live from the outfit the message carries rather than
 * as a picture, so it breathes and can eat. Its idle loop starts at a point
 * of its own, so a run of them does not breathe in step.
 */
function ChatAvatar({
  outfit,
  name,
  seed,
  eating,
  onEaten,
}: {
  outfit: unknown
  name: string
  seed: string
  eating: boolean
  onEaten?: () => void
}) {
  const { t } = useTranslation('social')
  // Still while the thread is behind another screen (the wardrobe, a
  // profile), so a run of avatars does not redraw every frame unseen.
  const focused = useIsFocused()
  const parsed = useMemo(() => parseOutfit(outfit, 'guy'), [outfit])
  const phase = useMemo(
    () => (Number.parseInt(seed.replace(/[^0-9a-f]/gi, '').slice(-4), 16) || 0) / 0x10000,
    [seed],
  )
  return (
    <AvatarStage
      outfit={parsed}
      height={CHAT_AVATAR_HEIGHT}
      mood={AVATAR_SHARE_MOOD}
      backdrop={false}
      eating={eating}
      onEaten={onEaten ?? noop}
      phase={phase}
      animated={focused}
      accessibilityLabel={t('avatarOf', { name })}
    />
  )
}
const noop = () => {}

/** How wide a photo is drawn in its bubble, and its shape: the mockup's landscape crop. */
const PHOTO_MAX_W = 260
const PHOTO_ASPECT = 3 / 4

/**
 * A photo in a bubble: the picked file while it is on its way, the sender's
 * own copy for the sender, and a social signature for everyone else, which is
 * refused once the message is hidden, deleted or its author blocked.
 */
function ChatPicture({
  photo,
  mine,
  name,
  tail,
}: {
  photo: ChatPhoto
  mine: boolean
  name: string
  /** The photo sits in the bubble's tail corner, so that corner squares off too. */
  tail: boolean
}) {
  const { t } = useTranslation('groups')
  const { width } = useWindowDimensions()
  const w = Math.min(PHOTO_MAX_W, Math.round(width * 0.64))
  // Your own just-sent message has no name on it until the thread rereads.
  const label = t('photoFrom', { name: mine ? t('you') : name })
  return (
    <View
      // 14px inside the bubble's 18px and 2px inside its 6px tail, across the
      // bubble's 4px padding. A round photo in a square tail corner left a
      // wedge of bubble showing on that one side.
      className={cn(
        'items-center justify-center overflow-hidden rounded-[14px] bg-surface-alt',
        tail && (mine ? 'rounded-br-[2px]' : 'rounded-bl-[2px]'),
      )}
      style={{ width: w, height: Math.round(w * PHOTO_ASPECT) }}
    >
      <View className="absolute">
        <Icon set="system" name="photo" size={36} />
      </View>
      {photo.local_uri ? (
        <Image
          source={{ uri: photo.local_uri }}
          contentFit="cover"
          style={{ width: '100%', height: '100%' }}
          accessibilityLabel={label}
        />
      ) : mine ? (
        <OwnChatPhoto path={photo.path} label={label} />
      ) : (
        <SocialPhoto path={photo.path} label={label} />
      )}
    </View>
  )
}

function OwnChatPhoto({
  path,
  label,
  fit = 'cover',
}: {
  path: string
  label: string
  fit?: 'cover' | 'contain'
}) {
  const photo = useMealPhotoUrl(path)
  const source = storedImageSource(path, photo.data)
  if (!source) return null
  return (
    <Image
      source={source}
      contentFit={fit}
      cachePolicy="memory-disk"
      transition={0}
      style={{ width: '100%', height: '100%' }}
      accessibilityLabel={label}
    />
  )
}

/**
 * A chat photo full screen on black, the whole picture rather than the
 * bubble's crop. A tap anywhere, or the close button, puts it away.
 */
function PhotoViewer({ message, onClose }: { message: GroupMessage | null; onClose: () => void }) {
  const { t } = useTranslation(['groups', 'common'])
  const insets = useSafeAreaInsets()
  const photo = message?.photo
  const label = message
    ? t('photoFrom', { name: message.mine ? t('you') : message.author.name })
    : ''
  const caption = message ? photoCaption(message.body) : ''
  return (
    <Modal
      visible={Boolean(photo)}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <Tappable
        className="flex-1 bg-black"
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={t('common:action.close')}
      >
        {photo ? (
          photo.local_uri ? (
            <Image
              source={{ uri: photo.local_uri }}
              contentFit="contain"
              style={{ flex: 1 }}
              accessibilityLabel={label}
            />
          ) : message?.mine ? (
            <OwnChatPhoto path={photo.path} label={label} fit="contain" />
          ) : (
            <SocialPhoto path={photo.path} label={label} fit="contain" />
          )
        ) : null}
        {caption ? (
          <View
            className="absolute left-0 right-0 bg-black/60 px-gutter py-3"
            style={{ bottom: 0, paddingBottom: insets.bottom + 12 }}
          >
            <Text variant="body" className="text-[16px] leading-[22px] text-white">
              {caption}
            </Text>
          </View>
        ) : null}
        <View className="absolute" style={{ top: insets.top + 8, right: 12 }}>
          <IconButton
            size="sm"
            variant="ghost"
            onPress={onClose}
            accessibilityLabel={t('common:action.close')}
          >
            <Icon set="ui" name="close" size={22} tintColor="#FFFFFF" />
          </IconButton>
        </View>
      </Tappable>
    </Modal>
  )
}

/**
 * The message a reply answers, quoted at the top of its bubble with a bar down
 * its side. A tap scrolls the thread to it. A gesture-handler tap rather than
 * a Pressable, so it takes the touch from the bubble's own double tap, and it
 * stamps `PillTouch` so a photo bubble's single tap does not open the photo
 * as well.
 */
function Quote({
  quote,
  mine,
  onJump,
}: {
  quote: ChatQuote
  mine: boolean
  onJump?: (messageId: string) => void
}) {
  const { t } = useTranslation('groups')
  const pillTouch = useContext(PillTouch)
  const tap = Gesture.Tap()
    .enabled(Boolean(onJump))
    .runOnJS(true)
    .onBegin(() => {
      if (pillTouch) pillTouch.current = Date.now()
    })
    .onFinalize((_event, success) => {
      if (pillTouch && !success) pillTouch.current = 0
    })
    .onEnd((_event, success) => {
      if (success) onJump?.(quote.id)
    })
  return (
    <GestureDetector gesture={tap}>
      <View
        className={cn(
          'mb-1.5 mt-0.5 flex-row gap-2 overflow-hidden rounded-[10px] py-1.5 pl-2 pr-2.5',
          mine ? 'bg-black/10' : 'bg-surface-alt',
        )}
        accessible
        accessibilityRole="button"
        accessibilityHint={t('jumpToOriginal')}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={() => onJump?.(quote.id)}
        accessibilityLabel={t('quoting', { name: quote.author.name, body: quoteText(quote) })}
      >
        <View className={cn('w-[3px] rounded-full', mine ? 'bg-on-pandan' : 'bg-pandan')} />
        <View className="min-w-0 shrink">
          <Text
            variant="micro"
            numberOfLines={1}
            className={mine ? 'text-on-pandan' : 'text-pandan-ink'}
          >
            {quote.author.name}
          </Text>
          <Text
            variant="caption"
            numberOfLines={2}
            className={mine ? 'text-on-pandan opacity-80' : undefined}
          >
            {quoteText(quote)}
          </Text>
        </View>
      </View>
    </GestureDetector>
  )
}

/** "Morning run", or the kind in the reader's language when it has no name of its own. */
function useWorkoutName() {
  // As an array, which is how the kind keys carry their namespace.
  const { t } = useTranslation(['activity'])
  return (workout: Pick<ChatWorkout, 'name' | 'kind'>) =>
    workout.name ?? t(workoutKindKey(workout.kind))
}

/**
 * A workout shared into the chat: its kind's drawing and name on a band in the
 * colour workouts wear on the board, then up to three figures underneath. A
 * run gets its distance; a logger workout its exercises and sets; either what
 * it burned when that is known.
 */
function WorkoutCard({ workout }: { workout: ChatWorkout }) {
  const { t } = useTranslation(['groups', 'common'])
  const colors = useThemeColors()
  const { width } = useWindowDimensions()
  const name = useWorkoutName()(workout)
  const cardWidth = Math.min(280, Math.round(width * 0.7))
  const far = showsDistance(workout.kind) ? distance(workout.distance_m) : null
  const stats = [
    { key: 'time', label: t('statTime'), value: duration(workout.duration_s) },
    far ? { key: 'distance', label: t('statDistance'), value: far } : null,
    workout.source === 'workout' && workout.exercises
      ? { key: 'exercises', label: t('statExercises'), value: count(workout.exercises) }
      : null,
    workout.source === 'workout' && workout.sets
      ? { key: 'sets', label: t('statSets'), value: count(workout.sets) }
      : null,
    workout.kcal
      ? {
          key: 'kcal',
          label: t('statActive'),
          value: `${energyText(Math.round(workout.kcal))} ${t('common:unit.kcal')}`,
        }
      : null,
  ]
    .filter((stat) => stat !== null)
    .slice(0, 3)
  return (
    <View
      className="overflow-hidden rounded-[18px] border border-line bg-surface"
      style={{ width: cardWidth }}
    >
      <View className="flex-row items-center gap-3 bg-hibiscus-soft px-3 py-3">
        <Icon {...workoutIcon(workout.kind)} size={44} />
        <View className="min-w-0 flex-1">
          <Text variant="label" numberOfLines={2}>
            {name}
          </Text>
          <Text variant="meta" numberOfLines={1}>
            {postedAt(workout.started_at, t('common:date.today'), t('common:date.yesterday'))}
          </Text>
        </View>
        {/* It opens: the same chevron a row that goes somewhere wears. */}
        <Icon set="ui" name="chevron-right" size={16} tintColor={colors.muted} />
      </View>
      <View className="flex-row py-3">
        {stats.map((stat, index) => (
          <View
            key={stat.key}
            className={cn('min-w-0 flex-1 items-center px-2', index > 0 && 'border-l border-line')}
          >
            <Text variant="micro" numberOfLines={1}>
              {stat.label}
            </Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              className="font-body-bold text-[16px] leading-[21px] text-ink"
            >
              {stat.value}
            </Text>
          </View>
        ))}
      </View>
    </View>
  )
}

/**
 * A food shared into the chat: its photo across the card, with a like and a
 * dislike on its corner as the board gives them, then its numbers.
 */
function FoodCard({ food, ownerId, mine }: { food: ChatFood; ownerId: string; mine: boolean }) {
  const { t } = useTranslation(['groups', 'common'])
  const colors = useThemeColors()
  const { width } = useWindowDimensions()
  // Most of a phone's width, as the mockup's card is, and no wider on a tablet.
  const cardWidth = Math.min(280, Math.round(width * 0.7))
  return (
    <View
      className="overflow-hidden rounded-[18px] border border-line bg-surface"
      style={{ width: cardWidth }}
    >
      <View
        className={cn('w-full overflow-hidden', !food.photo_path && 'bg-pandan-soft')}
        style={{ height: Math.round(cardWidth * 0.75) }}
      >
        <EntryPicture entry={food} ownerId={ownerId} iconSize={96} />
        {/* The board's own thumbs, on the photo's corner so the card keeps its
            two lines. A friend's food takes a like or a dislike; yours shows
            the same pills with what friends said, and nothing to press. */}
        {food.entry_id ? (
          <View className="absolute right-2 top-2">
            <Thumbs
              entryId={food.entry_id}
              likes={food.likes ?? 0}
              dislikes={food.dislikes ?? 0}
              mine={food.mine ?? 0}
              isSelf={mine}
              pills
              inGesture
            />
          </View>
        ) : null}
      </View>
      {/* Two lines under the photo: the name with its calories on the right,
          then the macros. A card that opens wears the workout card's chevron;
          one from an older answer, with no entry to open, does not. */}
      <View className="gap-2 p-3">
        <View className="flex-row items-center gap-2">
          <Text variant="label" numberOfLines={1} className="min-w-0 flex-1">
            {food.name}
          </Text>
          <Text className="font-body-bold text-[16px] leading-[21px] text-heading">
            {energyText(Math.round(food.kcal))}{' '}
            <Text variant="caption">{t('common:unit.kcal')}</Text>
          </Text>
          {food.entry_id ? (
            <Icon set="ui" name="chevron-right" size={16} tintColor={colors.muted} />
          ) : null}
        </View>
        <MacroChips food={food} compact />
      </View>
    </View>
  )
}

/**
 * A food's picture from a member's own foods (a recipe): the photo when there
 * is one, its drawing otherwise. Somebody else's photo is signed through its
 * share slug, as the food's own page signs it, since the food may be private.
 */
function RecipePicture({
  recipe,
  mine,
  iconSize,
}: {
  recipe: Pick<ChatRecipe, 'name' | 'photo_path' | 'icon_set' | 'icon_name' | 'share_slug'>
  mine: boolean
  iconSize: number
}) {
  const photo = useMealPhotoUrl(
    recipe.photo_path ?? undefined,
    mine ? undefined : recipe.share_slug,
  )
  const source = storedImageSource(recipe.photo_path ?? undefined, photo.data)
  if (source) return <MealPhoto source={source} accessibilityLabel={recipe.name} />
  return (
    <View className="h-full w-full items-center justify-center">
      <Icon
        {...((recipe.icon_set && recipe.icon_name
          ? { set: recipe.icon_set, name: recipe.icon_name }
          : { set: 'food', name: 'cooking-pot' }) as IconProps)}
        size={iconSize}
      />
    </View>
  )
}

/**
 * One of a member's own foods (a recipe) shared into the chat: its photo, its
 * name, a serving's calories and how many it feeds. A tap opens it. A friend's
 * has an Add button that keeps a copy among the viewer's own foods; it is a
 * gesture tap so it takes the touch from the card's own tap.
 */
function RecipeCard({ recipe, mine }: { recipe: ChatRecipe; mine: boolean }) {
  const { t } = useTranslation(['groups', 'recipes'])
  const colors = useThemeColors()
  const { width } = useWindowDimensions()
  const cardWidth = Math.min(280, Math.round(width * 0.7))
  const { copy, busy } = useCopyRecipe()
  // Saved once from this card, it says so and takes no more taps: each tap is
  // another copy on the viewer's shelf. A ref as well as the state, since two
  // quick taps both land before the state does.
  // The gesture can call an `add` from an earlier render, so the guard is the
  // ref, which stays held once a copy has been made.
  const [saved, setSaved] = useState(false)
  const holding = useRef(false)
  const add = () => {
    if (holding.current) return
    holding.current = true
    void copy({ recipeId: recipe.id, shareSlug: recipe.share_slug }).then((newId) => {
      if (newId) setSaved(true)
      else holding.current = false
    })
  }
  const tap = Gesture.Tap()
    .hitSlop(4)
    .runOnJS(true)
    .onEnd((_event, success) => {
      if (!success) return
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
      add()
    })
  return (
    <View
      className="overflow-hidden rounded-[18px] border border-line bg-surface"
      style={{ width: cardWidth }}
    >
      <View
        className={cn('w-full overflow-hidden', !recipe.photo_path && 'bg-kaya-soft')}
        style={{ height: Math.round(cardWidth * 0.62) }}
      >
        <RecipePicture recipe={recipe} mine={mine} iconSize={88} />
      </View>
      <View className="gap-2 p-3">
        <View className="gap-0.5">
          <Text variant="label" numberOfLines={2}>
            {recipe.name}
          </Text>
          <Text variant="meta" numberOfLines={1}>
            {t('recipePerServing', { kcal: energyText(Math.round(recipe.kcal)) })} ·{' '}
            {t('recipes:servings', { count: recipe.servings })}
          </Text>
        </View>
        {mine ? null : (
          <GestureDetector gesture={tap}>
            <View
              className={cn(
                'min-h-[40px] flex-row items-center justify-center gap-1.5 rounded-full border-[1.5px] px-3',
                saved ? 'border-pandan-soft bg-pandan-soft' : 'border-pandan',
                busy && 'opacity-60',
              )}
              accessible
              accessibilityRole="button"
              accessibilityLabel={
                saved ? t('recipes:detail.savedCopy') : t('recipes:detail.saveCopy')
              }
              accessibilityState={{ busy, disabled: saved }}
              accessibilityActions={[{ name: 'activate' }]}
              onAccessibilityAction={add}
            >
              {busy ? (
                <Spinner size="small" />
              ) : (
                <Icon
                  set="ui"
                  name={saved ? 'check' : 'plus'}
                  size={16}
                  tintColor={colors.pandanInk}
                />
              )}
              <Text
                numberOfLines={1}
                className="shrink font-body-semibold text-[15px] leading-[20px] text-pandan-ink"
              >
                {saved ? t('recipes:detail.savedCopy') : t('recipes:detail.saveCopy')}
              </Text>
            </View>
          </GestureDetector>
        )}
      </View>
    </View>
  )
}

/** The emoji under a bubble: up to three kinds, and how many there are when more than one. */
function ReactionPill({
  reactions,
  mine,
  onPress,
}: {
  reactions: { emoji: string; count: number }[]
  mine: string | null
  onPress: () => void
}) {
  const { t } = useTranslation('groups')
  const total = reactions.reduce((sum, reaction) => sum + reaction.count, 0)
  return (
    <Tappable
      hitSlop={6}
      onPress={onPress}
      className={cn(
        'flex-row items-center gap-0.5 rounded-full border-2 border-canvas px-1.5 py-0.5',
        mine ? 'bg-pandan-soft' : 'bg-surface',
      )}
      style={PILL_SHADOW}
      accessibilityRole="button"
      accessibilityLabel={reactions
        .map((reaction) => t('reactionCount', { emoji: reaction.emoji, count: reaction.count }))
        .join(', ')}
    >
      {reactions.slice(0, 3).map((reaction) => (
        // An emoji's box is taller than Nunito's at the same size: at 18px of
        // leading the top of every face was cut off flat.
        <Text key={reaction.emoji} className="text-[14px] leading-[21px]">
          {reaction.emoji}
        </Text>
      ))}
      {total > 1 ? (
        <Text variant="micro" className="ml-0.5 font-body-semibold text-muted">
          {total}
        </Text>
      ) : null}
    </Tappable>
  )
}

/** How far the reaction chip hangs below its bubble. */
const PILL_TUCK = 16
const PILL_SHADOW = {
  shadowColor: '#000',
  shadowOpacity: 0.08,
  shadowRadius: 4,
  shadowOffset: { width: 0, height: 1 },
  elevation: 2,
}

/** How far a row must be dragged before letting go answers it. */
const REPLY_AT = 56

/**
 * The gestures on a sent message. A drag toward the middle (right for someone
 * else's, left for yours) pulls the row along and uncovers the reply arrow; let go past it and the composer quotes the
 * message, as WhatsApp does. A double tap hearts it, as Instagram does. A long
 * press opens the emoji bar. A screen reader reaches all three as named actions.
 */
function MessageGestures({
  message,
  shift,
  label,
  onMenu,
  onReply,
  onHeart,
  onOpen,
  onVote,
  onJump,
  children,
}: {
  message: GroupMessage
  /** How far the row is pulled, which the row draws. */
  shift: SharedValue<number>
  label: string
  onMenu: () => void
  onReply: (message: GroupMessage) => void
  onHeart: (message: GroupMessage) => void
  /** What a single tap opens: a workout card's workout, a food card's food. Text opens nothing. */
  onOpen?: () => void
  /** A friend's food card's like and dislike, as screen-reader actions. */
  onVote?: (value: -1 | 1) => void
  /**
   * A reply's jump to what it answers, as a screen-reader action: the bubble
   * is one element to a screen reader, so the quote's own tap is out of reach.
   */
  onJump?: () => void
  children: ReactNode
}) {
  const { t } = useTranslation('groups')
  const armed = useSharedValue(false)

  const tick = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
  }
  const reply = () => onReply(message)
  // Toward the middle of the screen: right for someone else's, left for yours.
  const way = message.mine ? -1 : 1
  const pan = Gesture.Pan()
    // One way only, and only after a clear sideways intent, so the thread's
    // vertical scroll is never taken.
    .activeOffsetX(14 * way)
    .failOffsetX(-14 * way)
    .failOffsetY([-10, 10])
    .onUpdate((event) => {
      // Follows the finger, then resists past the point where it counts.
      const x = Math.max(0, event.translationX * way)
      shift.value = way * (x < REPLY_AT ? x : REPLY_AT + (x - REPLY_AT) * 0.25)
      const past = x >= REPLY_AT
      if (past !== armed.value) {
        armed.value = past
        if (past) runOnJS(tick)()
      }
    })
    .onEnd((_event, success) => {
      if (success && armed.value) runOnJS(reply)()
    })
    .onFinalize(() => {
      armed.value = false
      shift.value = withTiming(0, SETTLE)
    })
  // Felt both ways, so taking a heart back is not a tap that did nothing.
  const heart = () => {
    tick()
    onHeart(message)
  }
  // A finger held past a tap's length fails the double tap at once, so the
  // long press below is not kept waiting for it.
  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDuration(250)
    .maxDelay(250)
    .runOnJS(true)
    .onEnd((_event, success) => {
      if (success) heart()
    })
  const longPress = Gesture.LongPress()
    .minDuration(300)
    .runOnJS(true)
    .onStart(() => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {})
      onMenu()
    })
  // A card that opens something (a workout, a food) answers a plain tap at
  // once, dimmed under the finger like any button, so it reads as one. Waiting
  // out a double tap made it feel dead; its heart is in the emoji bar instead.
  const pressed = useSharedValue(0)
  // A tap that landed on a food card's like or dislike is the vote's alone.
  const pillTouch = useRef(0)
  const openUnlessVoted = () => {
    if (!onOpen || Date.now() - pillTouch.current < 1000) return
    tick()
    onOpen()
  }
  const singleTap = Gesture.Tap()
    .enabled(Boolean(onOpen))
    .onBegin(() => {
      pressed.value = withTiming(1, { duration: 80 })
    })
    .onFinalize(() => {
      pressed.value = withTiming(0, { duration: 160 })
    })
    .onEnd((_event, success) => {
      // Decided on the JS thread, after the pill's own stamp (see PillTouch).
      if (success && onOpen) runOnJS(openUnlessVoted)()
    })
  const gesture = Gesture.Race(
    pan,
    onOpen ? Gesture.Exclusive(longPress, singleTap) : Gesture.Exclusive(doubleTap, longPress),
  )

  const dimmed = useAnimatedStyle(() => ({ opacity: 1 - pressed.value * 0.3 }))
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={dimmed}
        accessible
        accessibilityLabel={label}
        accessibilityRole={onOpen ? 'button' : undefined}
        accessibilityActions={[
          ...(onOpen ? [{ name: 'activate' as const }] : []),
          { name: 'longpress', label: t('messageActions') },
          { name: 'reply', label: t('reply') },
          { name: 'heart', label: t('heart') },
          ...(onVote
            ? [
                { name: 'like', label: t('like') },
                { name: 'dislike', label: t('dislike') },
              ]
            : []),
          ...(onJump ? [{ name: 'jump', label: t('showOriginal') }] : []),
        ]}
        onAccessibilityAction={(event) => {
          const name = event.nativeEvent.actionName
          if (name === 'activate') onOpen?.()
          else if (name === 'reply') onReply(message)
          else if (name === 'heart') onHeart(message)
          else if (name === 'like') onVote?.(1)
          else if (name === 'dislike') onVote?.(-1)
          else if (name === 'jump') onJump?.()
          else onMenu()
        }}
      >
        <PillTouch.Provider value={pillTouch}>{children}</PillTouch.Provider>
      </Animated.View>
    </GestureDetector>
  )
}

/** One emoji's key in the bar, and the bar itself: six emoji and the ⋯ after them. */
const KEY = 40
const BAR_W = 7 * KEY + 6 * 2 + 2 * 6 + 2
const BAR_H = KEY + 2 * 6 + 2
/** The room kept between the bar, its bubble and the thread's edges. */
const BAR_GAP = 8

/** The bar fades in growing from just under its size, and fades out. */
const barIn = () => {
  'worklet'
  return {
    initialValues: { opacity: 0, transform: [{ scale: 0.9 }] },
    animations: {
      opacity: withTiming(1, { duration: 140 }),
      transform: [{ scale: withTiming(1, { duration: 160, easing: Easing.out(Easing.cubic) }) }],
    },
  }
}

/**
 * What a long press opens, as WhatsApp draws it: everything dims but the
 * message, drawn again in place over the dim, and the six emoji in a row just
 * above it (under its row when there is no room above), lined up with its
 * side, with a ⋯ for the rest. A tap anywhere else closes it. Reply has its
 * swipe, so the ⋯ sheet is only for what moderation needs.
 *
 * Its own window, as a sheet is, so the dim covers the header and the composer
 * too; the list itself cannot lift one row above a layer laid over it.
 */
function ReactionBar({
  picked,
  onClose,
  onReact,
  onMore,
  onClosed,
}: {
  picked: Picked | null
  onClose: () => void
  onReact: (message: GroupMessage, emoji: MessageReaction) => void
  onMore: (message: GroupMessage) => void
  /** Once the layer has gone, which on iOS is when another modal may open. */
  onClosed: () => void
}) {
  const { t } = useTranslation(['groups', 'common'])
  const { colors, isDark } = useTheme()
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  // What it was showing, kept while it fades away.
  const shown = useRef<Picked | null>(null)
  if (picked) shown.current = picked
  const current = shown.current
  let body: ReactNode = null
  if (current) {
    const { message, bubble, rowBottom, last } = current
    const side = message.mine ? bubble.x + bubble.width - BAR_W : bubble.x
    const left = Math.max(BAR_GAP, Math.min(side, width - BAR_W - BAR_GAP))
    const above = bubble.y - BAR_H - BAR_GAP
    const top =
      above >= insets.top + BAR_GAP
        ? above
        : Math.min(rowBottom + BAR_GAP, height - insets.bottom - BAR_H - BAR_GAP)
    body = (
      <>
        <Tappable
          haptics={false}
          // Darker on a dark theme, where the sheets' 40% barely shows
          // against a near-black thread and the held message stood out little.
          className={cn('absolute inset-0', isDark ? 'bg-black/60' : 'bg-black/40')}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('common:action.close')}
        />
        {/* The message itself, undimmed, exactly where it sits in the thread. */}
        {/* Laid out under the thread's own limit and pinned by its outer
            edge, so it wraps exactly as the original: pinned to the measured
            width, which is rounded, the text came out a line taller. */}
        <View
          pointerEvents="none"
          className={cn('absolute', message.mine ? 'items-end' : 'items-start')}
          style={{
            top: bubble.y,
            width: BUBBLE_MAX * (width - 2 * GUTTER),
            ...(message.mine ? { right: width - bubble.x - bubble.width } : { left: bubble.x }),
          }}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          <View>
            <MessageContent message={message} last={last} />
            {/* Its reactions too, where the row tucks them: drawn over the
                dim without them, the bubble covered the top half of the pill. */}
            {message.reactions?.length ? (
              <View
                className="absolute"
                style={[{ bottom: -PILL_TUCK }, message.mine ? { left: 6 } : { right: 6 }]}
              >
                <ReactionPill
                  reactions={message.reactions}
                  mine={message.my_reaction ?? null}
                  onPress={() => {}}
                />
              </View>
            ) : null}
          </View>
        </View>
        <Animated.View
          key={message.id}
          entering={barIn}
          className="absolute flex-row items-center gap-0.5 rounded-full border border-line bg-surface p-1.5"
          style={[{ left, top, width: BAR_W, height: BAR_H }, BAR_SHADOW]}
        >
          {MESSAGE_REACTIONS.map((emoji) => {
            const chosen = message.my_reaction === emoji
            return (
              <Tappable
                key={emoji}
                onPress={() => onReact(message, emoji)}
                className={cn(
                  'items-center justify-center rounded-full',
                  chosen && 'bg-pandan-soft',
                )}
                style={{ width: KEY, height: KEY }}
                accessibilityRole="button"
                accessibilityState={{ selected: chosen }}
                accessibilityLabel={t('reactWith', { emoji })}
              >
                <Text className="text-[26px] leading-[32px]">{emoji}</Text>
              </Tappable>
            )
          })}
          <Tappable
            onPress={() => onMore(message)}
            className="items-center justify-center rounded-full bg-surface-alt"
            style={{ width: KEY, height: KEY }}
            accessibilityRole="button"
            accessibilityLabel={t('messageActions')}
          >
            <Icon set="ui" name="more-horizontal" size={20} tintColor={colors.muted} />
          </Tappable>
        </Animated.View>
      </>
    )
  }
  return (
    <Modal
      visible={picked !== null}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
      onDismiss={onClosed}
    >
      {/* A modal is its own window, which gesture-handler's root does not
          reach on Android; the food card's thumbs are gesture taps. */}
      <GestureHandlerRootView style={{ flex: 1 }}>{body}</GestureHandlerRootView>
    </Modal>
  )
}

const BAR_SHADOW = {
  shadowColor: '#000',
  shadowOpacity: 0.14,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 4 },
  elevation: 6,
}

/**
 * Who reacted to a message, as WhatsApp lists them from a tap on its
 * reactions: a chip for all of them and one for each emoji, then a row per
 * person with their emoji. The viewer's own row comes first, and a tap on it
 * takes the reaction back.
 */
function ReactorsSheet({
  groupId,
  message,
  onClose,
  onRemove,
}: {
  groupId: string
  message: GroupMessage | null
  onClose: () => void
  onRemove: (message: GroupMessage) => void
}) {
  const { t } = useTranslation(['groups', 'common'])
  // What the sheet was showing, kept while it slides away.
  const shown = useRef<GroupMessage | null>(null)
  if (message) shown.current = message
  const current = shown.current
  const counts = current?.reactions ?? []
  const total = counts.reduce((sum, reaction) => sum + reaction.count, 0)
  // Reread whenever the counts move, so a reaction landing while it is open shows.
  const version = counts.map((reaction) => `${reaction.emoji}${reaction.count}`).join(',')
  const reactors = useMessageReactors(groupId, message?.id ?? null, version)
  const [filter, setFilter] = useState<string | null>(null)
  useEffect(() => {
    if (!message) setFilter(null)
  }, [message])
  // The viewer's own row follows their reaction as drawn, which moves the
  // moment they tap, rather than a list read before the write landed.
  const listed = (reactors.data ?? [])
    .flatMap((r) =>
      !r.mine ? [r] : current?.my_reaction ? [{ ...r, emoji: current.my_reaction }] : [],
    )
    .filter((r) => !filter || r.emoji === filter)
  return (
    <Sheet
      visible={message !== null}
      onClose={onClose}
      closeLabel={t('common:action.close')}
      title={t('reactionsTitle', { count: total })}
    >
      <View className="gap-md">
        <View className="flex-row flex-wrap gap-2">
          {[{ emoji: null, count: total }, ...counts].map((chip) => {
            const chosen = filter === chip.emoji
            return (
              <Tappable
                key={chip.emoji ?? 'all'}
                onPress={() => setFilter(chip.emoji)}
                className={cn(
                  'min-h-[36px] flex-row items-center gap-1.5 rounded-full px-3.5',
                  chosen ? 'bg-pandan-soft' : 'bg-surface-alt',
                )}
                accessibilityRole="button"
                accessibilityState={{ selected: chosen }}
              >
                {chip.emoji ? (
                  <Text className="text-[16px] leading-[22px]">{chip.emoji}</Text>
                ) : (
                  <Text variant="label" className={chosen ? 'text-pandan-ink' : undefined}>
                    {t('reactionsAll')}
                  </Text>
                )}
                <Text variant="label" className={chosen ? 'text-pandan-ink' : 'text-muted'}>
                  {chip.count}
                </Text>
              </Tappable>
            )
          })}
        </View>
        {reactors.isLoading ? (
          <View className="gap-3">
            {[0, 1, 2].map((key) => (
              <SkeletonRow key={key} />
            ))}
          </View>
        ) : !reactors.data && reactors.isError ? (
          <QueryNotice error paused={false} retry={() => reactors.refetch()} />
        ) : (
          <View>
            {listed.map((reactor, index) => {
              const row = (
                <View
                  key={reactor.person.id}
                  className={cn(
                    'min-h-[60px] flex-row items-center gap-md py-2',
                    index > 0 && 'border-t border-line',
                  )}
                >
                  <PersonAvatar person={reactor.person} />
                  <View className="min-w-0 flex-1">
                    <Text variant="label" numberOfLines={1}>
                      {reactor.mine ? t('you') : reactor.person.name}
                    </Text>
                    {reactor.mine ? (
                      <Text variant="caption" numberOfLines={1}>
                        {t('tapToRemove')}
                      </Text>
                    ) : null}
                  </View>
                  <Text className="text-[22px] leading-[30px]">{reactor.emoji}</Text>
                </View>
              )
              return reactor.mine && current ? (
                <Tappable
                  key={reactor.person.id}
                  onPress={() => onRemove(current)}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('you')}, ${reactor.emoji}, ${t('tapToRemove')}`}
                >
                  {row}
                </Tappable>
              ) : (
                <View key={reactor.person.id}>{row}</View>
              )
            })}
          </View>
        )}
      </View>
    </Sheet>
  )
}

type Mute = 'none' | 'chat' | 'updates' | 'all'

/** The bell's choices: hear everything, or mute chat, updates or both. */
function NotifySheet({
  visible,
  notify,
  notifyUpdates,
  onClose,
  onChange,
}: {
  visible: boolean
  notify: boolean
  notifyUpdates: boolean
  onClose: () => void
  onChange: (next: { notify: boolean; notifyUpdates: boolean }) => void
}) {
  const { t } = useTranslation(['groups', 'common'])
  const value: Mute = notify ? (notifyUpdates ? 'none' : 'updates') : notifyUpdates ? 'chat' : 'all'
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      closeLabel={t('common:action.close')}
      title={t('notifications')}
    >
      <RadioGroup<Mute>
        value={value}
        options={[
          { value: 'none', label: t('muteNone') },
          { value: 'chat', label: t('muteChatOnly') },
          { value: 'updates', label: t('muteUpdatesOnly') },
          { value: 'all', label: t('muteAll') },
        ]}
        onChange={(next) =>
          onChange({
            notify: next === 'none' || next === 'updates',
            notifyUpdates: next === 'none' || next === 'chat',
          })
        }
      />
    </Sheet>
  )
}

/**
 * What the emoji bar's ⋯ opens: reply, and what moderation needs (delete your
 * own; report or block someone else's, since anything one person writes for
 * another needs both). Report asks why in the same sheet, as the feed does.
 */
function MessageMenu({
  message,
  onClose,
  onReply,
  onDelete,
  onReport,
  onBlock,
}: {
  message: GroupMessage | null
  onClose: () => void
  onReply: () => void
  onDelete: () => void
  onReport: (reason: ReportReason) => void
  onBlock: () => void
}) {
  const { t } = useTranslation(['groups', 'common', 'social', 'recipes'])
  // What the sheet was showing, kept while it slides away.
  const shown = useRef<GroupMessage | null>(null)
  if (message) shown.current = message
  const current = shown.current
  const [reporting, setReporting] = useState(false)
  // Back on the menu for the next message, however this one closed.
  useEffect(() => {
    if (!message) setReporting(false)
  }, [message])
  return (
    <Sheet
      visible={message !== null}
      onClose={onClose}
      closeLabel={t('common:action.close')}
      title={reporting ? t('social:reportTitle') : undefined}
      description={reporting || !current ? undefined : bodyText(current)}
      scrollResetKey={reporting ? 'report' : 'menu'}
    >
      {reporting ? (
        <View className="gap-md">
          {REPORT_REASONS.map((reason) => (
            <Button key={reason} fullWidth variant="secondary" onPress={() => onReport(reason)}>
              {t(`recipes:report.${reason}`)}
            </Button>
          ))}
        </View>
      ) : (
        <View className="gap-md">
          <Button
            fullWidth
            variant="secondary"
            leftIcon={<Icon set="ui" name="reply" size={20} />}
            onPress={onReply}
          >
            {t('reply')}
          </Button>
          {current?.mine ? (
            <Button fullWidth variant="danger" onPress={onDelete}>
              {t('deleteMessage')}
            </Button>
          ) : (
            <>
              <Button fullWidth variant="secondary" onPress={() => setReporting(true)}>
                {t('report')}
              </Button>
              <Button fullWidth variant="danger" onPress={onBlock}>
                {t('social:block')}
              </Button>
            </>
          )}
        </View>
      )}
    </Sheet>
  )
}

type ShareKind = 'food' | 'workouts' | 'recipes' | 'avatar'

/**
 * The + beside the field: Food, Workouts, My Food and Avatar in a segmented
 * control, and under the one chosen a list of the viewer's recent ones of
 * that kind, one tap to share. Food is a recent post, a workout one logged in
 * the app or recorded by a health store, My Food one of their own written
 * foods, and Avatar their own avatar, sent as a picture. Opens on food, the
 * thing most shared.
 */
function SharePicker({
  visible,
  onClose,
  onPickFood,
  onPickWorkout,
  onPickRecipe,
  onPickAvatar,
  onDressAvatar,
}: {
  visible: boolean
  onClose: () => void
  onPickFood: (post: RecentFoodPost) => void
  onPickWorkout: (workout: ChatWorkout) => void
  onPickRecipe: (recipe: Recipe) => void
  /** The viewer's avatar, in the outfit other people are shown. */
  onPickAvatar: (outfit: Outfit) => void
  /** Off to the wardrobe, for somebody who never dressed their avatar. */
  onDressAvatar: () => void
}) {
  const { t } = useTranslation(['groups', 'common'])
  const [kind, setKind] = useState<ShareKind>('food')
  // Back on food for the next opening, however this one closed: picking
  // closes it without going through onClose.
  useEffect(() => {
    if (!visible) setKind('food')
  }, [visible])
  // All three load as the sheet opens, so switching kinds draws a list that is
  // already there rather than a skeleton each time.
  useRecentFoodPosts(visible)
  useRecentWorkouts(visible)
  return (
    <Sheet visible={visible} onClose={onClose} closeLabel={t('common:action.close')}>
      {/* No title: the control under the handle already says what is on offer. */}
      <View className="gap-md">
        <SegmentedControl
          size="sm"
          value={kind}
          onChange={setKind}
          accessibilityLabel={t('share')}
          options={[
            { value: 'food', label: t('tabFood') },
            { value: 'workouts', label: t('tabWorkouts') },
            { value: 'recipes', label: t('tabMyFood') },
            { value: 'avatar', label: t('tabAvatar') },
          ]}
        />
        {/* Five rows tall whatever is in it, so the sheet holds its height
            when the kind changes rather than jumping to fit each list. */}
        <View style={{ minHeight: CHOICES * CHOICE_ROW }}>
          {kind === 'food' ? (
            <FoodChoices visible={visible} onPick={onPickFood} />
          ) : kind === 'workouts' ? (
            <WorkoutChoices visible={visible} onPick={onPickWorkout} />
          ) : kind === 'recipes' ? (
            <RecipeChoices visible={visible} onPick={onPickRecipe} />
          ) : (
            <AvatarChoice visible={visible} onPick={onPickAvatar} onDress={onDressAvatar} />
          )}
        </View>
      </View>
    </Sheet>
  )
}

/** The most of each kind on offer: the recent foods and workouts come five at a time. */
const CHOICES = 5
const CHOICE_ROW = 68

const SKELETON_ROWS = [0, 1, 2, 3, 4]

/** Rows of grey while a list of choices loads. */
function ChoicesSkeleton() {
  return (
    <View>
      {SKELETON_ROWS.map((key) => (
        <View key={key} className="flex-row items-center gap-md" style={{ height: CHOICE_ROW }}>
          <Skeleton rounded={false} width={52} height={52} className="rounded-[14px]" />
          <View className="flex-1 gap-2">
            <Skeleton width={140} height={14} />
            <Skeleton width={100} height={12} />
          </View>
        </View>
      ))}
    </View>
  )
}

/** One thing to share: its picture, its name, and when or how much under it. */
function Choice({
  picture,
  tint,
  name,
  detail,
  first,
  onPress,
}: {
  picture: ReactNode
  /** The fill behind a drawing, when there is no photo. */
  tint: string
  name: string
  detail: string
  first: boolean
  onPress: () => void
}) {
  const { t } = useTranslation('groups')
  const colors = useThemeColors()
  return (
    <Tappable
      onPress={onPress}
      className="flex-row items-center gap-md"
      style={{ height: CHOICE_ROW }}
      accessibilityRole="button"
      accessibilityLabel={t('shareThis', { name })}
    >
      <View className={cn('h-[52px] w-[52px] overflow-hidden rounded-[14px]', tint)}>
        {picture}
      </View>
      {/* The divider starts at the text, as a list's does, not under the picture. */}
      <View
        className={cn(
          'h-full min-w-0 flex-1 flex-row items-center gap-md',
          !first && 'border-t border-line',
        )}
      >
        <View className="min-w-0 flex-1 gap-0.5">
          <Text variant="label" numberOfLines={1}>
            {name}
          </Text>
          <Text variant="meta" numberOfLines={1}>
            {detail}
          </Text>
        </View>
        <View className="h-9 w-9 items-center justify-center rounded-full bg-pandan-soft">
          {/* The plane points up and right; nudged so it sits in the middle. */}
          <View style={{ marginLeft: -1, marginTop: 1 }}>
            <Icon set="ui" name="send" size={18} tintColor={colors.pandanInk} />
          </View>
        </View>
      </View>
    </Tappable>
  )
}

/** What a list of choices shows while it loads, fails, or is empty, or null to draw it. */
function choicesState(
  query: {
    isLoading: boolean
    isError: boolean
    fetchStatus: string
    data?: unknown[]
    refetch: () => unknown
  },
  empty: string,
): ReactNode | null {
  if (query.isLoading) return <ChoicesSkeleton />
  if (!query.data && (query.isError || query.fetchStatus === 'paused')) {
    return (
      <QueryNotice
        error={query.isError}
        paused={query.fetchStatus === 'paused'}
        retry={() => query.refetch()}
      />
    )
  }
  if (!query.data?.length) {
    return (
      <Text variant="meta" className="py-xl text-center">
        {empty}
      </Text>
    )
  }
  return null
}

function FoodChoices({
  visible,
  onPick,
}: {
  visible: boolean
  onPick: (post: RecentFoodPost) => void
}) {
  const { t } = useTranslation(['groups', 'common'])
  const viewer = useUserId()
  const posts = useRecentFoodPosts(visible)
  const state = choicesState(posts, t('shareFoodEmpty'))
  if (state) return state
  return (
    <View>
      {(posts.data ?? []).map((post, index) => (
        <Choice
          key={post.id}
          first={index === 0}
          onPress={() => onPick(post)}
          name={post.food_name ?? ''}
          detail={`${energyText(Math.round(post.kcal ?? 0))} ${t('common:unit.kcal')} · ${postedAt(post.created_at, t('common:date.today'), t('common:date.yesterday'))}`}
          tint={post.photo_path ? 'bg-surface-alt' : 'bg-pandan-soft'}
          picture={<EntryPicture entry={foodOf(post)} ownerId={viewer} iconSize={38} />}
        />
      ))}
    </View>
  )
}

function WorkoutChoices({
  visible,
  onPick,
}: {
  visible: boolean
  onPick: (workout: ChatWorkout) => void
}) {
  const { t } = useTranslation(['groups', 'common'])
  const workouts = useRecentWorkouts(visible)
  const nameOf = useWorkoutName()
  const state = choicesState(workouts, t('shareWorkoutEmpty'))
  if (state) return state
  return (
    <View>
      {(workouts.data ?? []).map((workout, index) => (
        <Choice
          key={`${workout.source}:${workout.id}`}
          first={index === 0}
          onPress={() => onPick(workout)}
          name={nameOf(workout)}
          detail={`${duration(workout.duration_s)} · ${postedAt(workout.started_at, t('common:date.today'), t('common:date.yesterday'))}`}
          tint="bg-hibiscus-soft"
          picture={
            <View className="h-full w-full items-center justify-center">
              <Icon {...workoutIcon(workout.kind)} size={34} />
            </View>
          }
        />
      ))}
    </View>
  )
}

function RecipeChoices({
  visible,
  onPick,
}: {
  visible: boolean
  onPick: (recipe: Recipe) => void
}) {
  const { t } = useTranslation(['groups', 'common'])
  const recipes = useRecipes('mine')
  const state = choicesState(recipes, t('shareMyFoodEmpty'))
  if (!visible) return null
  if (state) return state
  return (
    <View>
      {(recipes.data ?? []).slice(0, CHOICES).map((recipe, index) => (
        <Choice
          key={recipe.id}
          first={index === 0}
          onPress={() => onPick(recipe)}
          name={recipe.name}
          detail={t('recipePerServing', { kcal: energyText(Math.round(recipe.perServing.kcal)) })}
          tint={recipe.photoPath ? 'bg-surface-alt' : 'bg-kaya-soft'}
          picture={<RecipePicture recipe={recipeOf(recipe)} mine iconSize={38} />}
        />
      ))}
    </View>
  )
}

/** The figure in the avatar tab, and the picture sent: a wink and a thumbs up, as a hello. */
const AVATAR_SHARE_MOOD = 'close'

/**
 * The viewer's avatar as it will arrive, and one button to send it, in a wink
 * and a thumbs up and in the outfit other people are shown (Pro pieces only
 * on a definite yes from the subscription, as on their profile page). The
 * server reads the outfit itself, so this is only what is drawn meanwhile.
 * Somebody who never dressed one is sent to do that first: the server has
 * nothing of theirs to send.
 */
function AvatarChoice({
  visible,
  onPick,
  onDress,
}: {
  visible: boolean
  onPick: (outfit: Outfit) => void
  onDress: () => void
}) {
  const { t } = useTranslation('groups')
  const { sharedOutfit: outfit, sharedPending, loading, chosen } = useAvatar()
  // The server reads the outfit from the account, so a save still on its way
  // (just dressed, or saved offline) would send the old one, or none at all.
  const saving = useIsMutating({ mutationKey: UPDATE_SETTINGS_KEY }) > 0
  if (loading || sharedPending) return <ChoicesSkeleton />
  return (
    <View className="gap-md">
      <AvatarStage
        outfit={outfit}
        mood={AVATAR_SHARE_MOOD}
        height={AVATAR_STAGE}
        animated={visible}
        accessibilityLabel={t('avatarHint')}
      />
      <Text variant="meta" className="text-center">
        {chosen ? t('avatarHint') : t('avatarUnsaved')}
      </Text>
      {chosen ? (
        <Button fullWidth loading={saving} onPress={() => onPick(outfit)}>
          {t('sendAvatar')}
        </Button>
      ) : (
        <Button fullWidth variant="secondary" onPress={onDress}>
          {t('dressAvatar')}
        </Button>
      )}
    </View>
  )
}
/** The avatar's stage, leaving the five rows' height for its line and button. */
const AVATAR_STAGE = CHOICES * CHOICE_ROW - 108

/** "Today, 12:42", "Yesterday, 19:05" or a date, for a post or a workout. */
function postedAt(createdAt: string, today: string, yesterday: string): string {
  const at = parseISO(createdAt)
  const day = dayLabel(at, today, yesterday)
  // The time only beside a relative day; a date is enough on its own.
  return isToday(at) || isYesterday(at) ? `${day}, ${format(at, datePattern('time'))}` : day
}
