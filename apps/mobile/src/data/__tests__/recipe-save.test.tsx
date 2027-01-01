import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react-native'
import type { ReactNode } from 'react'
import { track } from '@/lib/analytics'
import {
  ingredientName,
  isStorableAmount,
  isStorablePerUnit,
  RecipeChangedError,
  type RecipeInput,
  removeUnsavedRecipePhoto,
  storedAmount,
  useSaveRecipe,
} from '../recipes'

// Each call records the table and the verb, and resolves to what the test set
// for that table and verb. Enough of the builder for `useSaveRecipe`.
const mockCalls: string[] = []
const mockAnswers: Record<string, { data: unknown; error: unknown }> = {}
const mockRows: Record<string, unknown> = {}
jest.mock('@/lib/supabase', () => {
  const builder = (table: string, verb: string) => {
    mockCalls.push(`${verb} ${table}`)
    // A real promise with the builder's methods on it, so `await` lands on the
    // answer however many of them the caller chains.
    const chain = Promise.resolve(mockAnswers[`${verb} ${table}`] ?? { data: null, error: null })
    return Object.assign(chain, {
      select: () => chain,
      eq: () => chain,
      limit: () => chain,
      single: () => chain,
    })
  }
  return {
    supabase: {
      rpc: (name: string, args: unknown) => {
        mockRows[name] = args
        return builder(name, 'rpc')
      },
      from: (table: string) => ({
        select: () => builder(table, 'select'),
        insert: (rows: unknown) => {
          mockRows[table] = rows
          return builder(table, 'insert')
        },
        update: () => builder(table, 'update'),
        delete: () => builder(table, 'delete'),
        upsert: () => builder(table, 'upsert'),
      }),
    },
  }
})
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }))
const mockRemovePhoto = jest.fn((_path: string) => Promise.resolve())
jest.mock('../photos', () => ({ removeMealPhoto: (path: string) => mockRemovePhoto(path) }))
jest.mock('../session', () => ({ useUserId: () => 'cook' }))
jest.mock('@/lib/analytics', () => ({ track: jest.fn() }))

/** PostgREST's answer from a server the migration has not reached. */
const noFunction = {
  data: null,
  error: { message: 'Could not find the function', code: 'PGRST202' },
}
const refused = { data: null, error: { message: 'violates check constraint', code: '23514' } }

const recipe = (id?: string): RecipeInput => ({
  id,
  name: 'Kari ayam',
  servings: 4,
  ingredients: [
    {
      name: 'Chicken',
      amount: 1000,
      unit: 'g',
      perUnit: { kcal: 2, carbs: 0, protein: 0.2, fat: 0.1 },
    },
  ],
})

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false, gcTime: 0 } },
  })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return { client, wrapper }
}

async function save(input: RecipeInput) {
  const { client, wrapper } = setup()
  const { result, unmount } = await renderHook(useSaveRecipe, { wrapper })
  let outcome: unknown
  await act(async () => {
    outcome = await result.current.mutateAsync(input).catch((error: unknown) => error)
  })
  await unmount()
  client.clear()
  return outcome
}

beforeEach(() => {
  mockCalls.length = 0
  mockRemovePhoto.mockClear()
  for (const key of Object.keys(mockAnswers)) delete mockAnswers[key]
  for (const key of Object.keys(mockRows)) delete mockRows[key]
  mockAnswers['rpc save_recipe'] = noFunction
  mockAnswers['insert recipes'] = { data: { id: 'new-recipe', is_public: false }, error: null }
  mockAnswers['update recipes'] = { data: { id: 'old-recipe', is_public: false }, error: null }
  mockAnswers['select recipes'] = { data: { photo_path: null }, error: null }
  mockAnswers['select recipe_ingredients'] = { data: [{ id: 'b' }, { id: 'a' }], error: null }
})

