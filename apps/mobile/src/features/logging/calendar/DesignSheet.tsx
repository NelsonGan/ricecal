import { startTransition, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'
import { useThemeColors } from '@/theme/useTheme'
import { Icon, Sheet, Tappable, Text } from '@/ui'
import { CALENDAR_DESIGNS, type CalendarDesign } from './designs'
import { PagePreview } from './PagePreview'

const COLUMNS = 2
const GAP = 12
const TILE_PADDING = 10
const TILE_BORDER = 2
/** The sheet is about in place by then. */
const RISE_MS = 300
/** Leaves room for a few frames between two designs. */
const NEXT_PRINT_MS = 50

/** The calendar designs, two to a row, each shown as the real thing in small. */
function Designs({
  value,
  today,
  onChange,
}: {
  value: CalendarDesign
  today: string
  onChange: (design: CalendarDesign) => void
}) {
  const { t } = useTranslation('logging')
  const colors = useThemeColors()
  const [width, setWidth] = useState(0)
  // Six whole calendars would hold up the sheet as it rises, so it arrives
  // with their paper blank and they are printed on it one at a time.
  const [printed, setPrinted] = useState(0)
  useEffect(() => {
    if (printed >= CALENDAR_DESIGNS.length) return
    const timer = setTimeout(
      () => startTransition(() => setPrinted(printed + 1)),
      printed === 0 ? RISE_MS : NEXT_PRINT_MS,
    )
    return () => clearTimeout(timer)
  }, [printed])
  const tile = Math.floor((width - GAP * (COLUMNS - 1)) / COLUMNS)

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t('calendar.design')}
      className="flex-row flex-wrap"
      style={{ gap: GAP }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {width > 0
        ? CALENDAR_DESIGNS.map((design, index) => {
            const selected = design === value
            const name = t(`calendar.designs.${design}`)
            return (
              <Tappable
                key={design}
                onPress={() => onChange(design)}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={name}
                className="gap-2 rounded-[22px] bg-canvas active:opacity-80"
                style={{
                  width: tile,
                  padding: TILE_PADDING,
                  borderWidth: TILE_BORDER,
                  borderColor: selected ? colors.pandan : colors.line,
                }}
              >
                <PagePreview
                  design={design}
                  width={tile - (TILE_PADDING + TILE_BORDER) * 2}
                  today={today}
                  isPrinted={index < printed}
                />
                <View className="min-h-[20px] flex-row items-center justify-between gap-2 px-0.5">
                  <Text
                    variant="caption"
                    className={selected ? 'shrink text-pandan-ink' : 'shrink text-ink'}
                  >
                    {name}
                  </Text>
                  {selected ? (
                    <Icon set="ui" name="check" size={16} tintColor={colors.pandan} />
                  ) : null}
                </View>
              </Tappable>
            )
          })
        : null}
    </View>
  )
}

export function DesignSheet({
  visible,
  onClose,
  ...designs
}: {
  visible: boolean
  onClose: () => void
  value: CalendarDesign
  today: string
  onChange: (design: CalendarDesign) => void
}) {
  const { t } = useTranslation(['logging', 'common'])
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('logging:calendar.design')}
      closeLabel={t('common:action.close')}
    >
      <Designs {...designs} />
    </Sheet>
  )
}
