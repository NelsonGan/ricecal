import { createMMKV } from 'react-native-mmkv'

import { clearAccountTraces, forgetRemovedAccount } from '../account-traces'

/** The phone's files, by path. A folder exists while something is in it. */
const mockFiles = new Set<string>()
const mockStuck = new Set<string>()

jest.mock('expo-file-system', () => {
  const join = (parts: unknown[]) =>
    parts.map((part) => (typeof part === 'string' ? part : (part as { uri: string }).uri)).join('/')
  class File {
    uri: string
    constructor(...parts: unknown[]) {
      this.uri = join(parts)
    }
    get name() {
      return this.uri.slice(this.uri.lastIndexOf('/') + 1)
    }
    get exists() {
      return mockFiles.has(this.uri)
    }
    delete() {
      if (mockStuck.has(this.uri)) throw new Error('busy')
      mockFiles.delete(this.uri)
    }
  }
  class Directory {
    uri: string
    constructor(...parts: unknown[]) {
      this.uri = join(parts)
    }
    get exists() {
      return [...mockFiles].some((path) => path.startsWith(`${this.uri}/`))
    }
    list() {
      const names = new Map<string, boolean>()
      for (const path of mockFiles) {
        if (!path.startsWith(`${this.uri}/`)) continue
        const [name = '', ...rest] = path.slice(this.uri.length + 1).split('/')
        names.set(name, rest.length > 0)
      }
      return [...names].map(([name, isFolder]) =>
        isFolder ? new Directory(this.uri, name) : new File(this.uri, name),
      )
    }
  }
  return { File, Directory, Paths: { cache: '/cache', document: '/documents' } }
})

const put = (...paths: string[]) => {
  for (const path of paths) mockFiles.add(path)
}
const left = () => [...mockFiles].sort()

beforeEach(() => {
  mockFiles.clear()
  mockStuck.clear()
  createMMKV({ id: 'ricecal-pending-snaps' }).clearAll()
})

it("empties Android's HTTP cache and keeps its journal", () => {
  put('/cache/http-cache/journal', '/cache/http-cache/ab.0', '/cache/http-cache/ab.1')
  clearAccountTraces()
  expect(left()).toEqual(['/cache/http-cache/journal'])
})

it("empties iOS's HTTP cache and leaves what else is in the folder", () => {
  put(
    '/cache/app.id/Cache.db',
    '/cache/app.id/Cache.db-wal',
    '/cache/app.id/Cache.db-shm',
    '/cache/app.id/fsCachedData/1234',
    '/cache/app.id/com.apple.metal/functions.data',
    '/cache/other/file',
  )
  clearAccountTraces()
  expect(left()).toEqual(['/cache/app.id/com.apple.metal/functions.data', '/cache/other/file'])
})

it('deletes the copies of photos, shared pictures and exports, and nothing else', () => {
  put(
    '/cache/Camera/a.jpg',
    '/cache/ImagePicker/b.jpeg',
    '/cache/ImageManipulator/c.jpg',
    '/cache/share-1.png',
    '/cache/meal-photo-2',
    '/cache/ricecal-workouts-2026-01-01.csv',
    '/cache/ExponentAsset-1.ttf',
    '/documents/queued-snaps/d.jpg',
  )
  clearAccountTraces()
  expect(left()).toEqual(['/cache/ExponentAsset-1.ttf', '/documents/queued-snaps/d.jpg'])
})

it('keeps the photo of a meal that is still waiting to be sent', () => {
  const photoUri = 'file:///cache/ImagePicker/waiting.jpg'
  createMMKV({ id: 'ricecal-pending-snaps' }).set(
    'snaps',
    JSON.stringify([
      { id: '1', status: 'queued', loggedAt: new Date().toISOString(), photoUri },
      { id: '2', status: 'failed', loggedAt: new Date().toISOString() },
    ]),
  )
  put('/cache/ImagePicker/waiting.jpg', '/cache/ImagePicker/sent.jpg')
  clearAccountTraces()
  expect(left()).toEqual(['/cache/ImagePicker/waiting.jpg'])
})

it('carries on past a file that will not go', () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {})
  put('/cache/http-cache/ab.0', '/cache/http-cache/cd.0', '/cache/share-1.png')
  mockStuck.add('/cache/http-cache/ab.0')
  expect(() => clearAccountTraces()).not.toThrow()
  expect(left()).toEqual(['/cache/http-cache/ab.0'])
})

it('empties the stores that name the account and keeps what has not been sent', () => {
  createMMKV({ id: 'ricecal-push' }).set('registered', 'user-1 token')
  createMMKV({ id: 'ricecal-posthog-person' }).set('person', '{"email":"one@example.com"}')
  const kept = [
    ['ricecal-workout', 'active:user-1'],
    ['ricecal-workout-outbox', 'outbox:user-1'],
    ['ricecal-heart-outbox', 'outbox:user-1'],
    ['ricecal-language', 'language'],
    ['ricecal-onboarding', 'draft'],
  ] as const
  for (const [id, key] of kept) createMMKV({ id }).set(key, 'kept')

  clearAccountTraces()

  expect(createMMKV({ id: 'ricecal-push' }).getAllKeys()).toEqual([])
  expect(createMMKV({ id: 'ricecal-posthog-person' }).getAllKeys()).toEqual([])
  for (const [id, key] of kept) expect(createMMKV({ id }).getString(key)).toBe('kept')
})

it("forgets a removed account's keys and nobody else's", () => {
  const outbox = createMMKV({ id: 'ricecal-workout-outbox' })
  const paywall = createMMKV({ id: 'ricecal-paywall' })
  for (const user of ['user-1', 'user-2']) {
    outbox.set(`outbox:${user}`, 'workout')
    paywall.set(`milestone:nudge_goal:${user}`, true)
  }
  forgetRemovedAccount('user-1')
  expect(outbox.getAllKeys()).toEqual(['outbox:user-2'])
  expect(paywall.getAllKeys()).toEqual(['milestone:nudge_goal:user-2'])
})
