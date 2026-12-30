import type { WidgetKind } from '@modules/ricecal-widgets'
import { WIDGET_KINDS } from '@modules/ricecal-widgets/src/types'

import type { DayMark, Targets, WeighIn } from '@/data'
import i18n, { setEnergyUnit } from '@/i18n'
import { defaultLook } from '../look'
import type { WidgetLooks } from '../preference'
import {
  buildWidgetSnapshot,
  RHYTHM_WEEKS,
  type SnapshotInput,
  type WidgetHistory,
  type WidgetT,
} from '../snapshot'

// `t` for the namespaces the widgets read, as the app's hook hands it over.
const t = i18n.getFixedT('en', ['widgets', 'common']) as unknown as WidgetT

/**
 * What the home screen is told.
 *
 * Worth testing at this size because a widget cannot be checked by looking at
 * it: it is drawn by another process, minutes or hours after this ran, and
 * every mistake here shows up as a plausible number rather than as an error.
 * The cases below are the ones where "plausible" and "correct" come apart.
 */

const TARGETS: Targets = {
  kcal: 2100,
  carbs: 246,
  protein: 118,
  fat: 70,
  waterMl: 2000,
  isCustom: false,
}

const BASE: SnapshotInput = {
  date: '2026-08-20',
  theme: 'system',
  targets: TARGETS,
  eaten: { kcal: 1847, carbs: 182, protein: 61, fat: 44 },
  burned: 0,
  waterMl: 1250,
  waterGoalMl: 2000,
  entries: [{ name: 'Nasi lemak ayam', kcal: 640 }],
  weighIns: [],
  unit: 'kg',
  now: 1_755_000_000_000,
  t,
}

/** Everybody's looks at their defaults, but for one option of one widget. */
function widgetLooks(kind: WidgetKind, options: Record<string, string>): WidgetLooks {
  const looks = Object.fromEntries(WIDGET_KINDS.map((each) => [each, defaultLook(each)]))
  return { ...looks, [kind]: { ...defaultLook(kind), options } } as WidgetLooks
}

const build = (patch: Partial<SnapshotInput> = {}) => buildWidgetSnapshot({ ...BASE, ...patch })

describe('the calorie figures', () => {
  it('counts movement into the budget, the way the ring does', () => {
    // The invariant the log sheet's header exists to keep: a day with a walk on
    // it must not have two figures for one number. A widget is the surface
    // where that disagreement would last longest, because it is not on screen
    // beside the ring it disagrees with.
    const snapshot = build({ burned: 300 })

    expect(snapshot.kcal.budget).toBe('2,400')
    expect(snapshot.kcal.left).toBe('553')
  })

  it('reports going over as a full bar and a flag, not as a negative', () => {
    const snapshot = build({ eaten: { kcal: 2248, carbs: 246, protein: 118, fat: 70 } })

    expect(snapshot.kcal.over).toBe(true)
    // The absolute value: the widget writes "KCAL OVER" beside it, and a minus
    // sign there would say the same thing twice at 36pt.
    expect(snapshot.kcal.left).toBe('148')
    expect(snapshot.kcal.fraction).toBe(1)
  })

  it('says there is no budget rather than inventing one', () => {
    // A fresh account before onboarding computes a target. Drawn against zero
    // this would be a ring reporting 0 kcal left on a day nobody has eaten on.
    const snapshot = build({ targets: null })

    expect(snapshot.hasBudget).toBe(false)
    expect(snapshot.kcal.fraction).toBe(0)
  })
})

describe('the meal list', () => {
  it('keeps the newest four, which is what the large widget holds', () => {
    const entries = [
      { name: 'Roti canai', kcal: 300 },
      { name: 'Nasi lemak ayam', kcal: 640 },
      { name: 'Teh tarik', kcal: 135 },
      { name: 'Char kuey teow', kcal: 742 },
      { name: 'Kopi O kosong', kcal: 22 },
    ]

    const snapshot = build({ entries })

    // The oldest goes, not the newest. A widget showing breakfast at nine in
    // the evening is a widget nobody looks at twice.
    expect(snapshot.entries.map((entry) => entry.name)).toEqual([
      'Nasi lemak ayam',
      'Teh tarik',
      'Char kuey teow',
      'Kopi O kosong',
    ])
  })
})

describe('the water figures', () => {
  it('carries the raw millilitres, because the widget adds to them itself', () => {
    // The one number the native side reads rather than prints: the +250 button
    // runs in a process with no app behind it and has to move the figure.
    const snapshot = build()

    expect(snapshot.water.ml).toBe(1250)
    expect(snapshot.water.goalMl).toBe(2000)
    expect(snapshot.water.label).toBe('1,250')
    expect(snapshot.water.fraction).toBeCloseTo(0.625)
  })

  it('never draws past full', () => {
    expect(build({ waterMl: 3000 }).water.fraction).toBe(1)
  })
})

