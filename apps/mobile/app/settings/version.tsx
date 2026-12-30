import { Canvas, Path, Skia } from '@shopify/react-native-skia'
import { Image } from 'expo-image'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ActivityIndicator, View } from 'react-native'

import { StudioCard } from '@/features/settings/StudioCard'
import { appVersionLabel } from '@/lib/app-version'
import { useBack } from '@/lib/navigation'
import { checkForUpdate, restartToApplyUpdate } from '@/lib/ota'
import { type OtaStatus, useOtaStatus } from '@/lib/ota-status'
import { useThemeColors } from '@/theme/useTheme'
import { AppBar, Button, Card, Icon, Screen, Tappable, Text } from '@/ui'

const APP_MARK = require('../../assets/app-mark.png')
const ICON_SIZE = 84

/**
 * What the app runs and where its next over-the-air update stands, opened from
 * the version line at the foot of the Me tab. Updates still check and download
 * by themselves (`lib/ota.ts`); this page only shows them, and lets somebody
 * restart into one that is ready instead of waiting for the next cold start.
 * Money2Time has the same page. The studio that makes both signs it at the end.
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

      <StudioCard />
    </Screen>
  )
}

const STATUS_ICON = {
  unavailable: 'offline',
  idle: 'refresh',
  checking: 'refresh',
  upToDate: 'check',
  ready: 'check',
  failed: 'warning',
} as const satisfies Record<Exclude<OtaStatus['phase'], 'downloading'>, string>

const RING = 40
const RING_STROKE = 4

/** A small download ring in the icon's place. Static: progress events redraw it. */
function DownloadRing({ progress, label }: { progress: number; label: string }) {
  const colors = useThemeColors()
  const inset = RING_STROKE / 2
  const box = Skia.XYWHRect(inset, inset, RING - RING_STROKE, RING - RING_STROKE)
  const track = Skia.PathBuilder.Make().addArc(box, 0, 360).detach()
  const fill = Skia.PathBuilder.Make()
    .addArc(box, -90, Math.max(0.001, Math.min(progress, 1)) * 360)
    .detach()
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
    >
      <Canvas style={{ width: RING, height: RING }}>
        <Path path={track} style="stroke" strokeWidth={RING_STROKE} color={colors.track} />
        <Path
          path={fill}
          style="stroke"
          strokeWidth={RING_STROKE}
          strokeCap="round"
          color={colors.pandan}
        />
      </Canvas>
    </View>
  )
}

/** One row: what the update is doing, and the one thing to do about it. */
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
  const title = t(`versionPage.status.${phase}`)

  return (
    <View className="min-h-sm flex-row items-center gap-3">
      {phase === 'downloading' ? (
        <DownloadRing progress={status.progress} label={title} />
      ) : (
        <View
          className="h-10 w-10 items-center justify-center rounded-sm"
          style={{ backgroundColor: tone.soft }}
        >
          <Icon set="ui" name={STATUS_ICON[phase]} size={20} tintColor={tone.ink} />
        </View>
      )}
      {/* Two lines: beside the button, one cuts Tamil, Japanese and Vietnamese. */}
      <Text
        variant={phase === 'unavailable' ? 'meta' : 'label'}
        numberOfLines={2}
        className="min-w-0 flex-1 text-[17px]"
      >
        {title}
      </Text>
      {phase === 'checking' ? <ActivityIndicator color={colors.muted} /> : null}
      {/* The ring reads the same value out. */}
      {phase === 'downloading' ? (
        <Text
          variant="meta"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >{`${Math.round(status.progress * 100)}%`}</Text>
      ) : null}
      {canCheck ? (
        <Tappable
          onPress={() => void checkForUpdate(Date.now(), { manual: true })}
          accessibilityRole="button"
          hitSlop={8}
          className="min-h-sm justify-center active:opacity-60"
        >
          <Text variant="label" className="text-pandan-ink">
            {t(phase === 'failed' ? 'versionPage.tryAgain' : 'versionPage.checkNow')}
          </Text>
        </Tappable>
      ) : null}
      {phase === 'ready' ? (
        <Button size="sm" onPress={restartToApplyUpdate}>
          {t('versionPage.restart')}
        </Button>
      ) : null}
    </View>
  )
}
