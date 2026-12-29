import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Device from 'expo-device'
import * as ImagePicker from 'expo-image-picker'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Linking, Platform, Pressable, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { FadeOut, ZoomIn } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { photoCropFill } from '@/lib/photo'
import { spacing } from '@/theme/tokens'
import { useThemeColors } from '@/theme/useTheme'
import { Button, Icon, IconButton, Squish, sheetBottomPadding, Text, useToast } from '@/ui'

/**
 * How tall the viewfinder is when it is NOT filling a sheet.
 *
 * Every camera in the app passes `fill` now, so this is the fallback for a host
 * that has nowhere to stretch it. It was the size of all of them, and with the
 * controls floating over its bottom edge it still left a third of the log
 * sheet empty below it, which is why `fill` exists. See README.md, "Every
 * camera fills its sheet".
 */
export const VIEWFINDER_HEIGHT = 310

/**
 * The strip along the bottom of the box the controls sit in.
 *
 * Named because two other things have to stay out of it: the framing brackets,
 * which guide where the food goes, and the fallback illustration on a device
 * with no camera. Both centre themselves in what is left rather than in the box.
 */
const CONTROL_BAND = 84

/**
 * The symbologies a food packet can carry. EAN-13 is the world's retail barcode
 * and what almost every Malaysian packet has; UPC-A and UPC-E are the American
 * spellings, on imports; EAN-8 is the small one, on things too narrow for
 * thirteen digits.
 *
 * QR and Data Matrix are deliberately absent: they appear on packaging as a
 * marketing URL or a batch code, and scanning one would confidently look up a
 * product code that is not a product code.
 */
/** The framing brackets' side, in points: never smaller than they always were. */
const FRAMING_MIN = 190
const FRAMING_MAX = 300

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

const BARCODE_TYPES = ['ean13', 'ean8', 'upc_a', 'upc_e'] as const

/**
 * The furthest a pinch goes, as a multiple of the 1x lens. Past this every
 * phone is cropping digitally and a plate turns to mush, which the model reads
 * worse than a plate further away.
 */
const MAX_ZOOM = 8

/**
 * Below this a pinch counts as 1x: the chip that shows the zoom is hidden, so a
 * pinch that ends under it snaps back rather than leaving a crop nobody can see.
 */
const ZOOMED_FROM = 1.05

/** How long the focus square stays up after a tap. */
const FOCUS_RING_MS = 900

/**
 * Turns "this many times closer than 1x" into expo-camera's `zoom`, which runs
 * 0 to 1 and means something different on each platform: exponential up to the
 * device's maximum on iOS, linear on Android (`zoom * max`, floored at 1x).
 * `maxRatio` is what the patched `getMaxZoomRatioAsync` reports. See
 * README.md, "Pinch, tap and the 1x lens".
 */
export function zoomProp(ratio: number, maxRatio: number, os: string = Platform.OS): number {
  if (maxRatio <= 1 || ratio <= 1) return 0
  const r = Math.min(ratio, maxRatio)
  return os === 'ios' ? Math.log(r) / Math.log(maxRatio) : r / maxRatio
}

/** Which of the two things this camera is pointed at. */
export type CaptureMode = 'meal' | 'barcode'

