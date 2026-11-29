import { format } from 'date-fns/format'
import { parseISO } from 'date-fns/parseISO'
import { useLocalSearchParams } from 'expo-router'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'

import {
  type ActivitySession,
  dateKey,
  useActivitySession,
  useDeleteActivitySession,
  useSaveManualActivity,
} from '@/data'
import { duration } from '@/features/activity/format'
import { estimateActivityKcal, MANUAL_KINDS, MAX_MANUAL_KCAL } from '@/features/activity/manual'
import {
  asWorkoutKind,
  type WorkoutKind,
  workoutIcon,
  workoutKindKey,
} from '@/features/activity/workoutKind'
import { clockOf, instantOn } from '@/features/logging/when'
import { useDeleteConfirm, useEnergyBody, WheelSheet } from '@/features/workouts'
import { uuid } from '@/features/workouts/model'
import { UnitWheel } from '@/features/workouts/RestSheet'
import { WhenSheet } from '@/features/workouts/WhenSheet'
import { WorkoutUnavailable } from '@/features/workouts/WorkoutForm'
import { datePattern } from '@/lib/dates'
import { useBack } from '@/lib/navigation'
import { useOnline } from '@/lib/online'
import {
  AppBar,
  Button,
  Card,
  cn,
  Icon,
  ListRow,
  Screen,
  Squish,
  Tappable,
  Text,
  TextField,
  useToast,
  type WheelOption,
} from '@/ui'

const MINUTE_S = 60
const DEFAULT_DURATION_S = 30 * MINUTE_S

/**
 * Adding an activity after the fact, or editing one added that way.
 *
 * For whoever the health store never saw: no watch, Health not connected, the
 * phone in the bag at badminton. The person says what it was, when, for how
 * long, and what it burned; the calories extend that day's budget as the
 * store's own active energy does (`94_manual_activity.sql`).
 *
 * `date` is the day Today was showing, so the add button on a past day adds to
 * that day. `id` opens an existing one, which is where a typed-in activity's
 * row on Today leads: it has nothing a workout page could add, and everything
 * here can be changed.
 */
export default function AddActivityScreen() {
  const { id, date } = useLocalSearchParams<{ id?: string; date?: string }>()
  const existing = useActivitySession(id)

  if (id) {
    if (!existing.data) {
      return (
        <WorkoutUnavailable
          state={existing.isPending ? 'loading' : existing.isError ? 'unreachable' : 'missing'}
          fallback="/today"
          icon={{ set: 'body', name: 'stopwatch' }}
        />
      )
    }
    return <ActivityForm key={existing.data.id} session={existing.data} />
  }
  return (
    <ActivityForm date={date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : dateKey(new Date())} />
  )
}

/** Half an hour before now on `date`, on a five-minute mark, kept on that day and never later than now. */
function defaultStart(date: string): number {
  const now = Date.now()
  const back = new Date(now - DEFAULT_DURATION_S * 1000)
  back.setMinutes(back.getMinutes() - (back.getMinutes() % 5), 0, 0)
  const onDay = Date.parse(instantOn(date, clockOf(back.toISOString())))
  if (dateKey(new Date(onDay)) !== date) return parseISO(date).getTime()
  return Math.min(onDay, now)
}

