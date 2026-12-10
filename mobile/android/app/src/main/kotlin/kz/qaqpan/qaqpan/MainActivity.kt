package kz.qaqpan.qaqpan

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioManager
import android.telephony.TelephonyManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

/**
 * Native half of Qaqpan: the FACT of a phone call, nothing more (no number, no audio).
 *  - AudioManager mode: works without permissions and also covers messenger calls (WhatsApp, Telegram);
 *  - TelephonyManager call state: regular cellular calls, needs READ_PHONE_STATE (asked once).
 */
class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "kz.qaqpan/call").setMethodCallHandler { call, result ->
            when (call.method) {
                "isOnCall" -> result.success(isOnCall())
                "requestPhonePermission" -> {
                    val ask = mutableListOf<String>()
                    if (!hasPhonePermission()) ask.add(Manifest.permission.READ_PHONE_STATE)
                    if (Build.VERSION.SDK_INT >= 33 &&
                        checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                        ask.add(Manifest.permission.POST_NOTIFICATIONS)
                    }
                    if (ask.isNotEmpty()) requestPermissions(ask.toTypedArray(), 42)
                    result.success(hasPhonePermission())
                }
                "notifyCall" -> {
                    notifyCall(call.argument<String>("title") ?: "Qaqpan", call.argument<String>("text") ?: "")
                    result.success(true)
                }
                else -> result.notImplemented()
            }
        }
    }

    /** Heads-up warning while the client is on a call outside the app; a tap brings Qaqpan back. */
    private fun notifyCall(title: String, text: String) {
        try {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= 26) {
                nm.createNotificationChannel(NotificationChannel("qaqpan_call", "Qaqpan: звонок", NotificationManager.IMPORTANCE_HIGH))
            }
            val open = PendingIntent.getActivity(this, 0,
                Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, "qaqpan_call") else @Suppress("DEPRECATION") Notification.Builder(this)
            b.setSmallIcon(applicationInfo.icon).setContentTitle(title).setContentText(text)
                .setStyle(Notification.BigTextStyle().bigText(text)).setContentIntent(open).setAutoCancel(true)
                .setCategory(Notification.CATEGORY_CALL)
            @Suppress("DEPRECATION") b.setPriority(Notification.PRIORITY_HIGH)
            nm.notify(7, b.build())
        } catch (e: Exception) { /* no notification is better than a crash during a call */ }
    }

    private fun hasPhonePermission(): Boolean =
        checkSelfPermission(Manifest.permission.READ_PHONE_STATE) == PackageManager.PERMISSION_GRANTED

    private fun isOnCall(): Boolean {
        val audio = getSystemService(Context.AUDIO_SERVICE) as AudioManager
        if (audio.mode == AudioManager.MODE_IN_CALL || audio.mode == AudioManager.MODE_IN_COMMUNICATION) return true
        if (!hasPhonePermission()) return false
        return try {
            val tm = getSystemService(Context.TELEPHONY_SERVICE) as TelephonyManager
            @Suppress("DEPRECATION")
            tm.callState != TelephonyManager.CALL_STATE_IDLE
        } catch (e: SecurityException) {
            false
        }
    }
}
