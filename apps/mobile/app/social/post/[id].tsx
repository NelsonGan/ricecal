import { useLocalSearchParams, useRouter } from 'expo-router'
import { type ReactElement, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAvatarUrl, useUserId } from '@/data'
import {
  type SocialComment,
  useSocialComments,
  useSocialOnline,
  useSocialPost,
  useSocialProfile,
} from '@/data/social'
import { type Outgoing, useOutbox } from '@/features/shared'
import {
  ContentSafety,
  PostCard,
  QueryNotice,
  ReviewNotice,
  SocialBar,
  SocialList,
  SocialPhoto,
  useSocialTask,
  useSocialTime,
} from '@/features/social/components'
import { spacing } from '@/theme/tokens'
import { useThemeColors } from '@/theme/useTheme'
import {
  Aside,
  Button,
  cn,
  Icon,
  IconButton,
  Screen,
  Sheet,
  Tappable,
  Text,
  TextField,
  useWindowLayout,
} from '@/ui'

const COMMENT_LIMIT = 500

/**
 * Round and flat. An `IconButton` keeps its slab under the face, which pushed
 * the face above the middle of the comment field.
 */
function SendButton({ ready, onPress }: { ready: boolean; onPress: () => void }) {
  const { t } = useTranslation('social')
  const colors = useThemeColors()
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={t('send')}
      accessibilityState={{ disabled: !ready }}
      disabled={!ready}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <View
        className={cn(
          'h-9 w-9 items-center justify-center rounded-full',
          ready ? 'bg-pandan' : 'bg-disabled',
        )}
      >
        <Icon
          set="ui"
          name="arrow-up"
          size={18}
          tintColor={ready ? colors.onPandan : colors.onDisabled}
        />
      </View>
    </Tappable>
  )
}

