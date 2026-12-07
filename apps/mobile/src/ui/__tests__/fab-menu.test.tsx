import { Dimensions } from 'react-native'

import { act, render, screen, userEvent } from '../../test-utils'
import { FabMenu } from '../FabMenu'

/**
 * The menu is drawn where the button was measured, in the window it was
 * measured in. Folding or unfolding an iPhone Duo, or turning an iPad, resizes
 * that window under it: the rows were drawn off the new screen, over a scrim
 * that only a blind tap dismissed.
 */

const { default: nativeMethods } = jest.requireActual<{
  default: { measureInWindow: jest.Mock }
}>('@react-native/jest-preset/jest/MockNativeMethods')

const user = userEvent.setup()
const initial = Dimensions.get('window')
const initialScreen = Dimensions.get('screen')
const folded = { ...initial, width: 466, height: 678 }

beforeEach(() => {
  // The button, 54pt square, near the bottom right of the window.
  nativeMethods.measureInWindow.mockImplementation(
    (done: (x: number, y: number, w: number, h: number) => void) =>
      done(initial.width - 74, initial.height - 140, 54, 54),
  )
})

afterEach(async () => {
  await act(async () => Dimensions.set({ window: initial, screen: initialScreen }))
  nativeMethods.measureInWindow.mockReset()
})

async function openMenu() {
  await render(
    <FabMenu
      label="Add"
      closeLabel="Close menu"
      actions={[
        {
          key: 'food',
          label: 'Log food',
          icon: { set: 'system', name: 'camera' },
          onPress: jest.fn(),
        },
      ]}
    />,
  )
  await user.press(screen.getByLabelText('Add'))
  expect(screen.getByLabelText('Log food')).toBeTruthy()
}

describe('FabMenu', () => {
  it('closes when the window changes size under it', async () => {
    await openMenu()
    await act(async () => Dimensions.set({ window: folded, screen: folded }))
    expect(screen.queryByLabelText('Log food')).toBeNull()
    // And stays shut on the way back: unfolding does not bring it back untapped.
    await act(async () => Dimensions.set({ window: initial, screen: initialScreen }))
    expect(screen.queryByLabelText('Log food')).toBeNull()
  })

  it('does not open from a measure that straddles a fold', async () => {
    // The measure answers after the window has changed, with where the button
    // stood before it: drawn, the rows would sit off the new screen.
    let answer: (() => void) | undefined
    nativeMethods.measureInWindow.mockImplementation(
      (done: (x: number, y: number, w: number, h: number) => void) => {
        answer = () => done(initial.width - 74, initial.height - 140, 54, 54)
      },
    )
    await render(
      <FabMenu
        label="Add"
        closeLabel="Close menu"
        actions={[
          {
            key: 'food',
            label: 'Log food',
            icon: { set: 'system', name: 'camera' },
            onPress: jest.fn(),
          },
        ]}
      />,
    )
    await user.press(screen.getByLabelText('Add'))
    await act(async () => Dimensions.set({ window: folded, screen: folded }))
    await act(async () => answer?.())
    expect(screen.queryByLabelText('Log food')).toBeNull()
  })

  it('stays open while the window keeps its size', async () => {
    await openMenu()
    // A text size change re-renders the menu with the same width and height.
    const larger = { ...initial, fontScale: initial.fontScale + 0.5 }
    await act(async () => Dimensions.set({ window: larger, screen: larger }))
    expect(screen.getByLabelText('Log food')).toBeTruthy()
  })
})
