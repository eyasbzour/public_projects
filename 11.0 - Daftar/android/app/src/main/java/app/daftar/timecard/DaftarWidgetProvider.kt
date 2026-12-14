package app.daftar.timecard

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import androidx.core.widget.RemoteViewsCompat
import org.json.JSONObject
import java.io.File
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId

private data class Shift(val id: String, val empId: String, val name: String, val since: String)

/**
 * Home-screen widget: who is on the clock, from the snapshot the app leaves in its own
 * files (widget-state.json, written by the app in lib/widget.ts on clock changes and by
 * the background worker (CapWorker) on its checks). The widget cannot read or write the
 * notebook itself: a name opens the person's page, and Out leaves a note for the app ([WidgetOuts]),
 * which the row shows with an Undo until the next check or until the app opens. It is drawn as a page of the
 * ledger in the app's icon, a taller widget has more lines, and names past the last line scroll.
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

        /** The snapshot the app left, with the widget's wording in the app's language. */
        fun words(context: Context): JSONObject = try {
            JSONObject(File(context.filesDir, CapWorkerLogic.FILE_WIDGET_STATE).readText())
        } catch (e: Exception) {
            JSONObject() // the app has not been opened yet
        }

        private fun updateWidget(context: Context, manager: AppWidgetManager, id: Int) {
            val views = RemoteViews(context.packageName, R.layout.widget_daftar)
            var onClock = emptyList<Shift>()
            val words = words(context)
            // Localized patterns ({n} unsubstituted); empty = English fallback (snapshots from before each was added).
            fun word(key: String, english: String) = words.optString(key).ifEmpty { english }
            words.optJSONArray("onClock")?.let { arr ->
                onClock = (0 until arr.length()).mapNotNull { arr.optJSONObject(it) }
                    .map { Shift(it.optString("id"), it.optString("empId"), it.optString("name"), it.optString("since")) }
            }
            val outs = WidgetOuts.read(context)
            val still = onClock.count { it.id !in outs }
            views.setTextViewText(
                R.id.widget_sub,
                if (still == 0) word("subNone", "No one on the clock") else word("subMany", "{n} on the clock").replace("{n}", still.toString())
            )
            // the app's language, which can differ from the phone's, is the one its wording came in
            val rtl = words.optString("subNone").any { Character.getDirectionality(it) == Character.DIRECTIONALITY_RIGHT_TO_LEFT_ARABIC }
            views.setInt(R.id.widget_root, "setLayoutDirection", if (rtl) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR)

            val fit = rowsThatFit(context, manager, id)
            val scrolls = onClock.size > fit
            val tapped = Intent(context, WidgetTapActivity::class.java)
            /** One shift with its button, or a blank line. Rows of a list fill in the list's one tap; others have their own. */
            fun row(shift: Shift?) = RemoteViews(context.packageName, R.layout.widget_row).apply {
                if (shift == null || shift.id.isEmpty()) { // blank, or a snapshot from before rows could be tapped
                    setTextViewText(R.id.widget_row_name, shift?.name ?: "")
                    setTextViewText(R.id.widget_row_since, shift?.since ?: "")
                    setTextViewText(R.id.widget_row_button, "")
                    if (scrolls) setOnClickFillInIntent(R.id.widget_row, Intent())
                    return@apply
                }
                fun onTap(view: Int, link: Uri) {
                    if (scrolls) setOnClickFillInIntent(view, Intent().setData(link))
                    else setOnClickPendingIntent(view, PendingIntent.getActivity(context, 0, Intent(tapped).setData(link), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
                }
                val outAt = outs[shift.id]
                val out = word("out", "Out")
                val button = if (outAt == null) out else word("undo", "Undo")
                val time = outAt?.let { CapWorkerLogic.displayTime(LocalDateTime.ofInstant(Instant.ofEpochMilli(it), ZoneId.systemDefault()).toLocalTime(), words.optString("am"), words.optString("pm")) }
                setTextViewText(R.id.widget_row_name, shift.name)
                setTextColor(R.id.widget_row_name, context.getColor(if (outAt == null) R.color.widget_text else R.color.widget_muted))
                setTextViewText(R.id.widget_row_since, if (time == null) shift.since else "$out $time")
                setTextViewText(R.id.widget_row_button, button)
                setContentDescription(R.id.widget_row_button, "$button, ${shift.name}")
                onTap(R.id.widget_row, WidgetTapActivity.link(WidgetTapActivity.PERSON, shift.empId))
                onTap(R.id.widget_row_button, WidgetTapActivity.link(if (outAt == null) WidgetTapActivity.OUT else WidgetTapActivity.UNDO, shift.id))
            }
            views.setViewVisibility(R.id.widget_rows, if (scrolls) View.GONE else View.VISIBLE)
            views.setViewVisibility(R.id.widget_list, if (scrolls) View.VISIBLE else View.GONE)
            views.removeAllViews(R.id.widget_rows)
            if (scrolls) {
                val items = RemoteViewsCompat.RemoteCollectionItems.Builder().setViewTypeCount(1)
                onClock.forEachIndexed { i, shift -> items.addItem(i.toLong(), row(shift)) }
                RemoteViewsCompat.setRemoteAdapter(context, views, id, R.id.widget_list, items.build())
                val mutable = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0 // rows fill in their link
                views.setPendingIntentTemplate(R.id.widget_list, PendingIntent.getActivity(context, 1, tapped, PendingIntent.FLAG_UPDATE_CURRENT or mutable))
            } else {
                // blank lines to one past the last, so the ruling runs off the page
                for (i in 0..fit) views.addView(R.id.widget_rows, row(onClock.getOrNull(i)))
            }
            val pi = PendingIntent.getActivity(
                context, 0, Intent(context, MainActivity::class.java),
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
            return (room / res.getDimension(R.dimen.widget_row_height)).toInt().coerceIn(1, 12)
        }
    }
}
