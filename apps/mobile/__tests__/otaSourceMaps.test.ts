import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { withPostHogSourceMaps } from '../hot-updater.config'

jest.mock('node:child_process', () => ({ execFileSync: jest.fn() }))
jest.mock('@hot-updater/cloudflare', () => ({ d1Database: jest.fn(), r2Storage: jest.fn() }))
jest.mock('@hot-updater/expo', () => ({ expo: jest.fn() }))
jest.mock('hot-updater', () => ({ defineConfig: (c: unknown) => c, secret: jest.fn() }))
jest.mock('hot-updater/plugins', () => ({
  apiKeys: jest.fn(),
  insights: jest.fn(),
  remoteConfig: jest.fn(),
}))

const run = execFileSync as unknown as jest.Mock
const env = { ...process.env }
afterEach(() => {
  process.env = { ...env }
  run.mockReset()
})

test.each(['ios', 'android'] as const)(
  'only the composed %s source map reaches PostHog',
  async (platform) => {
    const cwd = mkdtempSync(join(tmpdir(), 'ota-build-'))
    try {
      process.env.POSTHOG_CLI_API_KEY = 'test'
      process.env.APP_VERSION = '1.2.3'
      writeFileSync(
        join(cwd, 'app.json'),
        JSON.stringify({
          expo: {
            ios: { bundleIdentifier: 'example.ios' },
            android: { package: 'example.android' },
          },
        }),
      )
      const name = `index.${platform}.bundle`
      writeFileSync(join(cwd, `${name}.map`), 'metro')
      writeFileSync(join(cwd, `${name}.hbc.map`), 'hermes')
      const factory = (() => ({
        build: async () => ({ buildPath: cwd }),
      })) as unknown as Parameters<typeof withPostHogSourceMaps>[0]
      const adapter = withPostHogSourceMaps(factory)({ cwd } as never)
      let maps = ''
      run.mockImplementation((_cli: string, args: string[]) => {
        expect(args.slice(-4)).toEqual([
          '--release-name',
          `example.${platform}`,
          '--release-version',
          '1.2.3',
        ])
        if (args[1] === 'clone') {
          expect(args[3]).toBe(join(cwd, `${name}.map`))
          expect(readFileSync(args[5], 'utf8')).toBe('hermes')
          writeFileSync(args[5], 'composed with debug id')
        } else {
          expect(args.slice(0, 3)).toEqual(['hermes', 'upload', '--directory'])
          maps = args[3]
          expect(readdirSync(maps)).toEqual([`${name}.map`])
          expect(readFileSync(join(maps, `${name}.map`), 'utf8')).toBe('composed with debug id')
          if (platform === 'android') throw new Error('upload failed')
        }
      })
      const result = adapter.build({ platform } as never)
      if (platform === 'android') await expect(result).rejects.toThrow('upload failed')
      else await expect(result).resolves.toEqual({ buildPath: cwd })
      expect(run).toHaveBeenCalledTimes(2)
      expect(existsSync(maps)).toBe(false)
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  },
)
