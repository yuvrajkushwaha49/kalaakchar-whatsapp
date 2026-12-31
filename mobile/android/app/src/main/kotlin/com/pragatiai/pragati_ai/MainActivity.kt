package com.pragatiai.pragati_ai

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import org.unifiedpush.android.connector.UnifiedPush

class MainActivity : FlutterActivity() {
    private var channel: MethodChannel? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "pragati/push").apply {
            setMethodCallHandler(::onCall)
        }
    }

    private fun onCall(call: MethodCall, result: MethodChannel.Result) {
        when (call.method) {
            "start" -> start(call)
            "stop" -> stop()
            "showChat" -> {
                openChat = call.arguments as Int?
                openChat?.let { Notifications.clearChat(this, it) }
            }
            "takeTarget" -> return result.success(takeTarget())
            "status" -> return result.success(status())
            "openSettings" -> openSettings()
            else -> return result.notImplemented()
        }
        result.success(null)
    }

    private fun start(call: MethodCall) {
        PushAccount(call.argument("server")!!, call.argument("token")!!, call.argument("agent")!!).save(this)
        Notifications.createChannels(this)
        val prefs = PushAccount.prefs(this)
        if (Build.VERSION.SDK_INT >= 33 && !prefs.getBoolean("asked", false)) {
            prefs.edit().putBoolean("asked", true).apply()
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 0)
        }
        // This app receives its own messages, even when another push app is installed.
        if (packageName !in UnifiedPush.getDistributors(this)) return
        UnifiedPush.saveDistributor(this, packageName)
        // Safe to repeat: every start confirms the phone's address with the server.
        UnifiedPush.register(this, vapid = call.argument("vapid"))
    }

    private fun stop() {
        PushAccount.clear(this)
        UnifiedPush.unregister(this)
        Notifications.clearAll(this)
    }

    private fun status() = when {
        packageName !in UnifiedPush.getDistributors(this) -> "unavailable"
        !NotificationManagerCompat.from(this).areNotificationsEnabled() -> "blocked"
        !PushAccount.prefs(this).getBoolean("ready", false) -> "waiting"
        else -> "on"
    }

    private fun openSettings() {
        val intent = if (Build.VERSION.SDK_INT >= 26) {
            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
        } else {
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))
        }
        startActivity(intent)
    }

    /** What the tapped notification is about, given out once. */
    private fun takeTarget(): String? {
        // Reopening from the recent apps list repeats the old intent.
        val repeated = intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0
        val target = intent.getStringExtra(EXTRA_TARGET)
        intent.removeExtra(EXTRA_TARGET)
        return if (repeated) null else target
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.hasExtra(EXTRA_TARGET)) channel?.invokeMethod("opened", null)
    }

    override fun onResume() {
        super.onResume()
        resumed = true
        openChat?.let { Notifications.clearChat(this, it) }
    }

    override fun onPause() {
        resumed = false
        super.onPause()
    }

    override fun onDestroy() {
        openChat = null
        super.onDestroy()
    }

    companion object {
        const val EXTRA_TARGET = "target"

        @Volatile private var openChat: Int? = null
        @Volatile private var resumed = false

        /** The chat on screen right now. Its messages don't need a notification. */
        val visibleChat: Int? get() = if (resumed) openChat else null
    }
}
