package app.daftar.timecard

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.io.File

/**
 * Home-screen widget: who is on the clock, from the snapshot the app leaves in its own
 * files (widget-state.json, written by the app in lib/widget.ts on clock changes and by
 * the background worker (CapWorker) on its checks). The widget cannot read the notebook
 * itself; tapping it opens the app, where clocking happens. It is drawn as a page of the
 * ledger in the app's icon, and a taller widget has more lines.
 */
class DaftarWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        for (id in ids) updateWidget(context, manager, id)
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
        updateWidget(context, manager, id) // resized: another number of lines fits
    }

    companion object {
        fun updateAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, DaftarWidgetProvider::class.java))
            for (id in ids) updateWidget(context, manager, id)
        }

        private fun updateWidget(context: Context, manager: AppWidgetManager, id: Int) {
            val views = RemoteViews(context.packageName, R.layout.widget_daftar)
            var onClock = emptyList<Pair<String, String>>() // name, since
            // Localized patterns ({n} unsubstituted); empty = English fallback below (pre-localization snapshots).
            var subNone = ""
            var subMany = ""
            var subMore = ""
            try {
                val file = File(context.filesDir, CapWorkerLogic.FILE_WIDGET_STATE)
                if (file.exists()) {
                    val snap = JSONObject(file.readText())
                    subNone = snap.optString("subNone", "")
                    subMany = snap.optString("subMany", "")
                    subMore = snap.optString("subMore", "")
                    val arr = snap.optJSONArray("onClock")
                    if (arr != null) {
                        onClock = (0 until arr.length()).mapNotNull { arr.optJSONObject(it) }
                            .map { it.optString("name") to it.optString("since") }
                    }
                }
            } catch (e: Exception) {
                onClock = emptyList()
            }
            views.setTextViewText(
                R.id.widget_sub,
                when (onClock.size) {
                    0 -> subNone.ifEmpty { "No one on the clock" }
                    else -> subMany.ifEmpty { "{n} on the clock" }.replace("{n}", onClock.size.toString())
                }
            )
            // the app's language, which can differ from the phone's, is the one its wording came in
            val rtl = subNone.any { Character.getDirectionality(it) == Character.DIRECTIONALITY_RIGHT_TO_LEFT_ARABIC }
            views.setInt(R.id.widget_root, "setLayoutDirection", if (rtl) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR)

            val fit = rowsThatFit(context, manager, id)
            val shown = if (onClock.size > fit) onClock.take(fit - 1) else onClock
            val lines = shown.toMutableList()
            if (shown.size < onClock.size) {
                lines += subMore.ifEmpty { "+{n} more" }.replace("{n}", (onClock.size - shown.size).toString()) to ""
            }
            while (lines.size <= fit) lines += "" to "" // one past the last, so the ruling runs off the page
            views.removeAllViews(R.id.widget_rows)
            for ((name, since) in lines) {
                val row = RemoteViews(context.packageName, R.layout.widget_row)
                row.setTextViewText(R.id.widget_row_name, name)
                row.setTextViewText(R.id.widget_row_since, since)
                views.addView(R.id.widget_rows, row)
            }
            val open = Intent(context, MainActivity::class.java)
            val pi = PendingIntent.getActivity(
                context, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widget_root, pi)
            manager.updateAppWidget(id, views)
        }

        /** How many lines the widget has room for at its present size, upright. */
        private fun rowsThatFit(context: Context, manager: AppWidgetManager, id: Int): Int {
            val res = context.resources
            val height = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT) * res.displayMetrics.density
            val room = height - res.getDimension(R.dimen.widget_header_height) - res.getDimension(R.dimen.widget_bottom)
            return (room / res.getDimension(R.dimen.widget_row_height)).toInt().coerceIn(2, 12)
        }
    }
}
