package com.thesis.mobile.data

import android.content.Context
import com.google.android.gms.auth.blockstore.Blockstore
import com.google.android.gms.auth.blockstore.DeleteBytesRequest
import com.google.android.gms.auth.blockstore.RetrieveBytesRequest
import com.google.android.gms.auth.blockstore.StoreBytesData
import com.thesis.mobile.model.RecoveryCode
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeout

/**
 * The recovery code in the phone's own backup (Google Block Store), so a reinstall or a new phone gets it back with
 * nothing to type. Phones without Google Play services have none: every call then fails, and the code shown in You
 * is the only copy.
 */
class BlockStoreBackup(context: Context) : CodeBackup {
    private val client = Blockstore.getClient(context.applicationContext)

    /** The code in the backup, or null when there is none. Throws when the backup cannot be read. */
    override suspend fun load(): String? = withTimeout(TIMEOUT_MS) {
        val request = RetrieveBytesRequest.Builder().setKeys(listOf(KEY)).build()
        val bytes = client.retrieveBytes(request).await().blockstoreDataMap[KEY]?.bytes
        bytes?.let { RecoveryCode.normalize(String(it, Charsets.UTF_8)) }
    }

    /** Puts [code] in the backup. Throws when it cannot. */
    override suspend fun save(code: String) {
        withTimeout(TIMEOUT_MS) {
            client.storeBytes(
                StoreBytesData.Builder()
                    .setKey(KEY)
                    .setBytes(code.toByteArray(Charsets.UTF_8))
                    .setShouldBackupToCloud(true)
                    .build()
            ).await()
        }
    }

    override suspend fun delete() {
        withTimeout(TIMEOUT_MS) {
            client.deleteBytes(DeleteBytesRequest.Builder().setKeys(listOf(KEY)).build()).await()
        }
    }

    private companion object {
        const val KEY = "com.thesis.mobile.recovery_code"
        const val TIMEOUT_MS = 6_000L
    }
}
