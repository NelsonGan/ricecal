import { WIDGET_KINDS, type WidgetKind } from '@modules/ricecal-widgets'
import { Redirect, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Platform, View } from 'react-native'

import { useEntitlement, useUserId } from '@/data'
import { useRequirePro } from '@/features/paywall'
import { ToggleRow } from '@/features/shared'
import {
  DOOR_ICON,
  defaultLook,
  isFreeWidget,
  PLACEABLE_WIDGETS,
  parseDoors,
  setWidgetLook,
  usePreviewSnapshot,
  useWidgetLooks,
  WIDGET_ACCENTS,
  WIDGET_DOORS,
  WIDGET_FINISHES,
  WIDGET_OPTIONS,
  type WidgetAccent,
  WidgetCard,
  type WidgetLook,
  withDoor,
} from '@/features/widgets'
import { track } from '@/lib/analytics'
import { useBack } from '@/lib/navigation'
import { spacing } from '@/theme/tokens'
import { useThemeColors } from '@/theme/useTheme'
import {
  AppBar,
  Aside,
  Button,
  Card,
  cn,
  Icon,
  Screen,
  SegmentedControl,
  Tappable,
  Text,
  usePaneWidth,
} from '@/ui'

/** One widget's page. A link naming a widget this phone has not got opens the list. */
export default function WidgetScreen() {
  const { kind } = useLocalSearchParams<{ kind: string }>()
  if (!(WIDGET_KINDS as readonly string[]).includes(kind)) {
    return <Redirect href="/settings/widgets" />
  }
  if (!PLACEABLE_WIDGETS.includes(kind as WidgetKind)) return <Redirect href="/settings/widgets" />
  return <Customise kind={kind as WidgetKind} />
}

/**
 * A widget, live, over everything that can be changed about it.
 *
 * Every control works on a free account, on a Pro widget too: the page shows what
 * it would look like, the button under it is the one thing that is refused, and
 * the look is kept for when it is not.
 */
function Customise({ kind }: { kind: WidgetKind }) {
  const { t } = useTranslation(['widgets', 'common'])
  const goBack = useBack('/settings/widgets')
  const colors = useThemeColors()
  const userId = useUserId()
  const look = useWidgetLooks(userId)[kind]
  const { entitled, loading, unknown } = useEntitlement()
  const requirePro = useRequirePro()
  const snapshot = usePreviewSnapshot()
  const width = usePaneWidth() - spacing.gutter * 2
  const locked = !isFreeWidget(kind) && !entitled && !loading && !unknown

  useTrackLook(kind, look)

  const set = (change: Partial<WidgetLook>) => setWidgetLook(userId, kind, { ...look, ...change })
  const setOption = (key: string, value: string) =>
    set({ options: { ...look.options, [key]: value } })

  const swatch: Record<WidgetAccent, string> = {
    pandan: colors.pandan,
    hibiscus: colors.hibiscus,
    kaya: colors.kaya,
    water: colors.water,
    teh: colors.teh,
  }
  const pickers = Object.entries(WIDGET_OPTIONS[kind]) as [string, readonly string[]][]
  const changed = JSON.stringify(look) !== JSON.stringify(defaultLook(kind))
  const steps = Platform.OS === 'android' ? 'addAndroid' : kind === 'lock' ? 'addLock' : 'addIos'

  return (
    <Screen
      header={
        <AppBar
          title={t(`widgets:names.${kind}`)}
          onBack={() => goBack()}
          backLabel={t('common:a11y.back')}
        />
      }
      footer={
        locked ? (
          <Button fullWidth onPress={() => requirePro('widgets')}>
            {t('widgets:customise.unlock')}
          </Button>
        ) : undefined
      }
    >
      <View className="items-center rounded-card bg-track py-6">
        <WidgetCard kind={kind} snapshot={snapshot} width={width - 24} />
      </View>

      <Aside>
        {/* The lock screen draws in its own colours, so there are none to choose. */}
        {kind === 'lock' ? null : (
          <Card title={t('widgets:customise.style')}>
            <SegmentedControl
              options={WIDGET_FINISHES.map((value) => ({
                value,
                label: t(`widgets:customise.finish.${value}`),
              }))}
              value={look.finish}
              onChange={(finish) => set({ finish })}
              accessibilityLabel={t('widgets:customise.style')}
            />
            <View
              className="flex-row justify-between px-2"
              accessibilityRole="radiogroup"
              accessibilityLabel={t('widgets:customise.colour')}
            >
              {WIDGET_ACCENTS.map((accent) => (
                <Tappable
                  key={accent}
                  onPress={() => set({ accent })}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: look.accent === accent }}
                  accessibilityLabel={t(`widgets:customise.accent.${accent}`)}
                  className={cn(
                    'h-[52px] w-[52px] items-center justify-center rounded-full border-[1.5px]',
                    look.accent === accent ? 'border-ink' : 'border-transparent',
                  )}
                >
                  <View
                    className="h-[38px] w-[38px] rounded-full"
                    style={{ backgroundColor: swatch[accent] }}
                  />
                </Tappable>
              ))}
            </View>
          </Card>
        )}

        {pickers.length > 0 ? (
          <Card title={t('widgets:customise.options')}>
            {pickers.map(([key, values]) =>
              key === 'face' ? (
                <ToggleRow
                  key={key}
                  title={t('widgets:customise.face')}
                  value={look.options.face === 'on'}
                  onValueChange={(on) => setOption('face', on ? 'on' : 'off')}
                  divider={false}
                />
              ) : (
                <View key={key} className="gap-2">
                  <Text variant="label">{optionLabel(t, key)}</Text>
                  <SegmentedControl
                    size="sm"
                    options={values.map((value) => ({
                      value,
                      label: choiceLabel(t, kind, key, value),
                    }))}
                    value={look.options[key]}
                    onChange={(value) => setOption(key, value)}
                    accessibilityLabel={optionLabel(t, key)}
                  />
                </View>
              ),
            )}
          </Card>
        ) : null}

        {kind === 'quick_log' ? (
          <Doors stored={look.options.doors} onChange={(doors) => setOption('doors', doors)} />
        ) : null}

        <Card title={t('widgets:customise.add')} contentClassName="gap-2.5">
          {(['one', 'two', 'three'] as const).map((step, index) => (
            <View key={step} className="flex-row items-center gap-3">
              <View className="h-[26px] w-[26px] items-center justify-center rounded-full bg-pandan-soft">
                <Text variant="label" className="text-pandan-ink">
                  {String(index + 1)}
                </Text>
              </View>
              <Text variant="body" className="min-w-0 flex-1">
                {t(`widgets:customise.${steps}.${step}`)}
              </Text>
            </View>
          ))}
        </Card>

        {changed ? (
          <Button variant="ghost" onPress={() => setWidgetLook(userId, kind, defaultLook(kind))}>
            {t('widgets:customise.reset')}
          </Button>
        ) : null}
      </Aside>
    </Screen>
  )
}