function CommentRow({
  comment,
  owner,
  visible,
}: {
  comment: SocialComment
  owner: string
  visible: boolean
}) {
  const { t } = useTranslation(['social', 'common'])
  const viewer = useUserId()
  const router = useRouter()
  const action = useSocialTask()
  const online = useSocialOnline()
  const [panel, setPanel] = useState<'options' | 'delete' | null>(null)
  const afterDismiss = useRef<(() => void) | null>(null)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(comment.body)
  const draftLength = draft.length
  const canSave = Boolean(draft.trim()) && draftLength <= COMMENT_LIMIT
  const mine = comment.author_id === viewer
  const ownAvatar = useAvatarUrl(mine ? (comment.avatar_path ?? undefined) : undefined)
  const time = useSocialTime(comment.created_at)
  const openAuthor = () =>
    router.push({ pathname: '/social/profile/[id]', params: { id: comment.author_id } })
  return (
    <>
      <View className="border-b-2 border-track px-5 py-3">
        <View className="flex-row items-start gap-3">
          <Tappable
            className="h-[44px] w-[44px] items-center justify-center"
            onPress={openAuthor}
            accessibilityRole="button"
            accessibilityLabel={[
              comment.display_name,
              comment.handle ? `@${comment.handle}` : '',
              time,
            ]
              .filter(Boolean)
              .join(', ')}
          >
            <SocialPhoto
              path={mine ? null : comment.avatar_path}
              privateUri={ownAvatar.data}
              avatar
              label={comment.display_name}
              visible={visible}
            />
          </Tappable>
          <View className="min-w-0 flex-1 gap-1.5">
            <View className="flex-row flex-wrap items-baseline gap-2">
              <Tappable
                hitSlop={10}
                onPress={openAuthor}
                accessibilityRole="button"
                accessibilityLabel={[
                  comment.display_name,
                  comment.handle ? `@${comment.handle}` : '',
                ]
                  .filter(Boolean)
                  .join(', ')}
              >
                <Text variant="label" numberOfLines={1}>
                  {comment.display_name}
                </Text>
              </Tappable>
              {time ? <Text variant="meta">{time}</Text> : null}
            </View>
            {editing ? (
              <View className="gap-2">
                <TextField
                  accessibilityLabel={t('comment')}
                  labelAction={
                    draftLength >= 450 ? (
                      <Text variant="meta">
                        {t('characterCount', { count: draftLength, limit: COMMENT_LIMIT })}
                      </Text>
                    ) : undefined
                  }
                  value={draft}
                  onChangeText={setDraft}
                  maxLength={COMMENT_LIMIT}
                  multiline
                  editable={!action.isPending}
                  inputClassName="max-h-[100px] min-h-[60px] py-2"
                />
                <View className="flex-row gap-2">
                  <Button
                    size="sm"
                    disabled={!online || !canSave}
                    loading={action.isPending}
                    onPress={() => {
                      if (!canSave || action.isPending) return
                      void action
                        .run({ action: 'editComment', id: comment.id, body: draft.trim() })
                        .then(() => setEditing(false))
                        .catch(() => undefined)
                    }}
                  >
                    {t('save')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={action.isPending}
                    onPress={() => setEditing(false)}
                  >
                    {t('cancel')}
                  </Button>
                </View>
              </View>
            ) : (
              <Text>{comment.body}</Text>
            )}
            {mine ? (
              <ReviewNotice
                status={comment.quarantined ? 'quarantined' : comment.review_status}
                reason={comment.review_reason}
                kind="comment"
                id={comment.id}
              />
            ) : null}
          </View>
          {mine ? (
            <IconButton
              size="sm"
              variant="ghost"
              disabled={!online || editing}
              loading={action.isPending}
              accessibilityLabel={t('options')}
              onPress={() => setPanel('options')}
            >
              <Icon set="ui" name="more-horizontal" size={22} />
            </IconButton>
          ) : (
            <ContentSafety
              kind="comment"
              id={comment.id}
              authorId={comment.author_id}
              onBlocked={
                comment.author_id === owner ? () => router.dismissTo('/social') : undefined
              }
              extraAction={
                owner === viewer
                  ? {
                      label: t('common:action.delete'),
                      title: t('deleteComment'),
                      description: t('deleteCommentBody'),
                      input: { action: 'deleteComment', id: comment.id },
                      disabled: !online,
                    }
                  : undefined
              }
            />
          )}
        </View>
      </View>
      <Sheet
        visible={panel !== null}
        onClose={() => setPanel(null)}
        onDismiss={() => {
          const next = afterDismiss.current
          afterDismiss.current = null
          next?.()
        }}
        dismissible={!action.isPending}
        closeLabel={t('cancel')}
        title={t(panel === 'delete' ? 'deleteComment' : 'options')}
        description={panel === 'delete' ? t('deleteCommentBody') : undefined}
        scrollResetKey={panel ?? 'closed'}
        footer={
          panel === 'delete' ? (
            <View className="flex-row gap-3">
              <Button
                variant="danger"
                className="flex-1"
                loading={action.isPending}
                disabled={!online}
                onPress={() => {
                  afterDismiss.current = () => {
                    void action
                      .run({ action: 'deleteComment', id: comment.id })
                      .catch(() => undefined)
                  }
                  setPanel(null)
                }}
              >
                {t('common:action.delete')}
              </Button>
              <Button
                variant="neutral"
                className="flex-1"
                disabled={action.isPending}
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
              disabled={!online}
              onPress={() => {
                afterDismiss.current = () => {
                  setDraft(comment.body)
                  setEditing(true)
                }
                setPanel(null)
              }}
            >
              {t('common:action.edit')}
            </Button>
            <Button
              fullWidth
              variant="danger"
              leftIcon={<Icon set="ui" name="delete" size={20} />}
              disabled={!online}
              onPress={() => setPanel('delete')}
            >
              {t('common:action.delete')}
            </Button>
          </>
        ) : null}
      </Sheet>
    </>
  )
}

/**
 * A comment on its way: the viewer's own name and words, drawn like any
 * comment, with "Sending…" where the time goes. A failure stays, in hibiscus,
 * and a tap sends it again under the same request id.
 */
function OutgoingComment({ item, onRetry }: { item: Outgoing; onRetry: () => void }) {
  const { t } = useTranslation(['social', 'common'])
  const colors = useThemeColors()
  const own = useSocialProfile()
  const avatar = useAvatarUrl(own.data?.avatar_path ?? undefined)
  const failed = item.state === 'failed'
  const name = own.data?.display_name ?? ''
  return (
    <Tappable
      className="border-b-2 border-track px-5 py-3"
      disabled={!failed}
      onPress={onRetry}
      haptics={failed}
      accessibilityRole={failed ? 'button' : undefined}
      accessibilityHint={failed ? t('common:delivery.failed') : undefined}
      accessibilityLabel={[
        name,
        item.body,
        t(failed ? 'common:delivery.failed' : 'common:delivery.sending'),
      ].join(', ')}
    >
      <View className="flex-row items-start gap-3">
        <View className="h-[44px] w-[44px] items-center justify-center">
          <SocialPhoto path={null} privateUri={avatar.data} avatar label={name} />
        </View>
        <View className={cn('min-w-0 flex-1 gap-1.5', failed ? 'opacity-70' : 'opacity-60')}>
          <View className="flex-row flex-wrap items-baseline gap-2">
            <Text variant="label" numberOfLines={1}>
              {name}
            </Text>
            {failed ? (
              <View className="flex-row items-center gap-1">
                <Icon set="ui" name="warning" size={12} tintColor={colors.hibiscusInk} />
                <Text variant="meta" className="text-hibiscus-ink">
                  {t('common:delivery.failed')}
                </Text>
              </View>
            ) : (
              <Text variant="meta">{t('common:delivery.sending')}</Text>
            )}
          </View>
          <Text variant="body">{item.body}</Text>
        </View>
      </View>
    </Tappable>
  )
}

export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <Post key={id} id={id} />
}

