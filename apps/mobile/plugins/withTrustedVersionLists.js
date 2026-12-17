const { WarningAggregator, withProjectBuildGradle } = require('expo/config-plugins')

/**
 * Lets Gradle trust the version lists already in its cache, so a store build on
 * a warm cache never asks Maven Central which versions of a range exist.
 *
 * A range (bcprov `[1.81,1.82)`, from expo-updates when it was installed) is listed again after 24
 * hours by default, and CI's Gradle cache is older than that, so every release
 * made that one request and failed whenever it did. README, "What CI keeps
 * between runs", has the rest.
 */
const MARKER = '// withTrustedVersionLists'

const BLOCK = `
${MARKER}: see apps/mobile/plugins/withTrustedVersionLists.js
allprojects {
  configurations.configureEach {
    resolutionStrategy.cacheDynamicVersionsFor 365, 'days'
  }
}
`

module.exports = function withTrustedVersionLists(config) {
  return withProjectBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') {
      WarningAggregator.addWarningAndroid(
        'withTrustedVersionLists',
        'android/build.gradle is not Groovy, so version ranges are listed again on every CI build',
      )
      return cfg
    }
    if (!cfg.modResults.contents.includes(MARKER)) {
      cfg.modResults.contents = `${cfg.modResults.contents.trimEnd()}\n${BLOCK}`
    }
    return cfg
  })
}
