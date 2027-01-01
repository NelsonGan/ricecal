import '@/i18n'

import { onlineManager } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native'

import type { ScannedRecipe } from '@/data'
import { clearRecipeRead, stageRecipeRead } from '@/features/recipes'
import RecipeFormScreen from '../edit'

const mockRead = jest.fn()
const mockUpload = jest.fn()
const mockRemovePhoto = jest.fn((_path: string) => Promise.resolve())
const mockRemoveUnsaved = jest.fn((_path: string) => Promise.resolve())
const mockToast = jest.fn()
const mockBack = jest.fn()
const mockReplace = jest.fn()
const mockGoBack = jest.fn()
/** The recipe group's own stack, as `useNavigation().getState()` gives it. */
const mockStack: {
  current: { index: number; routes: Array<{ name: string; params?: { id?: string } }> }
} = { current: { index: 0, routes: [{ name: 'edit' }] } }
const mockSave = jest.fn()
const mockForgetWaiting = jest.fn(() => false)

type MockQuery = {
  data?: unknown
  isPending?: boolean
  isError?: boolean
  isStale?: boolean
  fetchStatus?: string
  refetch?: () => void
}
const mockRecipe: { current: MockQuery } = { current: {} }
const mockIngredients: { current: MockQuery } = { current: {} }

const mockParams: { current: Record<string, string> } = { current: {} }

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockParams.current,
  useNavigation: () => ({ getState: () => mockStack.current, goBack: mockGoBack }),
  useRouter: () => ({ replace: mockReplace }),
}))

jest.mock('@/data', () => ({
  isRecipeLimit: () => false,
  RecipeChangedError: class RecipeChangedError extends Error {},
  removeUnsavedRecipePhoto: (path: string) => mockRemoveUnsaved(path),
  RECIPE_TAGS: ['breakfast', 'lunch', 'dinner', 'snack', 'dessert', 'drink'],
  removeMealPhoto: (path: string) => mockRemovePhoto(path),
  storedImageSource: () => undefined,
  uploadMealPhoto: (uri: string) => mockUpload(uri),
  useFood: () => ({ data: undefined }),
  useFoodSearch: () => ({ data: [], isFetching: false }),
  useMealPhotoUrl: () => ({ data: undefined, isLoading: false }),
  useReadRecipe: () => ({ mutateAsync: mockRead }),
  useRecipe: () => mockRecipe.current,
  useRecipeIngredients: () => mockIngredients.current,
  useSettings: () => ({ data: { units: 'metric' } }),
  useSaveRecipe: () => ({
    mutateAsync: mockSave,
    isPending: false,
    forgetWaiting: mockForgetWaiting,
  }),
}))

jest.mock('@/data/recipes', () => ({
  ingredientName: (name: string) => name.trim(),
  storedAmount: (amount: number) => amount,
}))

jest.mock('@/data/refusals', () => ({
  announceRefusal: () => false,
  openPaywall: jest.fn(),
}))

jest.mock('@/features/logging', () => {
  const { Pressable, Text } = jest.requireActual('react-native') as typeof import('react-native')
  return {
    IconPicker: ({ onPickPhoto }: { onPickPhoto: (uri: string) => void }) => (
      <Pressable onPress={() => onPickPhoto('file:///new.jpg')}>
        <Text>Pick a photo</Text>
      </Pressable>
    ),
  }
})

jest.mock('@/features/recipes', () => {
  const { Pressable, Text, View } = jest.requireActual(
    'react-native',
  ) as typeof import('react-native')
  const pendingRead = jest.requireActual(
    '@/features/recipes/pendingRead',
  ) as typeof import('@/features/recipes/pendingRead')

  return {
    ...pendingRead,
    IngredientSheet: ({
      visible,
      onAdd,
      onClose,
      onDismiss,
    }: {
      visible: boolean
      onAdd: (input: object) => void
      onClose: () => void
      onDismiss: () => void
    }) =>
      visible ? (
        <Pressable
          onPress={() => {
            onAdd({ name: 'Lime', amount: 20, unit: 'g', perUnit: {} })
            onClose()
            onDismiss()
          }}
        >
          <Text>Add lime</Text>
        </Pressable>
      ) : null,
    FormSection: jest.requireActual('@/features/recipes/FormSection').FormSection,
    normaliseSourceUrl: jest.requireActual('@/features/recipes/cooking').normaliseSourceUrl,
    parseMinutes: jest.requireActual('@/features/recipes/cooking').parseMinutes,
    potTotals: () => ({
      total: { kcal: 0, carbs: 0, protein: 0, fat: 0 },
      perServing: { kcal: 0, carbs: 0, protein: 0, fat: 0 },
    }),
    ReadingRecipe: ({ source }: { source: string }) => <Text>Reading {source}</Text>,
    RecipeIngredientEditor: ({
      ingredients,
      onAdd,
      onSheetChange,
    }: {
      ingredients: Array<{ key: string; name: string }>
      onAdd: () => void
      onSheetChange: (up: boolean) => void
    }) => (
      <View>
        <Pressable onPress={() => onSheetChange(true)}>
          <Text>Open units</Text>
        </Pressable>
        <Pressable onPress={() => onSheetChange(false)}>
          <Text>Units gone</Text>
        </Pressable>
        <Pressable onPress={onAdd}>
          <Text>Open ingredients</Text>
        </Pressable>
        {ingredients.map((ingredient) => (
          <Text key={ingredient.key}>{ingredient.name}</Text>
        ))}
      </View>
    ),
    StepsField: ({
      value,
      onChange,
      onSheetChange,
    }: {
      value: string
      onChange: (steps: string) => void
      onSheetChange: (up: boolean) => void
    }) => (
      <View>
        <Pressable onPress={() => onSheetChange(true)}>
          <Text>Open steps</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            onChange('Boil the noodles.')
            onSheetChange(false)
          }}
        >
          <Text>Finish steps</Text>
        </Pressable>
        <Pressable onPress={() => onSheetChange(false)}>
          <Text>Close steps</Text>
        </Pressable>
        {value.split('\n').map((step) => (
          <Text key={step}>{step}</Text>
        ))}
      </View>
    ),
  }
})

