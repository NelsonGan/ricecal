import { type ActivityDay, burnedKcal } from '@/data/activity'
import { estimateActivityKcal, MANUAL_KINDS, MAX_MANUAL_KCAL } from '../manual'
import { WORKOUT_KINDS } from '../workoutKind'

/**
 * An activity typed in by hand: the estimate offered beside its calories, and
 * the one sum that puts it in the day's budget.
 */

const body = { weightKg: 70, restingKcalPerDay: 1680 } // 70 kcal an hour at rest

it('prices an hour as MET times weight, less what the body spends at rest', () => {
  // Badminton is 5.5 METs: 385 kcal an hour, 70 of them resting.
  expect(estimateActivityKcal('badminton', 3600, body)).toBe(315)
  expect(estimateActivityKcal('badminton', 1800, body)).toBe(158)
})

it('stands one MET in for a resting rate it cannot work out', () => {
  expect(estimateActivityKcal('run', 3600, { weightKg: 70, restingKcalPerDay: null })).toBe(616)
})

it('offers nothing without a body weight', () => {
  expect(estimateActivityKcal('run', 3600, undefined)).toBeNull()
  expect(estimateActivityKcal('run', 3600, { weightKg: 0, restingKcalPerDay: null })).toBeNull()
})

it('never offers more than the field holds', () => {
  expect(estimateActivityKcal('run', 86_400, body)).toBe(MAX_MANUAL_KCAL)
})

it('offers every kind there is a drawing for, once', () => {
  expect([...MANUAL_KINDS].sort()).toEqual([...WORKOUT_KINDS].sort())
})

it('adds what was typed in to what the store measured', () => {
  const day = { activeKcal: 300, manualKcal: 480 } as ActivityDay
  expect(burnedKcal(day)).toBe(780)
  expect(burnedKcal({ activeKcal: null, manualKcal: 330 } as ActivityDay)).toBe(330)
  // A day cached before the manual figure existed.
  expect(burnedKcal({ activeKcal: 300 } as ActivityDay)).toBe(300)
  expect(burnedKcal(null)).toBe(0)
})
