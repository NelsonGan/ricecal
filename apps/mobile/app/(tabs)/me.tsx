import { widgetsAvailable } from '@modules/ricecal-widgets'
import { format } from 'date-fns/format'
import { parseISO } from 'date-fns/parseISO'
import { Image } from 'expo-image'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'
import {
  storedImageSource,
  useAvatarUrl,
  useCurrentWeight,
  useEntitlement,
  useHealthConnection,
  useMealTimes,
  useProfile,
  useSession,
  useSettings,
  useStreak,
  useTargets,
  useUserId,
} from '@/data'
import { signOut } from '@/data/auth'
import { useAuthMessage } from '@/features/auth'
import { usePlanSummary } from '@/features/paywall'
import { HelpSheet, MONEY2TIME_LOGO, Money2TimeSheet } from '@/features/settings'
import { ScreenTitle, SettingRow } from '@/features/shared'
import { track } from '@/lib/analytics'
import { appVersionLabel } from '@/lib/app-version'
import { datePattern } from '@/lib/dates'
import { energyText } from '@/lib/energy'
import { useOtaStatus } from '@/lib/ota-status'
import { askForRating } from '@/lib/rating'
import { ReplayMask } from '@/lib/replay-mask'
import { showWeight, UNIT_KEY, unitFor } from '@/lib/units'
import { useThemeColors } from '@/theme/useTheme'
import {
  Aside,
  Avatar,
  Card,
  ConfirmSheet,
  Icon,
  ListRow,
  ProRing,
  Screen,
  StatTile,
  Tappable,
  Text,
  useToast,
} from '@/ui'

