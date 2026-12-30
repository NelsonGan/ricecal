import type { WidgetSnapshot } from '@modules/ricecal-widgets'

import { Image } from 'react-native'

import { dropArtInFlight, publishArt } from '../art'

const mockSetArt = jest.fn()
const mockResolve = jest.fn()

jest.mock('@modules/ricecal-widgets', () => ({
  setWidgetArt: (...args: unknown[]) => mockSetArt(...args),
}))
jest.mock('@/data', () => ({
  storedImageSource: (_path: string, uri: string) => ({ uri }),
}))
jest.mock('@/data/photos', () => ({
  resolveStoredImage: (path: string) => mockResolve(path),
}))

const plate = (art: string, photo = '') => ({ plate: { art, photo } }) as unknown as WidgetSnapshot
const keys = (call: number) =>
  ((mockSetArt.mock.calls[call]?.[0] ?? []) as { key: string }[]).map((item) => item.key)

beforeEach(() => {
  jest.clearAllMocks()
  mockSetArt.mockResolvedValue(undefined)
  // Jest gives a bundled picture no address.
  jest
    .spyOn(Image, 'resolveAssetSource')
    .mockReturnValue({ uri: 'file:///icon.png', width: 1, height: 1, scale: 1 })
})

it('finishes one copy before the next, so an old one never prunes a newer picture', async () => {
  let signed!: (uri: string) => void
  mockResolve.mockReturnValueOnce(new Promise((resolve) => (signed = resolve)))

  const older = publishArt([plate('dishes__laksa')], { photoPath: 'meals/u/a.jpg', prune: true })
  const newer = publishArt([plate('dishes__satay-celup')], { prune: true })
  await Promise.resolve()
  expect(mockSetArt).not.toHaveBeenCalled()

  signed('https://photos.test/a')
  await Promise.all([older, newer])
  expect(keys(0)).toContain('photo__a_jpg')
  expect(keys(1)).toContain('dishes__satay-celup')
  expect(keys(1)).not.toContain('dishes__laksa')
})

it('names a photo it cannot reach, so a copy already on the phone is kept', async () => {
  mockResolve.mockRejectedValueOnce(new Error('offline'))
  await publishArt([plate('dishes__laksa')], { photoPath: 'meals/u/a.jpg', prune: true })
  expect(mockSetArt.mock.calls[0]?.[0]).toContainEqual(
    expect.objectContaining({ key: 'photo__a_jpg', uri: '' }),
  )
})

it('writes nothing for an account that signed out while its photo was being signed for', async () => {
  let signed!: (uri: string) => void
  mockResolve.mockReturnValueOnce(
    new Promise((resolve) => {
      signed = resolve
    }),
  )
  const copying = publishArt([plate('dishes__laksa')], { photoPath: 'meals/u/a.jpg', prune: true })
  await Promise.resolve()
  dropArtInFlight()
  signed('https://photos.test/a')
  await copying
  expect(mockSetArt).not.toHaveBeenCalled()

  // And the next account's go ahead.
  await publishArt([plate('dishes__laksa')], { prune: true })
  expect(mockSetArt).toHaveBeenCalledTimes(1)
})
