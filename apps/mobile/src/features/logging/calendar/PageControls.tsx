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
  /** A finger is down on the way there. */
  onReachFor: (offset: number) => void
}

/** A page's way back to today and to the months beside it, in its own colours. */
export function PageControls({
  links,
  color,
  today,
  size = 32,
}: {
  links: PageLinks
  color: string
  /** The Today button, there on every page but this month's. */
  today: { ink: string; background: string }
  size?: number
}) {
  const { t } = useTranslation('logging')
  const { offset, canGoBack, canGoOn, onTurnTo, onReachFor } = links
  const arrow = (to: number, way: 'back' | 'on', can: boolean, label: string) => (
    <Tappable
      onPressIn={() => onReachFor(to)}
      onPress={() => onTurnTo(to)}
      disabled={!can}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !can }}
      className="items-center justify-center active:opacity-60"
      style={{ width: size, height: size, opacity: can ? undefined : 0.25 }}
    >
      <Chevron to={way} size={Math.round(size * 0.62)} color={color} />
    </Tappable>
  )
  return (
    <View className="flex-row items-center">
      {offset !== 0 ? (
        <Tappable
          onPressIn={() => onReachFor(0)}
          onPress={() => onTurnTo(0)}
          hitSlop={6}
          accessibilityRole="button"
          className="mr-1 rounded-full px-2.5 py-0.5 active:opacity-60"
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
      {arrow(offset - 1, 'back', canGoBack, t('calendar.previousMonth'))}
      {arrow(offset + 1, 'on', canGoOn, t('calendar.nextMonth'))}
    </View>
  )
}
