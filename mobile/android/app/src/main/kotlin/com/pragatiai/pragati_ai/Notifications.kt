package com.pragatiai.pragati_ai

import android.Manifest
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.Person
import org.json.JSONObject

object Notifications {
    private const val MESSAGES = "messages"
    private const val UPDATES = "updates"
    private const val BRAND = 0xFF008A36.toInt()

    fun createChannels(context: Context) = NotificationManagerCompat.from(context).createNotificationChannelsCompat(
        listOf(
            NotificationChannelCompat.Builder(MESSAGES, NotificationManagerCompat.IMPORTANCE_HIGH)
                .setName("Customer messages").build(),
            NotificationChannelCompat.Builder(UPDATES, NotificationManagerCompat.IMPORTANCE_DEFAULT)
                .setName("Campaigns and account").build(),
        ),
    )

    /** One notification per chat. Newer messages are added below the earlier ones. */
    fun showChat(context: Context, chatId: Int, title: String, text: String) {
        val tag = chatTag(chatId)
        val customer = Person.Builder().setName(withoutAppName(title).ifEmpty { "Customer" }).build()
        val style = NotificationManagerCompat.from(context).activeNotifications
            .firstOrNull { it.tag == tag }
            ?.let { NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(it.notification) }
            ?: NotificationCompat.MessagingStyle(Person.Builder().setName("You").build())
        style.addMessage(text, System.currentTimeMillis(), customer)
        show(context, tag, builder(context, MESSAGES, "chat/$chatId").setStyle(style))
    }

    /** For agents, when the app can't check whether the chat is theirs. */
    fun showUnknownChat(context: Context) = show(
        context,
        "chats",
        builder(context, MESSAGES, "inbox")
            .setContentTitle("New WhatsApp message")
            .setContentText("Open the app to see if it's for you."),
    )

    fun showUpdate(context: Context, data: JSONObject) {
        val text = data.optString("body")
        show(
            context,
            data.optString("tag"),
            builder(context, UPDATES, data.optString("url"))
                .setContentTitle(withoutAppName(data.optString("title")))
                .setContentText(text)
                .setStyle(NotificationCompat.BigTextStyle().bigText(text)),
        )
    }

    fun clearChat(context: Context, chatId: Int) = NotificationManagerCompat.from(context).cancel(chatTag(chatId), 0)

    fun clearAll(context: Context) = NotificationManagerCompat.from(context).cancelAll()

    private fun chatTag(chatId: Int) = "chat/$chatId"

    /** Android already shows the app's name above every notification. */
    private fun withoutAppName(title: String) = title.removePrefix("Pragati AI • ")

    private fun builder(context: Context, channel: String, target: String): NotificationCompat.Builder {
        val open = Intent(context, MainActivity::class.java)
            .setAction("open:$target") // Keeps the intents of different notifications apart.
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(MainActivity.EXTRA_TARGET, target)
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        return NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(BRAND)
            .setAutoCancel(true)
            // Before Android 8 this is what makes a message pop up with sound.
            .setPriority(if (channel == MESSAGES) NotificationCompat.PRIORITY_HIGH else NotificationCompat.PRIORITY_DEFAULT)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setContentIntent(PendingIntent.getActivity(context, 0, open, flags))
    }

    private fun show(context: Context, tag: String, builder: NotificationCompat.Builder) {
        if (Build.VERSION.SDK_INT >= 33 &&
            context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            return
        }
        createChannels(context)
        NotificationManagerCompat.from(context).notify(tag, 0, builder.build())
    }
}
