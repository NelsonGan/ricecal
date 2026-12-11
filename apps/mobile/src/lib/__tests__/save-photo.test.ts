/**
 * Saving a meal photo to the phone's library: the binary gate, the write-only
 * permission, the crop back to the framed picture, and that nothing is left in
 * the cache directory whichever way it goes.
 */

let mockNativeModule: unknown = {}
jest.mock('expo', () => ({
  requireOptionalNativeModule: jest.fn(() => mockNativeModule),
}))

const mockRequestPermissions = jest.fn()
const mockCreate = jest.fn()
jest.mock('expo-media-library', () => ({
  requestPermissionsAsync: (...args: unknown[]) => mockRequestPermissions(...args),
  Asset: { create: (...args: unknown[]) => mockCreate(...args) },
}))

const mockDeleted: string[] = []
const mockDownload = jest.fn()
jest.mock('expo-file-system', () => {
  class File {
    uri: string
    constructor(...parts: Array<string | { uri: string }>) {
      this.uri = parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/')
    }
    get exists() {
      return true
    }
    delete() {
      mockDeleted.push(this.uri)
    }
    static downloadFileAsync = (...args: unknown[]) => mockDownload(...args)
  }
  return { File, Paths: { cache: { uri: 'file:///cache' } } }
})

import { ImageManipulator } from 'expo-image-manipulator'
import { Platform } from 'react-native'

import { PHOTO_CROP } from '../photo'
import { canSavePhotos, savePhotoToLibrary } from '../save-photo'

const manipulate = ImageManipulator.manipulate as jest.Mock
const crop = jest.fn()

beforeEach(() => {
  mockNativeModule = {}
  mockDeleted.length = 0
  jest.clearAllMocks()
  mockRequestPermissions.mockResolvedValue({ granted: true })
  mockCreate.mockResolvedValue({ id: 'asset' })
  mockDownload.mockResolvedValue({ uri: 'file:///cache/meal-photo-1' })

  // The first call loads the photo to learn its size, the second crops it.
  const loaded = { width: 1150, height: 2300, release: jest.fn() }
  const croppedRef = {
    release: jest.fn(),
    saveAsync: jest.fn(() => Promise.resolve({ uri: 'file:///cache/framed.jpg' })),
  }
  crop.mockImplementation(() => ({
    renderAsync: () => Promise.resolve(croppedRef),
    release: jest.fn(),
  }))
  manipulate.mockImplementation((source: unknown) =>
    typeof source === 'string'
      ? { renderAsync: () => Promise.resolve(loaded) }
      : { crop: (rect: unknown) => crop(rect) },
  )
})

test('a binary without the photo library module cannot save, and is never asked', async () => {
  mockNativeModule = null
  expect(canSavePhotos()).toBe(false)
  await expect(savePhotoToLibrary('file:///photo')).resolves.toBe('failed')
  expect(mockRequestPermissions).not.toHaveBeenCalled()
})

test('asks for write-only access, and says so when it is refused', async () => {
  mockRequestPermissions.mockResolvedValue({ granted: false })
  await expect(savePhotoToLibrary('file:///photo')).resolves.toBe('denied')
  expect(mockRequestPermissions).toHaveBeenCalledWith(true)
  expect(mockCreate).not.toHaveBeenCalled()
})

test('Android 11 and later add without asking, which a refusal there would block', async () => {
  const os = Platform.OS
  const version = Platform.Version
  Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true })
  Object.defineProperty(Platform, 'Version', { value: 30, configurable: true })
  try {
    await expect(savePhotoToLibrary('file:///photo')).resolves.toBe('saved')
    expect(mockRequestPermissions).not.toHaveBeenCalled()

    Object.defineProperty(Platform, 'Version', { value: 29, configurable: true })
    mockRequestPermissions.mockResolvedValue({ granted: false })
    await expect(savePhotoToLibrary('file:///photo')).resolves.toBe('denied')
  } finally {
    Object.defineProperty(Platform, 'OS', { value: os, configurable: true })
    Object.defineProperty(Platform, 'Version', { value: version, configurable: true })
  }
})

test('saves the picture as it was framed, not the wider stored file', async () => {
  await expect(savePhotoToLibrary('file:///photo')).resolves.toBe('saved')

  const width = Math.round(1150 / PHOTO_CROP)
  const height = Math.round(2300 / PHOTO_CROP)
  expect(crop).toHaveBeenCalledWith({
    originX: Math.round((1150 - width) / 2),
    originY: Math.round((2300 - height) / 2),
    width,
    height,
  })
  expect(mockCreate).toHaveBeenCalledWith('file:///cache/framed.jpg')
  expect(mockDownload).not.toHaveBeenCalled()
  expect(mockDeleted).toEqual(['file:///cache/framed.jpg'])
})

test('downloads a signed URL first, and deletes the download too', async () => {
  await expect(savePhotoToLibrary('https://storage/meal.jpg?token=x')).resolves.toBe('saved')
  expect(manipulate).toHaveBeenCalledWith('file:///cache/meal-photo-1')
  expect(mockDeleted).toEqual(['file:///cache/meal-photo-1', 'file:///cache/framed.jpg'])
})

test('a photo that will not crop still frees what it decoded', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {})
  const loaded = { width: 0, height: 0, release: jest.fn() }
  manipulate.mockImplementation((source: unknown) =>
    typeof source === 'string'
      ? { renderAsync: () => Promise.resolve(loaded) }
      : {
          crop: () => {
            throw new Error('bad rect')
          },
        },
  )
  await expect(savePhotoToLibrary('file:///photo')).resolves.toBe('failed')
  expect(loaded.release).toHaveBeenCalled()
})

test('a failed save cleans up and reports failure rather than throwing', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {})
  mockCreate.mockRejectedValue(new Error('disk full'))
  await expect(savePhotoToLibrary('https://storage/meal.jpg')).resolves.toBe('failed')
  expect(mockDeleted).toEqual(['file:///cache/meal-photo-1', 'file:///cache/framed.jpg'])
})
