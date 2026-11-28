const { withProjectBuildGradle } = require('expo/config-plugins')

/**
 * Resolves Bouncy Castle's version ranges to their lower bound, and looks for
 * Bouncy Castle on Maven Central only, so an Android build with a warm Gradle
 * cache never has to ask the network about it.
 *
 * expo-updates depends on bcutil-jdk15to18 1.81, whose pom asks for
 * bcprov-jdk15to18 `[1.81,1.82)`. Gradle keeps a range's version listing for 24
 * hours, and CI restores a Gradle cache saved once per lockfile, so every store
 * build fetched that listing again: the one request a warm cache still made.
 * When it failed, Gradle disabled Maven Central for the rest of the build and
 * the release failed with "Could not resolve
 * org.bouncycastle:bcprov-jdk15to18:[1.81,1.82)" (two of three Android
 * releases on 27-28 Nov 2026). The lower bound is the version bcutil was built
 * against and the only release in that range, so the app is unchanged.
 *
 * Pinning alone moves the request rather than removing it: Google's repository
 * is listed first, and the cache has never recorded that it lacks bcprov 1.81,
 * so Gradle would ask dl.google.com on every build instead. Bouncy Castle is
 * not published there.
 */
const MARKER = '// withPinnedBouncyCastle'

const BLOCK = `
${MARKER}: see apps/mobile/plugins/withPinnedBouncyCastle.js
allprojects {
  repositories.configureEach { repo ->
    if (repo.name == 'Google') {
      repo.content { excludeGroup 'org.bouncycastle' }
    }
  }
  configurations.configureEach {
    resolutionStrategy.eachDependency { details ->
      def wanted = details.requested.version
      if (details.requested.group == 'org.bouncycastle' && wanted != null && wanted.startsWith('[') && wanted.contains(',')) {
        details.useVersion(wanted.substring(1, wanted.indexOf(',')).trim())
        details.because('a range needs a version listing from Maven Central on every CI build')
      }
    }
  }
}
`

module.exports = function withPinnedBouncyCastle(config) {
  return withProjectBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') {
      throw new Error('withPinnedBouncyCastle: expected a Groovy android/build.gradle')
    }
    if (!cfg.modResults.contents.includes(MARKER)) {
      cfg.modResults.contents = `${cfg.modResults.contents.trimEnd()}\n${BLOCK}`
    }
    return cfg
  })
}