jest.mock('@/features/shared', () => ({ MealPhoto: () => null }))

jest.mock('@/lib/navigation', () => ({
  useBack: () => mockBack,
}))

jest.mock('@/ui', () => {
  const { Pressable, Text, TextInput, View } = jest.requireActual(
    'react-native',
  ) as typeof import('react-native')

  return {
    Aside: ({ children }: { children: React.ReactNode }) => children,
    AppBar: ({
      title,
      onBack,
      backLabel,
    }: {
      title: string
      onBack: () => void
      backLabel: string
    }) => (
      <View>
        <Pressable accessibilityRole="button" accessibilityLabel={backLabel} onPress={onBack}>
          <Text>{backLabel}</Text>
        </Pressable>
        <Text>{title}</Text>
      </View>
    ),
    Button: ({
      children,
      disabled,
      loading,
      onPress,
    }: {
      children: import('react').ReactNode
      disabled?: boolean
      loading?: boolean
      onPress: () => void
    }) => (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ busy: Boolean(loading) }}
        disabled={disabled}
        // Answers nothing, as a real press does, or the test waits out the save.
        onPress={() => {
          onPress()
        }}
      >
        <Text>{children}</Text>
      </Pressable>
    ),
    Card: ({ children }: { children: import('react').ReactNode }) => <View>{children}</View>,
    Chip: ({
      children,
      selected,
      onPress,
    }: {
      children: import('react').ReactNode
      selected?: boolean
      onPress?: () => void
    }) => (
      <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress}>
        <Text>{children}</Text>
      </Pressable>
    ),
    cn: (...values: unknown[]) => values.filter(Boolean).join(' '),
    ConfirmSheet: ({
      visible,
      title,
      onClose,
      onConfirm,
      onDismiss,
      confirmLabel,
      cancelLabel,
    }: {
      visible: boolean
      title: string
      onClose: () => void
      onConfirm: () => void
      onDismiss?: () => void
      confirmLabel: string
      cancelLabel: string
    }) =>
      visible ? (
        <View>
          <Text>{title}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={confirmLabel}
            onPress={() => {
              onConfirm()
              onDismiss?.()
            }}
          >
            <Text>{confirmLabel}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={cancelLabel} onPress={onClose}>
            <Text>{cancelLabel}</Text>
          </Pressable>
        </View>
      ) : null,
    EmptyState: ({ title, action }: { title: string; action?: import('react').ReactNode }) => (
      <View>
        <Text>{title}</Text>
        {action}
      </View>
    ),
    Icon: () => null,
    Screen: ({
      header,
      children,
      footer,
    }: {
      header?: import('react').ReactNode
      children?: import('react').ReactNode
      footer?: import('react').ReactNode
    }) => (
      <View>
        {header}
        {children}
        {footer}
      </View>
    ),
    Skeleton: () => null,
    TEXT_SCALES: true,
    Tappable: ({
      children,
      onPress,
      accessibilityLabel,
    }: {
      children: import('react').ReactNode
      onPress: () => void
      accessibilityLabel?: string
    }) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
      >
        {children}
      </Pressable>
    ),
    Text: ({ children }: { children: import('react').ReactNode }) => <Text>{children}</Text>,
    TextField: ({
      label,
      value,
      onChangeText,
      placeholder,
      error,
    }: {
      label?: string
      value?: string
      onChangeText?: (text: string) => void
      placeholder?: string
      error?: string
    }) => (
      <View>
        {label ? <Text>{label}</Text> : null}
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          accessibilityLabel={label}
        />
        {error ? <Text>{error}</Text> : null}
      </View>
    ),
    useNumpadField: () => ({ ref: { current: null } }),
    useToast: () => ({ show: mockToast, dismiss: jest.fn() }),
  }
})

jest.mock('@/theme/useTheme', () => ({ useThemeColors: () => ({}) }))

const DRAFT: ScannedRecipe = {
  name: 'Chicken curry',
  servings: 4,
  steps: 'Fry the paste.\nSimmer until the chicken is tender.',
  icon: { set: 'food', name: 'cooking-pot' },
  ingredients: [
    {
      name: 'Chicken thigh',
      amount: 600,
      unit: 'g',
      perUnit: { kcal: 2.09, carbs: 0, protein: 0.26, fat: 0.11 },
    },
  ],
}

const STORED = { id: 'r1', name: 'Kari ayam', servings: 4, tags: [], steps: '' }
const loaded = (data: unknown) => ({ data, isPending: false, isError: false, fetchStatus: 'idle' })

beforeEach(() => {
  jest.clearAllMocks()
  clearRecipeRead()
  mockParams.current = {}
  mockRecipe.current = {}
  mockIngredients.current = {}
  mockStack.current = { index: 0, routes: [{ name: 'edit' }] }
  mockSave.mockResolvedValue({ id: 'new-recipe' })
  mockRead.mockResolvedValue(DRAFT)
  mockUpload.mockResolvedValue('meals/user-1/recipe.jpg')
})

it('opens straight onto the recipe form with no chooser page and closes back', async () => {
  await render(<RecipeFormScreen />)

  expect(screen.getByPlaceholderText('What do you call it?')).toBeOnTheScreen()
  await fireEvent.press(screen.getByRole('button', { name: 'Close' }))
  expect(mockBack).toHaveBeenCalledTimes(1)
})

it('fills the new-recipe form from a staged AI description and discards straight back', async () => {
  stageRecipeRead({ kind: 'text', text: 'Chicken curry, feeds four' })
  mockParams.current = { read: '1' }
  await render(<RecipeFormScreen />)

  await waitFor(() => expect(mockRead).toHaveBeenCalledWith({ text: 'Chicken curry, feeds four' }))
  expect(await screen.findByDisplayValue('Chicken curry')).toBeOnTheScreen()
  expect(screen.getByText('Chicken thigh')).toBeOnTheScreen()
  expect(screen.getByText('Fry the paste.')).toBeOnTheScreen()
  expect(screen.getByText('Simmer until the chicken is tender.')).toBeOnTheScreen()

  await fireEvent.press(screen.getByRole('button', { name: 'Close' }))
  expect(await screen.findByText('Leave without saving?')).toBeOnTheScreen()
  await fireEvent.press(screen.getByRole('button', { name: 'Discard' }))
  expect(mockBack).toHaveBeenCalledTimes(1)
})