function ActivityForm({ session, date }: { session?: ActivitySession; date?: string }) {
  const { t } = useTranslation(['activity', 'common'])
  const goBack = useBack('/today')
  const toast = useToast()
  const body = useEnergyBody()
  const save = useSaveManualActivity()
  const remove = useDeleteActivitySession()
  const online = useOnline()

  const [kind, setKind] = useState<WorkoutKind | null>(session ? asWorkoutKind(session.kind) : null)
  const [startedAt, setStartedAt] = useState(() =>
    session ? Date.parse(session.startedAt) : defaultStart(date ?? dateKey(new Date())),
  )
  const [durationS, setDurationS] = useState(session?.durationS ?? DEFAULT_DURATION_S)
  const [kcal, setKcal] = useState(session ? String(session.activeKcal) : '')
  const [picking, setPicking] = useState<'start' | 'duration' | null>(null)
  const [choosing, setChoosing] = useState(false)

  const estimate = kind ? estimateActivityKcal(kind, durationS, body) : null
  const figure = Number(kcal)
  const valid = kind !== null && kcal !== '' && figure > 0 && figure <= MAX_MANUAL_KCAL

  const [deleting, setDeleting] = useState<ActivitySession | null>(null)
  const confirmDelete = useDeleteConfirm({
    item: deleting ?? session,
    title: t('activity:manual.deleteTitle'),
    description: t('activity:manual.deleteBody'),
    remove: (gone) => remove.mutateAsync(gone.id),
    hold: setDeleting,
    failed: t('common:offline.unreachableTitle'),
    done: goBack,
  })

  const submit = () => {
    if (!valid || !kind) return
    // Offline the save would pause rather than fail, and the button spin with
    // no way out; nothing here is lost by saying so and staying.
    if (!online) {
      toast.show({ title: t('common:offline.title'), tone: 'error' })
      return
    }
    const day = dateKey(new Date(startedAt))
    save.mutate(
      {
        id: session?.id ?? uuid(),
        kind,
        startedAt: new Date(startedAt).toISOString(),
        durationS,
        kcal: Math.round(figure),
        date: day,
        previousDate: session?.date,
      },
      {
        onSuccess: () => {
          toast.show({
            title: session ? t('activity:manual.saved') : t('activity:manual.added'),
            tone: 'success',
            icon: workoutIcon(kind),
          })
          goBack()
        },
        onError: () => toast.show({ title: t('activity:manual.failed'), tone: 'error' }),
      },
    )
  }

  const when = format(startedAt, `${datePattern('weekdayDayMonth')}, ${datePattern('time')}`)

  return (
    <Screen
      header={
        <AppBar
          title={session ? t('activity:manual.edit') : t('activity:manual.add')}
          onBack={goBack}
          backLabel={t('common:action.back')}
          action={session ? confirmDelete.button(t('activity:manual.delete')) : undefined}
        />
      }
      footer={
        <Button fullWidth loading={save.isPending} disabled={!valid} onPress={submit}>
          {session ? t('activity:manual.saveEdit') : t('activity:manual.save')}
        </Button>
      }
    >
      {/* The grid is the first question and the tallest thing here, so once
          it is answered it folds to the one tile chosen, and the time and the
          calories, which are what the page is for, come up under the thumb. */}
      {kind === null || choosing ? (
        <Card title={t('activity:manual.kinds')}>
          <KindGrid
            value={kind}
            onChange={(next) => {
              setKind(next)
              setChoosing(false)
            }}
          />
        </Card>
      ) : (
        <Card title={t('activity:manual.kinds')} contentClassName="gap-0">
          <ListRow
            title={t(workoutKindKey(kind))}
            leading={<Icon {...workoutIcon(kind)} size={36} />}
            onPress={() => setChoosing(true)}
            divider={false}
          />
        </Card>
      )}

      <Card contentClassName="gap-0">
        <ListRow
          title={t('activity:manual.start')}
          subtitle={when}
          onPress={() => setPicking('start')}
        />
        <ListRow
          title={t('activity:manual.duration')}
          subtitle={duration(durationS)}
          onPress={() => setPicking('duration')}
          divider={false}
        />
      </Card>

      <Card contentClassName="gap-2">
        <TextField
          label={t('activity:manual.calories')}
          value={kcal}
          // Held to the ceiling as it is typed, as a set's weight is held to its
          // column: a fifth digit is a typo, not a marathon.
          onChangeText={(next) => {
            const digits = next.replace(/[^0-9]/g, '').slice(0, 4)
            setKcal(digits === '' ? '' : String(Math.min(MAX_MANUAL_KCAL, Number(digits))))
          }}
          keyboardType="number-pad"
          maxLength={4}
          placeholder="0"
          rightSlot={
            <Text variant="label" className="pr-3 text-muted">
              {t('common:unit.kcal')}
            </Text>
          }
          inputClassName="font-display text-hibiscus-ink"
        />
        {/* Only once there is a kind and a weight to price it from, and only
            while the field does not already say it. */}
        {estimate !== null && estimate > 0 && String(estimate) !== kcal ? (
          <Tappable
            accessibilityRole="button"
            onPress={() => setKcal(String(estimate))}
            className="self-start py-1"
            hitSlop={8}
          >
            <Text variant="label" className="text-pandan-ink">
              {t('activity:manual.estimate', { kcal: estimate.toLocaleString() })}
            </Text>
          </Tappable>
        ) : null}
      </Card>

      <WhenSheet
        visible={picking === 'start'}
        title={t('activity:manual.start')}
        value={startedAt}
        onClose={() => setPicking(null)}
        onPick={setStartedAt}
      />
      <DurationSheet
        visible={picking === 'duration'}
        value={durationS}
        onClose={() => setPicking(null)}
        onPick={setDurationS}
      />
      {confirmDelete.dialog}
    </Screen>
  )
}