describe('with save_recipe on the server', () => {
  const saved = (photo: string | null = null) => ({
    data: { id: 'old-recipe', replaced_photo_path: photo },
    error: null,
  })

  it('sends the recipe, its ingredients and the list it started from as one request', async () => {
    mockAnswers['rpc save_recipe'] = saved()
    const input = { ...recipe('old-recipe'), knownIngredients: ['a', 'b'], sourceUrl: ' ' }
    expect(await save(input)).toEqual({ id: 'old-recipe' })
    expect(mockCalls).toEqual(['rpc save_recipe'])
    expect(mockRows.save_recipe).toMatchObject({
      p_recipe_id: 'old-recipe',
      p_recipe: { name: 'Kari ayam', servings: 4, photo_path: null },
      p_ingredients: [{ name: 'Chicken', amount: 1000, position: 0 }],
      p_known_ingredients: ['a', 'b'],
    })
  })

  it('names a new recipe the same way on every try, and never renames a stored one', async () => {
    mockAnswers['rpc save_recipe'] = refused
    const input = { ...recipe(), newId: 'minted' }
    await save(input)
    expect(mockRows.save_recipe).toMatchObject({ p_recipe_id: null, p_recipe: { id: 'minted' } })

    mockAnswers['rpc save_recipe'] = saved()
    await save({ ...recipe('old-recipe'), newId: 'minted' })
    expect((mockRows.save_recipe as { p_recipe: object }).p_recipe).not.toHaveProperty('id')
  })

  it('never falls back to separate requests when the save itself was refused', async () => {
    mockAnswers['rpc save_recipe'] = refused
    expect(await save(recipe('old-recipe'))).toBe(refused.error)
    expect(mockCalls).toEqual(['rpc save_recipe'])
  })

  it('says when somebody saved it since', async () => {
    mockAnswers['rpc save_recipe'] = {
      data: null,
      error: { message: 'recipe_changed', code: 'P0001' },
    }
    expect(await save(recipe('old-recipe'))).toBeInstanceOf(RecipeChangedError)
  })

  it('deletes the photo the server took off, and only that one', async () => {
    mockAnswers['rpc save_recipe'] = saved('meals/cook/old.jpg')
    await save({ ...recipe('old-recipe'), photoPath: 'meals/cook/new.jpg' })
    expect(mockRemovePhoto.mock.calls).toEqual([['meals/cook/old.jpg']])
  })
})

describe('before the migration has reached the server', () => {
  it('refuses to overwrite a newer list, and writes nothing', async () => {
    const input = { ...recipe('old-recipe'), knownIngredients: ['a'] }
    expect(await save(input)).toBeInstanceOf(RecipeChangedError)
    expect(mockCalls).toEqual(['rpc save_recipe', 'select recipe_ingredients'])
  })

  it('saves over the list the edit started from', async () => {
    mockAnswers['select recipes'] = { data: { photo_path: 'meals/cook/old.jpg' }, error: null }
    const input = { ...recipe('old-recipe'), knownIngredients: ['a', 'b'] }
    expect(await save(input)).toEqual({ id: 'old-recipe' })
    expect(mockCalls).toEqual([
      'rpc save_recipe',
      'select recipe_ingredients',
      'select recipes',
      'update recipes',
      'delete recipe_ingredients',
      'insert recipe_ingredients',
      'upsert recipe_private',
    ])
    expect(mockRemovePhoto.mock.calls).toEqual([['meals/cook/old.jpg']])
  })
})

describe('a photo the form no longer wants', () => {
  it.each([
    ['deletes one no recipe has', { data: [], error: null }, 1],
    ['keeps one a save put on a recipe', { data: [{ id: 'old-recipe' }], error: null }, 0],
    ['keeps it when that cannot be asked', { data: null, error: { message: 'offline' } }, 0],
  ])('%s', async (_case, answer, removed) => {
    mockAnswers['select recipes'] = answer
    await removeUnsavedRecipePhoto('meals/cook/new.jpg')
    expect(mockRemovePhoto).toHaveBeenCalledTimes(removed)
  })
})

it('takes a new recipe back out when its ingredients are refused', async () => {
  mockAnswers['insert recipe_ingredients'] = refused
  const { client, wrapper } = setup()
  const { result, unmount } = await renderHook(useSaveRecipe, { wrapper })
  await act(async () => {
    await expect(result.current.mutateAsync(recipe())).rejects.toBeTruthy()
  })
  expect(mockCalls).toEqual([
    'rpc save_recipe',
    'insert recipes',
    'insert recipe_ingredients',
    'delete recipes',
  ])
  await unmount()
  client.clear()
})

it('leaves an existing recipe in place when its ingredients are refused', async () => {
  mockAnswers['insert recipe_ingredients'] = refused
  const { client, wrapper } = setup()
  const { result, unmount } = await renderHook(useSaveRecipe, { wrapper })
  await act(async () => {
    await expect(result.current.mutateAsync(recipe('old-recipe'))).rejects.toBeTruthy()
  })
  expect(mockCalls).toEqual([
    'rpc save_recipe',
    'select recipes',
    'update recipes',
    'delete recipe_ingredients',
    'insert recipe_ingredients',
  ])
  await unmount()
  client.clear()
})

it('keeps a new recipe whose ingredients were written', async () => {
  const { client, wrapper } = setup()
  const { result, unmount } = await renderHook(useSaveRecipe, { wrapper })
  await act(async () => {
    await result.current.mutateAsync(recipe())
  })
  expect(mockCalls).toEqual(['rpc save_recipe', 'insert recipes', 'insert recipe_ingredients'])
  await unmount()
  client.clear()
})

