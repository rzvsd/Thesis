package com.thesis.mobile.offline

import android.content.Context
import com.thesis.mobile.ui.shell.NoteShelf
import com.thesis.mobile.ui.shell.UnsentNote

/** The notes that wait on this phone, one entry per note, in a file of their own that is written on every change. */
class UnsentNotesStore(context: Context) : NoteShelf {
    private val prefs = context.applicationContext.getSharedPreferences("thesis_unsent_notes", Context.MODE_PRIVATE)

    override fun load(): List<UnsentNote> = prefs.all.values.mapNotNull { (it as? String)?.let(UnsentNote::fromJson) }

    override fun put(note: UnsentNote) = prefs.edit().putString(note.key, note.toJson()).apply()

    override fun remove(key: String) = prefs.edit().remove(key).apply()

    override fun clear() {
        // On disk before the person is told that everything is deleted.
        prefs.edit().clear().commit()
    }
}
