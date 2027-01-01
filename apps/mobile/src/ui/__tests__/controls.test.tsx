import { impactAsync, selectionAsync } from 'expo-haptics'
import { StyleSheet, Text } from 'react-native'

import { fireEvent, render, screen, userEvent } from '../../test-utils'
import { AppBar } from '../AppBar'
import { CountBadge } from '../Badge'
import { NavItem } from '../BottomNav'
import { Button } from '../Button'
import { Card } from '../Card'
import { Chip } from '../Chip'
import { cn } from '../cn'
import { IconButton } from '../IconButton'
import { StatTile } from '../StatTile'
import { Stepper } from '../Stepper'
import { Switch } from '../Switch'
import { Tappable } from '../Tappable'
import { Wheel } from '../Wheel'

/**
 * Behaviour, not appearance. Styling is verified on a device through the gallery
 * route; what is pinned here is the logic a screen would otherwise re-derive:
 * whether a press fires, whether a value clamps, whether a control is honest
 * about being controlled.
 *
 * Two things about @testing-library/react-native v14 that cost real time:
 *
 * - `render` and every interaction are async. A missing `await` reports
 *   "`render` function has not been called", which points nowhere near the cause.
 * - `userEvent`, not `fireEvent`. `fireEvent.press` walks up past the host tree
 *   and invokes the composite component's own `onPress`, so it reports a press
 *   even when nothing rendered is pressable.
 *
 * `render` comes from `src/test-utils`, which wraps the tree in ThemeProvider.
 */

const user = userEvent.setup()