it('uploads and fills the new-recipe form from a staged AI photo read', async () => {
  stageRecipeRead({ kind: 'photo', uri: 'file:///recipe.jpg' })
  mockParams.current = { read: '1' }
  await render(<RecipeFormScreen />)

  await waitFor(() => {
    expect(mockUpload).toHaveBeenCalledWith('file:///recipe.jpg')
    expect(mockRead).toHaveBeenCalledWith({ photoPath: 'meals/user-1/recipe.jpg' })
  })
  expect(await screen.findByDisplayValue('Chicken curry')).toBeOnTheScreen()
  expect(screen.getByText('Chicken thigh')).toBeOnTheScreen()
})

it('saves times, meals and source from the form', async () => {
  await render(<RecipeFormScreen />)

  await fireEvent.changeText(screen.getByPlaceholderText('What do you call it?'), 'Kari ayam')
  await fireEvent.changeText(screen.getByLabelText('Prep time'), '20')
  await fireEvent.changeText(screen.getByLabelText('Cook time'), '50')
  await fireEvent.press(screen.getByRole('button', { name: 'Dinner' }))
  await fireEvent.press(screen.getByRole('button', { name: 'Lunch' }))
  await fireEvent.changeText(
    screen.getByPlaceholderText('Link to the reel or post'),
    'instagram.com/reel/abc',
  )
  await fireEvent.press(screen.getByText('Save recipe'))

  await waitFor(() =>
    expect(mockSave).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Kari ayam',
        prepMinutes: 20,
        cookMinutes: 50,
        tags: ['lunch', 'dinner'],
        sourceUrl: 'https://instagram.com/reel/abc',
      }),
    ),
  )
})

/**
 * With the keyboard up, a scroll view takes the first tap for itself unless told
 * otherwise. Jest has no keyboard, so what is pinned is the prop that says so.
 */
it('takes the first tap on a meal while the keyboard is up', async () => {
  await render(<RecipeFormScreen />)

  expect(screen.getByLabelText('Meal').props.keyboardShouldPersistTaps).toBe('handled')
})

it('sweeps the uploaded photo if the screen unmounts before the upload resolves', async () => {
  let resolveUpload: ((key: string) => void) | undefined
  mockUpload.mockReturnValue(
    new Promise<string>((resolve) => {
      resolveUpload = resolve
    }),
  )
  stageRecipeRead({ kind: 'photo', uri: 'file:///recipe.jpg' })
  mockParams.current = { read: '1' }

  const view = await render(<RecipeFormScreen />)
  expect(screen.getByText('Reading photo')).toBeOnTheScreen()

  await view.unmount()
  resolveUpload?.('meals/user-1/orphaned.jpg')

  await waitFor(() => expect(mockRemovePhoto).toHaveBeenCalledWith('meals/user-1/orphaned.jpg'))
  expect(mockRead).not.toHaveBeenCalled()
})

it('refuses a source that is not a link, and says so', async () => {
  await render(<RecipeFormScreen />)

  await fireEvent.changeText(screen.getByPlaceholderText('What do you call it?'), 'Kari ayam')
  await fireEvent.changeText(screen.getByPlaceholderText('Link to the reel or post'), 'my nan')
  await fireEvent.press(screen.getByText('Save recipe'))

  expect(await screen.findByText('That link does not look right')).toBeOnTheScreen()
  expect(mockSave).not.toHaveBeenCalled()
})

it('goes back to the recipe page that opened an edit, keeping the day it logs into', async () => {
  // The log sheet opens a recipe with the day it is showing, and that page is
  // what logs. Pushing a fresh copy of it after the save dropped the day, so
  // the next "Add" filed yesterday's dinner under today.
  mockParams.current = { id: 'recipe-1' }
  mockRecipe.current = loaded(STORED)
  mockIngredients.current = loaded([])
  mockStack.current = {
    index: 1,
    routes: [{ name: '[id]', params: { id: 'recipe-1' } }, { name: 'edit' }],
  }
  mockSave.mockResolvedValue({ id: 'recipe-1' })
  await render(<RecipeFormScreen />)

  await fireEvent.changeText(screen.getByPlaceholderText('What do you call it?'), 'Kari ayam')
  await fireEvent.press(screen.getByText('Save recipe'))

  await waitFor(() => expect(mockGoBack).toHaveBeenCalledTimes(1))
  expect(mockReplace).not.toHaveBeenCalled()
})

it.each([
  ['nothing under it (opened cold)', { index: 0, routes: [{ name: 'edit' }] }],
  [
    'its page opened by share slug',
    { index: 1, routes: [{ name: '[id]', params: { id: 'share-slug' } }, { name: 'edit' }] },
  ],
])('opens the saved recipe fresh when the form has %s', async (_case, stack) => {
  mockParams.current = { id: 'recipe-1' }
  mockRecipe.current = loaded(STORED)
  mockIngredients.current = loaded([])
  mockStack.current = stack
  mockSave.mockResolvedValue({ id: 'recipe-1' })
  await render(<RecipeFormScreen />)

  await fireEvent.changeText(screen.getByPlaceholderText('What do you call it?'), 'Kari ayam')
  await fireEvent.press(screen.getByText('Save recipe'))

  await waitFor(() =>
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/recipe/[id]',
      params: { id: 'recipe-1' },
    }),
  )
  expect(mockGoBack).not.toHaveBeenCalled()
})

