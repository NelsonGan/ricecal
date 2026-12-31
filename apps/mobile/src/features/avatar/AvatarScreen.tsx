import { Image } from 'expo-image'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollView, View } from 'react-native'

import { useSettings } from '@/data'
import { useRequirePro } from '@/features/paywall'
import { useBack } from '@/lib/navigation'
import { useThemeColors } from '@/theme/useTheme'
import {
  AppBar,
  Badge,
  Button,
  Card,
  cn,
  Icon,
  Screen,
  Tappable,
  Text,
  usePaneWidth,
  useToast,
} from '@/ui'
import { AvatarFigure } from './AvatarFigure'
import { AVATAR_LAYERS, type AvatarLayerName } from './layers.generated'
import { PORTRAIT_CROP, PORTRAIT_HEAD, tileCrop } from './tiles'
import { useAvatar, useSaveAvatar } from './useAvatar'
import {
  type AvatarBase,
  BASES,
  freeOutfit,
  freeSave,
  hidesAccessory,
  isFreeItem,
  type Outfit,
  SLOTS,
  type Slot,
  tilesFor,
  withBase,
  withItem,
} from './wardrobe'

const COLUMNS = 4
const GAP = 8

/**
 * Each slot's tab drawing: one of the wardrobe's own pieces. Hair and face are
 * drawn on the figure's own head instead.
 */
const SLOT_ICON: Record<Exclude<Slot, 'hair' | 'face'>, AvatarLayerName> = {
  top: 'top-tee',
  bottom: 'bottom-shorts',
  shoes: 'shoes-sneakers',
  headwear: 'hat-bucket',
  accessory: 'acc-shades',
  held: 'held-teh-tarik',
}

/** The outfit as it would be on the other base, bare-headed so the face shows. */
function portraitOf(outfit: Outfit, base: AvatarBase): Outfit {
  return { ...withBase(outfit, base), headwear: null, held: null }
}

function BaseCard({
  outfit,
  label,
  selected,
  onPress,
}: {
  outfit: Outfit
  label: string
  selected: boolean
  onPress: () => void
}) {
  const colors = useThemeColors()
  const [width, setWidth] = useState(0)
  // The head is drawn at one size; the picture is wider than the head by as
  // much as pigtails or a flower behind the ear reach past it.
  const portrait = (Math.min(78, width * 0.5) * PORTRAIT_CROP.w) / PORTRAIT_HEAD
  return (
    <Tappable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      className={cn(
        'flex-1 items-center overflow-hidden rounded-[20px] border-[1.5px] bg-surface pt-2',
        selected ? 'border-pandan' : 'border-line',
      )}
    >
      {width > 0 ? (
        <AvatarFigure
          outfit={outfit}
          state={{ mood: 'onTrack' }}
          width={portrait}
          crop={PORTRAIT_CROP}
          animated={false}
        />
      ) : (
        <View style={{ height: 100 }} />
      )}
      <Text variant="label" className={cn('pb-2', selected ? 'text-pandan-ink' : 'text-muted')}>
        {label}
      </Text>
      {selected ? (
        <View className="absolute right-2 top-2 h-6 w-6 items-center justify-center rounded-full bg-pandan">
          <Icon set="ui" name="check" size={14} tintColor={colors.onPandan} />
        </View>
      ) : null}
    </Tappable>
  )
}

function SlotTab({
  slot,
  outfit,
  label,
  selected,
  onPress,
}: {
  slot: Slot
  outfit: Outfit
  label: string
  selected: boolean
  onPress: () => void
}) {
  return (
    <Tappable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      className="items-center gap-1"
    >
      <View
        className={cn(
          'h-[40px] w-[40px] items-center justify-center overflow-hidden rounded-[12px] border-[1.5px]',
          // A pale tile in both themes, as exercise drawings sit on: dark
          // sunglasses or a black songkok vanish on a dark one.
          'bg-exercise-tile',
          selected ? 'border-pandan' : 'border-line',
        )}
      >
        {slot === 'hair' || slot === 'face' ? (
          // A hairstyle on its own is a wig with a hole for the face, and
          // freckles on their own are a few dots; on a head they read as what
          // they are.
          <AvatarFigure
            outfit={{
              ...outfit,
              headwear: null,
              accessory: null,
              // Freckles until one is chosen, so the tab reads as the face's
              // details rather than as a second hair tab.
              face: slot === 'face' ? (outfit.face ?? 'freckles') : outfit.face,
            }}
            state={{ mood: 'onTrack' }}
            width={32}
            crop={tileCrop(slot, outfit)}
            animated={false}
          />
        ) : (
          <Image
            source={AVATAR_LAYERS[SLOT_ICON[slot]].source}
            style={{ width: 28, height: 28 }}
            contentFit="contain"
          />
        )}
      </View>
      <Text variant="micro" className={selected ? 'text-pandan-ink' : 'text-muted'}>
        {label}
      </Text>
    </Tappable>
  )
}