it('sends an ingredient name the column can hold, however long the catalogue name', async () => {
  // A catalogue dish's name has no limit, and the column refuses one over 120
  // characters: on main the row went out whole and the save failed.
  const long = `  ${'Biscuit '.repeat(20)}`
  const input = recipe()
  input.ingredients = [{ ...input.ingredients[0], name: long }]
  const { client, wrapper } = setup()
  const { result, unmount } = await renderHook(useSaveRecipe, { wrapper })
  await act(async () => {
    await result.current.mutateAsync(input)
  })
  const [row] = mockRows.recipe_ingredients as Array<{ name: string }>
  expect(Array.from(row.name.trim()).length).toBeGreaterThan(0)
  expect(Array.from(row.name.trim()).length).toBeLessThanOrEqual(120)
  expect(row.name).toBe(row.name.trim())
  expect(long.trim().startsWith(row.name)).toBe(true)
  await unmount()
  client.clear()
})

it('cuts a long name between characters, not inside one', () => {
  const name = '🍚'.repeat(130)
  expect(Array.from(ingredientName(name))).toEqual(Array.from('🍚'.repeat(120)))
  expect(ingredientName('  Chicken  ')).toBe('Chicken')
  expect(ingredientName('Chicken')).toBe('Chicken')
})

it('accepts only an amount the column can hold', () => {
  expect(isStorableAmount(0.01)).toBe(true)
  expect(isStorableAmount(250)).toBe(true)
  expect(isStorableAmount(100_000)).toBe(true)
  // Rounds to 0.00, which the check refuses.
  expect(isStorableAmount(0.004)).toBe(false)
  expect(isStorableAmount(0)).toBe(false)
  expect(isStorableAmount(100_001)).toBe(false)
  expect(isStorableAmount(Number.NaN)).toBe(false)
})

it('accepts only a per-unit figure the column can hold', () => {
  expect(isStorablePerUnit(0)).toBe(true)
  expect(isStorablePerUnit(999_999.9999)).toBe(true)
  expect(isStorablePerUnit(1_000_000)).toBe(false)
  expect(isStorablePerUnit(-1)).toBe(false)
  expect(isStorablePerUnit(Number.NaN)).toBe(false)
})

it('rounds an amount as the column does', () => {
  expect(storedAmount(0.006)).toBe(0.01)
  expect(storedAmount(2.345)).toBe(2.35)
  expect(storedAmount(250)).toBe(250)
})

it('counts one save, however many writes it took', async () => {
  mockAnswers['rpc save_recipe'] = { data: { id: 'new', replaced_photo_path: null }, error: null }
  jest.mocked(track).mockClear()
  await save(recipe())
  await save({ ...recipe('new'), followUp: true })
  expect(track).toHaveBeenCalledTimes(1)
  expect(track).toHaveBeenCalledWith('Recipe Saved', expect.objectContaining({ is_new: true }))
})

it('drops a save held for a connection, so nothing is sent when one returns', async () => {
  const { wrapper } = setup()
  const { result: hook } = await renderHook(useSaveRecipe, { wrapper })
  await act(async () => onlineManager.setOnline(false))
  await act(async () => {
    void hook.current.mutateAsync(recipe())
  })
  let dropped = false
  await act(async () => {
    dropped = hook.current.forgetWaiting()
  })
  await act(async () => onlineManager.setOnline(true))

  expect(dropped).toBe(true)
  expect(mockCalls).toEqual([])
})

it('leaves the save another form is holding alone', async () => {
  mockAnswers['rpc save_recipe'] = {
    data: { id: 'new', replaced_photo_path: null },
    error: null,
  }
  const { wrapper } = setup()
  const both = () => ({ first: useSaveRecipe(), second: useSaveRecipe() })
  const { result: hook } = await renderHook(both, { wrapper })
  await act(async () => onlineManager.setOnline(false))
  await act(async () => {
    void hook.current.first.mutateAsync(recipe())
  })
  expect(hook.current.second.forgetWaiting()).toBe(false)
  await act(async () => onlineManager.setOnline(true))

  expect(mockCalls).toContain('rpc save_recipe')
})

it('sends a held save when the connection returns and nobody discarded it', async () => {
  mockAnswers['rpc save_recipe'] = {
    data: { id: 'new', replaced_photo_path: null },
    error: null,
  }
  const { wrapper } = setup()
  const { result: hook } = await renderHook(useSaveRecipe, { wrapper })
  await act(async () => onlineManager.setOnline(false))
  await act(async () => {
    void hook.current.mutateAsync(recipe())
  })
  expect(mockCalls).toEqual([])
  await act(async () => onlineManager.setOnline(true))

  expect(mockCalls).toContain('rpc save_recipe')
  expect(hook.current.forgetWaiting()).toBe(false)
})