function Post({ id }: { id: string }) {
  const { t } = useTranslation('social')
  const router = useRouter()
  const post = useSocialPost(id)
  const comments = useSocialComments(id)
  const own = useSocialProfile()
  const online = useSocialOnline()
  const action = useSocialTask()
  const [body, setBody] = useState('')
  const bodyLength = body.length
  const canSend = Boolean(body.trim()) && bodyLength <= COMMENT_LIMIT
  // A sent comment is drawn at once, above the others (newest first), and
  // replaced by the server's row when the list next comes back with it. The
  // field clears straight away rather than waiting behind a spinner.
  const serverIds = useMemo(
    () => new Set((comments.data?.pages ?? []).flatMap((page) => page.rows.map((row) => row.id))),
    [comments.data],
  )
  const outbox = useOutbox(
    `post:${id}`,
    async (item) => {
      const result = await action.mutateAsync({
        action: 'comment',
        postId: id,
        body: item.body,
        requestId: item.requestId,
      })
      return (result as { id?: string } | undefined)?.id ?? null
    },
    serverIds,
  )
  const send = () => {
    if (!canSend) return
    outbox.send(body.trim())
    setBody('')
  }
  // With room for two panes, the post stands on its own and the conversation
  // beside it, with the composer under the comments it adds to. On one, the
  // post heads the list of comments, as it always has.
  const { split } = useWindowLayout()
  const insets = useSafeAreaInsets()
  const pending = [...outbox.pending]
    .reverse()
    .map((item) => (
      <OutgoingComment
        key={item.requestId}
        item={item}
        onRetry={() => outbox.retry(item.requestId)}
      />
    ))
  /* Only when there is something to say: empty, its padding sat between the
     post and its first comment as a blank band. */
  const notice = own.data?.quarantined ? (
    <View className="gap-3 px-5 py-4">
      <ReviewNotice
        status="quarantined"
        reason={own.data.review_reason}
        kind="profile"
        id={own.data.user_id}
      />
      <Button variant="secondary" onPress={() => router.push('/settings/account')}>
        {t('editProfile')}
      </Button>
    </View>
  ) : null
  const commentList = (header: ReactElement) => (
    <SocialList
      query={comments}
      variant="feed"
      skeleton="comments"
      rowKey={(comment) => comment.id}
      renderRow={(comment, visible) => (
        <CommentRow comment={comment} owner={post.data?.author_id ?? ''} visible={visible} />
      )}
      empty={outbox.pending.length > 0 ? null : t('emptyComments')}
      header={header}
    />
  )
  return (
    <Screen
      scroll={false}
      flush
      header={<SocialBar title={t('post')} />}
      footer={
        post.data?.review_status === 'approved' && !own.data?.quarantined ? (
          <TextField
            accessibilityLabel={t('comment')}
            labelAction={
              bodyLength >= 450 ? (
                <Text variant="meta">
                  {t('characterCount', { count: bodyLength, limit: COMMENT_LIMIT })}
                </Text>
              ) : undefined
            }
            placeholder={t('commentPlaceholder')}
            oneLinePlaceholder
            value={body}
            onChangeText={setBody}
            multiline
            maxLength={COMMENT_LIMIT}
            className="pr-2.5"
            inputClassName="max-h-[100px] py-2"
            rightSlot={<SendButton ready={online && canSend} onPress={send} />}
          />
        ) : undefined
      }
    >
      {post.data && split ? (
        <>
          <ScrollView
            showsVerticalScrollIndicator={false}
            // The post's buttons take the first tap while a comment is being typed.
            keyboardShouldPersistTaps="handled"
            // The composer is under the other pane, so nothing below this one
            // clears the home indicator for it.
            contentContainerStyle={{ paddingBottom: insets.bottom + spacing.gutter }}
          >
            <PostCard post={post.data} detail />
            {notice}
          </ScrollView>
          <Aside>{commentList(<View>{pending}</View>)}</Aside>
        </>
      ) : post.data ? (
        commentList(
          <View>
            <PostCard post={post.data} detail />
            {pending}
            {notice}
          </View>,
        )
      ) : (
        <View className="p-5">
          <QueryNotice
            pending={post.isPending}
            error={post.isError}
            paused={post.fetchStatus === 'paused'}
            unavailable
            retry={post.refetch}
          />
        </View>
      )}
    </Screen>
  )
}
