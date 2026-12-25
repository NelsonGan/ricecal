import { act, renderHook } from '@testing-library/react-native'
import type { ReactNode } from 'react'

import { OnboardingDraftProvider, useOnboardingDraft } from '@/features/onboarding'

/**
 * A phone with no room left. MMKV throws from `set`, and every onboarding
 * step's Continue patches the draft, so a throw there closed the app on each
 * question in turn.
 */

const mmkv = jest.requireMock('react-native-mmkv') as { __failWrites: (on: boolean) => void }

afterEach(() => mmkv.__failWrites(false))

const wrapper = ({ children }: { children: ReactNode }) => (
  <OnboardingDraftProvider userId={null}>{children}</OnboardingDraftProvider>
)

it('keeps the answers for the run when the disk is full', async () => {
  const { result } = await renderHook(() => useOnboardingDraft(), { wrapper })
  mmkv.__failWrites(true)

  await act(async () => result.current.patch({ units: 'imperial' }))
  await act(async () => result.current.patch({ heightCm: 170 }))

  expect(result.current.draft).toMatchObject({ units: 'imperial', heightCm: 170 })
})

/**
 * Answers are one person's body. They wait through sign-in, which is what they
 * are kept for, and never pass from one account to another.
 */
describe('when the account changes', () => {
  let userId: string | null
  const scope = ({ children }: { children: ReactNode }) => (
    <OnboardingDraftProvider userId={userId}>{children}</OnboardingDraftProvider>
  )

  const answeredThen = async (first: string | null, second: string | null) => {
    userId = first
    const view = await renderHook(() => useOnboardingDraft(), { wrapper: scope })
    await act(async () => view.result.current.patch({ heightCm: 170, weightKg: 70 }))
    userId = second
    await view.rerender(undefined)
    const now = view.result.current.draft
    await view.unmount()
    const relaunched = await renderHook(() => useOnboardingDraft(), { wrapper: scope })
    const stored = relaunched.result.current.draft
    await act(async () => relaunched.result.current.clear())
    return { now, stored }
  }

  it('drops the answers when another account replaces it with no sign-out', async () => {
    expect(await answeredThen('user-a', 'user-b')).toEqual({ now: {}, stored: {} })
  })

  it('drops them on a sign-out', async () => {
    expect(await answeredThen('user-a', null)).toEqual({ now: {}, stored: {} })
  })

  it('keeps answers given before signing in', async () => {
    const kept = expect.objectContaining({ heightCm: 170, weightKg: 70 })
    expect(await answeredThen(null, 'user-a')).toEqual({ now: kept, stored: kept })
  })
})
