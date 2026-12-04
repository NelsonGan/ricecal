import '@/i18n'
import { render, screen, userEvent } from '@/test-utils'
import { FixSheet } from '../FixSheet'

/**
 * The sheet keeps its own draft and hands it over only when sent. The food
 * page used to hold the words itself, and re-rendered its whole tree on every
 * keystroke; what is pinned here is that the page still gets exactly the
 * words, trimmed, and that a chip still fills the field.
 */

const onSubmit = jest.fn()
const user = userEvent.setup()

beforeEach(() => onSubmit.mockClear())

const sheet = () => (
  <FixSheet
    visible
    onClose={() => {}}
    placeholder="no sambal"
    suggestions={['Half portion', 'No rice']}
    onSubmit={onSubmit}
  />
)

it('sends the typed correction, trimmed', async () => {
  await render(sheet())
  const send = screen.getByRole('button', { name: 'Fix it' })
  expect(send).toBeDisabled()

  await user.type(screen.getByLabelText('Fix it by typing'), '  no sambal  ')
  await user.press(screen.getByRole('button', { name: 'Fix it' }))
  expect(onSubmit).toHaveBeenCalledWith('no sambal')
})

it('fills the field from a chip and sends its words', async () => {
  await render(sheet())
  await user.press(screen.getByText('No rice'))
  expect(screen.getByLabelText('Fix it by typing').props.value).toBe('No rice')
  await user.press(screen.getByRole('button', { name: 'Fix it' }))
  expect(onSubmit).toHaveBeenCalledWith('No rice')
})
