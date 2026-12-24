import { MONTHS_BACK, monthAt, monthEnd, monthOffset, monthStart, monthWeeks } from '../month'

/**
 * The month grid on Today.
 *
 * The arithmetic here is all edges: a month that starts on a Sunday, one that
 * ends on a Sunday, February, the 31st of a month that has thirty days, and the
 * two ends of what the calendar reaches. Each of those is a grid drawn wrong in
 * a way that is obvious on screen and invisible in a diff.
 */

const TODAY = '2026-08-19'

it('bounds a month', () => {
  expect(monthStart('2026-08-19')).toBe('2026-08-01')
  expect(monthEnd('2026-08-01')).toBe('2026-08-31')
  // The one month whose length is not a constant.
  expect(monthEnd('2028-02-01')).toBe('2028-02-29')
})

it('lays a month out under M T W T F S S', () => {
  // August 2026 begins on a Saturday, so five slots pass before the 1st.
  const weeks = monthWeeks('2026-08-01')
  expect(weeks[0]).toEqual([null, null, null, null, null, '2026-08-01', '2026-08-02'])
  expect(weeks[1][0]).toBe('2026-08-03')
})

it('pads the last row so its days are the width of every other day', () => {
  for (const start of ['2026-08-01', '2026-02-01', '2026-11-01']) {
    for (const week of monthWeeks(start)) expect(week).toHaveLength(7)
  }
})

it('adds no empty week to a month that fills its own', () => {
  // February 2027 starts on a Monday and has 28 days: exactly four rows.
  expect(monthWeeks('2027-02-01')).toHaveLength(4)
})

it('numbers the pages back from this month', () => {
  expect(monthAt(0, TODAY)).toBe('2026-08-01')
  expect(monthAt(-1, TODAY)).toBe('2026-07-01')
  // Counted from the 1st, so the 31st of a long month does not skip a short one.
  expect(monthAt(-1, '2026-03-31')).toBe('2026-02-01')
  expect(monthOffset('2026-07-01', TODAY)).toBe(-1)
  expect(monthOffset('2025-12-01', '2026-01-02')).toBe(-1)
})

it('has no page past today, nor further back than the calendar reaches', () => {
  expect(monthOffset('2026-09-01', TODAY)).toBe(0)
  expect(monthOffset('2025-08-01', TODAY)).toBe(-MONTHS_BACK)
  expect(monthOffset('2025-07-01', TODAY)).toBe(-MONTHS_BACK)
  // Which is a year, spelled the way the constant spells it.
  expect(MONTHS_BACK).toBe(12)
})

it('starts the week on Sunday for a design printed that way', () => {
  // August 2026 begins on a Saturday: the last slot of a Sunday week.
  expect(monthWeeks('2026-08-01', 0)[0]).toEqual([
    ...Array.from({ length: 6 }, () => null),
    '2026-08-01',
  ])
})
