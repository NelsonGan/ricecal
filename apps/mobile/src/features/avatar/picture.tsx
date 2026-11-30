import { drawAsImage, Fill, Group, Image, Oval } from '@shopify/react-native-skia'
import { File, Paths } from 'expo-file-system'

import { semantic } from '@/theme/tokens'
import { hiddenPath } from './clipPath'
import { loadAvatarLayers } from './images'
import { AVATAR_LAYERS } from './layers.generated'
import { type AvatarMood, moodPose } from './mood'
import { CANVAS } from './rig'
import { buildStack, headroom } from './stack'
import type { Outfit } from './wardrobe'

/**
 * The picture's size in pixels: the 4:3 landscape a chat bubble crops every
 * photo to, so the whole figure shows in the thread as it does full screen.
 */
export const PICTURE = { width: 1200, height: 900 } as const

/** How much of the picture's height the figure and its hat take. */
const FIGURE_SHARE = 0.84
/** Where the soles stand, down the picture. */
const GROUND = 0.94

/**
 * The avatar standing still in `mood`, drawn on its pale pandan floor as one
 * flat picture: what the chat's Avatar button sends. Drawn by Skia off screen
 * from the same layers and clips as `AvatarFigure`, with no motion, so it is
 * the resting pose exactly. Always on the light theme's colours, since the
 * picture is looked at on other people's phones in either theme.
 */
export async function renderAvatarPicture(outfit: Outfit, mood: AvatarMood) {
  const stack = buildStack(outfit, moodPose(mood, outfit.held !== null))
  const images = await loadAvatarLayers(stack.map((layer) => layer.name))
  const { width, height } = PICTURE
  const scale = (height * FIGURE_SHARE) / (CANVAS.height + headroom(outfit))
  const left = (width - CANVAS.width * scale) / 2
  const top = height * GROUND - CANVAS.height * scale
  const floorWidth = CANVAS.width * scale * 0.78
  const floorHeight = height * 0.07
  const image = await drawAsImage(
    <Group>
      <Fill color={semantic.light.pandanSoft} />
      <Oval
        x={(width - floorWidth) / 2}
        y={height * GROUND - floorHeight * 0.7}
        width={floorWidth}
        height={floorHeight}
        color={semantic.light.pandanSoftLine}
      />
      <Group transform={[{ translateX: left }, { translateY: top }, { scale }]}>
        {stack.map((layer) => {
          const drawing = images.get(layer.name)
          if (!drawing) return null
          const place = AVATAR_LAYERS[layer.name]
          const shown = (
            <Image
              key={layer.name}
              image={drawing}
              x={place.x}
              y={place.y}
              width={place.w}
              height={place.h}
            />
          )
          return layer.clip ? (
            <Group key={layer.name} clip={hiddenPath(layer.clip)} invertClip>
              {shown}
            </Group>
          ) : (
            shown
          )
        })}
      </Group>
    </Group>,
    PICTURE,
  )
  if (!image) return null
  // A new name each time: expo-image caches by URI, and the outbox holds the
  // file until the message is sent.
  const file = new File(Paths.cache, `avatar-${Date.now()}.png`)
  file.create({ overwrite: true })
  await file.write(image.encodeToBase64(), { encoding: 'base64' })
  return file.uri
}
