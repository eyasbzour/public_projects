package app.daftar.timecard

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.io.File

/**
 * Home-screen widget: who is on the clock, from the snapshot the app leaves in its own
 * files (widget-state.json, written by lib/widget.ts on every clock change). The widget
 * cannot read the notebook itself; tapping it opens the app, where clocking happens.
 */
class DaftarWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        for (id in ids) updateWidget(context, manager, id)
    }

    companion object {
        fun updateAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, DaftarWidgetProvider::class.java))
            for (id in ids) updateWidget(context, manager, id)
        }

        private fun updateWidget(context: Context, manager: AppWidgetManager, id: Int) {
            val views = RemoteViews(context.packageName, R.layout.widget_daftar)
            var count = 0
            var lines = ""
            try {
                val file = File(context.filesDir, "widget-state.json")
                if (file.exists()) {
                    val arr = JSONObject(file.readText()).optJSONArray("onClock")
                    if (arr != null) {
                        count = arr.length()
                        val sb = StringBuilder()
                        for (i in 0 until minOf(count, 4)) {
                            val o = arr.optJSONObject(i) ?: continue
                            if (sb.isNotEmpty()) sb.append("\n")
                            sb.append("• ").append(o.optString("name")).append(" · ").append(o.optString("since"))
                        }
                        if (count > 4) sb.append("\n+").append(count - 4).append(" more")
                        lines = sb.toString()
                    }
                }
            } catch (e: Exception) {
                count = 0
                lines = ""
            }
            views.setTextViewText(R.id.widget_title, "Daftar")
            views.setTextViewText(
                R.id.widget_sub,
                when (count) {
                    0 -> "No one on the clock"
                    1 -> "1 on the clock"
                    else -> "$count on the clock"
                }
            )
            views.setTextViewText(R.id.widget_lines, lines)
            views.setViewVisibility(R.id.widget_lines, if (lines.isEmpty()) View.GONE else View.VISIBLE)
            val open = Intent(context, MainActivity::class.java)
            val pi = PendingIntent.getActivity(
                context, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widget_root, pi)
            manager.updateAppWidget(id, views)
        }
    }
}
