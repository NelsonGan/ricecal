import type { Resources } from './en'

/**
 * The bundle with the unit of energy filled in, as `nameEnergyUnit` does for
 * every string: `t` would otherwise ask each caller for it.
 */
type UnitNamed<T> = {
  readonly [K in keyof T]: T[K] extends string ? NamedText<T[K]> : UnitNamed<T[K]>
}
type NamedText<S extends string> = S extends `${infer Before}{{energyUnit}}${infer After}`
  ? `${Before}kcal${After}`
  : S extends `${infer Before}{{energyUnitUpper}}${infer After}`
    ? `${Before}KCAL${After}`
    : S

/**
 * Makes `t` key-checked against the English bundle: `t('welcome.titl')` is a
 * type error, not a string that renders as its own key. This is the whole
 * reason the bundle is TypeScript rather than JSON.
 */
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common'
    resources: UnitNamed<Resources>
    returnNull: false
  }
}
