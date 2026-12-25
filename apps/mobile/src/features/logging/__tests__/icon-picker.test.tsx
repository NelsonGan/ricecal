import {
  act,
  fireEvent,
  render as rntlRender,
  screen,
  userEvent,
} from '@testing-library/react-native'
import type { ReactElement, ReactNode } from 'react'
import { StyleSheet, type ViewStyle } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'

import '@/i18n'
import { ThemeProvider } from '@/theme/ThemeProvider'
import { icons, ToastProvider } from '@/ui'
import { IconPicker } from '../IconPicker'

/**
 * The picker exists because the catalogue cannot be illustrated: a few hundred
 * drawings against hundreds of megabytes of imported foods. So what is pinned is
 * what makes it usable at that scale, searching by dish name, and that it hands
 * back the tagged pair `Icon` takes rather than two loose props.
 *
 * There is no "use no picture" row any more: nothing arrives here carrying a
 * picture it did not ask for.
 *
 * Before adding a case, know that only the rows near the screen exist, because
 * building all of them made this sheet stick. A tile past the first forty has to
 * be searched for or scrolled to.
 */

function Providers({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 47, left: 0, right: 0, bottom: 34 },
      }}
    >
      <ThemeProvider>
        <ToastProvider>{children}</ToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  )
}

const render = (ui: ReactElement) => rntlRender(ui, { wrapper: Providers })
const user = userEvent.setup()

const find = (name: string) => user.type(screen.getByLabelText('Search pictures'), name)

const onSelect = jest.fn()
const onClose = jest.fn()

const open = (selected?: { set: 'dishes'; name: 'nasi-lemak' }) =>
  render(<IconPicker visible onClose={onClose} onSelect={onSelect} selected={selected as never} />)

beforeEach(() => {
  jest.clearAllMocks()
})

it('offers the local dishes by name', async () => {
  await open()
  // The slug read as words, which is also what a screen reader gets: these are
  // images and the label is the only name they have.
  expect(screen.getByLabelText('char kuey teow')).toBeOnTheScreen()
  expect(screen.getByLabelText('bak kut teh')).toBeOnTheScreen()
})

it('narrows to what was typed', async () => {
  await open()

  await user.type(screen.getByLabelText('Search pictures'), 'mee')

  expect(screen.getByLabelText('mee goreng')).toBeOnTheScreen()
  expect(screen.queryByLabelText('chicken rice')).toBeNull()
})

it('hands back the pair, not two loose props', async () => {
  await open()
  await find('roti')
  await user.press(screen.getByLabelText('roti canai'))

  expect(onSelect).toHaveBeenCalledWith({ set: 'dishes', name: 'roti-canai' })
  expect(onClose).toHaveBeenCalled()
})

it('hands back the tile pressed, wherever it is in its row', async () => {
  await open()
  // The third of the second row.
  await user.press(screen.getAllByRole('radio')[7])
  expect(onSelect).toHaveBeenCalledWith({ set: 'dishes', name: Object.keys(icons.dishes)[7] })
})

it('marks the picture already on the row as chosen', async () => {
  await open({ set: 'dishes', name: 'nasi-lemak' })
  await find('nasi')

  // `toBeSelected`, not `toHaveAccessibilityState` — RNTL v14 dropped the
  // whole-object matcher, and calling it fails as "not a function" rather than as
  // a bad assertion.
  expect(screen.getByLabelText('nasi lemak')).toBeSelected()
  expect(screen.getByLabelText('nasi goreng')).not.toBeSelected()
})

/**
 * The two halves, and which one the sheet opens on.
 *
 * Search, because it is the answer for most dishes — and the pictures have to be
 * there on the first frame rather than one tap away.
 */
it('opens on the pictures and switches to the camera', async () => {
  await render(<IconPicker visible onClose={onClose} onSelect={onSelect} onPickPhoto={jest.fn()} />)

  expect(screen.getByLabelText('Search')).toBeSelected()
  expect(screen.getByLabelText('chicken rice')).toBeOnTheScreen()

  await user.press(screen.getByLabelText('Camera'))

  // The grid and its field are gone, and the shutter is there instead.
  expect(screen.queryByLabelText('chicken rice')).toBeNull()
  expect(screen.queryByLabelText('Search pictures')).toBeNull()
  expect(screen.getByLabelText('Take a photo')).toBeOnTheScreen()
})

/** A host with nowhere to put a photo gets the grid alone, and no tabs at all. */
it('offers no camera when the host cannot take one', async () => {
  await open()

  expect(screen.queryByLabelText('Camera')).toBeNull()
  expect(screen.queryByLabelText('Search')).toBeNull()
  // The pictures are still there — they are the sheet's own job.
  expect(screen.getByLabelText('chicken rice')).toBeOnTheScreen()
})

it('says so when the search matches nothing', async () => {
  await open()
  await user.type(screen.getByLabelText('Search pictures'), 'pizza crust')
  expect(screen.getByText(/Nothing matches/)).toBeOnTheScreen()
})

const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 100))))

/** The heights the list holds open for the rows it has not built. */
function spacers(): number[] {
  const heights: number[] = []
  const walk = (node: ReturnType<typeof screen.toJSON> | string) => {
    if (!node || typeof node === 'string') return
    const style = StyleSheet.flatten(node.props.style as ViewStyle) ?? {}
    if (Object.keys(style).join() === 'height') heights.push(Number(style.height))
    for (const child of node.children ?? []) walk(child as never)
  }
  walk(screen.toJSON())
  return heights
}

it('builds only the tiles near the screen, and the rest as they are scrolled to', async () => {
  await open()
  const total = Object.keys(icons.dishes).length + Object.keys(icons.food).length
  const rows = Math.ceil(total / 5)
  const height = 130 + rows * 72.75
  const list = screen.getByTestId('icon-grid')
  await fireEvent(list, 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 350, height: 700 } },
  })
  await fireEvent(list, 'contentSizeChange', 350, height)
  await settle()

  const built = () => screen.getAllByRole('radio').length
  // The screen and two more below it, of more than six hundred.
  expect(built()).toBeGreaterThan(40)
  expect(built()).toBeLessThan(200)
  // The rest of the grid at its true height, or a fling stops at the last row built.
  const unbuilt = rows - built() / 5
  expect(spacers()).toEqual([unbuilt * 72.75])

  const last = Object.keys(icons.food).at(-1)?.replace(/-/g, ' ') ?? ''
  expect(screen.queryByLabelText(last)).toBeNull()
  await fireEvent.scroll(list, {
    nativeEvent: {
      contentOffset: { x: 0, y: height - 700 },
      contentSize: { width: 350, height },
      layoutMeasurement: { width: 350, height: 700 },
    },
  })
  await settle()
  expect(screen.getAllByLabelText(last).length).toBeGreaterThan(0)
  expect(built()).toBeLessThan(250)

  // Clearing a search is the other way all of them used to be built at once.
  await find('mee')
  expect(screen.queryByLabelText('chicken rice')).toBeNull()
  expect(built()).toBeLessThan(40)
  await user.press(screen.getByLabelText('Clear search'))
  await settle()
  expect(screen.getByLabelText('chicken rice')).toBeOnTheScreen()
  expect(built()).toBeGreaterThan(40)
  expect(built()).toBeLessThan(250)
})
