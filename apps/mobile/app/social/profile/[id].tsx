import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router'
import { type ReactElement, useCallback, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'
import { useAvatarUrl, useEntitlement, useProfile, useUserId } from '@/data'
import {
  useSocialAvatar,
  useSocialPosts,
  useSocialProfile,
  useSocialWorkoutCount,
} from '@/data/social'
import { AvatarStage, parseOutfit, useAvatar } from '@/features/avatar'
import {
  ContentSafety,
  FollowButton,
  PostTile,
  QueryNotice,
  ReviewNotice,
  SocialBar,
  SocialList,
  SocialPhoto,
} from '@/features/social/components'
import {
  Badge,
  Button,
  gridColumns,
  Icon,
  IconButton,
  ProRing,
  Screen,
  Sheet,
  Tappable,
  Text,
  usePaneWidth,
  useWindowLayout,
} from '@/ui'

/**
 * How tall the avatar stands beside the name: a little taller than the photo,
 * name and handle beside it, so the header grows by a few rows at most.
 */
const FIGURE_HEIGHT = 150

export default function ProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <Profile key={id} id={id} />
}

function Profile({ id }: { id: string }) {
  const { t } = useTranslation(['social', 'avatar'])
  const router = useRouter()
  const viewer = useUserId()
  const ownProfile = useProfile()
  const profile = useSocialProfile(id)
  // Meals and workouts in one grid, newest first; a workout is a compact tile
  // there and opens its post for the whole card.
  const posts = useSocialPosts(id)
  const workouts = useSocialWorkoutCount(id).data ?? 0
  const leaveProfile = useCallback(() => router.dismissTo('/social'), [router])
  const [options, setOptions] = useState(false)
  const afterDismiss = useRef<(() => void) | null>(null)
  const person = profile.data
  const mine = id === viewer
  const { entitled } = useEntitlement()
  const account = mine ? ownProfile.data : null
  const visible = Boolean(person || account)
  const name = person?.display_name || account?.display_name || t('unknownPerson')
  const handle = person?.handle ?? account?.handle
  const bio = person?.bio || account?.bio
  const avatarPath = person?.avatar_path ?? account?.avatar_path
  const ownAvatar = useAvatarUrl(mine ? (avatarPath ?? undefined) : undefined)
  // The avatar, resting: nothing about anybody's day is drawn on it. Your own
  // comes from this phone so a save shows at once; anyone else's from the
  // server, which has taken a free account's Pro pieces off.
  const focused = useIsFocused()
  const own = useAvatar()
  const theirs = useSocialAvatar(id, !mine).data
  const figure = useMemo(() => {
    if (mine) return own.chosen && !own.loading ? own.outfit : null
    return theirs && typeof theirs === 'object' && !Array.isArray(theirs)
      ? parseOutfit(theirs, 'guy')
      : null
  }, [mine, own.chosen, own.loading, own.outfit, theirs])
  const header = visible ? (
    <View className="border-b-2 border-track bg-surface px-5 pb-5 pt-2">
      {/* The band runs the width of the grid under it; what is in it keeps to
          a phone's, so an iPad's button is not a metre long. */}
      <View className="w-full max-w-[600px] gap-4 self-center">
        <View className="flex-row items-center gap-4">
          <ProRing pro={person?.is_pro ?? (mine && entitled)} size="lg">
            <SocialPhoto
              path={mine ? null : person?.avatar_path}
              privateUri={ownAvatar.data}
              avatar
              size="lg"
              label={name}
            />
          </ProRing>
          <View className="min-w-0 flex-1 gap-1">
            <Text variant="subtitle" numberOfLines={1}>
              {name}
            </Text>
            <View className="flex-row flex-wrap items-center gap-2">
              {handle ? (
                <Text variant="meta" numberOfLines={1}>
                  @{handle}
                </Text>
              ) : null}
              {person?.is_followed_by ? (
                <Badge tone="neutral" size="sm">
                  {t('followsYou')}
                </Badge>
              ) : null}
            </View>
          </View>
          {/* Standing at the end of the row, on its own floor's shadow rather
              than in a box: part of the person, not a banner over them. */}
          {figure ? (
            <AvatarStage
              outfit={figure}
              height={FIGURE_HEIGHT}
              backdrop={false}
              animated={focused}
              accessibilityLabel={t('avatarOf', { name })}
              accessibilityHint={mine ? t('avatar:openHint') : undefined}
              onPress={mine ? () => router.push('/avatar') : undefined}
            />
          ) : null}
        </View>

        {bio ? <Text>{bio}</Text> : null}

        <View className="flex-row items-stretch rounded-md bg-track px-1 py-1">
          <View className="min-h-sm flex-1 items-center justify-center px-1">
            <Text variant="label" className="text-center" numberOfLines={2}>
              {/* `post_count` is meals only, which is what an app from before
                workout posts draws it over; the workouts are the ones this
                viewer can see. */}
              {t('posts', { count: (person?.post_count ?? 0) + workouts })}
            </Text>
          </View>
          <Tappable
            className="min-h-sm flex-1 items-center justify-center px-1"
            accessibilityRole="button"
            accessibilityLabel={t('followers', { count: person?.follower_count ?? 0 })}
            onPress={() =>
              router.push({
                pathname: '/social/connections/[id]',
                params: { id, direction: 'followers' },
              })
            }
          >
            <Text variant="label" className="text-center" numberOfLines={2}>
              {t('followers', { count: person?.follower_count ?? 0 })}
            </Text>
          </Tappable>
          <Tappable
            className="min-h-sm flex-1 items-center justify-center px-1"
            accessibilityRole="button"
            accessibilityLabel={`${person?.following_count ?? 0} ${t('following')}`}
            onPress={() =>
              router.push({
                pathname: '/social/connections/[id]',
                params: { id, direction: 'following' },
              })
            }
          >
            <Text variant="label" className="text-center" numberOfLines={2}>
              {person?.following_count ?? 0} {t('following')}
            </Text>
          </Tappable>
        </View>

        {mine ? (
          <>
            {person?.quarantined ? (
              <ReviewNotice
                status={person.quarantined ? 'quarantined' : person.review_status}
                reason={person.review_reason}
                kind="profile"
                id={person.user_id}
              />
            ) : null}
            <Button fullWidth variant="secondary" onPress={() => router.push('/settings/account')}>
              {t('editProfile')}
            </Button>
          </>
        ) : (
          <FollowButton id={id} following={person?.is_following ?? false} fullWidth />
        )}
      </View>
    </View>
  ) : undefined
  const action = visible ? (
    mine ? (
      <IconButton
        size="sm"
        variant="ghost"
        accessibilityLabel={t('options')}
        onPress={() => setOptions(true)}
      >
        <Icon set="ui" name="more-horizontal" size={22} />
      </IconButton>
    ) : (
      <ContentSafety kind="profile" id={id} authorId={id} onRemoved={leaveProfile} />
    )
  ) : undefined
  return (
    <>
      <Screen
        scroll={false}
        flush
        // The grid takes the width it is given. See `PostGrid`.
        wide
        header={<SocialBar title={t(mine ? 'myProfile' : 'profile')} action={action} />}
      >
        {visible ? (
          <PostGrid>
            {(columns) => (
              <SocialList
                // A list cannot change its column count in place.
                key={columns}
                query={posts}
                rowKey={(post) => post.id}
                renderRow={(post, visible) => <PostTile post={post} visible={visible} />}
                header={header}
                empty={t('emptyPosts')}
                variant="grid"
                columns={columns}
              />
            )}
          </PostGrid>
        ) : (
          <View className="p-5">
            <QueryNotice
              pending={mine ? ownProfile.isPending || profile.isPending : profile.isPending}
              error={mine ? ownProfile.isError && profile.isError : profile.isError}
              paused={mine ? ownProfile.fetchStatus === 'paused' : profile.fetchStatus === 'paused'}
              unavailable
              retry={() => {
                void profile.refetch()
                if (mine) void ownProfile.refetch()
              }}
            />
          </View>
        )}
      </Screen>
      <Sheet
        visible={options}
        onClose={() => setOptions(false)}
        onDismiss={() => {
          const next = afterDismiss.current
          afterDismiss.current = null
          next?.()
        }}
        closeLabel={t('cancel')}
        title={t('options')}
      >
        <Button
          fullWidth
          variant="secondary"
          leftIcon={<Icon set="system" name="shield" size={20} />}
          onPress={() => {
            afterDismiss.current = () => router.push('/social/blocked')
            setOptions(false)
          }}
        >
          {t('blocked')}
        </Button>
      </Sheet>
    </>
  )
}

/**
 * How many posts to a row: two on a phone as always, as many as fit at about
 * a phone's half-width on an iPad, and an even count on iPhone Duo open, whose
 * page is laid symmetric about the fold so the fold falls between two tiles.
 * A component because the width is the pane's, which `Screen` provides only to
 * what it renders.
 */
function PostGrid({ children }: { children: (columns: number) => ReactElement }) {
  const width = usePaneWidth()
  const { fold } = useWindowLayout()
  return children(gridColumns(width, { min: 180, gap: 4, even: fold }))
}