it('opens a new recipe on its own page in place of the form', async () => {
  await render(<RecipeFormScreen />)

  await fireEvent.changeText(screen.getByPlaceholderText('What do you call it?'), 'Kari ayam')
  await fireEvent.press(screen.getByText('Save recipe'))

  await waitFor(() =>
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/recipe/[id]',
      params: { id: 'new-recipe' },
    }),
  )
  expect(mockGoBack).not.toHaveBeenCalled()
})

/**
 * Save rewrites the whole ingredient list, so a form that opened blank because
 * the recipe never arrived would replace the real one with nothing.
 */
describe('editing a recipe that did not load', () => {
  const recipe = STORED
  const failed = (refetch: () => void) => ({
    data: undefined,
    isPending: false,
    isError: true,
    fetchStatus: 'idle',
    refetch,
  })

  beforeEach(() => {
    mockParams.current = { id: 'r1' }
  })

  it.each(['ingredients', 'recipe'])(
    'offers a retry, not a blank form, when the %s fail',
    async (part) => {
      const refetch = jest.fn()
      mockRecipe.current = part === 'recipe' ? failed(refetch) : loaded(recipe)
      mockIngredients.current = part === 'ingredients' ? failed(refetch) : loaded([])
      await render(<RecipeFormScreen />)

      expect(screen.queryByPlaceholderText('What do you call it?')).toBeNull()
      expect(screen.queryByText('Save recipe')).toBeNull()
      await fireEvent.press(screen.getByText('Try again'))
      expect(refetch).toHaveBeenCalledTimes(1)
    },
  )

  it('says it is offline rather than waiting for ever', async () => {
    mockRecipe.current = loaded(recipe)
    mockIngredients.current = { isPending: true, isError: false, fetchStatus: 'paused' }
    await render(<RecipeFormScreen />)

    expect(screen.getByText('Waiting for a connection')).toBeOnTheScreen()
    expect(screen.queryByText('Save recipe')).toBeNull()
  })

  it('does not offer a blank form for a recipe that is gone', async () => {
    mockRecipe.current = loaded(null)
    mockIngredients.current = loaded([])
    await render(<RecipeFormScreen />)

    expect(screen.getByText('Recipe not found')).toBeOnTheScreen()
    expect(screen.queryByText('Save recipe')).toBeNull()
  })

  /** An old copy is on the phone. Save would put it back over a newer one. */
  describe('with an older copy on the phone', () => {
    const old = [{ id: 'i1', name: 'Chicken thigh' }]
    const fresh = [
      { id: 'i2', name: 'Chicken thigh' },
      { id: 'i3', name: 'Lime' },
    ]
    const copy = (over: object) => ({ ...loaded(old), isStale: true, refetch: jest.fn(), ...over })
    const formIsShut = () => {
      expect(screen.queryByPlaceholderText('What do you call it?')).toBeNull()
      expect(screen.queryByText('Save recipe')).toBeNull()
    }

    beforeEach(() => {
      mockRecipe.current = loaded(recipe)
    })

    it('waits for the refetch, then opens on its answer', async () => {
      mockIngredients.current = copy({ fetchStatus: 'fetching' })
      const view = await render(<RecipeFormScreen />)
      formIsShut()

      mockIngredients.current = loaded(fresh)
      await view.rerender(<RecipeFormScreen />)
      expect(await screen.findByText('Lime')).toBeOnTheScreen()
      expect(screen.getByDisplayValue('Kari ayam')).toBeOnTheScreen()
    })

    it('offers a retry when the refetch failed', async () => {
      const refetch = jest.fn()
      mockIngredients.current = copy({ isError: true, refetch })
      await render(<RecipeFormScreen />)
      formIsShut()
      await fireEvent.press(screen.getByText('Try again'))
      expect(refetch).toHaveBeenCalledTimes(1)
    })

    it('says so when there is no connection to refetch over', async () => {
      mockIngredients.current = copy({ fetchStatus: 'paused' })
      await render(<RecipeFormScreen />)
      formIsShut()
      expect(screen.getByText('Waiting for a connection')).toBeOnTheScreen()
    })

    it('asks again itself when a copy went stale with nothing on its way', async () => {
      const refetch = jest.fn()
      mockIngredients.current = copy({ refetch })
      await render(<RecipeFormScreen />)
      formIsShut()
      expect(refetch).toHaveBeenCalledTimes(1)
    })
  })
})