export type InlineCameraProps = {
  /**
   * A plate, or a packet. ONE CAMERA EITHER WAY, which is the whole reason
   * this is a mode rather than a second component.
   *
   * They were two panels with a `CameraView` each, and switching between them
   * tore one down and started the other: a black frame, a visible pause, and
   * the sense of having moved to a different feature rather than turned the
   * same camera to a different job. Sharing the view means the tabs change the
   * overlay and nothing else.
   *
   * Defaults to `meal`, so the recipe editor's picture-taking is unaffected.
   */
  mode?: CaptureMode
  /**
   * The shot, as a local `file://` uri — and `undefined` from a device that has no
   * camera, which is every simulator. The host decides what that means: the quick
   * selector logs a snap with no photo, and the picture picker has nothing to
   * attach.
   *
   * The host owns this because the two want opposite things from the same shutter.
   * One is starting a new entry from a photo; the other is putting a picture on an
   * entry that already exists.
   */
  /** `library` is a photo picked rather than taken: it was not taken here, now. */
  onCapture: (photoUri: string | undefined, from: 'camera' | 'library') => void
  /**
   * A code was read. Whether anything knows it is not this camera's business —
   * the page it is handed to does the lookup and owns every way that can turn
   * out. Required in `barcode` mode and ignored otherwise.
   */
  onScanned?: (code: string) => void
  /**
   * Take all the height the sheet has left, and run out past the sheet's own
   * padding to its edges and down under the home indicator. For a camera that
   * is the last thing in a full-height, non-scrolling sheet with `fillBody`,
   * which is every camera in the app. Without it the box is `VIEWFINDER_HEIGHT`
   * tall and inset like a card.
   */
  fill?: boolean
  /** Floats at the top of the feed: the meal / barcode switch, and any prompt. */
  header?: ReactNode
  /** Floats just above the shutter row: the free account's scans left. */
  footnote?: ReactNode
}

/**
 * The viewfinder, inside the sheet the user opened it from. Behind a full-screen
 * route, snapping a plate was the one action that replaced the day rather than
 * sitting on top of it, and coming back meant dismissing two screens.
 *
 * One box: the preview fills it, the controls float over the bottom, and what is
 * shown is tighter than what is captured. See `VIEWFINDER_HEIGHT` and
 * `PHOTO_CROP`.
 *
 * The library button presents its picker while this sheet is still up, because a
 * native picker cannot be presented while a modal is being dismissed: iOS cancels
 * it and the promise never settles.
 */