/**
 * Every kind, as the drawing it has on Today's row, four to a line. Tapped
 * rather than scrolled: a row that scrolled sideways hid most of them, and the
 * one somebody wanted was always off the edge.
 */
function KindGrid({
  value,
  onChange,
}: {
  value: WorkoutKind | null
  onChange: (kind: WorkoutKind) => void
}) {
  const { t } = useTranslation(['activity'])
  const rows = useMemo(() => {
    const out: WorkoutKind[][] = []
    for (let i = 0; i < MANUAL_KINDS.length; i += 4) out.push(MANUAL_KINDS.slice(i, i + 4))
    return out
  }, [])

  return (
    <View className="gap-2" accessibilityRole="radiogroup">
      {rows.map((row) => (
        <View key={row.join()} className="flex-row gap-2">
          {row.map((kind) => {
            const selected = kind === value
            const label = t(workoutKindKey(kind))
            return (
              <Squish
                key={kind}
                depth={selected ? 4 : 3}
                radius={16}
                containerClassName="flex-1"
                slabClassName={selected ? 'bg-pandan-soft-line' : 'bg-line'}
                className={cn(
                  'items-center gap-1 border-[3px] px-1 py-2.5',
                  selected ? 'border-pandan bg-pandan-soft' : 'border-line bg-canvas',
                )}
                onPress={() => onChange(kind)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={label}
              >
                <Icon {...workoutIcon(kind)} size={32} />
                <Text
                  variant="meta"
                  className={cn('text-ink', selected && 'text-pandan-ink')}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {label}
                </Text>
              </Squish>
            )
          })}
          {/* Spacers, so a short last line keeps the tiles the width of the rest. */}
          {SPACERS.slice(row.length).map((slot) => (
            <View key={slot} className="flex-1" />
          ))}
        </View>
      ))}
    </View>
  )
}

/** One name per column of the grid, keying the spacers a short last line needs. */
const SPACERS = ['a', 'b', 'c', 'd']

const HOURS: WheelOption[] = Array.from({ length: 13 }, (_, h) => ({
  value: String(h),
  label: String(h),
}))
const MINUTES: WheelOption[] = Array.from({ length: 12 }, (_, i) => ({
  value: String(i * 5),
  label: String(i * 5).padStart(2, '0'),
}))

/** Hours and minutes on wheels, five minutes at a time, as the rest timer's are. */
function DurationSheet({
  visible,
  value,
  onClose,
  onPick,
}: {
  visible: boolean
  value: number
  onClose: () => void
  onPick: (seconds: number) => void
}) {
  const { t } = useTranslation('activity')
  const [h, setH] = useState(0)
  const [m, setM] = useState(30)

  return (
    <WheelSheet
      visible={visible}
      title={t('manual.duration')}
      onOpen={() => {
        const minutes = Math.round(value / MINUTE_S)
        setH(Math.min(12, Math.floor(minutes / 60)))
        setM((minutes % 60) - ((minutes % 60) % 5))
      }}
      onClose={onClose}
      // Never nothing: zero hours and zero minutes is five minutes.
      onDone={() => onPick(Math.max(5, h * 60 + m) * MINUTE_S)}
    >
      <View className="flex-row gap-2">
        <UnitWheel
          unit={t('manual.hours')}
          options={HOURS}
          value={String(h)}
          onChange={(next) => setH(Number(next))}
          accessibilityLabel={t('manual.duration')}
        />
        <UnitWheel
          unit={t('manual.minutes')}
          options={MINUTES}
          value={String(m)}
          onChange={(next) => setM(Number(next))}
          accessibilityLabel={t('manual.duration')}
        />
      </View>
    </WheelSheet>
  )
}