describe('a recipe another phone has changed', () => {
  const chicken = { id: 'i1', name: 'Chicken', amount: 600, unit: 'g', perUnit: {} }
  const lime = { id: 'i9', name: 'Lime', amount: 20, unit: 'g', perUnit: {} }
  const older = [chicken]
  const newer = [{ ...chicken, id: 'i8' }, lime]
  const { RecipeChangedError } = jest.requireMock('@/data') as {
    RecipeChangedError: new () => Error
  }
  const answers = (data: unknown) => ({
    ...loaded(data),
    refetch: () => Promise.resolve({ isSuccess: true, data }),
  })
  const names = () =>
    mockSave.mock.calls.at(-1)?.[0].ingredients.map((i: { name: string }) => i.name)

  beforeEach(() => {
    mockParams.current = { id: 'r1' }
    mockRecipe.current = answers(STORED)
    mockIngredients.current = { ...loaded(older), refetch: answers(newer).refetch }
    mockSave.mockReset()
    mockSave.mockResolvedValue({ id: 'r1' })
  })

  it('never refills an open form, whatever a later refetch brings', async () => {
    const view = await render(<RecipeFormScreen />)
    await fireEvent.changeText(screen.getByDisplayValue('Kari ayam'), 'Kari ikan')

    for (const later of [
      { ...loaded(older), isStale: true, fetchStatus: 'fetching' },
      { ...loaded(older), isStale: true, isError: true },
      loaded(newer),
    ]) {
      mockIngredients.current = later
      await view.rerender(<RecipeFormScreen />)
      expect(screen.getByDisplayValue('Kari ikan')).toBeOnTheScreen()
      expect(screen.queryByText('Lime')).toBeNull()
      expect(screen.getByText('Save recipe')).toBeOnTheScreen()
    }
  })

  it('adds the other change to the form and waits, then saves both', async () => {
    mockSave.mockRejectedValueOnce(new RecipeChangedError())
    await render(<RecipeFormScreen />)
    await fireEvent.changeText(screen.getByDisplayValue('Kari ayam'), 'Kari ikan')
    await fireEvent.press(screen.getByText('Save recipe'))

    expect(await screen.findByText('Lime')).toBeOnTheScreen()
    expect(screen.getByDisplayValue('Kari ikan')).toBeOnTheScreen()
    expect(mockSave).toHaveBeenCalledTimes(1)
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Changed on another phone. Check it, then save.' }),
    )

    await fireEvent.press(screen.getByText('Save recipe'))
    await waitFor(() => expect(names()).toEqual(['Chicken', 'Lime']))
    expect(mockSave.mock.calls[1][0]).toMatchObject({
      name: 'Kari ikan',
      knownIngredients: ['i8', 'i9'],
    })
  })

  it('saves straight on when the newer save says the same as this form', async () => {
    mockIngredients.current = {
      ...loaded(older),
      refetch: answers([{ ...chicken, id: 'i8' }]).refetch,
    }
    mockSave.mockRejectedValueOnce(new RecipeChangedError())
    await render(<RecipeFormScreen />)
    await fireEvent.press(screen.getByText('Save recipe'))

    await waitFor(() => expect(mockReplace).toHaveBeenCalled())
    expect(mockSave.mock.calls[1][0].knownIngredients).toEqual(['i8'])
  })

  /** A save the test answers itself, for what happens while it is out. */
  const heldSave = () => {
    let refuse = () => {}
    mockSave.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          refuse = () => reject(new RecipeChangedError())
        }),
    )
    return () => act(async () => refuse())
  }

  it('keeps what was typed while the refused save was out', async () => {
    const refuse = heldSave()
    await render(<RecipeFormScreen />)
    await fireEvent.changeText(screen.getByDisplayValue('Kari ayam'), 'Kari ikan')
    await fireEvent.press(screen.getByText('Save recipe'))
    await fireEvent.changeText(screen.getByDisplayValue('Kari ikan'), 'Kari ikan pari')
    await fireEvent.changeText(screen.getByLabelText('Prep time'), '15')
    await refuse()

    expect(await screen.findByText('Lime')).toBeOnTheScreen()
    expect(screen.getByDisplayValue('Kari ikan pari')).toBeOnTheScreen()
    expect(screen.getByLabelText('Prep time')).toHaveDisplayValue('15')
  })

  it('keeps a field put back to how it was while the save was out', async () => {
    mockRecipe.current = {
      ...loaded(STORED),
      refetch: answers({ ...STORED, name: 'Curry' }).refetch,
    }
    const refuse = heldSave()
    await render(<RecipeFormScreen />)
    await fireEvent.changeText(screen.getByDisplayValue('Kari ayam'), 'Kari ikan')
    await fireEvent.press(screen.getByText('Save recipe'))
    await fireEvent.changeText(screen.getByDisplayValue('Kari ikan'), 'Kari ayam')
    await refuse()

    expect(await screen.findByText('Lime')).toBeOnTheScreen()
    expect(screen.getByDisplayValue('Kari ayam')).toBeOnTheScreen()
  })

  it('keeps a photo replaced while the save was out, and deletes neither yet', async () => {
    mockRecipe.current = answers({ ...STORED, photoPath: 'meals/user-1/old.jpg' })
    mockUpload.mockResolvedValue('meals/user-1/new.jpg')
    const refuse = heldSave()
    await render(<RecipeFormScreen />)
    await fireEvent.press(screen.getByText('Save recipe'))
    await fireEvent.press(screen.getByText('Pick a photo'))
    await waitFor(() => expect(mockUpload).toHaveBeenCalled())
    await refuse()
    expect(await screen.findByText('Lime')).toBeOnTheScreen()
    expect(mockRemoveUnsaved).not.toHaveBeenCalled()

    await fireEvent.press(screen.getByText('Save recipe'))
    await waitFor(() =>
      expect(mockSave.mock.calls[1][0]).toMatchObject({ photoPath: 'meals/user-1/new.jpg' }),
    )
  })

  it('sends what is in the form now when it saves again by itself', async () => {
    mockIngredients.current = {
      ...loaded(older),
      refetch: answers([{ ...chicken, id: 'i8' }]).refetch,
    }
    const refuse = heldSave()
    await render(<RecipeFormScreen />)
    await fireEvent.press(screen.getByText('Save recipe'))
    await fireEvent.changeText(screen.getByDisplayValue('Kari ayam'), 'Kari ikan')
    await refuse()

    await waitFor(() => expect(mockReplace).toHaveBeenCalled())
    expect(mockSave.mock.calls[1][0]).toMatchObject({ name: 'Kari ikan', knownIngredients: ['i8'] })
  })

  it('shows Save as busy while it reads the newer recipe, and gives up when the connection goes', async () => {
    mockIngredients.current = { ...loaded(older), refetch: () => new Promise(() => {}) } as never
    mockSave.mockRejectedValueOnce(new RecipeChangedError())
    await render(<RecipeFormScreen />)
    await fireEvent.press(screen.getByText('Save recipe'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save recipe' })).toBeBusy())

    await act(async () => onlineManager.setOnline(false))
    expect(screen.getByRole('button', { name: 'Save recipe' })).not.toBeBusy()
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Could not save that. Try again.' }),
    )
    await act(async () => onlineManager.setOnline(true))
    await fireEvent.press(screen.getByText('Save recipe'))
    await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(2))
  })

  it('keeps an edit back to the start after a save that landed but said it failed', async () => {
    mockIngredients.current = {
      ...loaded(older),
      refetch: answers([{ ...chicken, id: 'i8' }]).refetch,
    }
    mockRecipe.current = {
      ...loaded(STORED),
      refetch: answers({ ...STORED, name: 'Kari ikan' }).refetch,
    }
    mockSave.mockRejectedValueOnce(new Error('connection lost'))
    mockSave.mockRejectedValueOnce(new RecipeChangedError())
    await render(<RecipeFormScreen />)
    await fireEvent.changeText(screen.getByDisplayValue('Kari ayam'), ' Kari ikan ')
    await fireEvent.press(screen.getByText('Save recipe'))
    await waitFor(() => expect(mockToast).toHaveBeenCalled())
    await fireEvent.changeText(screen.getByDisplayValue(' Kari ikan '), 'Kari ayam')
    await fireEvent.press(screen.getByText('Save recipe'))

    await waitFor(() => expect(mockReplace).toHaveBeenCalled())
    expect(mockSave.mock.calls[2][0]).toMatchObject({ name: 'Kari ayam', knownIngredients: ['i8'] })
  })

  it('still follows the other phone after meeting its list half saved', async () => {
    const refetch = jest
      .fn()
      .mockResolvedValueOnce({ isSuccess: true, data: [] })
      .mockResolvedValue({ isSuccess: true, data: [{ ...chicken, id: 'i8', amount: 700 }] })
    mockIngredients.current = { ...loaded(older), refetch }
    // The empty list is saved over, but the other phone's insert lands first.
    for (let i = 0; i < 3; i++) mockSave.mockRejectedValueOnce(new RecipeChangedError())
    await render(<RecipeFormScreen />)
    await fireEvent.press(screen.getByText('Save recipe'))
    await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1))
    await fireEvent.press(screen.getByText('Save recipe'))
    await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(2))
    await fireEvent.press(screen.getByText('Save recipe'))
    await waitFor(() => expect(mockReplace).toHaveBeenCalled())

    expect(mockSave.mock.calls.at(-1)?.[0].ingredients).toMatchObject([{ amount: 700 }])
  })

  it('stays on the form when the newer recipe cannot be read', async () => {
    mockIngredients.current = {
      ...loaded(older),
      refetch: () => Promise.resolve({ isSuccess: false, data: older }),
    } as typeof mockIngredients.current
    mockSave.mockRejectedValueOnce(new RecipeChangedError())
    await render(<RecipeFormScreen />)
    await fireEvent.press(screen.getByText('Save recipe'))

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Could not save that. Try again.' }),
      ),
    )
    expect(mockSave).toHaveBeenCalledTimes(1)
  })

  it('asks before deleting a photo when the form is left after a failed save', async () => {
    mockParams.current = { read: '1' }
    stageRecipeRead({ kind: 'photo', uri: 'file:///recipe.jpg' })
    mockSave.mockRejectedValueOnce(new Error('connection lost'))
    const view = await render(<RecipeFormScreen />)
    await screen.findByDisplayValue('Chicken curry')
    await fireEvent.press(screen.getByText('Save recipe'))
    await waitFor(() => expect(mockToast).toHaveBeenCalled())
    await view.unmount()

    expect(mockRemoveUnsaved).toHaveBeenCalledWith('meals/user-1/recipe.jpg')
    expect(mockRemovePhoto).not.toHaveBeenCalled()
  })
})

