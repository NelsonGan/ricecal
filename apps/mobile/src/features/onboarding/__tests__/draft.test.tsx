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