describe('Button', () => {
  it('keeps the Create label in its native parent when the group sheet clears the name', async () => {
    const { rerender } = await render(<Button loading>Create</Button>)
    const parent = screen.getByText('Create').parent
    await rerender(<Button disabled>Create</Button>)
    expect(screen.getByText('Create').parent).toBe(parent)
    expect(parent?.props.collapsable).toBe(false)
  })

  it('fires onPress', async () => {
    const onPress = jest.fn()
    await render(<Button onPress={onPress}>Add food</Button>)
    await user.press(screen.getByRole('button'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  // The reason `loading` exists: a mutation in flight must not be re-fired by
  // an impatient second tap.
  it('swallows presses while loading', async () => {
    const onPress = jest.fn()
    await render(
      <Button loading onPress={onPress}>
        Save
      </Button>,
    )
    await user.press(screen.getByRole('button'))
    expect(onPress).not.toHaveBeenCalled()
  })

  it('swallows presses while disabled', async () => {
    const onPress = jest.fn()
    await render(
      <Button disabled onPress={onPress}>
        Save
      </Button>,
    )
    await user.press(screen.getByRole('button'))
    expect(onPress).not.toHaveBeenCalled()
  })

  // An inert control still has to be announced. Dropping it from the
  // accessibility tree makes VoiceOver skip it in silence.
  it('stays in the accessibility tree while inert', async () => {
    await render(
      <Button loading onPress={() => {}}>
        Save
      </Button>,
    )
    const button = screen.getByRole('button')
    expect(button).toBeDisabled()
    expect(button).toBeBusy()
  })
})

describe('IconButton', () => {
  it('stays visible, busy, and inert while loading', async () => {
    const onPress = jest.fn()
    await render(
      <IconButton accessibilityLabel="Save" loading onPress={onPress}>
        <Text>S</Text>
      </IconButton>,
    )
    const button = screen.getByRole('button', { name: 'Save' })
    expect(button).toBeDisabled()
    expect(button).toBeBusy()
    await user.press(button)
    expect(onPress).not.toHaveBeenCalled()
  })
})

describe('Chip', () => {
  it('exposes its selected state', async () => {
    await render(
      <Chip selected onPress={() => {}}>
        Halal
      </Chip>,
    )
    expect(screen.getByRole('button')).toBeSelected()
  })

  it('is not a button when it has no handler', async () => {
    await render(<Chip soft>½ plate</Chip>)
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('CountBadge', () => {
  it('renders nothing at zero', async () => {
    await render(<CountBadge count={0} />)
    expect(screen.queryByText('0')).toBeNull()
  })

  it('caps at max with a plus', async () => {
    await render(<CountBadge count={128} max={99} />)
    expect(screen.getByText('99+')).toBeTruthy()
  })
})

describe('Stepper', () => {
  // A converted 0.41 cup steps down to the ¼ minimum. Judged by 0.41 − 0.25 its
  // minus was disabled, and the only way down was typing.
  it('snaps an off-grid value to the next mark, and allows a step that lands on the minimum', async () => {
    const onChange = jest.fn()
    await render(
      <Stepper
        decrementLabel="Decrease"
        incrementLabel="Increase"
        value={0.41}
        onChange={onChange}
        step={0.25}
        min={0.25}
        max={20}
        snapToStep
      />,
    )
    await userEvent.setup().press(screen.getByLabelText('Decrease'))
    expect(onChange).toHaveBeenLastCalledWith(0.25)
    await userEvent.setup().press(screen.getByLabelText('Increase'))
    expect(onChange).toHaveBeenLastCalledWith(0.5)
  })

  // Grams step in tens from a minimum of 1: the mark below 10 is 0, under the
  // minimum, and the step clamps to it rather than disabling the button.
  it('steps down to the minimum when the next mark is below it, and stops there', async () => {
    const onChange = jest.fn()
    const view = await render(
      <Stepper
        decrementLabel="Decrease"
        incrementLabel="Increase"
        value={10}
        onChange={onChange}
        step={10}
        min={1}
        max={5000}
        snapToStep
      />,
    )
    await userEvent.setup().press(screen.getByLabelText('Decrease'))
    expect(onChange).toHaveBeenLastCalledWith(1)

    onChange.mockClear()
    await view.rerender(
      <Stepper
        decrementLabel="Decrease"
        incrementLabel="Increase"
        value={1}
        onChange={onChange}
        step={10}
        min={1}
        max={5000}
        snapToStep
      />,
    )
    await userEvent.setup().press(screen.getByLabelText('Decrease'))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('formats halves as vulgar fractions', async () => {
    await render(
      <Stepper
        decrementLabel="Decrease"
        incrementLabel="Increase"
        value={1.5}
        onChange={() => {}}
        unit="plates"
      />,
    )
    expect(screen.getByText('1½')).toBeTruthy()
  })

  it('formats a bare half without a leading zero', async () => {
    await render(
      <Stepper
        decrementLabel="Decrease"
        incrementLabel="Increase"
        value={0.5}
        onChange={() => {}}
      />,
    )
    expect(screen.getByText('½')).toBeTruthy()
  })

  it('falls back to a number for values that are not clean quarters', async () => {
    await render(
      <Stepper
        decrementLabel="Decrease"
        incrementLabel="Increase"
        value={1.3}
        onChange={() => {}}
      />,
    )
    expect(screen.getByText('1.3')).toBeTruthy()
  })

  /**
   * `editable` swaps the label for a field, which is a different node — text
   * against a display value. Worth pinning, because the plain stepper is in four
   * other screens and none of them should become a text input.
   */
  it('renders the value as a label unless it is editable', async () => {
    await render(
      <Stepper decrementLabel="Decrease" incrementLabel="Increase" value={2} onChange={() => {}} />,
    )

    expect(screen.getByText('2')).toBeTruthy()
    expect(screen.queryByDisplayValue('2')).toBeNull()
  })

  it('renders the value as a field when it is editable', async () => {
    await render(
      <Stepper
        decrementLabel="Decrease"
        incrementLabel="Increase"
        value={2}
        onChange={() => {}}
        editable
        editLabel="Type the amount"
      />,
    )

    expect(screen.getByDisplayValue('2')).toBeTruthy()
  })

  /**
   * The steps cannot reach every amount — 0.35 of a tub is not a multiple of a
   * half — so the number itself is a field when a caller opts in. Focus empties
   * it, so what is typed IS the value, and `user.type` ends in a blur, which is
   * what commits.
   */
  it('takes an exact amount typed into it', async () => {
    const onChange = jest.fn()
    await render(
      <Stepper
        decrementLabel="Decrease"
        incrementLabel="Increase"
        value={1}
        onChange={onChange}
        editable
        editLabel="Type the amount"
      />,
    )

    await user.type(screen.getByLabelText('Type the amount'), '0.35')

    expect(onChange).toHaveBeenLastCalledWith(0.35)
  })

  it('clamps what was typed rather than accepting it', async () => {
    const onChange = jest.fn()
    await render(
      <Stepper
        decrementLabel="Decrease"
        incrementLabel="Increase"
        value={1}
        max={10}
        onChange={onChange}
        editable
        editLabel="Type the amount"
      />,
    )

    await user.type(screen.getByLabelText('Type the amount'), '99')

    expect(onChange).toHaveBeenLastCalledWith(10)
  })

  /** A mistyped amount deleted back to nothing must not read as zero. */
  it('keeps the value it had when the field is left empty', async () => {
    const onChange = jest.fn()
    await render(
      <Stepper
        decrementLabel="Decrease"
        incrementLabel="Increase"
        value={2}
        min={0.5}
        onChange={onChange}
        editable
        editLabel="Type the amount"
      />,
    )

    const field = screen.getByLabelText('Type the amount')
    // Focus empties the field; leaving without typing commits nothing.
    await user.type(field, '')

    expect(onChange).not.toHaveBeenCalled()
  })

  it('stops at the floor', async () => {
    const onChange = jest.fn()
    await render(
      <Stepper
        decrementLabel="Decrease"
        incrementLabel="Increase"
        value={0}
        min={0}
        onChange={onChange}
      />,
    )
    await user.press(screen.getByLabelText('Decrease'))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('stops at the ceiling', async () => {
    const onChange = jest.fn()
    await render(
      <Stepper
        decrementLabel="Decrease"
        incrementLabel="Increase"
        value={10}
        max={10}
        onChange={onChange}
      />,
    )
    await user.press(screen.getByLabelText('Increase'))
    expect(onChange).not.toHaveBeenCalled()
  })

  // 0.1 + 0.2 is 0.30000000000000004, and this number is rendered.
  it('does not leak floating point noise', async () => {
    const onChange = jest.fn()
    await render(
      <Stepper
        decrementLabel="Decrease"
        incrementLabel="Increase"
        value={0.1}
        step={0.2}
        onChange={onChange}
      />,
    )
    await user.press(screen.getByLabelText('Increase'))
    expect(onChange).toHaveBeenCalledWith(0.3)
  })
})

describe('Switch', () => {
  it('asks the caller to flip rather than flipping itself', async () => {
    const onValueChange = jest.fn()
    await render(
      <Switch value={false} onValueChange={onValueChange} accessibilityLabel="Reminders" />,
    )

    await user.press(screen.getByRole('switch'))

    expect(onValueChange).toHaveBeenCalledWith(true)
    // Still off: the parent owns the value, so a rejected write can roll back.
    expect(screen.getByRole('switch')).not.toBeChecked()
  })
})

const flatten = (style: unknown): { lineHeight?: number } =>
  (StyleSheet.flatten(style as never) as { lineHeight?: number } | undefined) ?? {}

/**
 * Appearance is normally left to the gallery route on a device, so this one needs
 * a reason: `adjustsFontSizeToFit` next to an explicit `lineHeight` is a React
 * Native bug that shrinks text even when it fits, and it does not fail — it just
 * renders numbers too small to read, which is how it reached a user. There is
 * nothing to observe at runtime, so the combination itself is what gets pinned.
 */
describe('StatTile', () => {
  const renderValue = async (value: string) => {
    await render(<StatTile label="CARBS" value={value} />)
    return screen.getByText(value)
  }

  it('does not give the shrinking value a line height to fight', async () => {
    const node = await renderValue('182g')
    expect(node.props.adjustsFontSizeToFit).toBe(true)
    expect(flatten(node.props.style).lineHeight).toBeUndefined()
  })

  it('keeps the shrink shallow enough to stay legible', async () => {
    const node = await renderValue('1,530')
    expect(node.props.minimumFontScale).toBeGreaterThanOrEqual(0.8)
  })

  it('leaves the label alone, which is what lets it keep its line height', async () => {
    await render(<StatTile label="PROTEIN" value="104g" />)
    expect(screen.getByText('PROTEIN').props.adjustsFontSizeToFit).toBeFalsy()
  })

  it('reads the label and value together to a screen reader', async () => {
    await render(<StatTile label="CARBS" value="182g" />)
    expect(screen.getByLabelText('CARBS: 182g')).toBeOnTheScreen()
  })
})

/**
 * The tab bar is the one place in the app that renders a plain `Pressable`
 * rather than a `Squish`, so both of the things `Squish` gives every other
 * control — the haptic and the inactive treatment — had to be added by hand here,
 * and neither fails loudly when it regresses.
 */
describe('NavItem', () => {
  const tab = { label: 'Today', icon: { set: 'ui', name: 'home' } } as const

  it('answers a tap in the hand', async () => {
    await render(<NavItem {...tab} />)
    await user.press(screen.getByRole('tab'))
    // On press IN, like `Squish`: feedback that waits for the release lands
    // after the screen has already changed.
    expect(impactAsync).toHaveBeenCalled()
  })

  it('still tells the caller about the press', async () => {
    const onPress = jest.fn()
    await render(<NavItem {...tab} onPress={onPress} />)
    await user.press(screen.getByRole('tab'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('says which tab is the active one', async () => {
    await render(<NavItem {...tab} isFocused />)
    expect(screen.getByRole('tab')).toBeSelected()
  })

  /**
   * The inactive tint is NOT asserted here, deliberately. It reaches the icon
   * through `style`, and RNTL v14 dropped the type queries that could find a
   * decorative image inside the row — an icon with no accessibility label is
   * hidden from every query the library still has, which is correct of it. The
   * reasoning lives in `NavItem` instead; verify it in the gallery on a device.
   */
})

describe('AppBar', () => {
  it("offers the title as a button when it is the user's to rename", async () => {
    const onPressTitle = jest.fn()
    await render(<AppBar title="Nasi lemak" onPressTitle={onPressTitle} />)
    await user.press(screen.getByRole('button', { name: 'Nasi lemak' }))
    expect(onPressTitle).toHaveBeenCalledTimes(1)
  })

  /**
   * The field stands where the heading was, so what matters is that the two do
   * not disagree: the field carries the STAGED name, and the heading's own text
   * becomes the placeholder — which is what an emptied name falls back to.
   */
  it("puts a field in the title's place, carrying the staged name", async () => {
    const onDone = jest.fn()
    await render(
      <AppBar
        title="Nasi lemak"
        titleEdit={{
          value: 'Nasi lemak ayam',
          onChangeText: jest.fn(),
          onDone,
          label: 'What to call this',
        }}
      />,
    )

    const field = screen.getByLabelText('What to call this')
    expect(field).toHaveDisplayValue('Nasi lemak ayam')
    expect(field.props.placeholder).toBe('Nasi lemak')
    expect(screen.queryByRole('button', { name: 'Nasi lemak' })).toBeNull()

    // Done and losing focus are the same thing here: both end the rename and
    // neither writes anything, since the name is staged on the screen.
    fireEvent(field, 'submitEditing')
    expect(onDone).toHaveBeenCalledTimes(1)
  })
})

describe('cn', () => {
  // Without the tailwind-merge extension these custom scales are unknown class
  // groups, both survive, and which one paints is decided by stylesheet order.
  it('lets a later class win within our custom scales', () => {
    expect(cn('rounded-md', 'rounded-full')).toBe('rounded-full')
    expect(cn('font-body', 'font-display')).toBe('font-display')
    expect(cn('min-h-sm', 'min-h-lg')).toBe('min-h-lg')
  })

  it('keeps classes from different groups', () => {
    expect(cn('bg-pandan', 'text-on-pandan')).toBe('bg-pandan text-on-pandan')
  })
})

describe('haptics', () => {
  beforeEach(() => jest.clearAllMocks())

  it('gives a card that does something the same tap as any control', async () => {
    await render(
      <Card onPress={() => {}} accessibilityRole="button" accessibilityLabel="Workouts">
        <Text>Workouts</Text>
      </Card>,
    )
    await user.press(screen.getByRole('button'))
    expect(impactAsync).toHaveBeenCalledWith('light')
  })

  it('feels a long press when it lands, even on a row quiet to the touch', async () => {
    const onLongPress = jest.fn()
    await render(
      <Tappable haptics={false} onLongPress={onLongPress} accessibilityRole="button">
        <Text>Hawker Hunters</Text>
      </Tappable>,
    )
    await user.longPress(screen.getByRole('button'))
    expect(onLongPress).toHaveBeenCalledTimes(1)
    expect(impactAsync).toHaveBeenCalledTimes(1)
    expect(impactAsync).toHaveBeenCalledWith('medium')
  })

  it('ticks once per row while the wheel is turned, and not while it parks itself', async () => {
    const options = Array.from({ length: 10 }, (_, n) => ({ value: String(n), label: String(n) }))
    await render(
      <Wheel options={options} value="0" onChange={() => {}} accessibilityLabel="Rest" />,
    )
    // The wheel's scroll view is hidden from the accessibility tree, so it is
    // found under the adjustable control by its handler.
    type Node = { props?: { onScroll?: unknown }; children?: unknown[] }
    const find = (node: Node): Node | undefined =>
      node.props?.onScroll
        ? node
        : (node.children ?? []).map((child) => find(child as Node)).find(Boolean)
    const scroller = find(screen.getByLabelText('Rest') as unknown as Node) as never
    const scroll = (y: number) =>
      fireEvent.scroll(scroller, { nativeEvent: { contentOffset: { y } } })

    await scroll(120)
    expect(selectionAsync).not.toHaveBeenCalled()

    await fireEvent(scroller, 'scrollBeginDrag')
    await scroll(130)
    await scroll(150)
    await scroll(165)
    await scroll(200)
    // Rows 3, 4 and 5 passed the band; 165 is still row 4.
    expect(selectionAsync).toHaveBeenCalledTimes(3)
  })
})
