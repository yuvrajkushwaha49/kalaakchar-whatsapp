package com.pragatiai.pragati_ai

import android.content.Context
import android.os.PowerManager
import android.util.Log
import org.json.JSONException
import org.json.JSONObject
import org.unifiedpush.android.connector.FailedReason
import org.unifiedpush.android.connector.PushService
import org.unifiedpush.android.connector.data.PushEndpoint
import org.unifiedpush.android.connector.data.PushMessage
import java.util.concurrent.Executors

/**
 * Receives the backend's Web Push messages through Google Play services.
 * It runs without Flutter, so notifications arrive while the app is closed.
 */
class PushReceiver : PushService() {

    override fun onNewEndpoint(endpoint: PushEndpoint, instance: String) {
        val keys = endpoint.pubKeySet ?: return
        val body = JSONObject().put(
            "subscription",
            JSONObject()
                .put("endpoint", endpoint.url)
                .put("keys", JSONObject().put("p256dh", keys.pubKey).put("auth", keys.auth)),
        )
        inBackground { context, account ->
            val status = account.request("POST", "/notifications/push-subscribe", body.toString())
            if (status !in 200..299) Log.w(TAG, "The server didn't save this phone: $status")
            PushAccount.prefs(context).edit().putBoolean("ready", status in 200..299).apply()
        }
    }

    override fun onMessage(message: PushMessage, instance: String) {
        if (!message.decrypted) return
        val data = try {
            JSONObject(String(message.content))
        } catch (_: JSONException) {
            return
        }
        val chatId = CHAT_TAG.find(data.optString("tag"))?.groupValues?.get(1)?.toIntOrNull()
        inBackground { context, account ->
            if (chatId == null) {
                Notifications.showUpdate(context, data)
            } else if (chatId != MainActivity.visibleChat) {
                // The backend tells the whole business about every chat, but agents may only see their own.
                val status = if (account.isAgent) account.request("GET", "/whatsapp/conversations/$chatId") else 200
                when (status) {
                    200 -> Notifications.showChat(context, chatId, data.optString("title"), data.optString("body"))
                    403, 404 -> Unit
                    else -> Notifications.showUnknownChat(context)
                }
            }
        }
    }

    override fun onRegistrationFailed(reason: FailedReason, instance: String) {
        Log.w(TAG, "Registration failed: $reason")
        PushAccount.prefs(this).edit().putBoolean("ready", false).apply()
    }

    override fun onUnregistered(instance: String) = Unit

    /** Keeps the phone awake for the short time [work] needs. Does nothing when nobody is signed in. */
    private fun inBackground(work: (Context, PushAccount) -> Unit) {
        val context = applicationContext
        val lock = (context.getSystemService(Context.POWER_SERVICE) as PowerManager)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "pragati:push")
        lock.acquire(15_000)
        queue.execute {
            try {
                PushAccount.load(context)?.let { work(context, it) }
            } finally {
                if (lock.isHeld) lock.release()
            }
        }
    }

    private companion object {
        const val TAG = "PushReceiver"
        val CHAT_TAG = Regex("^wa_msg_(\\d+)_")
        val queue = Executors.newSingleThreadExecutor()
    }
}
