/**
 * Saving a meal photo needs to ADD to the photo library and nothing more.
 *
 * Prebuild applies `expo-media-library`'s config plugin even when app.json does
 * not list it, and its defaults declare READ_MEDIA_IMAGES, _VIDEO and _AUDIO on
 * Android. Google Play rejects those for an app whose core feature is not a
 * gallery, so app.json lists the plugin with no granular permissions and blocks
 * the read permission the library's own manifest adds. Dropping either would
 * ship a binary the Play review can refuse.
 */
import appJson from '../../app.json'

type PluginEntry = string | [string, Record<string, unknown>]

test('the photo library plugin declares no Android read permission', () => {
  const plugins = appJson.expo.plugins as PluginEntry[]
  const entry = plugins.find(
    (plugin) => Array.isArray(plugin) && plugin[0] === 'expo-media-library',
  )
  expect(entry).toBeDefined()
  const options = (entry as [string, Record<string, unknown>])[1]
  expect(options.granularPermissions).toEqual([])
  expect(options.isAccessMediaLocationEnabled).toBe(false)
  expect(options.savePhotosPermission).toEqual(expect.any(String))
})

test('the read permission the library manifest adds is blocked', () => {
  expect(appJson.expo.android.blockedPermissions).toContain(
    'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
  )
})
