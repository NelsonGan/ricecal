package expo.modules.ricecalwidgets

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.os.Bundle

/**
 * The receivers the system talks to, one class per widget because the system keys a
 * widget on its receiver. Everything about what goes in one is in `WidgetArtist`.
 */
abstract class RiceCalWidgetProvider(private val kind: WidgetKind) : AppWidgetProvider() {
  final override fun onUpdate(
    context: Context,
    manager: AppWidgetManager,
    appWidgetIds: IntArray,
  ) {
    WidgetStore.draw(context, manager, kind, appWidgetIds)

    // The other end of `MidnightReceiver`. This is the callback a newly placed
    // widget and a rebooted phone both produce, and both are moments where
    // there may be no alarm booked at all: the app itself books one whenever
    // it publishes, but a widget can be added to a home screen months after
    // anybody last opened RiceCal.
    WidgetStore.scheduleRollover(context)
  }

  /** The launcher has said how large this one is, or changed its mind. */
  final override fun onAppWidgetOptionsChanged(
    context: Context,
    manager: AppWidgetManager,
    appWidgetId: Int,
    newOptions: Bundle?,
  ) = WidgetStore.draw(context, manager, kind, intArrayOf(appWidgetId))
}

class KcalWidgetProvider : RiceCalWidgetProvider(WidgetKind.KCAL)

class WaterWidgetProvider : RiceCalWidgetProvider(WidgetKind.WATER)

class WeightWidgetProvider : RiceCalWidgetProvider(WidgetKind.WEIGHT)

class DayWidgetProvider : RiceCalWidgetProvider(WidgetKind.DAY)

class QuickLogWidgetProvider : RiceCalWidgetProvider(WidgetKind.QUICK_LOG)

class TodayWidgetProvider : RiceCalWidgetProvider(WidgetKind.TODAY)

class BowlWidgetProvider : RiceCalWidgetProvider(WidgetKind.BOWL)

class MacrosWidgetProvider : RiceCalWidgetProvider(WidgetKind.MACROS)

class StreakWidgetProvider : RiceCalWidgetProvider(WidgetKind.STREAK)

class RhythmWidgetProvider : RiceCalWidgetProvider(WidgetKind.RHYTHM)

class PlateWidgetProvider : RiceCalWidgetProvider(WidgetKind.PLATE)

class CalendarWidgetProvider : RiceCalWidgetProvider(WidgetKind.CALENDAR)
