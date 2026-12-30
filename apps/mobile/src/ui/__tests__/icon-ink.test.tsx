import { semantic } from '@/theme/tokens'
import { render, screen } from '../../test-utils'
import { Button } from '../Button'
import { cn } from '../cn'
import { Icon } from '../Icon'
import { IconButton } from '../IconButton'

const colors = semantic.light
const tint = () => screen.getByLabelText('glyph', { includeHiddenElements: true }).props.tintColor

/**
 * A line glyph is one thin colour, so the wrong one is an icon nobody can see:
 * a red bin on a red button, a white plus on a disabled grey one.
 */
it("takes a filled button's label colour", async () => {
  await render(
    <Button
      variant="danger"
      leftIcon={<Icon set="ui" name="delete" size={20} accessibilityLabel="glyph" />}
    >
      Delete
    </Button>,
  )
  expect(tint()).toBe(colors.onHibiscus)
})

it("goes grey with a disabled button, over the caller's own tint", async () => {
  await render(
    <IconButton variant="primary" disabled accessibilityLabel="More">
      <Icon set="ui" name="plus" tintColor={colors.onPandan} accessibilityLabel="glyph" />
    </IconButton>,
  )
  expect(tint()).toBe(colors.onDisabled)
})

it('leaves an illustration in its own colours', async () => {
  await render(
    <Button leftIcon={<Icon set="body" name="dumbbell" size={20} accessibilityLabel="glyph" />}>
      Start
    </Button>,
  )
  expect(tint()).toBeUndefined()
})

it('lets a later weight replace an earlier one', () => {
  expect(cn('font-body-bold', 'font-body-semibold')).toBe('font-body-semibold')
})