/** U1 PROFILE */
export default function MeScreen() {
  const { t } = useTranslation([
    'profile',
    'activity',
    'common',
    'news',
    'paywall',
    'widgets',
    'workouts',
  ])
  const router = useRouter()
  const colors = useThemeColors()
  const { session } = useSession()
  // Fixed for the launch: a downloaded update runs only after a restart.
  const [appVersion] = useState(appVersionLabel)
  const updateReady = useOtaStatus().phase === 'ready'

  const { data: profile } = useProfile()
  const memberSince = profile?.created_at ?? session?.user.created_at
  const { data: avatarUri } = useAvatarUrl(profile?.avatar_path ?? undefined)
  /**
   * Through `storedImageSource` rather than handed to `Avatar` in two pieces,
   * because the uri is not always a signed URL: when the picture is already on
   * this device it is a path into expo-image's own cache, and that one is the
   * entry rather than a candidate for it. One rule, in the one place that
   * knows it.
   */
  const avatar = storedImageSource(profile?.avatar_path ?? undefined, avatarUri)
  const { data: settings } = useSettings()
  const { data: targets, isPending: targetsPending } = useTargets()
  const plan = usePlanSummary()
  const { data: mealTimes } = useMealTimes()
  const streak = useStreak()
  const entitlement = useEntitlement()
  const { entitled } = entitlement
  const weight = useCurrentWeight()
  const userId = useUserId()
  const weightUnit = unitFor(settings?.units)
  const health = useHealthConnection()
  const toast = useToast()
  const authMessage = useAuthMessage()
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [money2TimeOpen, setMoney2TimeOpen] = useState(false)
  // Only on a settled no. `unknown` is the offline case with nothing cached,
  // and a subscriber there would otherwise be shown the free offers.
  const showFreeOffers = !entitled && !entitlement.loading && !entitlement.unknown

  /**
   * Every switch on `/settings/reminders`, and it has to stay every switch.
   *
   * The monthly report was missing, so the row summarised seven reminders as
   * "6 on" — a figure with nothing to correct it, since the only way to see the
   * disagreement is to open the screen and count the toggles by hand. A list
   * written out here rather than derived is what let one drift away from the
   * screen it describes; the fix is cheap and the check is to read the switches
   * in `app/settings/reminders.tsx` against these names whenever either moves.
   */
  const activeReminders =
    (mealTimes ?? []).filter((meal) => meal.reminder_enabled).length +
    (settings
      ? [
          settings.notify_water,
          settings.notify_weigh_in,
          settings.notify_weekly_report,
          settings.notify_monthly_report,
        ].filter(Boolean).length
      : 0)

  /**
   * A row with no value yet shows no value.
   *
   * Every summary on this screen has a plausible-looking default behind it — no
   * streak, no connected store, metric units, zero reminders — and each one is
   * a statement about the account rather than about the request. `SettingRow`
   * drops its value column entirely for `undefined`, which is the honest shape
   * while the answer is out and costs no layout: the title and the chevron do
   * not move when the figure lands beside them.
   */
  const remindersValue =
    settings && mealTimes ? t('profile:home.remindersValue', { count: activeReminders }) : undefined

  // `usePlanSummary` rather than the status column, and it reads both sources
  // for the reason written out there. Two things it fixes on this line: a row
  // whose period has run out still SAYS `active` while the gates read the date,
  // and a purchase that has settled at the store has not yet reached that row
  // at all — which is how this screen came to say "Free plan" to somebody whose
  // trial had just started and whose buttons had already unlocked.
  const planLine =
    plan.state === 'trial'
      ? t('profile:home.proTrial', {
          when: plan.trialEndsAt
            ? t('profile:home.proTrialOn', {
                date: format(parseISO(plan.trialEndsAt), datePattern('dayMonth')),
              })
            : t('profile:home.proTrialTomorrow'),
        })
      : plan.state === 'active'
        ? // Named where we can name it. `proActive` used to be the literal
          // "Yearly plan, active" and said that to every subscriber there is.
          plan.plan
          ? t('profile:home.proActive', { plan: t(`paywall:plans.${plan.plan}`) })
          : t('profile:home.proActivePlain')
        : t('profile:home.proNone')

  return (
    <Screen>
      <ScreenTitle title={t('common:nav.me')} />

      <Card>
        <View className="flex-row items-center gap-3">
          {/* Empty rather than an em dash: with no name the avatar draws a stock
              figure, and "—" would have been read out as the account's name. */}
          <ProRing pro={entitled} size="md">
            <Avatar
              name={profile?.display_name ?? ''}
              uri={avatar?.uri}
              cacheKey={avatar?.cacheKey}
              accessibilityLabel={profile?.display_name || t('profile:home.noName')}
              size="md"
              tone="pandan"
            />
          </ProRing>
          <View className="min-w-0 flex-1 gap-0.5">
            <Text variant="subtitle">{profile?.display_name || t('profile:home.noName')}</Text>
            <Text variant="meta">
              {memberSince
                ? t('profile:home.memberSince', {
                    month: format(parseISO(memberSince), datePattern('monthYear')),
                  })
                : ''}
            </Text>
          </View>
        </View>

        <View className="flex-row gap-2.5">
          {/* An em dash for a figure nobody has yet, the same as the two tiles
              beside it. This one used to print "0", which is a real answer —
              and the wrong one on every account that has a streak. */}
          <StatTile
            className="flex-1"
            tone="track"
            label={t('profile:home.streak')}
            value={streak.isPending ? '—' : String(streak.current)}
          />
          {/* The label IS the unit, so it has to move with the setting: this
              tile printed a hardcoded "KG" over an unconverted figure, and the
              row four lines down on the same screen said "Imperial".

              Waits on the SETTINGS as well as the weight, for the reason given
              above `remindersValue`: the two queries answer independently, and
              `unitFor(undefined)` is kilograms — so an imperial account whose
              weight landed first would read its own figure in the unit it does
              not use, then watch it change. A dash says nothing instead. */}
          {/* Kept out of replays: the weight may come from Apple Health or
              Health Connect. The mask takes the tile's share of the row. */}
          <ReplayMask style={{ flex: 1 }}>
            <StatTile
              className="flex-1"
              tone="track"
              label={t(UNIT_KEY[weightUnit]).toUpperCase()}
              value={
                weight === undefined || settings === undefined
                  ? '—'
                  : showWeight(weight, weightUnit)
              }
            />
          </ReplayMask>
          <StatTile
            className="flex-1"
            tone="track"
            label={t('profile:home.goal')}
            value={targets ? energyText(targets.kcal) : '—'}
          />
        </View>
        {/* The account line closes the card, as in Money2Time: the profile on
          the left, and a quiet Sign out beside it, easy to find without
          reading as the page's main action. The sheet still asks first. */}
        <View className="min-h-sm flex-row items-center gap-md border-t-2 border-track pt-3.5">
          <Tappable
            onPress={() => router.push('/settings/account')}
            accessibilityRole="button"
            accessibilityLabel={t('profile:account.title')}
            className="min-h-sm flex-1 flex-row items-center gap-md active:opacity-70"
          >
            <Icon set="ui" name="edit" size={22} tintColor={colors.muted} />
            <Text variant="bodyStrong" numberOfLines={1} className="shrink">
              {t('profile:account.title')}
            </Text>
          </Tappable>
          <Tappable
            onPress={() => setConfirmSignOut(true)}
            accessibilityRole="button"
            hitSlop={10}
            className="min-h-sm justify-center active:opacity-70"
          >
            <Text variant="label" className="text-muted">
              {t('profile:home.signOut')}
            </Text>
          </Tappable>
        </View>
      </Card>

      {/* One group with the offers under it, at the gap between the two offer
          cards, so they read as the Pro card's options rather than as the next
          section of the screen. */}
      <View className="gap-2.5">
        {/* `py-2` because the row brings its own vertical padding, and on top of
            the card's it left a band of empty card above and below one line. */}
        <Card contentClassName="gap-0 py-2">
          {/* Somebody who has never paid has nothing to manage. The subscription
              screen is a plan, a renewal date and a way to cancel; for them it
              was three cards of "none" wrapped around a button to the paywall,
              so they go straight to the paywall instead. */}
          <ListRow
            title={t('profile:home.pro')}
            subtitle={planLine}
            leading={<Icon set="system" name="crown" size={42} />}
            divider={false}
            onPress={() =>
              router.push(plan.state === 'none' ? '/paywall' : '/settings/subscription')
            }
          />
        </Card>

        {/* Free accounts only (see `showFreeOffers`). Share & Earn is the way to
            Pro without paying, beside the Pro row that sells it; the Money2Time
            card points to our own other app, which shows a RiceCal card in
            return. It carries no "Ad" badge: nobody pays to appear there, and
            the App Store age rating answers No to Advertising. */}
        {showFreeOffers ? (
          <View className="flex-row gap-2.5">
            <Card
              className="min-w-0 flex-1"
              contentClassName="flex-1 gap-1 py-3"
              accessibilityRole="button"
              onPress={() => router.push('/settings/share')}
            >
              <Icon set="system" name="gift" size={36} />
              <Text variant="label" numberOfLines={2}>
                {t('profile:shareEarn.row')}
              </Text>
              <Text variant="caption" numberOfLines={1}>
                {t('profile:shareEarn.card')}
              </Text>
            </Card>
            <Card
              className="min-w-0 flex-1"
              contentClassName="flex-1 gap-1 py-3"
              accessibilityRole="button"
              onPress={() => {
                track('Money2Time Ad Opened', {})
                setMoney2TimeOpen(true)
              }}
            >
              <Image
                source={MONEY2TIME_LOGO}
                style={{ width: 36, height: 36, borderRadius: 10 }}
                contentFit="cover"
                transition={0}
                accessible={false}
              />
              <Text variant="label" numberOfLines={2}>
                {t('profile:money2time.name')}
              </Text>
              <Text variant="caption" numberOfLines={1}>
                {t('profile:money2time.card')}
              </Text>
            </Card>
          </View>
        ) : null}
      </View>

      {/* With two panes the account is the first and its settings the second.
          See `Aside`. */}
      <Aside>
        {/* Four short cards rather than one card of twelve rows, each a thing
          somebody came here for: what they eat, how they move, how the app
          behaves, and help. A setting is found by its heading first.

          `pb-2` because the last row brings its own padding, and on top of the
          card's it left an empty band under every card. */}
        <Card title={t('profile:home.groupNutrition')} contentClassName="gap-0 pb-2">
          <SettingRow
            icon={{ set: 'body', name: 'target' }}
            title={t('profile:home.goals')}
            value={
              targetsPending
                ? undefined
                : targets
                  ? t('profile:home.goalsValue', { kcal: energyText(targets.kcal) })
                  : '—'
            }
            divider={false}
            onPress={() => router.push('/settings/goals')}
          />
        </Card>

        <Card title={t('profile:home.groupActivity')} contentClassName="gap-0 pb-2">
          <SettingRow
            icon={{ set: 'body', name: 'dumbbell' }}
            title={t('common:nav.workouts')}
            onPress={() => router.push('/workouts')}
          />
          {/* The Workouts page has this row too, at the foot of its list. Here as
            well because this is where every other setting is looked for. */}
          <SettingRow
            icon={{ set: 'system', name: 'settings' }}
            title={t('workouts:settings.title')}
            onPress={() => router.push('/workout/settings')}
          />
          {/* With a value, like every row around it: whether anything is
            connected at all is the whole reason to open it, so it says the
            store's name, or that there isn't one. */}
          <SettingRow
            icon={{ set: 'system', name: 'watch' }}
            title={t('activity:settings.title')}
            value={
              health.isPending
                ? undefined
                : health.data?.connected
                  ? t(`activity:provider.${health.data.provider}`)
                  : t('profile:home.healthOff')
            }
            divider={false}
            onPress={() => router.push('/settings/health')}
          />
        </Card>

        <Card title={t('profile:home.groupPreferences')} contentClassName="gap-0 pb-2">
          {/* Above the reminders rather than below them: the meal times set here
            are the hours a reminder fires at, so this is the row that decides
            what the next one means.

            No value beside it. The other rows summarise themselves in a word,
            and four meal times do not fit in that space; naming only breakfast
            would be picking one at random. */}
          <SettingRow
            icon={{ set: 'system', name: 'clock' }}
            title={t('profile:home.personalisation')}
            onPress={() => router.push('/settings/personalisation')}
          />
          {widgetsAvailable ? (
            <SettingRow
              icon={{ set: 'ui', name: 'grid-view' }}
              title={t('widgets:title')}
              onPress={() => router.push('/settings/widgets')}
            />
          ) : null}
          <SettingRow
            icon={{ set: 'system', name: 'bell' }}
            title={t('profile:home.reminders')}
            value={remindersValue}
            onPress={() => router.push('/settings/reminders')}
          />
          <SettingRow
            icon={{ set: 'system', name: 'contrast' }}
            title={t('profile:home.units')}
            value={settings ? t(`profile:home.${settings.units}`) : undefined}
            divider={false}
            onPress={() => router.push('/settings/preferences')}
          />
        </Card>

        <Card title={t('profile:home.groupSupport')} contentClassName="gap-0 pb-2">
          {/* The tour's permanent home.
            It is offered once on Today, as a toast that dismisses itself, so
            somebody who looked away has no other way back to it, and "once" is
            only an acceptable rule because this row exists. */}
          <SettingRow
            icon={{ set: 'system', name: 'lightbulb' }}
            title={t('profile:home.tutorial')}
            onPress={() => router.push('/tutorial')}
          />
          {/* The announcements' permanent home, for the tour's reason: the card
            over Today is shown once and only for the newest. */}
          <SettingRow
            icon={{ set: 'system', name: 'megaphone' }}
            title={t('news:title')}
            onPress={() => router.push('/settings/news')}
          />
          {/* A sheet rather than a route, because there is no help centre in the
            app: the row explains where support actually happens and opens
            Discord. */}
          <SettingRow
            icon={{ set: 'system', name: 'help' }}
            title={t('profile:home.help')}
            onPress={() => setHelpOpen(true)}
          />
          {/* The rating sheet's permanent home, for the reason the tour's row
            above it exists: the automatic ask is gated to about once a release
            and dismissing it stamps a sixty-day silence, so without this a
            change of mind has nowhere to go.

            It opens the same two-answer sheet rather than the store directly.
            Somebody who came here to say the app is not working should reach
            Discord, not a five-star field. `askForRating` skips every threshold
            and stamps the cooldown all the same. */}
          <SettingRow
            icon={{ set: 'system', name: 'star' }}
            title={t('profile:home.rate')}
            divider={false}
            onPress={() => askForRating(userId)}
          />
        </Card>

        <View>
          {appVersion ? (
            <Tappable
              onPress={() => router.push('/settings/version')}
              accessibilityRole="button"
              accessibilityHint={t('profile:home.versionHint')}
              // The pill stays slim; the touch area reaches 44 points.
              hitSlop={{ top: 6, bottom: 6 }}
              className="mt-2 flex-row items-center self-center gap-2 rounded-full border border-line bg-surface px-4 py-2 active:opacity-70"
            >
              <Icon set="ui" name="tag" size={16} tintColor={colors.pandanInk} />
              <Text variant="caption" className="shrink text-center">
                {t('profile:home.version', { version: appVersion })}
              </Text>
              {/* A staged update waits for a restart: the dot says the Version
                  page has something to show. */}
              {updateReady ? (
                <View
                  className="h-2 w-2 rounded-full bg-pandan"
                  accessibilityLabel={t('profile:versionPage.status.ready')}
                />
              ) : null}
              <Icon set="ui" name="chevron-right" size={14} tintColor={colors.muted} />
            </Tappable>
          ) : null}
        </View>
      </Aside>

      <HelpSheet visible={helpOpen} onClose={() => setHelpOpen(false)} />
      <Money2TimeSheet
        visible={showFreeOffers && money2TimeOpen}
        onClose={() => setMoney2TimeOpen(false)}
      />

      {/* Confirmed, because signing out of an app whose data lives on a server
          is not destructive but very much feels like it. */}
      <ConfirmSheet
        visible={confirmSignOut}
        onClose={() => setConfirmSignOut(false)}
        onConfirm={() => {
          setConfirmSignOut(false)
          signOut().catch((error) => toast.show({ title: authMessage(error), tone: 'error' }))
        }}
        title={t('profile:home.signOutTitle')}
        description={t('profile:home.signOutBody')}
        confirmLabel={t('profile:home.signOut')}
        cancelLabel={t('common:action.cancel')}
      />
    </Screen>
  )
}
