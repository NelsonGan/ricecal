import { format } from 'date-fns/format'
import { parseISO } from 'date-fns/parseISO'
import { useLocalSearchParams } from 'expo-router'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'
import {
  type ActivitySession,
  dateKey,
  useActivitySession,
  useDeleteActivitySession,
  useSaveManualActivity,
} from '@/data'
import { ActivityKindSheet } from '@/features/activity/ActivityKindSheet'
import { duration } from '@/features/activity/format'
import { estimateActivityKcal, MAX_MANUAL_KCAL } from '@/features/activity/manual'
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
import { unavailableState, WorkoutUnavailable } from '@/features/workouts/WorkoutForm'
import { datePattern } from '@/lib/dates'
import { energyText, fromEnergy, toEnergy, useEnergyDraft } from '@/lib/energy'
import { useBack } from '@/lib/navigation'
import { useOnline } from '@/lib/online'
import {
  AppBar,
  Button,
  Card,
  Icon,
  ListRow,
  Screen,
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
  // Held here, above the query, while a delete runs: the delete drops the
  // query, and the form (with its closing dialog) would give way to an empty
  // page and a refetch of what was just deleted before the page had gone.
  const [deleting, setDeleting] = useState<ActivitySession | null>(null)
  const session = deleting ?? existing.data

  if (id) {
    if (!session) {
      return (
        <WorkoutUnavailable
          state={unavailableState(existing)}
          fallback="/today"
          icon={{ set: 'body', name: 'stopwatch' }}
        />
      )
    }
    return <ActivityForm key={session.id} session={session} hold={setDeleting} />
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

function ActivityForm({
  session,
  date,
  hold,
}: {
  session?: ActivitySession
  date?: string
  /** Keeps the page's row while it is deleted; see `AddActivityScreen`. */
  hold?: (session: ActivitySession | null) => void
}) {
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
  const [kcal, setKcal] = useState(session ? String(toEnergy(session.activeKcal)) : '')
  useEnergyDraft((inNewUnit) => setKcal(inNewUnit))
  const [picking, setPicking] = useState<'kind' | 'start' | 'duration' | null>(null)
  // Minted once for the page, not per tap: a save that landed but whose reply
  // was lost, tapped again, must land on the same row rather than add a second
  // activity and count its calories twice.
  const [id] = useState(() => session?.id ?? uuid())
  // Set in the same tick as the tap, which `save.isPending` is not: two taps
  // before the button re-renders sent two saves.
  const sending = useRef(false)

  const estimate = kind ? estimateActivityKcal(kind, durationS, body) : null
  // Typed in the unit the app shows; kept in kilocalories.
  const figure = Math.round(fromEnergy(Number(kcal)))
  const most = toEnergy(MAX_MANUAL_KCAL)
  const valid = kind !== null && kcal !== '' && figure > 0 && figure <= MAX_MANUAL_KCAL

  const confirmDelete = useDeleteConfirm({
    item: session,
    title: t('activity:manual.deleteTitle'),
    description: t('activity:manual.deleteBody'),
    remove: (gone) => remove.mutateAsync(gone.id),
    hold: (held) => hold?.(held),
    failed: t('common:offline.unreachableTitle'),
    done: goBack,
  })

  const submit = () => {
    if (!valid || !kind || sending.current) return
    // Offline the save would pause rather than fail, and the button spin with
    // no way out; nothing here is lost by saying so and staying.
    if (!online) {
      toast.show({ title: t('common:offline.title'), tone: 'error' })
      return
    }
    // An edit that left the start alone keeps its day: worked out again on a
    // phone in another timezone, the same instant can fall on another date.
    const day =
      session && Date.parse(session.startedAt) === startedAt
        ? session.date
        : dateKey(new Date(startedAt))
    sending.current = true
    save.mutate(
      {
        id,
        kind,
        startedAt: new Date(startedAt).toISOString(),
        durationS,
        kcal: figure,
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
        onSettled: () => {
          sending.current = false
        },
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
      {/* One row, like the start and the length under it; the list of every
          kind opens over the page. Nothing is picked for a new one, so the
          row asks. */}
      <Card title={t('activity:manual.kinds')} contentClassName="gap-0">
        <ListRow
          title={kind ? t(workoutKindKey(kind)) : t('activity:manual.choose')}
          leading={kind ? <Icon {...workoutIcon(kind)} size={36} /> : undefined}
          onPress={() => setPicking('kind')}
          divider={false}
        />
      </Card>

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
            const digits = next.replace(/[^0-9]/g, '').slice(0, String(most).length)
            setKcal(digits === '' ? '' : String(Math.min(most, Number(digits))))
          }}
          keyboardType="number-pad"
          maxLength={String(most).length}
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
        {estimate !== null && estimate > 0 && String(toEnergy(estimate)) !== kcal ? (
          <Tappable
            accessibilityRole="button"
            onPress={() => setKcal(String(toEnergy(estimate)))}
            className="self-start py-1"
            hitSlop={8}
          >
            <Text variant="label" className="text-pandan-ink">
              {t('activity:manual.estimate', { kcal: energyText(estimate) })}
            </Text>
          </Tappable>
        ) : null}
      </Card>

      <ActivityKindSheet
        visible={picking === 'kind'}
        value={kind}
        onClose={() => setPicking(null)}
        onPick={setKind}
      />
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
          accessibilityLabel={t('manual.hoursLabel')}
        />
        <UnitWheel
          unit={t('manual.minutes')}
          options={MINUTES}
          value={String(m)}
          onChange={(next) => setM(Number(next))}
          accessibilityLabel={t('manual.minutesLabel')}
        />
      </View>
    </WheelSheet>
  )
}
