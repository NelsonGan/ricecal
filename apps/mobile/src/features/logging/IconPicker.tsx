import { memo, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FlatList, type ScrollViewProps, View } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'

import type { IconRef } from '@/data'
import { spacing } from '@/theme/tokens'
import { cn, Icon, icons, SearchField, Sheet, Tappable, Text } from '@/ui'
import { InlineCamera } from './InlineCamera'
import { QuickAction } from './QuickAction'

/**
 * Which sets a dish can be illustrated from.
 *
 * `dishes` first because that is where the local food is — a plate of nasi lemak
 * has a drawing of nasi lemak. `food` is the ingredient and drink set, which
 * covers most of what `dishes` does not. The other three sets are chrome:
 * `system` and `ui` are controls, `body` is exercise, and none of them is a meal.
 */
const SETS = ['dishes', 'food'] as const

/** "char-kuey-teow" → "char kuey teow", for reading and for searching. */
const words = (name: string) => name.replace(/-/g, ' ')

/** The icon itself, kept whole: `Icon` takes the tagged pair, not two props. */
type Choice = { key: string; label: string; icon: IconRef }

const CHOICES: Choice[] = SETS.flatMap((set) =>
  Object.keys(icons[set]).map((name) => ({
    key: `${set}/${name}`,
    label: words(name),
    icon: { set, name } as IconRef,
  })),
)

/** Tiles to a row, always — see the note on the grid. */
const COLUMNS = 5

/**
 * A tile's height, its `h-[64px]`, and the space above every row but the first:
 * the `gap-2.5` of the buttons above, which NativeWind's 14 point rem makes 8.75.
 */
const TILE = 64
const ROW_GAP = 8.75

/**
 * How many rows are built on the frame the sheet opens. It fills a tall phone, or
 * the last row or two pop in a moment after the sheet arrives.
 */
const FIRST_ROWS = 8

const inRows = (choices: Choice[]) =>
  Array.from({ length: Math.ceil(choices.length / COLUMNS) }, (_, row) =>
    choices.slice(row * COLUMNS, (row + 1) * COLUMNS),
  )

const ALL_ROWS = inRows(CHOICES)

/**
 * Known rather than measured, or a fling stops at the last row built so far. The
 * offset leaves out the header, which only builds rows a little early.
 */
const rowLayout = (_: unknown, index: number) => ({
  index,
  length: index ? TILE + ROW_GAP : TILE,
  offset: index ? index * (TILE + ROW_GAP) - ROW_GAP : 0,
})

/** What `Sheet` scrolls its own body with, so the keyboard insets the grid the same. */
const renderScroller = (props: ScrollViewProps) => (
  <KeyboardAwareScrollView {...props} bottomOffset={spacing.md} />
)

export type IconPickerProps = {
  visible: boolean
  onClose: () => void
  onDismiss?: () => void
  /** What is on the row now, so the current choice reads as chosen. */
  selected?: IconRef
  onSelect: (icon: IconRef) => void
  /**
   * A photo was taken or chosen, as a local `file://` uri.
   *
   * Optional: a caller with nowhere to put a photo simply does not pass it, and the
   * sheet is the grid alone. The host owns what happens next — the upload, the row,
   * the failure — because this sheet knows about pictures and that is a different
   * kind of thing.
   */
  onPickPhoto?: (photoUri: string) => void
}

/** Which half of the sheet is showing. */
type Tab = 'search' | 'camera'

/**
 * Picks a picture for one logged item: a drawing, or a photo of the plate. The
 * drawings exist because the catalogue cannot be illustrated, and a photo is the
 * better answer whenever one is possible.
 *
 * Two ways in, one showing at a time, chosen by the tiles at the top: the same
 * shape the quick selector uses, so nothing has to say the two are exclusive.
 * Search comes up first and is not remembered between openings, or a sheet that
 * was left on the camera opens the wrong way round for the next dish.
 *
 * The drawings are searchable rather than a grid: two hundred choices is more
 * than anyone scrolls through, and the names are dish names.
 */
