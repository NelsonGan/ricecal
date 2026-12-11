import type { ReactNode } from 'react'
import { SafeAreaProvider } from 'react-native-safe-area-context'

import '@/i18n'
import { fireEvent, render, screen, userEvent } from '@/test-utils'
import { ToastProvider } from '@/ui'
import { PhotoViewer } from '../PhotoViewer'

/**
 * The full-screen meal photo. What is pinned is what a person can do from it:
 * keep the photo, swap it, or leave, and hear back when a save did not happen.
 * The gestures are the platform's and are checked on a device.
 */

let mockCanSave = true
const mockSave = jest.fn()
jest.mock('@/lib/save-photo', () => ({
  canSavePhotos: () => mockCanSave,
  savePhotoToLibrary: (uri: string) => mockSave(uri),
}))

// The disk copy of a photo, which Save prefers to the uri it was drawn from.
const mockCachedFile = jest.fn()
jest.mock('@/data', () => ({
  cachedFile: (key: string) => mockCachedFile(key),
}))

const mockTrack = jest.fn()
jest.mock('@/lib/analytics', () => ({
  ...jest.requireActual('@/lib/analytics'),
  track: (...args: unknown[]) => mockTrack(...args),
}))

const user = userEvent.setup()

const METRICS = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
}

function Host({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={METRICS}>
      <ToastProvider>{children}</ToastProvider>
    </SafeAreaProvider>
  )
}

const SOURCE = { uri: 'https://storage/plate.jpg?token=x', cacheKey: 'meal/plate.jpg' }

async function open(props: Partial<Parameters<typeof PhotoViewer>[0]> = {}) {
  const onClose = jest.fn()
  const onChange = jest.fn()
  await render(
    <Host>
      <PhotoViewer
        visible
        onClose={onClose}
        source={SOURCE}
        title="Nasi lemak"
        onChange={onChange}
        {...props}
      />
    </Host>,
  )
  return { onClose, onChange }
}

beforeEach(() => {
  mockCanSave = true
  jest.clearAllMocks()
  mockCachedFile.mockResolvedValue('file:///cache/plate')
})

test('shows the photo with the dish name, and closes from the X', async () => {
  const { onClose } = await open()
  expect(screen.getByLabelText('Photo of Nasi lemak')).toBeOnTheScreen()
  await user.press(screen.getByRole('button', { name: 'Close' }))
  expect(onClose).toHaveBeenCalled()
})

test('saves the photo it is showing, and says it was saved', async () => {
  mockSave.mockResolvedValue('saved')
  await open()
  await user.press(screen.getByRole('button', { name: 'Save photo' }))
  expect(mockSave).toHaveBeenCalledWith('file:///cache/plate')
  expect(await screen.findByText('Saved to your photos')).toBeOnTheScreen()
  expect(mockTrack).toHaveBeenCalledWith('Meal Photo Saved', { outcome: 'saved' })
})

test('with no copy on the device, saves from the uri on screen', async () => {
  mockCachedFile.mockResolvedValue(null)
  mockSave.mockResolvedValue('saved')
  await open()
  await user.press(screen.getByRole('button', { name: 'Save photo' }))
  expect(mockCachedFile).toHaveBeenCalledWith('meal/plate.jpg')
  expect(mockSave).toHaveBeenCalledWith('https://storage/plate.jpg?token=x')
})

test('a photo that cannot load says so, and offers no Save', async () => {
  await open()
  fireEvent(screen.getByLabelText('Photo of Nasi lemak'), 'error', { error: 'offline' })
  expect(await screen.findByText('Could not load this')).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: 'Save photo' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Change photo' })).toBeOnTheScreen()
})

test('a refused photo library says so, with a way to Settings', async () => {
  mockSave.mockResolvedValue('denied')
  await open()
  await user.press(screen.getByRole('button', { name: 'Save photo' }))
  expect(await screen.findByText('RiceCal is not allowed to add photos')).toBeOnTheScreen()
  expect(screen.getByText('Open Settings')).toBeOnTheScreen()
})

test('a save that failed says so', async () => {
  mockSave.mockResolvedValue('failed')
  await open()
  await user.press(screen.getByRole('button', { name: 'Save photo' }))
  expect(await screen.findByText('Could not save the photo')).toBeOnTheScreen()
})

test('no Save on a binary built before the photo library module', async () => {
  mockCanSave = false
  await open()
  expect(screen.queryByRole('button', { name: 'Save photo' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Change photo' })).toBeOnTheScreen()
})

test('Change photo closes the viewer first', async () => {
  const { onClose } = await open()
  await user.press(screen.getByRole('button', { name: 'Change photo' }))
  expect(onClose).toHaveBeenCalled()
})
