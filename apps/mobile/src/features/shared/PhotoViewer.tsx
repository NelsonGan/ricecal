import { Image, type ImageLoadEventData } from 'expo-image'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Linking, Modal, Platform, useWindowDimensions, View } from 'react-native'
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { cachedFile, type StoredImageSource } from '@/data'
import { track } from '@/lib/analytics'
import { photoCropFill } from '@/lib/photo'
import { canSavePhotos, savePhotoToLibrary } from '@/lib/save-photo'
import { useThemeColors } from '@/theme/useTheme'
import { Button, Icon, IconButton, Text, ToastHost, useToast } from '@/ui'

export type PhotoViewerProps = {
  visible: boolean
  onClose: () => void
  source: StoredImageSource
  /** The dish, under the picture and in the picture's screen-reader name. */
  title: string
  /**
   * Replace this photo. The viewer closes first, since what this opens (the
   * picture picker) is a sheet over the entry rather than over the viewer.
   */
  onChange?: () => void
}

/** How far in a pinch or a double tap goes. Past this a phone photo is mush. */
const MAX_ZOOM = 4
const DOUBLE_TAP_ZOOM = 2.5
/** A drag down this far, or this fast, closes an unzoomed photo. */
const DISMISS_DISTANCE = 120
const DISMISS_VELOCITY = 900
const SETTLE = { duration: 220 }
/**
 * Fades in behind the dish name and the actions, which sit over the photo
 * (rice and coconut milk are as white as the text).
 */
/** The buttons' height and the gap above them, which a toast sits on top of. */
const TOAST_CLEARANCE = 64
const BOTTOM_SCRIM = 'linear-gradient(to bottom, rgba(0,0,0,0), rgba(0,0,0,0.7) 45%)'

/**
 * A meal photo, full screen: pinch, double tap and drag to look closer, a drag
 * down or the close button to leave, and Save to put it in the phone's photos.
 *
 * The picture is shown at the frame the person took, which is not the stored
 * file (see `PHOTO_CROP`): a box at the photo's own proportions, with the same
 * `photoCropFill` crop every other photo in the app uses. Contain rather than
 * cover, because this is the one place the whole plate is the point; the
 * controls are drawn over it.
 *
 * Its own `Modal`, so the photo covers the tab bar and the entry's own chrome,
 * and its own `ToastHost`, or "Saved" would land under the window it answers.
 */
