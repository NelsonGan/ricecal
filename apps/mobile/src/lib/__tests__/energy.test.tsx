import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Text } from 'react-native'

import {
  BudgetEditor,
  budgetFields,
  isRecommended,
  readBudget,
} from '@/features/shared/BudgetEditor'
import i18n, { SUPPORTED_LANGUAGES, setEnergyUnit, setLanguage } from '@/i18n'
import { act, fireEvent, render, screen } from '@/test-utils'
import { Text as AppText } from '@/ui/Text'
import { energyText, fromEnergy, toEnergy, useEnergyDraft } from '../energy'

afterEach(() => {
  setEnergyUnit('kcal')
  setLanguage('en')
})

it('leaves kilocalories alone', () => {
  expect(toEnergy(640.5)).toBe(640.5)
  expect(fromEnergy(640.5)).toBe(640.5)
  expect(energyText(1234)).toBe('1,234')
})

it('shows kilojoules, and every whole kilocalorie survives the round trip', () => {
  setEnergyUnit('kj')
  expect(energyText(640)).toBe('2,678')
  for (let kcal = 0; kcal <= 10_000; kcal++) {
    expect(Math.round(fromEnergy(toEnergy(kcal)))).toBe(kcal)
  }
})

/** Every string of a bundle, with the key it is under. */
function strings(value: unknown, path: string): [string, string][] {
  if (typeof value === 'string') return [[path, value]]
  return Object.entries(value as object).flatMap(([key, item]) => strings(item, `${path}.${key}`))
}

it.each(SUPPORTED_LANGUAGES)('names the unit in every sentence in %s', (language) => {
  setLanguage(language)
  const kcal = i18n.t('profile:preferences.kcal')
  const kj = i18n.t('profile:preferences.kj')
  const says = () => [
    i18n.t('common:unit.kcal'),
    i18n.t('logging:detail.partKcal', { kcal: '640' }),
    i18n.t('logging:today.kcalLeft'),
  ]
  const upper = i18n.t('common:unit.kcalUpper')
  expect(says()[0]).toBe(kcal)
  expect(says()[1]).toContain(kcal)
  expect(says()[2]).toContain(upper)

  setEnergyUnit('kj')
  for (const text of says()) expect(text).toContain(kj)
  for (const text of says()) expect(text).not.toContain('{{')

  // A unit written into a sentence would keep saying kcal beside kilojoules.
  const definitions = ['profile.preferences.kcal', 'common.unit.kcalUpper']
  const written = (i18n.options.ns as string[])
    .flatMap((ns) => strings(i18n.getResourceBundle(language, ns), ns))
    .filter(([path]) => !definitions.includes(path))
    .filter(([, text]) =>
      new RegExp(`(^|[^\\p{L}{])(${kcal}|kcal)(?![\\p{L}\\p{M}}])`, 'iu').test(text),
    )
  expect(written).toEqual([])
})

it('redraws a screen that is already open', async () => {
  function Figure() {
    const { t } = useTranslation('common')
    return <Text>{`${energyText(100)} ${t('unit.kcal')}`}</Text>
  }
  await render(<Figure />)
  expect(screen.getByText('100 kcal')).toBeOnTheScreen()
  await act(async () => setEnergyUnit('kj'))
  expect(screen.getByText('418 kJ')).toBeOnTheScreen()
})

it('keeps the daily goal in kilocalories whatever it is typed in', () => {
  const goal = { kcal: 2000, carbs: 250, protein: 100, fat: 60 }
  setEnergyUnit('kj')
  const fields = budgetFields(goal)
  expect(fields.kcal).toBe('8368')
  expect(isRecommended(fields, goal)).toBe(true)
  expect(readBudget({ ...fields, kcal: '9000' }, goal).kcal).toBe(2151)
  // The floor is 800 kcal, not 800 kJ, and an empty box keeps the goal.
  expect(readBudget({ ...fields, kcal: '800' }, goal).kcal).toBe(800)
  expect(readBudget({ ...fields, kcal: '' }, goal).kcal).toBe(2000)
})

it('converts what is typed in an open form when the unit changes under it', async () => {
  function Form() {
    useTranslation()
    const [kcal, setKcal] = useState('500')
    useEnergyDraft((inNewUnit) => setKcal(inNewUnit))
    return <Text>{`box ${kcal}`}</Text>
  }
  await render(<Form />)
  await act(async () => setEnergyUnit('kj'))
  expect(screen.getByText('box 2092')).toBeOnTheScreen()
  // The server refused the setting, so it is put back.
  await act(async () => setEnergyUnit('kcal'))
  expect(screen.getByText('box 500')).toBeOnTheScreen()
})

it('writes kJ as its symbol in a capitals heading', async () => {
  await render(
    <>
      <AppText variant="overline">kJ left</AppText>
      <AppText variant="overline">Burned</AppText>
    </>,
  )
  expect(screen.getByText('kJ LEFT')).toHaveStyle({ textTransform: 'none' })
  expect(screen.getByText('Burned')).not.toHaveStyle({ textTransform: 'none' })
})

it('puts back an emptied goal in the unit shown now', async () => {
  const goal = { kcal: 2000, carbs: 250, protein: 100, fat: 60 }
  const seen: string[] = []
  function Goals() {
    useTranslation()
    const [fields, setFields] = useState(budgetFields(goal))
    useEnergyDraft((inNewUnit) => setFields((now) => ({ ...now, kcal: inNewUnit(now.kcal) })))
    seen.push(fields.kcal)
    return (
      <BudgetEditor value={fields} onChange={setFields} recommended={goal} onReset={() => {}} />
    )
  }
  setEnergyUnit('kj')
  await render(<Goals />)
  const box = screen.getByLabelText('DAILY CALORIES')
  await fireEvent(box, 'focus')
  await fireEvent.changeText(box, '')
  // The server refused the setting while the box was empty.
  await act(async () => setEnergyUnit('kcal'))
  await fireEvent(box, 'blur')
  expect(seen).toContain('8368')
  expect(seen.at(-1)).toBe('2000')
})
