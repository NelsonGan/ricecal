import { useTranslation } from 'react-i18next'
import { View } from 'react-native'

import { Tappable, Text } from '@/ui'

import { Chevron } from './Ink'

/** Where a page's controls lead. Offsets are months from this one: 0, -1, and back. */
export type PageLinks = {
  offset: number
  canGoBack: boolean
  canGoOn: boolean
  onTurnTo: (offset: number) => void
  /** A month on, or back. */
  onStep: (by: 1 | -1) => void
  /** A finger is down on the way there. */
  onReachFor: (offset: number) => void
}

/** A page's way back to today and to the months beside it, in its own colours. */
export function PageControls({
  links,
  arrow: { ink, background },
  today,
  size = 30,
}: {
  links: PageLinks
  arrow: { ink: string; background: string }
  /** The Today button, there on every page but this month's. */
  today: { ink: string; background: string }
  size?: number
}) {
  const { t } = useTranslation('logging')
  const { offset, canGoBack, canGoOn, onTurnTo, onStep, onReachFor } = links
  const step = (by: 1 | -1, way: 'back' | 'on', can: boolean, label: string) => (
    <Tappable
      onPressIn={() => onReachFor(offset + by)}
      onPress={() => onStep(by)}
      disabled={!can}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !can }}
      className="items-center justify-center rounded-full active:opacity-60"
      style={{
        width: size,
        height: size,
        backgroundColor: background,
        opacity: can ? undefined : 0.4,
      }}
    >
      <Chevron to={way} size={Math.round(size * 0.6)} color={ink} />
    </Tappable>
  )
  return (
    <View className="flex-row items-center gap-1.5">
      {offset !== 0 ? (
        <Tappable
          onPressIn={() => onReachFor(0)}
          onPress={() => onTurnTo(0)}
          hitSlop={6}
          accessibilityRole="button"
          className="rounded-full px-2.5 py-1 active:opacity-60"
          style={{ backgroundColor: today.background }}
        >
          <Text
            variant="micro"
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
            style={{ color: today.ink }}
          >
            {t('today.title')}
          </Text>
        </Tappable>
      ) : null}
      {step(-1, 'back', canGoBack, t('calendar.previousMonth'))}
      {step(1, 'on', canGoOn, t('calendar.nextMonth'))}
    </View>
  )
}