export function InlineCamera({
  mode = 'meal',
  onCapture,
  onScanned,
  fill,
  header,
  footnote,
}: InlineCameraProps) {
  const { t, i18n } = useTranslation(['logging', 'common'])
  const toast = useToast()
  const colors = useThemeColors()
  const [permission, requestPermission] = useCameraPermissions()
  // Only covers the moment between the shutter and the shot being on disk.
  // Everything after that is the row's job, not this screen's.
  const [capturing, setCapturing] = useState(false)
  const [facing, setFacing] = useState<'back' | 'front'>('back')
  const camera = useRef<CameraView>(null)
  // As a multiple of the 1x lens, which is where the camera opens. The device's
  // own ceiling is asked for once the camera is up and again at every pinch,
  // since flipping cameras changes it.
  const [zoom, setZoom] = useState(1)
  // The device's whole range, which `zoomProp` needs as its base, and the part
  // of it a pinch may use.
  const [deviceZoom, setDeviceZoom] = useState(1)
  const pinchFrom = useRef(1)
  // The feed's own box, which is bigger than the viewfinder in meal mode (see
  // `photoCropFill`). A tap is measured against it, so it is the box the focus
  // point is a fraction of.
  const feed = useRef({ width: 0, height: 0 })
  // What the gestures read, as refs, so they can be built once rather than
  // re-attached on every frame of a pinch.
  const live = useRef({ zoom: 1, maxZoom: 1 })
  live.current = { zoom, maxZoom: Math.min(MAX_ZOOM, deviceZoom) }
  const [focusAt, setFocusAt] = useState<{ x: number; y: number; key: number } | null>(null)
  const scanning = mode === 'barcode'
  // Measured, because in fill mode the box is whatever the sheet has left and
  // the framing has to be sized against it. So is the header, which is a pill
  // or a pill and a two-line prompt.
  const [box, setBox] = useState({ width: 0, height: 0 })
  const [headerHeight, setHeaderHeight] = useState(0)
  // How far the sheet pads its bottom, which is how far the feed has to reach to
  // touch the edge of the screen, and what the shutter then has to clear from
  // inside it. The sides are the panel's `px-gutter`.
  const insets = useSafeAreaInsets()
  const bottomInset = fill ? sheetBottomPadding(insets.bottom) : 0
  const controlsTop = CONTROL_BAND + bottomInset
  const framing = clamp(
    Math.min(box.width * 0.72, (box.height - headerHeight - controlsTop) * 0.82),
    FRAMING_MIN,
    FRAMING_MAX,
  )

  /**
   * `CameraView` fires a scan many times a second while a code is in frame, and
   * a navigation is not instant — several more arrive before this is off
   * screen. A ref rather than state: the callback is handed to the native view
   * once, and a stale closure over `useState` would let every one of them
   * through.
   */
  const handled = useRef(false)
  const scanned = useCallback(
    (code: string) => {
      if (handled.current || !code) return
      handled.current = true
      onScanned?.(code)
    },
    [onScanned],
  )

  // A simulator has no camera, so `CameraView` renders black there. Showing the
  // dish illustration instead keeps the sheet reviewable without pretending a
  // feed exists.
  const hasCamera = Device.isDevice

  // Stable, because the gestures below and `onCameraReady` both hold it.
  const readZoomRange = useCallback(() => {
    camera.current
      ?.getMaxZoomRatioAsync()
      .then((ratio) => setDeviceZoom(Math.max(1, ratio)))
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (!focusAt) return
    const timer = setTimeout(() => setFocusAt(null), FOCUS_RING_MS)
    return () => clearTimeout(timer)
  }, [focusAt])

  // The gestures sit on the feed, under the overlays: the framing and the band
  // take no touches, and the header and the controls keep theirs.
  const feedGesture = useMemo(() => {
    const pinch = Gesture.Pinch()
      .enabled(hasCamera)
      .runOnJS(true)
      .onStart(() => {
        pinchFrom.current = live.current.zoom
        readZoomRange()
      })
      // Hundredths, so a slow pinch does not re-render the camera and lock the
      // device for a change nobody can see.
      .onUpdate((event) =>
        setZoom(
          Math.round(clamp(pinchFrom.current * event.scale, 1, live.current.maxZoom) * 100) / 100,
        ),
      )
      .onEnd(() => setZoom((current) => (current < ZOOMED_FROM ? 1 : current)))
      .withTestId('camera-pinch')
    const tap = Gesture.Tap()
      .enabled(hasCamera)
      .runOnJS(true)
      .onEnd((event, success) => {
        const { width, height } = feed.current
        if (!success || !width || !height) return
        camera.current?.focusAtPointAsync(event.x / width, event.y / height).catch(() => {})
        setFocusAt({ x: event.x, y: event.y, key: Date.now() })
      })
      .withTestId('camera-tap')
    return Gesture.Race(pinch, tap)
  }, [readZoomRange])

  // Barcode mode always uses the back camera, so the lens can change without
  // the flip button. Each lens has its own range and starts at 1x. The range is
  // forgotten rather than read here: a read sent now can reach the camera before
  // it has switched and return the old lens's. The next pinch reads it.
  const lens = scanning ? 'back' : facing
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the lens changes
  useEffect(() => {
    setZoom(1)
    setDeviceZoom(1)
  }, [lens])
  const zoomed = zoom >= ZOOMED_FROM
  const zoomFormat = useMemo(
    () => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }),
    [i18n.language],
  )
  const zoomLabel = `${zoomFormat.format(zoom)}×`

  const capture = async () => {
    if (capturing) return
    setCapturing(true)
    // `takePictureAsync` rejects when there is no camera device, which is every
    // simulator — the flow still has to be walkable there, just without a photo.
    const photo = hasCamera
      ? await camera.current?.takePictureAsync({ quality: 0.6 }).catch(() => undefined)
      : undefined
    setCapturing(false)
    onCapture(photo?.uri, 'camera')
  }

  // The picker rejects when iOS cannot hand the photo over, most often a HEIC
  // still in iCloud ("Cannot load representation of type public.heic"). Left
  // uncaught, the tap did nothing at all and the rejection went unhandled.
  // Only the picker is caught: a fault in `onCapture` is not a photo that
  // could not be opened, and must still reach error tracking.
  const pickFromLibrary = async () => {
    if (capturing) return
    let result: ImagePicker.ImagePickerResult
    try {
      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.6,
      })
    } catch {
      toast.show({ title: t('logging:camera.libraryFailed'), tone: 'error' })
      return
    }
    if (result.canceled) return
    onCapture(result.assets[0]?.uri, 'library')
  }

  /**
   * Whether the system will still present the dialog.
   *
   * `canAskAgain` is false once iOS has a refusal on record, and from then on
   * `requestPermission` resolves denied without showing anything. Undefined on
   * a permission object that has not resolved yet, which is treated as "yes":
   * the panel is not drawn until `permission` exists at all.
   */
  const canAskForCamera = permission?.canAskAgain !== false

  // The feed, the card and the wrapper around the card have a key each, so React
  // never turns one's box into another's. The feed is drawn until the permission
  // is known, and a refusal that arrives within a frame lost that box on Android:
  // granting the camera then drew into nothing, and the next change crashed the
  // app ("Unable to find parentView for tag", react/react-native#60018, fixed in
  // 0.89).
  if (permission && !permission.granted) {
    const card = (
      <View key="permission" className="gap-3 rounded-tile bg-track p-4">
        <View className="flex-row items-center gap-2.5">
          <Icon set="system" name={scanning ? 'barcode' : 'camera'} size={28} />
          <Text variant="bodyStrong" className="flex-1">
            {t(scanning ? 'logging:barcode.permissionTitle' : 'logging:camera.permissionTitle')}
          </Text>
        </View>
        <Text variant="meta">
          {t(scanning ? 'logging:barcode.permissionBody' : 'logging:camera.permissionBody')}
        </Text>
        {/* TWO DIFFERENT BUTTONS, and which one shows is the whole point.
            `requestPermission` is a NO-OP once iOS has recorded a refusal: the
            promise resolves to the same denied status without presenting
            anything. So after a "Don't Allow" this button did nothing at all,
            for ever — the user taps it, the panel does not change, and there is
            no other way to a camera in the app. Apple's own advice for a
            feature that cannot work without a permission is to send the person
            to Settings, which is what the second branch does.

            The label is `common:action.continue` rather than "Allow camera"
            for the reason the onboarding steps carry it: guideline 5.1.1(iv)
            reads a button worded as the ask as the app doing the asking. This
            panel is a feature's empty state rather than an interstitial — the
            user came here to photograph a plate — but the wording costs nothing
            to get right and it is the last place in the app that had it. */}
        {canAskForCamera ? (
          <Button fullWidth onPress={requestPermission}>
            {t('common:action.continue')}
          </Button>
        ) : (
          <Button fullWidth onPress={() => Linking.openSettings().catch(() => {})}>
            {t('logging:camera.permissionSettings')}
          </Button>
        )}
        {/* The library needs no camera permission, so a denied camera does not
            have to be the end of the flow — for a PHOTO. There is nothing in a
            photo library that answers "what is this barcode". */}
        {scanning ? null : (
          <Button variant="secondary" fullWidth onPress={pickFromLibrary}>
            {t('logging:camera.library')}
          </Button>
        )}
      </View>
    )
    // The switch and the scans left stay, on the sheet rather than on a feed:
    // the barcode side has a refusal card of its own, and "Choose from photos"
    // still spends a scan.
    return header || footnote ? (
      <View key="permission-panel" className="gap-3">
        {header ? <View className="items-center gap-2">{header}</View> : null}
        {card}
        {footnote && !scanning ? <View className="items-center">{footnote}</View> : null}
      </View>
    ) : (
      card
    )
  }

  return (
    <View
      key="feed"
      className={`items-center justify-center overflow-hidden bg-inverse ${fill ? 'flex-1' : 'rounded-tile'}`}
      style={
        fill
          ? { marginHorizontal: -spacing.gutter, marginBottom: -bottomInset }
          : { height: VIEWFINDER_HEIGHT }
      }
      onLayout={(event) => setBox(event.nativeEvent.layout)}
    >
      {hasCamera ? (
        /* In MEAL mode, laid out bigger than the box that shows it, so the
           viewfinder is a CENTRE CROP of what the shutter will actually record.
           See `photoCropFill` for why the shot is wider than the frame, and why
           the box is shared with the rows and screens that draw the photo back.

           The camera's own `zoom` is the user's pinch, not this: it drives the
           lens and takes the photograph with it, so it cannot be what keeps the
           shot wider than the frame. Both platforms
           fill-centre their preview (`resizeAspectFill` on iOS, `FILL_CENTER`
           on Android), so a view laid out larger shows a proportionally tighter
           crop on either. If a preview is ever seen spilling outside the tile on
           Android, this is what to look at first: a surface-backed child is the
           one kind that can outlive its parent's clip.

           In BARCODE mode it fills exactly instead. There is no photograph to
           keep wider than the frame, and a scanner should read what the user
           can see: cropping the preview would let a packet just off screen scan
           and hand back a product they never aimed at. */
        <GestureDetector gesture={feedGesture}>
          <View
            testID="camera-feed"
            style={scanning ? { position: 'absolute', inset: 0 } : photoCropFill}
            onLayout={(event) => {
              feed.current = event.nativeEvent.layout
            }}
          >
            <CameraView
              ref={camera}
              style={{ position: 'absolute', inset: 0 }}
              facing={lens}
              zoom={zoomProp(zoom, deviceZoom)}
              onCameraReady={readZoomRange}
              barcodeScannerSettings={scanning ? { barcodeTypes: [...BARCODE_TYPES] } : undefined}
              onBarcodeScanned={scanning ? ({ data }) => scanned(data) : undefined}
            />
            {focusAt ? <FocusRing key={focusAt.key} x={focusAt.x} y={focusAt.y} /> : null}
          </View>
        </GestureDetector>
      ) : (
        // Lifted clear of the controls, so the illustration reads as the subject
        // of the frame rather than as something behind the shutter. The padding
        // that lifts it still reaches down over the shutter, so like the framing
        // it takes no touches.
        <View style={{ paddingBottom: scanning ? 0 : CONTROL_BAND }} pointerEvents="none">
          {/* Two calls rather than one with the pair interpolated: `Icon` takes
              set and name as a matched pair, so a computed one does not
              typecheck — which is the point of it being a pair. */}
          {scanning ? (
            <Icon set="system" name="barcode" size={110} />
          ) : (
            <Icon set="food" name="empty-plate" size={132} />
          )}
        </View>
      )}

      {/* The band, not a box. It marks the strip the code has to cross, which
          is how a barcode is aimed — the four corners the meal framing draws
          would be telling the user to frame something square. Takes no touches:
          the camera underneath is the whole surface. */}
      {scanning ? (
        <View
          pointerEvents="none"
          className="absolute inset-x-8 h-[86px] rounded-2xl border-2 border-surface/80"
        />
      ) : box.height ? (
        // Not until the box has been measured, or the brackets draw at their
        // floor for a frame and then jump.
        <Framing top={headerHeight} bottom={controlsTop} size={Math.round(framing)} />
      ) : null}

      {header ? (
        <View
          className="absolute inset-x-0 top-0 items-center gap-2 px-4 pt-3"
          pointerEvents="box-none"
          onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}
        >
          {header}
        </View>
      ) : null}

      {(footnote && !scanning) || zoomed ? (
        <View
          className="absolute inset-x-0 items-center gap-2"
          style={{ bottom: controlsTop + 10 }}
          pointerEvents="box-none"
        >
          {/* Only while zoomed, and a tap goes back to 1x, the way the system
              camera's zoom button does. */}
          {zoomed ? (
            <Pressable
              className="rounded-full bg-inverse/70 px-3 py-1.5"
              onPress={() => setZoom(1)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('logging:camera.resetZoom')}
              accessibilityValue={{ text: zoomLabel }}
            >
              <Text variant="caption" className="text-on-inverse">
                {zoomLabel}
              </Text>
            </Pressable>
          ) : null}
          {footnote && !scanning ? <View pointerEvents="none">{footnote}</View> : null}
        </View>
      ) : null}

      {/* Over the preview rather than under the box. See `VIEWFINDER_HEIGHT`:
          the height this row used to take below the frame is the height the
          frame gained.

          Absent while scanning. A barcode needs no shutter — the code IS the
          press — and a flip button would point the camera at the user's face,
          which cannot read a packet. */}
      {scanning ? null : (
        <View
          className="absolute inset-x-0 bottom-0 flex-row items-center justify-between gap-3 px-5"
          style={{ paddingBottom: 16 + bottomInset }}
        >
          {/* `self-center` on both, because `IconButton` sets `self-start` on its
            own box and that quietly beat the row's `items-center`: the two side
            buttons are 61pt to the shutter's 68, so they hung 7pt high. Under
            the frame that read as a wobble in a row of three; on the frame, with
            the shutter's own bottom edge setting the inset, it read as the side
            buttons floating. */}
          <IconButton
            className="self-center"
            variant="neutral"
            accessibilityLabel={t('logging:camera.library')}
            onPress={pickFromLibrary}
            disabled={capturing}
          >
            <Icon set="system" name="photo" size={24} />
          </IconButton>

          <Squish
            depth={6}
            radius={24}
            slabClassName="bg-pandan-slab"
            className="h-[62px] w-[62px] items-center justify-center bg-pandan"
            onPress={capture}
            disabled={capturing}
            accessibilityRole="button"
            accessibilityLabel={t('logging:camera.shutter')}
            accessibilityState={{ busy: capturing }}
          >
            <Icon set="system" name="camera" size={32} />
          </Squish>

          <IconButton
            className="self-center"
            variant="neutral"
            accessibilityLabel={t('logging:camera.flip')}
            onPress={() => setFacing((current) => (current === 'back' ? 'front' : 'back'))}
            disabled={capturing || !hasCamera}
          >
            <Icon set="ui" name="refresh" size={22} tintColor={colors.ink} />
          </IconButton>
        </View>
      )}
    </View>
  )
}