type Translate = ReturnType<typeof useTranslation<['widgets', 'common']>>['t']

function optionLabel(t: Translate, key: string): string {
  switch (key) {
    case 'small':
    case 'large':
    case 'centre':
      return t(`widgets:customise.${key}`)
    default:
      return t(
        `widgets:customise.${key as 'show' | 'gauge' | 'mark' | 'chart' | 'shape' | 'which' | 'cells'}.label`,
      )
  }
}

function choiceLabel(t: Translate, kind: WidgetKind, key: string, value: string): string {
  if (key === 'small' || key === 'large') return `+${value}`
  if (key === 'centre') return t(`common:macro.${value as 'carbs'}`)
  if (kind === 'lock') return t(`widgets:customise.lock.${value as 'kcal'}`)
  return t(`widgets:customise.${key as 'show'}.${value as 'left'}`)
}

/** The quick log widget's shortcuts. Four are always on: a new one takes the oldest's place. */
function Doors({ stored, onChange }: { stored?: string; onChange: (doors: string) => void }) {
  const { t } = useTranslation('widgets')
  const doors = parseDoors(stored)
  return (
    <Card title={t('customise.options')}>
      <Text variant="label">{t('customise.doors')}</Text>
      <View className="flex-row flex-wrap gap-2.5">
        {WIDGET_DOORS.map((door) => {
          const on = doors.includes(door)
          return (
            <Tappable
              key={door}
              onPress={() => onChange(withDoor(doors, door).join(','))}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={t(`doors.${door}`)}
              className={cn(
                'grow basis-[30%] items-center gap-1 rounded-md border-[1.5px] py-3',
                on ? 'border-pandan bg-pandan-soft' : 'border-line bg-surface',
              )}
            >
              <Icon {...DOOR_ICON[door]} size={30} />
              <Text variant="label" className={on ? 'text-pandan-ink' : 'text-muted'}>
                {t(`doors.${door}`)}
              </Text>
            </Tappable>
          )
        })}
      </View>
    </Card>
  )
}

/** Reports the look a visit ended on, if it is not the one it began with. */
function useTrackLook(kind: WidgetKind, look: WidgetLook): void {
  const latest = useRef(look)
  latest.current = look
  useEffect(() => {
    const began = JSON.stringify(latest.current)
    return () => {
      const { finish, accent } = latest.current
      if (JSON.stringify(latest.current) === began) return
      track('Widget Customised', { widget: kind, finish, accent })
    }
  }, [kind])
}
