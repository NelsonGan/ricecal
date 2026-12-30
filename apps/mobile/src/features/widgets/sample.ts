import type { WidgetSnapshot } from '@modules/ricecal-widgets'
import { addDays } from 'date-fns/addDays'
import { parseISO } from 'date-fns/parseISO'
import type { DayMark, DayPlate, WeighIn } from '@/data'
import { dateKey } from '@/data/client'
import type { WidgetLooks } from './preference'
import { buildWidgetSnapshot, RHYTHM_WEEKS, type WidgetT } from './snapshot'

const PLATES = [
  ['nasi-lemak', 'Nasi lemak'],
  ['laksa', 'Laksa'],
  ['roti-canai', 'Roti canai'],
  ['chicken-rice', 'Chicken rice'],
  ['char-kuey-teow', 'Char kuey teow'],
  ['mee-goreng', 'Mee goreng'],
  ['nasi-kerabu', 'Nasi kerabu'],
  ['wantan-mee', 'Wantan mee'],
] as const

/** The same scatter every time, so a preview does not change while it is looked at. */
const scatter = (index: number) => ((index * 7919) % 101) % 20

/**
 * An invented day, drawn where there is nothing of somebody's own to show: the
 * phone's widget picker, and the Widgets pages of a new or free account. It goes
 * through the same builder as a real one, so it can only show what a widget can.
 */
export function sampleSnapshot(input: {
  date: string
  theme: WidgetSnapshot['theme']
  now: number
  t: WidgetT
  looks?: Partial<WidgetLooks>
}): WidgetSnapshot {
  const today = parseISO(input.date)
  const marks: Record<string, DayMark> = {}
  const plates: Record<string, DayPlate> = {}
  for (let back = 0; back < RHYTHM_WEEKS * 7; back += 1) {
    const date = dateKey(addDays(today, -back))
    const dice = scatter(back)
    // The last twelve days are the streak the sample claims.
    const missed = back >= 12 && dice > 16
    marks[date] = {
      date,
      entryCount: missed ? 0 : 3,
      kcal: missed ? 0 : dice === 3 || dice === 11 ? 2300 : 900 + dice * 62,
      goalKcal: 2100,
      activeKcal: 0,
    }
    const [name, title] = PLATES[(back * 3) % PLATES.length] as (typeof PLATES)[number]
    if (!missed) plates[date] = { date, name: title, icon: { set: 'dishes', name } }
  }
  const weighIns = [70.2, 69.9, 70.1, 69.4, 69.5, 68.9, 68.7, 68.4].map((kg, index) => ({
    date: dateKey(addDays(today, (index - 7) * 7)),
    kg,
  })) as WeighIn[]
  const at = (hour: number, minute: number) =>
    new Date(today.getFullYear(), today.getMonth(), today.getDate(), hour, minute).toISOString()

  return buildWidgetSnapshot({
    ...input,
    pro: true,
    targets: { kcal: 2100, carbs: 246, protein: 118, fat: 70, waterMl: 2000, isCustom: false },
    eaten: { kcal: 1487, carbs: 182, protein: 74, fat: 44 },
    burned: 0,
    waterMl: 1250,
    waterGoalMl: 2000,
    entries: [
      { name: 'Roti canai', kcal: 301, at: at(8, 10), icon: { set: 'dishes', name: 'roti-canai' } },
      { name: 'Teh tarik', kcal: 135, at: at(10, 20), icon: { set: 'dishes', name: 'teh-tarik' } },
      {
        name: 'Nasi lemak ayam',
        kcal: 1051,
        at: at(13, 5),
        icon: { set: 'dishes', name: 'nasi-lemak' },
      },
    ],
    weighIns,
    unit: 'kg',
    history: { streak: { current: 12, best: 21 }, marks, plates, extendsBudget: false },
  })
}