/** Where a tap asked the camera to focus. Takes no touches. */
const FOCUS_RING = 72

function FocusRing({ x, y }: { x: number; y: number }) {
  return (
    <Animated.View
      entering={ZoomIn.duration(160)}
      exiting={FadeOut.duration(200)}
      pointerEvents="none"
      className="absolute rounded-xl border-2 border-surface/90"
      style={{
        left: x - FOCUS_RING / 2,
        top: y - FOCUS_RING / 2,
        width: FOCUS_RING,
        height: FOCUS_RING,
      }}
    />
  )
}

/**
 * The four corner brackets over the viewfinder. Decorative, and a deliberate
 * understatement: the shot is wider than they are by `PHOTO_CROP`, which is
 * what makes them safe to fill.
 */
function Framing({ top, bottom, size }: { top: number; bottom: number; size: number }) {
  const corner = 'absolute h-[30px] w-[30px] border-on-inverse/70'
  return (
    <View
      className="absolute inset-0 items-center justify-center"
      // Centred in the part of the box the controls leave, not in the box, or
      // the bottom brackets sit behind the shutter.
      style={{ paddingTop: top, paddingBottom: bottom }}
      pointerEvents="none"
    >
      <View style={{ width: size, height: size }}>
        <View
          className={`${corner} top-0 left-0 rounded-tl-[10px] border-t-[3px] border-l-[3px]`}
        />
        <View
          className={`${corner} top-0 right-0 rounded-tr-[10px] border-t-[3px] border-r-[3px]`}
        />
        <View
          className={`${corner} bottom-0 left-0 rounded-bl-[10px] border-b-[3px] border-l-[3px]`}
        />
        <View
          className={`${corner} right-0 bottom-0 rounded-br-[10px] border-r-[3px] border-b-[3px]`}
        />
      </View>
    </View>
  )
}
