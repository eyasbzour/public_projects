package app.daftar.timecard

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.widget.Toast
import org.json.JSONObject
import java.io.File

/**
 * Every tap on a widget row lands here, as daftar://person/<id>, daftar://out/<shift> or
 * daftar://undo/<shift>. It shows nothing (but a message when a tap could not be saved) and is gone at once. An activity rather than a broadcast
 * because the rows of a scrolling list share one PendingIntent, and a person's page needs an activity.
 */
class WidgetTapActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val uri = intent.data
        val saved = when (uri?.host) {
            OUT -> WidgetOuts.set(this, uri.lastPathSegment!!, System.currentTimeMillis())
            UNDO -> WidgetOuts.set(this, uri.lastPathSegment!!, null)
            // App.tsx opens the page from the link; with no link (a blank line) the app just opens
            else -> {
                startActivity(Intent(Intent.ACTION_VIEW, uri, this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                true
            }
        }
        if (!saved) {
            val failed = DaftarWidgetProvider.words(this).optString("failed").ifEmpty { "Couldn't save that. Open Daftar to do it there." }
            Toast.makeText(applicationContext, failed, Toast.LENGTH_LONG).show()
        }
        if (uri?.host == OUT || uri?.host == UNDO) DaftarWidgetProvider.updateAll(this)
        finish()
    }

    companion object {
        const val PERSON = "person"
        const val OUT = "out"
        const val UNDO = "undo"
        fun link(what: String, id: String): Uri = Uri.Builder().scheme("daftar").authority(what).appendPath(id).build()
    }
}

/**
 * Shifts clocked out on the widget and when (shift id to epoch milliseconds), waiting for the app:
 * only it can write the notebook, so it applies and deletes this file when it opens (lib/background.ts).
 */
object WidgetOuts {
    private fun file(context: Context) = File(context.filesDir, CapWorkerLogic.FILE_WIDGET_OUTS)

    /** Throws when there is a file and it can't be read. */
    private fun load(context: Context): Map<String, Long> {
        if (!file(context).exists()) return emptyMap()
        val json = JSONObject(file(context).readText())
        return json.keys().asSequence().associateWith { json.getLong(it) }
    }

    /** What is waiting. A damaged file shows as nothing: the app says so when it opens. */
    @JvmStatic
    fun read(context: Context): Map<String, Long> = try { load(context) } catch (e: Exception) { emptyMap() }

    /** Clocks a shift out at `at`, or takes that back with null. False when it could not be saved: nothing changed then. */
    fun set(context: Context, shift: String, at: Long?): Boolean {
        val outs = try { load(context).toMutableMap() } catch (e: Exception) { return false }
        if (at == null) outs.remove(shift) else outs[shift] = at
        return NotebookPlugin.replace(file(context), JSONObject(outs as Map<*, *>).toString())
    }
}