it('sends a new recipe again under the same id when the answer was lost', async () => {
  mockSave.mockRejectedValueOnce(new Error('connection lost'))
  await render(<RecipeFormScreen />)
  await fireEvent.changeText(screen.getByPlaceholderText('What do you call it?'), 'Laksa')
  await fireEvent.press(screen.getByText('Save recipe'))
  await waitFor(() => expect(mockToast).toHaveBeenCalled())
  await fireEvent.press(screen.getByText('Save recipe'))
  await waitFor(() => expect(mockReplace).toHaveBeenCalled())

  const [first, second] = mockSave.mock.calls.map(([input]) => input)
  expect(first.newId).toMatch(/^[0-9a-f-]{36}$/)
  expect(second.newId).toBe(first.newId)
  expect(second.id).toBeUndefined()
})

describe('a form changed while its save is out', () => {
  const SAVED = expect.objectContaining({ title: 'Recipe saved' })
  const chicken = { id: 'i1', name: 'Chicken', amount: 600, unit: 'g', perUnit: {} }
  const answers = (data: unknown) => ({
    ...loaded(data),
    refetch: () => Promise.resolve({ isSuccess: true, data }),
  })

  /** A save that lands when the test says so. */
  const heldSave = (id: string) => {
    let land = () => {}
    mockSave.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          land = () => resolve({ id })
        }),
    )
    return () => act(async () => land())
  }

  it('saves an edited recipe again, with what was typed since', async () => {
    mockParams.current = { id: 'r1' }
    mockRecipe.current = {
      ...loaded(STORED),
      refetch: answers({ ...STORED, name: 'Kari ikan' }).refetch,
    }
    mockIngredients.current = {
      ...loaded([chicken]),
      refetch: answers([{ ...chicken, id: 'i8' }]).refetch,
    }
    const land = heldSave('r1')
    await render(<RecipeFormScreen />)
    await fireEvent.changeText(screen.getByDisplayValue('Kari ayam'), 'Kari ikan')
    await fireEvent.press(screen.getByText('Save recipe'))
    await fireEvent.changeText(screen.getByDisplayValue('Kari ikan'), 'Kari ikan pari')
    await land()

    await waitFor(() => expect(mockReplace).toHaveBeenCalled())
    expect(mockSave).toHaveBeenCalledTimes(2)
    expect(mockSave.mock.calls[1][0]).toMatchObject({
      id: 'r1',
      name: 'Kari ikan pari',
      knownIngredients: ['i8'],
    })
    expect(mockToast).toHaveBeenCalledTimes(1)
  })

  it('does not take its own save for another phone, when the name ends in a space', async () => {
    mockParams.current = { id: 'r1' }
    mockRecipe.current = {
      ...loaded(STORED),
      refetch: answers({ ...STORED, name: 'Kari ikan' }).refetch,
    }
    mockIngredients.current = {
      ...loaded([chicken]),
      refetch: answers([{ ...chicken, id: 'i8' }]).refetch,
    }
    const land = heldSave('r1')
    await render(<RecipeFormScreen />)
    await fireEvent.changeText(screen.getByDisplayValue('Kari ayam'), 'Kari ikan ')
    await fireEvent.press(screen.getByText('Save recipe'))
    await fireEvent.changeText(screen.getByLabelText('Cook time'), '25')
    await land()

    await waitFor(() => expect(mockReplace).toHaveBeenCalled())
    expect(mockSave.mock.calls[1][0]).toMatchObject({ cookMinutes: 25 })
    expect(mockToast).toHaveBeenCalledTimes(1)
  })

  it('writes a new recipe once, and what was typed since onto the same one', async () => {
    const land = heldSave('new-recipe')
    await render(<RecipeFormScreen />)
    await fireEvent.changeText(screen.getByPlaceholderText('What do you call it?'), 'Laksa')
    await fireEvent.press(screen.getByText('Save recipe'))
    await fireEvent.changeText(screen.getByDisplayValue('Laksa'), 'Laksa lemak')
    await land()

    await waitFor(() => expect(mockReplace).toHaveBeenCalled())
    expect(mockSave.mock.calls[0][0].id).toBeUndefined()
    expect(mockSave.mock.calls[1][0]).toMatchObject({ id: 'new-recipe', name: 'Laksa lemak' })
  })

  it('stays when the second save fails, and Save sends it to the same recipe', async () => {
    const land = heldSave('new-recipe')
    await render(<RecipeFormScreen />)
    await fireEvent.changeText(screen.getByPlaceholderText('What do you call it?'), 'Laksa')
    await fireEvent.press(screen.getByText('Save recipe'))
    await fireEvent.changeText(screen.getByDisplayValue('Laksa'), 'Laksa lemak')
    mockSave.mockRejectedValueOnce(new Error('connection lost'))
    await land()

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Could not save that. Try again.' }),
      ),
    )
    expect(mockReplace).not.toHaveBeenCalled()
    await fireEvent.press(screen.getByText('Save recipe'))
    await waitFor(() => expect(mockReplace).toHaveBeenCalled())
    expect(mockSave.mock.calls[2][0]).toMatchObject({ id: 'new-recipe', name: 'Laksa lemak' })
  })

  it('waits for a photo still uploading, then saves it too', async () => {
    let uploaded = (_key: string) => {}
    mockUpload.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          uploaded = resolve
        }),
    )
    const land = heldSave('new-recipe')
    await render(<RecipeFormScreen />)
    await fireEvent.changeText(screen.getByPlaceholderText('What do you call it?'), 'Laksa')
    await fireEvent.press(screen.getByText('Save recipe'))
    await fireEvent.press(screen.getByText('Pick a photo'))
    await land()
    expect(mockReplace).not.toHaveBeenCalled()

    await act(async () => uploaded('meals/user-1/new.jpg'))
    await waitFor(() => expect(mockReplace).toHaveBeenCalled())
    expect(mockSave.mock.calls[1][0]).toMatchObject({
      id: 'new-recipe',
      photoPath: 'meals/user-1/new.jpg',
    })
  })

  it.each([
    ['the steps', 'Open steps', 'Finish steps', { steps: 'Boil the noodles.' }],
    [
      'an ingredient',
      'Open ingredients',
      'Add lime',
      { ingredients: [expect.objectContaining({ name: 'Lime' })] },
    ],
  ])(
    'stays open under a sheet with %s, then saves what it held',
    async (_what, open, done, kept) => {
      const land = heldSave('new-recipe')
      await render(<RecipeFormScreen />)
      await fireEvent.changeText(screen.getByPlaceholderText('What do you call it?'), 'Laksa')
      await fireEvent.press(screen.getByText('Save recipe'))
      await fireEvent.press(screen.getByText(open))
      await land()
      expect(mockReplace).not.toHaveBeenCalled()
      expect(mockToast).not.toHaveBeenCalled()

      await fireEvent.press(screen.getByText(done))
      await waitFor(() => expect(mockReplace).toHaveBeenCalled())
      expect(mockSave).toHaveBeenCalledTimes(2)
      expect(mockSave.mock.calls[1][0]).toMatchObject({ id: 'new-recipe', ...kept })
      expect(mockToast).toHaveBeenCalledTimes(1)
    },
  )

  it.each([
    ['steps', 'Open steps', 'Close steps'],
    ['unit', 'Open units', 'Units gone'],
  ])(
    'finishes without another save when the %s sheet goes unchanged',
    async (_what, open, gone) => {
      const land = heldSave('new-recipe')
      await render(<RecipeFormScreen />)
      await fireEvent.changeText(screen.getByPlaceholderText('What do you call it?'), 'Laksa')
      await fireEvent.press(screen.getByText('Save recipe'))
      await fireEvent.press(screen.getByText(open))
      await land()
      expect(mockReplace).not.toHaveBeenCalled()
      await fireEvent.press(screen.getByText(gone))

      await waitFor(() => expect(mockReplace).toHaveBeenCalledTimes(1))
      expect(mockSave).toHaveBeenCalledTimes(1)
      expect(mockToast).toHaveBeenCalledWith(SAVED)
    },
  )

  it('finishes when the photo that failed was not what the save waited for', async () => {
    mockUpload.mockRejectedValueOnce(new Error('connection lost'))
    const land = heldSave('new-recipe')
    await render(<RecipeFormScreen />)
    await fireEvent.changeText(screen.getByPlaceholderText('What do you call it?'), 'Laksa')
    await fireEvent.press(screen.getByText('Save recipe'))
    await fireEvent.press(screen.getByText('Pick a photo'))
    await fireEvent.press(screen.getByText('Open steps'))
    await land()
    await fireEvent.press(screen.getByText('Close steps'))

    await waitFor(() => expect(mockReplace).toHaveBeenCalledTimes(1))
    expect(mockToast).toHaveBeenLastCalledWith(SAVED)
  })

  it('says it saved, and goes nowhere, when the form was gone before the answer came', async () => {
    const land = heldSave('new-recipe')
    const view = await render(<RecipeFormScreen />)
    await fireEvent.changeText(screen.getByPlaceholderText('What do you call it?'), 'Laksa')
    await fireEvent.press(screen.getByText('Save recipe'))
    await fireEvent.changeText(screen.getByDisplayValue('Laksa'), 'Laksa lemak')
    await view.unmount()
    await land()

    await waitFor(() => expect(mockToast).toHaveBeenCalledWith(SAVED))
    expect(mockSave).toHaveBeenCalledTimes(1)
    expect(mockReplace).not.toHaveBeenCalled()
    expect(mockGoBack).not.toHaveBeenCalled()
  })

  it('does not save what was discarded while the page is closing', async () => {
    const land = heldSave('new-recipe')
    await render(<RecipeFormScreen />)
    await fireEvent.changeText(screen.getByPlaceholderText('What do you call it?'), 'Laksa')
    await fireEvent.press(screen.getByText('Save recipe'))
    await fireEvent.changeText(screen.getByDisplayValue('Laksa'), 'Laksa lemak')
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }))
    await fireEvent.press(screen.getByRole('button', { name: 'Discard' }))
    await land()

    await waitFor(() => expect(mockToast).toHaveBeenCalledWith(SAVED))
    expect(mockSave).toHaveBeenCalledTimes(1)
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it('holds the rest while it asks about leaving, and saves it when the cook stays', async () => {
    const land = heldSave('new-recipe')
    await render(<RecipeFormScreen />)
    await fireEvent.changeText(screen.getByPlaceholderText('What do you call it?'), 'Laksa')
    await fireEvent.press(screen.getByText('Save recipe'))
    await fireEvent.changeText(screen.getByDisplayValue('Laksa'), 'Laksa lemak')
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }))
    await land()
    expect(mockSave).toHaveBeenCalledTimes(1)
    expect(mockReplace).not.toHaveBeenCalled()

    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(mockReplace).toHaveBeenCalled())
    expect(mockSave.mock.calls[1][0]).toMatchObject({ name: 'Laksa lemak', followUp: true })
  })

  it('waits for another Save after another phone changed it, even when asked about leaving', async () => {
    mockParams.current = { id: 'r1' }
    let answer = () => {}
    const newer = { ...STORED, name: 'Kari ikan', servings: 9 }
    mockRecipe.current = {
      ...loaded(STORED),
      refetch: () =>
        new Promise((resolve) => {
          answer = () => resolve({ isSuccess: true, data: newer })
        }),
    }
    mockIngredients.current = {
      ...loaded([chicken]),
      refetch: answers([{ ...chicken, id: 'i9', amount: 50 }]).refetch,
    }
    const land = heldSave('r1')
    await render(<RecipeFormScreen />)
    await fireEvent.changeText(screen.getByDisplayValue('Kari ayam'), 'Kari ikan')
    await fireEvent.press(screen.getByText('Save recipe'))
    await fireEvent.changeText(screen.getByDisplayValue('Kari ikan'), 'Kari ikan pari')
    await land()
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }))
    await act(async () => answer())
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }))

    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: expect.stringContaining('another phone') }),
    )
    expect(mockSave).toHaveBeenCalledTimes(1)
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it('does not call a later save that failed a saved one', async () => {
    const land = heldSave('new-recipe')
    const view = await render(<RecipeFormScreen />)
    await fireEvent.changeText(screen.getByPlaceholderText('What do you call it?'), 'Laksa')
    await fireEvent.press(screen.getByText('Save recipe'))
    await fireEvent.changeText(screen.getByDisplayValue('Laksa'), 'Laksa lemak')
    mockSave.mockRejectedValueOnce(new Error('connection lost'))
    await land()
    let fail = () => {}
    mockSave.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          fail = () => reject(new Error('connection lost'))
        }),
    )
    await fireEvent.press(screen.getByText('Save recipe'))
    await view.unmount()
    await act(async () => fail())

    expect(mockSave).toHaveBeenCalledTimes(3)
    expect(mockToast).not.toHaveBeenCalledWith(SAVED)
  })

  it('stops for a link typed during the save that cannot be saved', async () => {
    const land = heldSave('new-recipe')
    await render(<RecipeFormScreen />)
    await fireEvent.changeText(screen.getByPlaceholderText('What do you call it?'), 'Laksa')
    await fireEvent.press(screen.getByText('Save recipe'))
    await fireEvent.changeText(screen.getByLabelText('Source'), 'my aunt')
    await land()

    await waitFor(() => expect(mockToast).toHaveBeenCalled())
    expect(mockToast).not.toHaveBeenCalledWith(SAVED)
    expect(mockReplace).not.toHaveBeenCalled()
    expect(screen.getByDisplayValue('my aunt')).toBeOnTheScreen()
  })

  it('stays, and sends nothing again, when the photo picked during the save fails', async () => {
    let fail = () => {}
    mockUpload.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          fail = () => reject(new Error('connection lost'))
        }),
    )
    const land = heldSave('new-recipe')
    await render(<RecipeFormScreen />)
    await fireEvent.changeText(screen.getByPlaceholderText('What do you call it?'), 'Laksa')
    await fireEvent.press(screen.getByText('Save recipe'))
    await fireEvent.press(screen.getByText('Pick a photo'))
    await land()
    await act(async () => fail())

    expect(mockSave).toHaveBeenCalledTimes(1)
    expect(mockReplace).not.toHaveBeenCalled()
    expect(screen.getByDisplayValue('Laksa')).toBeOnTheScreen()
  })

  it('drops a save still waiting for a connection when the form is discarded', async () => {
    heldSave('new-recipe')
    await render(<RecipeFormScreen />)
    await fireEvent.changeText(screen.getByPlaceholderText('What do you call it?'), 'Laksa')
    await fireEvent.press(screen.getByText('Save recipe'))
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }))
    expect(mockForgetWaiting).not.toHaveBeenCalled()
    await fireEvent.press(screen.getByRole('button', { name: 'Discard' }))

    expect(mockForgetWaiting).toHaveBeenCalledTimes(1)
    expect(mockBack).toHaveBeenCalledTimes(1)
  })
})
