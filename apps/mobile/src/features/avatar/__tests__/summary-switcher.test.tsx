import { type ReactNode, useEffect } from 'react'
import { Text } from 'react-native'

import { act, render, screen } from '@/test-utils'
import { setAvatarEnabled, setSummaryView } from '../preference'
import { SummarySwitcher } from '../SummarySwitcher'

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('../AvatarFigure', () => ({ preloadAvatar: () => undefined }))
jest.mock('../AvatarSummary', () => ({ AvatarSummary: () => null }))
jest.mock('../useAvatar', () => ({ useAvatar: () => ({ outfit: {} }) }))

/** The store lives for the whole file, so each test takes an account of its own. */
let n = 0
let user = ''
beforeEach(() => {
  n += 1
  user = `u${n}`
})

function Switcher({
  meal = null,
  played = jest.fn(),
  active = true,
  stats = <Text>stats</Text>,
}: {
  meal?: string | null
  played?: jest.Mock
  active?: boolean
  stats?: ReactNode
}) {
  return (
    <SummarySwitcher
      userId={user}
      stats={stats}
      mood="onTrack"
      figure="1,027"
      caption="kcal left"
      mealLanded={meal}
      onMealPlayed={played}
      active={active}
    />
  )
}

it('offers the avatar beside the stats until it is turned off, without remounting them', async () => {
  const mounts = jest.fn()
  function Stats() {
    useEffect(() => mounts(), [])
    return <Text>stats</Text>
  }
  const view = await render(<Switcher />)
  await view.rerender(<Switcher stats={<Stats />} />)
  expect(screen.getByLabelText('toggle.avatar')).toBeTruthy()

  await act(async () => setAvatarEnabled(user, false))
  expect(screen.getByText('stats')).toBeTruthy()
  expect(screen.queryByLabelText('toggle.avatar')).toBeNull()
  expect(mounts).toHaveBeenCalledTimes(1)
})

it('spends a meal that lands while the avatar is off, so turning it on plays nothing', async () => {
  setAvatarEnabled(user, false)
  const played = jest.fn()
  // Behind a sheet as well: a meal queued there must not wait for the avatar.
  await render(<Switcher meal="m1" played={played} active={false} />)
  expect(played).toHaveBeenCalledWith('m1')
})

it('keeps the chosen view when the avatar is turned off and on again', async () => {
  setSummaryView(user, 'avatar')
  setAvatarEnabled(user, false)
  setAvatarEnabled(user, true)
  await render(<Switcher />)
  // The avatar view is on, so the corner offers the stats back.
  expect(screen.getByLabelText('toggle.stats')).toBeTruthy()
})
