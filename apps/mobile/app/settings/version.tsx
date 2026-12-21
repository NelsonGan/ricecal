import { Image } from 'expo-image'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ActivityIndicator, View } from 'react-native'

import { appVersionLabel } from '@/lib/app-version'
import { useBack } from '@/lib/navigation'
import { checkForUpdate, restartToApplyUpdate } from '@/lib/ota'
import { type OtaStatus, useOtaStatus } from '@/lib/ota-status'
import { useThemeColors } from '@/theme/useTheme'
import { AppBar, Button, Card, Icon, ProgressBar, Screen, Tappable, Text } from '@/ui'

const APP_MARK = require('../../assets/app-mark.png')
const ICON_SIZE = 84

/**
 * What the app runs and where its next over-the-air update stands, opened from
 * the version line at the foot of the Me tab. Updates still check and download
 * by themselves (`lib/ota.ts`); this page only shows them, and lets somebody
 * restart into one that is ready instead of waiting for the next cold start.
 * Money2Time has the same page.
 */
export default function VersionScreen() {
  const { t } = useTranslation(['profile', 'common'])
  const goBack = useBack('/me')
  const [appVersion] = useState(appVersionLabel)
  const status = useOtaStatus()

  return (
    <Screen
      header={
        <AppBar
          title={t('profile:versionPage.title')}
          onBack={() => goBack()}
          backLabel={t('common:a11y.back')}
        />
      }
    >
      <View className="items-center gap-1 pb-4">
        <Image
          source={APP_MARK}
          className="border border-line"
          style={{ width: ICON_SIZE, height: ICON_SIZE, borderRadius: ICON_SIZE * 0.2237 }}
          accessibilityIgnoresInvertColors
        />
        <Text variant="heading" className="mt-3">
          RiceCal
        </Text>
        {appVersion ? (
          <Text variant="meta" selectable>
            {appVersion}
          </Text>
        ) : null}
      </View>

      <Card>
        <UpdateStatus status={status} />
      </Card>
    </Screen>
  )
}

const STATUS_ICON = {
  unavailable: 'offline',
  idle: 'refresh',
  checking: 'refresh',
  upToDate: 'check',
  downloading: 'refresh',
  ready: 'check',
  failed: 'warning',
} as const satisfies Record<OtaStatus['phase'], string>

function UpdateStatus({ status }: { status: OtaStatus }) {
  const { t } = useTranslation('profile')
  const colors = useThemeColors()
  const { phase } = status
  const tone =
    phase === 'failed'
      ? { ink: colors.hibiscusInk, soft: colors.hibiscusSoft }
      : phase === 'unavailable'
        ? { ink: colors.muted, soft: colors.track }
        : { ink: colors.pandanInk, soft: colors.pandanSoft }
  const canCheck = phase === 'idle' || phase === 'upToDate' || phase === 'failed'
  const percent = phase === 'downloading' ? Math.round(status.progress * 100) : null
  const hint =
    phase === 'downloading'
      ? t('versionPage.downloadingHint')
      : phase === 'ready'
        ? status.release === null
          ? t('versionPage.readyHint')
          : t('versionPage.readyHintRelease', { release: `v${status.release}` })
        : null

  return (
    <>
      <View className="flex-row items-center gap-3">
        <View
          className="h-10 w-10 items-center justify-center rounded-sm"
          style={{ backgroundColor: tone.soft }}
        >
          <Icon set="ui" name={STATUS_ICON[phase]} size={20} tintColor={tone.ink} />
        </View>
        <Text
          variant={phase === 'unavailable' ? 'meta' : 'label'}
          className="min-w-0 flex-1 text-[17px]"
        >
          {t(`versionPage.status.${phase}`)}
        </Text>
        {phase === 'checking' ? <ActivityIndicator color={colors.muted} /> : null}
        {percent !== null ? <Text variant="meta">{`${percent}%`}</Text> : null}
        {canCheck ? (
          <Tappable
            onPress={() => void checkForUpdate()}
            accessibilityRole="button"
            hitSlop={8}
            className="active:opacity-60"
          >
            <Text variant="label" className="text-pandan-ink">
              {t(phase === 'failed' ? 'versionPage.tryAgain' : 'versionPage.checkNow')}
            </Text>
          </Tappable>
        ) : null}
      </View>

      {percent !== null ? (
        <ProgressBar
          value={status.phase === 'downloading' ? status.progress : 0}
          height={10}
          accessibilityLabel={t('versionPage.status.downloading')}
        />
      ) : null}

      {hint ? <Text variant="meta">{hint}</Text> : null}

      {phase === 'ready' ? (
        <Button fullWidth onPress={restartToApplyUpdate}>
          {t('versionPage.restart')}
        </Button>
      ) : null}
    </>
  )
}