/** The outfit a slot's tiles are tried on: without what would hide the piece. */
function tryOnBase(outfit: Outfit, slot: Slot): Outfit {
  if (slot === 'accessory') return { ...outfit, headwear: null }
  if (slot === 'hair' || slot === 'face') return { ...outfit, headwear: null, accessory: null }
  return outfit
}

function same(a: Outfit, b: Outfit): boolean {
  return (Object.keys(a) as (keyof Outfit)[]).every((key) => a[key] === b[key])
}

/**
 * Your avatar: dress the figure on Today (README: The avatar on Today).
 *
 * The base and the first row of every slot are everybody's to choose; the
 * rest of the wardrobe is Pro. A free account sees every piece and is offered
 * Pro when it taps one past the first row, rather than a screen of padlocks
 * it cannot try.
 *
 * Each tile is the avatar itself wearing that piece, cropped to where it goes,
 * so the choice is made on the body it will be worn on. The figure at the top
 * eats a spoon of rice when tapped, which is what it does on Today when a
 * meal lands.
 */
export function AvatarScreen() {
  const colors = useThemeColors()
  const { t } = useTranslation(['avatar', 'common'])
  const back = useBack('/today')
  const toast = useToast()
  const width = usePaneWidth()
  const { saved, outfit: shown, free, chosen, loading, unreachable } = useAvatar()
  const save = useSaveAvatar()
  const requirePro = useRequirePro()
  // Read again on opening: a cached row from before another phone saved an
  // outfit says there is none, and keeping the guessed figure would then
  // write it over the real one.
  const { refetch, isFetchedAfterMount } = useSettings()
  useEffect(() => {
    void refetch()
  }, [refetch])

  const [draft, setDraft] = useState<Outfit | null>(null)
  // The slots chosen here, which a save writes even when the choice reads the
  // same as what is stored (see serialiseOutfit).
  const [touched, setTouched] = useState<ReadonlySet<Slot>>(new Set())
  const [slot, setSlot] = useState<Slot>('hair')
  const [eating, setEating] = useState(false)

  // A free account edits what it can see, the plain outfit; anyone else, Pro
  // or not yet known, edits the saved one, so a save made while the answer is
  // still coming can never write the defaults over a Pro wardrobe.
  const baseline = free ? shown : saved
  const current = draft ?? baseline
  const dirty = !same(current, baseline)
  // Never saved, the figure is a guess from the profile and is neither on the
  // profile page nor sendable to a group, so keeping it as it is has to be
  // something Save can do, once the server has said nothing is saved.
  const savable = dirty || (!chosen && isFetchedAfterMount)

  // Nothing is editable until the saved outfit has loaded: an edit of the
  // placeholder would be saved over the real one.
  const editable = () => {
    // Offline with nothing cached, the tap would otherwise do nothing at all.
    if (unreachable) toast.show({ title: t('common:offline.unreachableTitle'), tone: 'warning' })
    return !loading
  }

  const chooseBase = (base: AvatarBase) => {
    if (!editable() || base === current.base) return
    // A first-row piece on one base can be past the first row on the other
    // (the guy's monocle on the girl), so a free account's switch takes it off
    // rather than showing a piece Today and its friends will not draw.
    const next = withBase(current, base)
    setDraft(free ? freeOutfit(next) : next)
  }

  const choose = (item: string | null) => {
    if (!editable()) return
    if (!isFreeItem(current.base, slot, item) && !requirePro('avatar')) return
    // An extra the hat would hide comes with the hat off, and a hat comes with
    // the extra it would hide taken off, so neither is saved unseen.
    const base =
      slot === 'accessory' && hidesAccessory(current.headwear, item)
        ? withItem(current, 'headwear', null)
        : slot === 'headwear' && hidesAccessory(item, current.accessory)
          ? withItem(current, 'accessory', null)
          : current
    setDraft(withItem(base, slot, item))
    setTouched((before) => new Set(before).add(slot))
  }

  const onSave = () => {
    // A free account writes its base and what it chose here; a piece it
    // saved under Pro stays put for the day the subscription comes back. The
    // cache moves at once and the write follows, offline included, so the
    // screen closes straight away.
    save(
      free ? freeSave(saved, shown, current, touched) : current,
      () => toast.show({ title: t('saveFailed'), tone: 'warning' }),
      touched,
    )
    setDraft(null)
    setTouched(new Set())
    toast.show({ title: t('saved'), tone: 'success', icon: { set: 'ui', name: 'check' } })
    back()
  }

  const stage = Math.min(160, Math.round(width * 0.38))
  // Measured rather than worked out from the screen, so the card's padding
  // and an iPad's reading column never push the fourth tile onto a new row.
  const [grid, setGrid] = useState(0)
  const tile = Math.floor((grid - GAP * (COLUMNS - 1)) / COLUMNS)
  const items = tilesFor(current.base, slot)

  return (
    <Screen
      header={<AppBar title={t('title')} onBack={() => back()} backLabel={t('common:a11y.back')} />}
      footer={
        <Button fullWidth disabled={!savable || loading} onPress={onSave}>
          {t('save')}
        </Button>
      }
    >
      <Tappable
        onPress={() => setEating(true)}
        haptics={false}
        accessibilityRole="button"
        accessibilityLabel={t('title')}
        accessibilityHint={t('biteHint')}
        className="items-center overflow-hidden rounded-card bg-pandan-soft pt-8"
      >
        <View
          className="absolute rounded-full bg-pandan-soft-line"
          style={{ width: stage * 0.8, height: stage * 0.11, bottom: 14 }}
        />
        <AvatarFigure
          outfit={current}
          state={{ mood: 'onTrack', action: eating ? 'eating' : undefined }}
          width={stage}
          onActionEnd={() => setEating(false)}
        />
      </Tappable>

      {/* Guy or girl, as the two of them rather than two words. */}
      <View
        className="flex-row gap-3"
        accessibilityRole="radiogroup"
        accessibilityLabel={t('base.label')}
      >
        {BASES.map((base) => (
          <BaseCard
            key={base}
            outfit={portraitOf(current, base)}
            label={t(`base.${base}`)}
            selected={current.base === base}
            onPress={() => chooseBase(base)}
          />
        ))}
      </View>

      {/* The slots, each drawn as the thing it holds. Eight fit across a phone,
          and scroll on anything narrower or in a longer language. */}
      <ScrollView
        horizontal
        // Sideways only: a drag that starts on the row and goes up or down
        // scrolls the page, never the row.
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical={false}
        directionalLockEnabled
        className="-mx-5"
        contentContainerStyle={{
          paddingHorizontal: 20,
          gap: 4,
          flexGrow: 1,
          justifyContent: 'space-between',
        }}
      >
        {SLOTS.map((option) => (
          <SlotTab
            key={option}
            slot={option}
            outfit={current}
            label={t(`slot.${option}`)}
            selected={option === slot}
            onPress={() => setSlot(option)}
          />
        ))}
      </ScrollView>

      <Card
        title={t(`slot.${slot}`)}
        action={
          free ? (
            <Text variant="caption" className="text-muted">
              {t('firstRowFree')}
            </Text>
          ) : undefined
        }
      >
        <View
          className="flex-row flex-wrap"
          style={{ gap: GAP }}
          onLayout={(event) => setGrid(event.nativeEvent.layout.width)}
        >
          {tile > 0 &&
            items.map((item) => {
              const selected = current[slot] === item
              const locked = free && !isFreeItem(current.base, slot, item)
              const label = item === null ? t('none') : t(`item.${slot}.${item}` as never)
              return (
                <Tappable
                  key={item ?? 'none'}
                  onPress={() => choose(item)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={locked ? `${label}, ${t('pro')}` : label}
                  className={cn(
                    'items-center justify-center overflow-hidden rounded-[14px] border-[1.5px] bg-surface-alt',
                    selected ? 'border-pandan' : 'border-transparent',
                  )}
                  style={{ width: tile, height: tile }}
                >
                  <AvatarFigure
                    // A hat hides most of a hairstyle and a flower behind the ear, so those
                    // are tried on bare-headed; hair and face details also without an
                    // extra, since headphones cover the crown and glasses a freckle.
                    outfit={withItem(tryOnBase(current, slot), slot, item)}
                    state={{ mood: 'onTrack' }}
                    width={tile - 4}
                    crop={tileCrop(slot, tryOnBase(current, slot))}
                    animated={false}
                  />
                  {item === null ? (
                    <View className="absolute inset-x-0 bottom-1 items-center">
                      <View className="rounded-full bg-surface px-1.5">
                        <Text variant="micro" className="text-muted">
                          {label}
                        </Text>
                      </View>
                    </View>
                  ) : null}
                  {selected ? (
                    <View className="absolute right-1 top-1 h-5 w-5 items-center justify-center rounded-full bg-pandan">
                      <Icon set="ui" name="check" size={12} tintColor={colors.onPandan} />
                    </View>
                  ) : locked ? (
                    <View className="absolute right-1 top-1" pointerEvents="none">
                      <Badge tone="kaya" size="sm">
                        {t('pro')}
                      </Badge>
                    </View>
                  ) : null}
                </Tappable>
              )
            })}
        </View>
      </Card>
    </Screen>
  )
}
