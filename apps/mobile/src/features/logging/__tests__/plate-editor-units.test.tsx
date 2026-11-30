import '@/i18n'
import type { ReactNode } from 'react'
import type { EntryIngredient } from '@/data/scan'
import { render, screen, userEvent } from '@/test-utils'
import { PlateEditor } from '../PlateEditor'

/**
 * The plate editor's units: a small counted part opens in pieces, its buttons
 * move whole pieces, and the unit a part was first edited in is kept.
 */

jest.mock('@/features/shared/SwipeRow', () => {
  const { View } = jest.requireActual('react-native')
  return { SwipeRow: ({ children }: { children: ReactNode }) => <View>{children}</View> }
})
jest.mock('../MacrosToggle', () => ({ usePartMacros: () => [false, jest.fn()] }))

const part = (over: Partial<EntryIngredient>): EntryIngredient => ({
  id: 'prawn',
  name: 'Prawn',
  quantity: 4,
  servingLabel: '1 prawn (15 g)',
  kcal: 76,
  grams: 60,
  carbs: 0,
  protein: 14,
  fat: 1.2,
  position: 0,
  displayUnit: null,
  ...over,
})

const user = userEvent.setup()

const editor = (ingredients: EntryIngredient[], onUnitChange = jest.fn()) => (
  <PlateEditor
    ingredients={ingredients}
    onSave={jest.fn().mockResolvedValue(undefined)}
    onError={jest.fn()}
    onAdd={jest.fn()}
    onRemove={jest.fn()}
    onReplace={jest.fn()}
    onUnitChange={onUnitChange}
    units="metric"
  />
)

it('counts prawns in pieces with their weight beside, and keeps that on the first tap', async () => {
  const onUnitChange = jest.fn()
  await render(editor([part({})], onUnitChange))

  expect(screen.getByLabelText(/Unit for Prawn, pcs/)).toBeTruthy()
  expect(screen.getByText('60 g')).toBeTruthy()

  await user.press(screen.getByRole('button', { name: 'More Prawn' }))
  expect(screen.getByDisplayValue('5')).toBeTruthy()
  expect(screen.getByText('75 g')).toBeTruthy()
  expect(onUnitChange).toHaveBeenCalledTimes(1)
  expect(onUnitChange.mock.calls[0]?.[1]).toBe('piece')
})

it('leaves a part someone already picked a unit for alone', async () => {
  const onUnitChange = jest.fn()
  await render(editor([part({ displayUnit: 'g' })], onUnitChange))

  await user.press(screen.getByRole('button', { name: 'More Prawn' }))
  // Grams by ten, as the unit says.
  expect(screen.getByDisplayValue('70')).toBeTruthy()
  expect(onUnitChange).not.toHaveBeenCalled()
})