export function PhotoViewer({ visible, onClose, source, title, onChange }: PhotoViewerProps) {
  const { t } = useTranslation(['logging', 'common', 'social'])
  const colors = useThemeColors()
  const toast = useToast()
  const insets = useSafeAreaInsets()
  const window = useWindowDimensions()
  const [saving, setSaving] = useState(false)
  /** Width over height of the stored file, once it has loaded. */
  const [aspect, setAspect] = useState<number | null>(null)
  /** The photo could not be drawn (offline and not on disk, or a stale URL). */
  const [failed, setFailed] = useState(false)

  // A changed photo is a new picture: without this it was laid out in the old
  // one's proportions until it loaded. The key, not the uri, because the same
  // photo moves from a signed URL to its file on disk.
  const identity = source.cacheKey ?? source.uri
  // biome-ignore lint/correctness/useExhaustiveDependencies: identity is the trigger
  useEffect(() => {
    setAspect(null)
    setFailed(false)
  }, [identity])

  const scale = useSharedValue(1)
  const savedScale = useSharedValue(1)
  const x = useSharedValue(0)
  const y = useSharedValue(0)
  const savedX = useSharedValue(0)
  const savedY = useSharedValue(0)
  /** The drag-to-dismiss offset, which only an unzoomed photo has. */
  const drop = useSharedValue(0)
  /**
   * Two fingers are down. The pan runs beside the pinch, so without this the
   * fingers drifting down while zooming in were read as a drag to close.
   */
  const pinching = useSharedValue(false)

  /**
   * "Change photo", held until this window has gone. iOS presents one modal at
   * a time, and the picker asked for while this one was still fading out never
   * appeared. iOS says when it has gone (`onDismiss`); Android removes the
   * window in the commit that hides it, so the next frame is the same moment.
   */
  const afterClose = useRef<(() => void) | null>(null)
  const wasVisible = useRef(visible)
  const runAfterClose = useCallback(() => {
    const next = afterClose.current
    afterClose.current = null
    next?.()
  }, [])
  useEffect(() => {
    const justClosed = wasVisible.current && !visible
    wasVisible.current = visible
    if (!justClosed || Platform.OS === 'ios') return
    const frame = requestAnimationFrame(runAfterClose)
    return () => cancelAnimationFrame(frame)
  }, [visible, runAfterClose])

  // Every opening starts at the whole picture.
  useEffect(() => {
    if (!visible) return
    scale.value = 1
    savedScale.value = 1
    x.value = 0
    y.value = 0
    savedX.value = 0
    savedY.value = 0
    drop.value = 0
  }, [visible, scale, savedScale, x, y, savedX, savedY, drop])

  // The whole screen, as in the phone's own photo viewer: the close button,
  // the name and the actions float over the picture rather than shrinking it.
  const room = { width: window.width, height: window.height }
  const box =
    aspect === null
      ? { width: room.width, height: room.width }
      : aspect >= room.width / room.height
        ? { width: room.width, height: room.width / aspect }
        : { width: room.height * aspect, height: room.height }
  /**
   * Where the controls end, top and bottom. A zoomed picture may be dragged
   * until its edge meets them, not only the screen's edge, or the bottom of the
   * plate could never come out from under the buttons.
   */
  const chromeTop = insets.top + 64
  const chromeBottom = insets.bottom + 136
  const halfScreen = window.height / 2
  /** The vertical offset a picture at `zoom` may take, as `[lowest, highest]`. */
  const verticalRange = (zoom: number) => {
    'worklet'
    const half = (box.height * zoom) / 2
    const upTo = halfScreen - chromeBottom - half
    const downTo = half - halfScreen + chromeTop
    return [Math.min(upTo, downTo, 0), Math.max(upTo, downTo, 0)] as const
  }

  const close = useCallback(() => onClose(), [onClose])

  const pinch = Gesture.Pinch()
    .onStart(() => {
      pinching.value = true
      drop.value = withTiming(0, SETTLE)
    })
    .onUpdate((event) => {
      scale.value = Math.min(MAX_ZOOM, Math.max(0.8, savedScale.value * event.scale))
    })
    .onEnd(() => {
      if (scale.value < 1) {
        scale.value = withTiming(1, SETTLE)
        x.value = withTiming(0, SETTLE)
        y.value = withTiming(0, SETTLE)
        savedX.value = 0
        savedY.value = 0
      } else {
        // Zooming out from a corner leaves the picture panned past the edges
        // of its smaller self: pull it back in.
        const limitX = (box.width * scale.value - box.width) / 2
        const [low, high] = verticalRange(scale.value)
        const nextX = Math.min(limitX, Math.max(-limitX, x.value))
        const nextY = Math.min(high, Math.max(low, y.value))
        x.value = withTiming(nextX, SETTLE)
        y.value = withTiming(nextY, SETTLE)
        savedX.value = nextX
        savedY.value = nextY
      }
      savedScale.value = Math.max(1, scale.value)
    })
    .onFinalize(() => {
      pinching.value = false
    })

  const pan = Gesture.Pan()
    .averageTouches(true)
    .onUpdate((event) => {
      if (savedScale.value > 1) {
        // Only as far as the picture's edge reaches the box's edge across, and
        // the controls' edge down.
        const limitX = (box.width * scale.value - box.width) / 2
        const [low, high] = verticalRange(scale.value)
        x.value = Math.min(limitX, Math.max(-limitX, savedX.value + event.translationX))
        y.value = Math.min(high, Math.max(low, savedY.value + event.translationY))
      } else if (!pinching.value && event.numberOfPointers === 1) {
        drop.value = Math.max(0, event.translationY)
      }
    })
    .onEnd((event) => {
      if (savedScale.value > 1) {
        savedX.value = x.value
        savedY.value = y.value
        drop.value = withTiming(0, SETTLE)
        return
      }
      if (pinching.value) {
        drop.value = withTiming(0, SETTLE)
        return
      }
      if (drop.value > DISMISS_DISTANCE || event.velocityY > DISMISS_VELOCITY) {
        runOnJS(close)()
        return
      }
      drop.value = withTiming(0, SETTLE)
    })

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      const next = savedScale.value > 1 ? 1 : DOUBLE_TAP_ZOOM
      scale.value = withTiming(next, SETTLE)
      savedScale.value = next
      x.value = withTiming(0, SETTLE)
      y.value = withTiming(0, SETTLE)
      savedX.value = 0
      savedY.value = 0
    })

  const gestures = Gesture.Simultaneous(pinch, pan, doubleTap)

  const pictureStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value },
      { translateY: y.value + drop.value },
      { scale: scale.value * (1 - Math.min(drop.value / 1500, 0.15)) },
    ],
  }))
  // The page behind thins out as the photo is dragged away, which is what says
  // letting go here closes it.
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: 1 - Math.min(drop.value / 400, 0.6),
  }))

  const onLoad = (event: ImageLoadEventData) => {
    const { width, height } = event.source
    if (width > 0 && height > 0) setAspect(width / height)
  }

  const save = async () => {
    setSaving(true)
    // The bytes on screen are usually on disk already, under the photo's key:
    // saving those works offline, where signing a fresh download would not.
    const onDisk = source.cacheKey ? await cachedFile(source.cacheKey) : null
    const outcome = await savePhotoToLibrary(onDisk ?? source.uri)
    setSaving(false)
    track('Meal Photo Saved', { outcome })
    if (outcome === 'saved') {
      toast.show({ title: t('logging:detail.photoSaved'), tone: 'success' })
    } else if (outcome === 'denied') {
      toast.show({
        title: t('logging:detail.photoSaveDenied'),
        tone: 'warning',
        action: {
          label: t('logging:camera.permissionSettings'),
          onPress: () => void Linking.openSettings().catch(() => {}),
        },
      })
    } else {
      toast.show({ title: t('logging:detail.photoSaveFailed'), tone: 'error' })
    }
  }

  // Nothing to save from a photo that could not be drawn.
  const savable = canSavePhotos() && !failed

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onDismiss={runAfterClose}
      onRequestClose={close}
    >
      {/* Gesture handler's root does not reach into a `Modal`'s window on
          Android; see `Sheet`. */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        <StatusBar style="light" />
        <Animated.View
          className="absolute inset-0 bg-black"
          style={backdropStyle}
          pointerEvents="none"
        />

        <GestureDetector gesture={gestures}>
          <View className="flex-1 items-center justify-center">
            {failed ? (
              <Text variant="body" className="text-center text-white/70">
                {t('social:failed')}
              </Text>
            ) : (
              <Animated.View
                className="overflow-hidden"
                style={[box, { opacity: aspect === null ? 0 : 1 }, pictureStyle]}
              >
                <Image
                  source={source}
                  style={photoCropFill}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  transition={0}
                  onLoad={onLoad}
                  onError={() => setFailed(true)}
                  accessibilityLabel={t('logging:camera.photoOf', { food: title })}
                />
              </Animated.View>
            )}
          </View>
        </GestureDetector>

        {/* The app's own dismiss button, as on every other full-screen page. */}
        <View className="absolute left-gutter" style={{ top: insets.top + 8 }}>
          <IconButton size="sm" onPress={close} accessibilityLabel={t('common:a11y.close')}>
            <Icon set="ui" name="close" size={20} tintColor={colors.muted} />
          </IconButton>
        </View>

        <View
          className="absolute inset-x-0 bottom-0 gap-4 px-gutter pt-10"
          style={{ paddingBottom: insets.bottom + 12, experimental_backgroundImage: BOTTOM_SCRIM }}
          pointerEvents="box-none"
        >
          {/* Touches on the name and between the buttons go through to the
              photo under them, so a drag down still closes from there. */}
          <View pointerEvents="none">
            <Text
              variant="bodyStrong"
              className="text-center text-white"
              numberOfLines={2}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {title}
            </Text>
          </View>
          <View className="flex-row gap-2.5" pointerEvents="box-none">
            {onChange ? (
              <Button
                size="sm"
                variant="secondary"
                className="flex-1"
                leftIcon={<Icon set="system" name="camera" size={20} />}
                onPress={() => {
                  afterClose.current = onChange
                  onClose()
                }}
              >
                {t('logging:detail.changePhoto')}
              </Button>
            ) : null}
            {savable ? (
              // The drawing in its own colours: tinted to one colour it was a
              // white blob on the green.
              <Button
                size="sm"
                className="flex-1"
                loading={saving}
                leftIcon={<Icon set="ui" name="download" size={20} />}
                onPress={() => void save()}
              >
                {t('logging:detail.savePhoto')}
              </Button>
            ) : null}
          </View>
        </View>

        {/* Above the buttons: at the top it lay over the close button, the
            only way out of a photo that fills the screen. */}
        <ToastHost placement="bottom" offset={TOAST_CLEARANCE} />
      </GestureHandlerRootView>
    </Modal>
  )
}