describe('the weight widget', () => {
  const weighIn = (daysBack: number, kg: number): WeighIn => {
    const date = new Date(Date.UTC(2026, 7, 20) - daysBack * 86_400_000)
    return { date: date.toISOString().slice(0, 10), kg }
  }

  it('is absent on an account nobody has ever weighed', () => {
    // Not a chart of zeros. There is nothing to draw and the widget says so.
    expect(build({ weighIns: [] }).weight).toBeNull()
  })

  it('averages the week rather than reporting the newest reading', () => {
    // Three mornings in the current week, one of them two kilos out. Reported
    // as the newest number this would be a home screen tile announcing a two
    // kilo gain overnight, which is water.
    const snapshot = build({
      weighIns: [weighIn(2, 68.0), weighIn(1, 70.0), weighIn(0, 68.2)],
    })

    expect(snapshot.weight?.value).toBe('68.7')
  })

  it('scales the bars against each other rather than against zero', () => {
    // Seventy kilograms drawn from zero is eight bars of the same height. The
    // window is what matters, so the lightest week is empty and the heaviest
    // is full.
    const snapshot = build({
      weighIns: [weighIn(21, 70), weighIn(14, 69), weighIn(7, 68), weighIn(0, 67)],
    })

    expect(snapshot.weight?.weeks).toEqual([1, 2 / 3, 1 / 3, 0])
  })

  it('draws a window that has not moved as flat rather than dividing by nothing', () => {
    const snapshot = build({ weighIns: [weighIn(7, 68), weighIn(0, 68)] })

    expect(snapshot.weight?.weeks).toEqual([0.5, 0.5])
    // And says nothing in the pill, rather than "0.0 kg".
    expect(snapshot.weight?.change).toBe('')
  })

  it('carries a missing week forward rather than leaving a gap', () => {
    // A bar chart cannot draw a gap, and dropping the week would space the bars
    // unevenly in time — which misstates the shape of the trend, which is the
    // only thing this chart is for.
    const snapshot = build({ weighIns: [weighIn(21, 70), weighIn(0, 68)] })

    expect(snapshot.weight?.weeks).toHaveLength(4)
    expect(snapshot.weight?.weeks.slice(0, 3)).toEqual([1, 1, 1])
  })

  it('ignores readings older than the window it draws', () => {
    const snapshot = build({ weighIns: [weighIn(200, 90), weighIn(0, 68)] })

    expect(snapshot.weight?.weeks).toHaveLength(1)
    expect(snapshot.weight?.value).toBe('68.0')
  })

  it('says which way the weight went, because the pill is coloured by it', () => {
    // Trends paints a gain kaya and a loss pandan. The widget has only the
    // formatted string, so the direction has to travel with it or the two
    // surfaces disagree about one figure a tap apart.
    const lost = build({ weighIns: [weighIn(21, 70), weighIn(0, 68)] })
    const gained = build({ weighIns: [weighIn(21, 68), weighIn(0, 70)] })

    expect(lost.weight?.up).toBe(false)
    expect(gained.weight?.up).toBe(true)
  })

  it('reports the change in the unit the account reads in', () => {
    const snapshot = build({
      unit: 'lb',
      weighIns: [weighIn(21, 70), weighIn(0, 68)],
    })

    expect(snapshot.weight?.unit).toBe('lb')
    expect(snapshot.weight?.value).toBe('149.9')
    // A real minus sign, from `showChange`: at display sizes a hyphen beside
    // Baloo 2's numerals reads as a dash between two figures.
    expect(snapshot.weight?.change).toBe('−4.4 lb')
  })
})

/** Every day logged inside the budget, but for the ones named. */
const history = (patch: Record<string, Partial<DayMark>> = {}): WidgetHistory => ({
  streak: { current: 12, best: 21 },
  marks: Object.fromEntries(
    ['2026-08-17', '2026-08-18', '2026-08-19', '2026-08-20'].map((date) => [
      date,
      { date, entryCount: 2, kcal: 1900, goalKcal: 2100, activeKcal: 0, ...patch[date] },
    ]),
  ),
  plates: {
    '2026-08-18': {
      date: '2026-08-18',
      name: 'Laksa',
      icon: { set: 'dishes', name: 'laksa' },
      photoPath: 'meals/user-1/abc.jpg',
    },
    '2026-08-19': { date: '2026-08-19', name: 'Home cooking' },
  },
  extendsBudget: true,
})

