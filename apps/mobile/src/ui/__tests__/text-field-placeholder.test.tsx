import { useState } from 'react'

import { render, screen, userEvent } from '../../test-utils'
import { TextField } from '../TextField'

/**
 * A multiline field's own placeholder wraps, which made the comment composer
 * open two lines tall. With `oneLinePlaceholder` the field draws the
 * placeholder itself on one line, as it already did for a secure field, and
 * the input carries it as its accessibility hint since the drawn copy is
 * hidden from screen readers.
 */

const user = userEvent.setup()

function Harness(props: { oneLinePlaceholder?: boolean; secureTextEntry?: boolean }) {
  const [value, setValue] = useState('')
  return (
    <TextField
      accessibilityLabel="Comment"
      placeholder="Add a comment"
      value={value}
      onChangeText={setValue}
      multiline={!props.secureTextEntry}
      {...props}
    />
  )
}

describe('TextField placeholder', () => {
  it('leaves a plain field its native placeholder', async () => {
    await render(<Harness />)
    const input = screen.getByLabelText('Comment')
    expect(input.props.placeholder).toBe('Add a comment')
    expect(input.props.accessibilityHint).toBeUndefined()
    expect(screen.queryByText('Add a comment')).toBeNull()
  })

  it('draws a one-line placeholder while empty and drops it once typed in', async () => {
    await render(<Harness oneLinePlaceholder />)
    const input = screen.getByLabelText('Comment')
    expect(input.props.placeholder).toBeUndefined()
    expect(input.props.accessibilityHint).toBe('Add a comment')

    const drawn = screen.getByText('Add a comment', { includeHiddenElements: true })
    expect(drawn.props.numberOfLines).toBe(1)

    await user.type(input, 'Looks good')
    expect(screen.queryByText('Add a comment', { includeHiddenElements: true })).toBeNull()
    expect(screen.getByLabelText('Comment').props.accessibilityHint).toBeUndefined()
  })

  it('still draws the placeholder of a secure field', async () => {
    await render(<Harness secureTextEntry />)
    const input = screen.getByLabelText('Comment')
    expect(input.props.placeholder).toBeUndefined()
    expect(input.props.accessibilityHint).toBe('Add a comment')
    expect(screen.getByText('Add a comment', { includeHiddenElements: true })).toBeTruthy()
  })
})
