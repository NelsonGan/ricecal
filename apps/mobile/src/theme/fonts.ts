// One subpath per face, never the package index: the index `require`s every
// weight it ships, and Metro bundles each one as an asset whether or not it is
// loaded. Through the index, these faces carried 4 MB of fonts.
import { Baloo2_700Bold } from '@expo-google-fonts/baloo-2/700Bold'
import { Nunito_400Regular } from '@expo-google-fonts/nunito/400Regular'
import { Nunito_600SemiBold } from '@expo-google-fonts/nunito/600SemiBold'
import { Nunito_700Bold } from '@expo-google-fonts/nunito/700Bold'

/**
 * The four faces the system uses. Baloo 2 carries numbers, headings and button
 * labels; Nunito carries everything you read as a sentence.
 *
 * The keys are the family names Tailwind emits (see `fontFamily` in
 * tailwind.config.js), so `font-display` in a className and `Baloo2_700Bold`
 * here have to stay spelled identically.
 *
 * Loaded at runtime rather than embedded via the expo-font config plugin: the
 * plugin is more efficient but requires a native rebuild on every change, and
 * these four files are ~300KB total, hidden entirely behind the splash screen.
 * Worth revisiting if the set grows.
 */
export const fontMap = {
  Baloo2_700Bold,
  Nunito_400Regular,
  Nunito_600SemiBold,
  Nunito_700Bold,
} as const

export type FontFamily = keyof typeof fontMap