describe('the morning written in advance', () => {
  it('is the same day with nothing on it', () => {
    // Swapped in at midnight by native code that computes nothing, so a full
    // budget and an empty glass have to be in the document already.
    const { fresh } = build({ burned: 300, history: history() })

    expect(fresh?.kcal).toMatchObject({ left: '2,100', eaten: '0', fraction: 0, over: false })
    expect(fresh?.water).toMatchObject({ ml: 0, label: '0', fraction: 0 })
    expect(fresh?.entries).toEqual([])
    expect(fresh?.bowl).toEqual({ mood: 'sleepy', fill: 1 })
  })

  it('moves today along on the calendar, into the next month if that is where it is', () => {
    const { calendar, fresh } = build({ date: '2026-08-31', history: history() })

    expect(calendar?.title).toBe('August')
    expect(fresh?.calendar?.title).toBe('September')
    expect(fresh?.calendar?.cells.find((cell) => cell.today)?.day).toBe('1')
  })

  it('carries the streak over only if today earned it', () => {
    // The server keeps a run alive all day for whoever has not logged yet.
    expect(build({ history: history() }).fresh?.streak?.days).toBe('12')
    const idle = build({ entries: [], history: history({ '2026-08-20': { entryCount: 0 } }) })
    expect(idle.streak?.days).toBe('12')
    expect(idle.fresh?.streak?.days).toBe('0')
  })

  it('leaves the last plate where it is', () => {
    expect(build({ history: history() }).fresh).not.toHaveProperty('plate')
  })
})

describe('the bowl', () => {
  const mood = (kcal: number, entries = BASE.entries) =>
    build({ eaten: { ...BASE.eaten, kcal }, entries }).bowl?.mood

  it('sleeps, smiles, fills up and gives out as the day goes', () => {
    expect(mood(0, [])).toBe('sleepy')
    expect(mood(900)).toBe('happy')
    expect(mood(1950)).toBe('full')
    expect(mood(2400)).toBe('over')
  })
})

describe('the history', () => {
  it('is absent on an account with none, which the widgets draw as a prompt', () => {
    const snapshot = build()
    expect(snapshot.streak).toBeUndefined()
    expect(snapshot.calendar).toBeUndefined()
    expect(snapshot.rhythm).toBeNull()
  })

  it('marks this week, with today outlined until something is logged', () => {
    const { streak } = build({ history: history({ '2026-08-20': { entryCount: 0 } }) })
    // A Thursday.
    expect(streak?.week.map((day) => day.state)).toEqual([
      'hit',
      'hit',
      'hit',
      'today',
      'ahead',
      'ahead',
      'ahead',
    ])
  })

  it('judges a day against its own budget, movement included', () => {
    const { rhythm } = build({
      history: history({
        '2026-08-17': { kcal: 2300, activeKcal: 300 },
        '2026-08-18': { kcal: 2300 },
        '2026-08-19': { entryCount: 0, kcal: 0 },
        '2026-08-20': { kcal: 800 },
      }),
    })
    expect(rhythm?.weeks).toHaveLength(RHYTHM_WEEKS)
    expect(rhythm?.weeks.at(-1)).toEqual([3, 4, 0, 1, -1, -1, -1])
    // Two of the three days logged.
    expect(rhythm?.caption).toBe('67% on target')
  })

  it('claims nothing about a day from before there was a budget', () => {
    const { rhythm } = build({
      history: history({
        '2026-08-17': { goalKcal: null },
        '2026-08-18': { goalKcal: null },
        '2026-08-19': { kcal: 2300 },
      }),
    })
    expect(rhythm?.weeks.at(-1)?.slice(0, 4)).toEqual([1, 1, 4, 3])
    expect(rhythm?.caption).toBe('50% on target')
  })
})

describe('the plate', () => {
  const entries = [
    { name: 'Nasi lemak', kcal: 640, photoPath: 'meals/user-1/a-1.jpg' },
    { name: 'Teh tarik', kcal: 135, icon: { set: 'dishes', name: 'teh-tarik' } as const },
  ]

  it('is the newest, or the biggest when that is what was asked for', () => {
    expect(build({ entries }).plate).toEqual({
      name: 'Teh tarik',
      detail: '135 kcal',
      art: 'dishes__teh-tarik',
      photo: '',
    })
    const looks = widgetLooks('plate', { which: 'biggest' })
    // The key names the file and not the account it belongs to.
    expect(build({ entries, looks }).plate).toMatchObject({
      art: 'food__rice-bowl',
      photo: 'photo__a-1_jpg',
    })
  })

  it('falls back to the last day that had one', () => {
    expect(build({ entries: [], history: history() }).plate).toEqual({
      name: 'Home cooking',
      detail: '19 Aug',
      art: 'food__rice-bowl',
      photo: '',
    })
  })
})

describe('kilojoules', () => {
  afterEach(() => setEnergyUnit('kcal'))

  it('changes the figure and the word beside it together', () => {
    setEnergyUnit('kj')
    const { kcal, words } = build()
    expect(kcal.budget).toBe('8,786')
    expect(words?.left).toBe('kJ LEFT')
    expect(words?.ofBudget).toBe('of 8,786')
  })
})