export function IconPicker({
  visible,
  onClose,
  onDismiss,
  selected,
  onSelect,
  onPickPhoto,
}: IconPickerProps) {
  const { t } = useTranslation(['logging', 'common'])
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<Tab>('search')

  const rows = useMemo(() => {
    const needle = words(query.trim().toLowerCase())
    if (!needle) return ALL_ROWS
    return inRows(CHOICES.filter((choice) => choice.label.includes(needle)))
  }, [query])

  const choose = (icon: IconRef) => {
    onSelect(icon)
    setQuery('')
    onClose()
  }

  const tabs = onPickPhoto ? (
    <View className="flex-row gap-2.5">
      {/* Compact, as the add menu's are once a panel is open: here one
          always is, and the height is the camera's. */}
      <QuickAction
        compact
        label={t('logging:icon.searchTab')}
        icon={{ set: 'ui', name: 'search' }}
        selected={tab === 'search'}
        onPress={() => setTab('search')}
      />
      <QuickAction
        compact
        label={t('logging:icon.cameraTab')}
        icon={{ set: 'system', name: 'camera' }}
        tone="pandan"
        selected={tab === 'camera'}
        onPress={() => setTab('camera')}
      />
    </View>
  ) : null

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      onDismiss={onDismiss}
      closeLabel={t('common:action.close')}
      title={t('logging:icon.title')}
      // No description. It read "Just for this entry. A photo of the real plate
      // beats any of these" — a caveat about scope nobody asked about, and advice
      // against the thing the sheet is for. The camera is right there instead.
      // Neither tab scrolls the sheet's body. The grid is a list with its own
      // scroller, and the camera fills what the tiles leave, the way the add
      // menu's does.
      scrollable={false}
      // Full height on both tabs. For the grid, it is how the add menu handles
      // its own search and is the only arrangement that survives the keyboard.
      //
      // A capped sheet sits on the bottom edge and gets out of the keyboard's way
      // by being padded from underneath — so the panel lifted, and the strip it
      // left behind showed the scrim through the curve of the keyboard's top
      // corners. Two dark notches under a white sheet.
      //
      // Full height instead: the panel reaches the bottom of the screen and stays
      // there, and the grid insets its own scroll content so the search field
      // stays above the keys. Nothing moves, so there is no gap to show through.
      //
      // For the camera, because the viewfinder takes all of it. The camera tab
      // used to cap the panel around a 310pt box, which made switching tabs
      // resize the sheet as well as change what was in it.
      fullHeight
      fillBody
      // No "use no picture" row. Nothing arrives here with a picture it did not
      // ask for — a dish out of the catalogue has none, and a photo is guarded by
      // its own confirmation — so the only thing that button could undo is a
      // choice made in this same sheet a moment earlier, and closing it does that
      // already.
    >
      {onPickPhoto && tab === 'camera' ? (
        <>
          {tabs}
          {/* The viewfinder the quick selector uses, doing the other thing it can do:
              handing the shot back rather than starting an entry from it. A shot with no
              uri — which is every simulator — leaves the sheet where it is. */}
          <InlineCamera
            fill
            onCapture={(photoUri) => {
              if (photoUri) onPickPhoto(photoUri)
            }}
          />
        </>
      ) : (
        // Only the rows near the screen. Building all 644 tiles held the thread for a
        // second or more on a slow phone, at every opening and every cleared search.
        <FlatList
          testID="icon-grid"
          data={rows}
          // By position, so a search redraws the rows in place.
          keyExtractor={(_, index) => String(index)}
          renderItem={({ item, index }) => (
            <Row choices={item} first={index === 0} selected={selected} onChoose={choose} />
          )}
          extraData={selected}
          getItemLayout={rowLayout}
          initialNumToRender={FIRST_ROWS}
          windowSize={5}
          renderScrollComponent={renderScroller}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          // An element, not a component: a new component type on each keystroke would
          // remount the field and drop the keyboard.
          ListHeaderComponent={
            <View className="gap-md pb-md">
              {tabs}
              <SearchField
                value={query}
                onChangeText={setQuery}
                onClear={() => setQuery('')}
                clearLabel={t('logging:search.clear')}
                placeholder={t('logging:icon.searchPlaceholder')}
                // A placeholder is not a label: it disappears the moment anything is
                // typed, and a screen reader announcing "nasi lemak, teh tarik, fish"
                // describes the examples rather than the field.
                accessibilityLabel={t('logging:icon.searchLabel')}
              />
            </View>
          }
          ListEmptyComponent={
            <Text variant="meta">{t('logging:icon.noMatch', { query: query.trim() })}</Text>
          }
        />
      )}
    </Sheet>
  )
}

/**
 * Five to a row, spanning the full width. Fixed-width tiles with a fixed gap left a
 * ragged 57pt of nothing down the right-hand side of a phone, which read as the grid
 * having been cut off.
 *
 * `justify-between` spreads a line across that full width, which is what sizes the
 * gaps, so a short last row needs blank cells to keep its tiles in their columns.
 *
 * Memoised because the list renders every row it holds each time a scroll adds some.
 */
const Row = memo(function Row({
  choices,
  first,
  selected,
  onChoose,
}: {
  choices: Choice[]
  first: boolean
  selected?: IconRef
  onChoose: (icon: IconRef) => void
}) {
  return (
    <View className="flex-row justify-between" style={{ paddingTop: first ? 0 : ROW_GAP }}>
      {Array.from({ length: COLUMNS }, (_, column) => {
        const choice = choices[column]
        // Keyed by position, as the rows are.
        const key = `tile-${column}`
        if (!choice) return <View key={key} className="w-[18.5%]" />

        const isSelected = selected?.set === choice.icon.set && selected?.name === choice.icon.name

        return (
          /* `Tappable` rather than `Squish`, which is the one place in the
             app that opts out of the squish — and the reason is the count.
             Every `Squish` carries two shared values and two animated
             styles; across this grid that is hundreds of reanimated hooks
             registered on both threads for a press nobody sees, since
             choosing a tile closes the sheet on the same frame. The haptic
             is the feedback here. */
          <Tappable
            key={key}
            className={cn(
              'h-[64px] w-[18.5%] items-center justify-center rounded-[18px] border-[3px]',
              isSelected ? 'border-pandan bg-pandan-soft' : 'border-line bg-surface',
            )}
            onPress={() => onChoose(choice.icon)}
            accessibilityRole="radio"
            accessibilityState={{ selected: isSelected }}
            // The slug read as words. Without it a screen reader gets nothing
            // at all: these are images, and the label is the only name they
            // have.
            accessibilityLabel={choice.label}
          >
            <Icon {...choice.icon} size={40} />
          </Tappable>
        )
      })}
    </View>
  )
})
