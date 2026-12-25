package com.chatgcm.admin.service

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import com.chatgcm.admin.data.ChatGcmApiClient
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

class PaymentNotificationListener : NotificationListenerService() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        sbn ?: return
        val pkg = sbn.packageName ?: return
        val extras = sbn.notification?.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: ""
        val text = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
            ?: extras.getCharSequence(Notification.EXTRA_TEXT)?.toString() ?: ""
        val combined = "$title $text".trim()
        if (combined.isBlank()) return

        val lower = combined.lowercase()
        val isCredit = (lower.contains("credited") || lower.contains("received") || lower.contains("deposited") || lower.contains("upi")) &&
            (lower.contains("rs") || lower.contains("inr") || lower.contains("₹") || lower.contains("utr") || lower.contains("ref"))
        if (!isCredit) return

        val sourceApp = when {
            pkg.contains("phonepe") -> "PhonePe"
            pkg.contains("nbu.paisa") || pkg.contains("gpay") -> "GPay"
            pkg.contains("paytm") -> "Paytm"
            pkg.contains("bhim") -> "BHIM"
            lower.contains("sbi") -> "SBI SMS"
            else -> title.ifBlank { pkg }
        }

        val api = ChatGcmApiClient(applicationContext)
        val session = api.getSavedSession() ?: return

        scope.launch {
            runCatching {
                val url = URL("${ChatGcmApiClient.BASE_URL}/api/admin/gcm-ai/payment-credits")
                val conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty("Authorization", "Bearer ${session.token}")
                    doOutput = true
                    connectTimeout = 8000
                    readTimeout = 8000
                }
                val body = JSONObject()
                    .put("source_app", sourceApp)
                    .put("package_name", pkg)
                    .put("sender_info", title)
                    .put("raw_text", combined)
                    .put("device_id", android.os.Build.MODEL)
                OutputStreamWriter(conn.outputStream).use { it.write(body.toString()) }
                conn.responseCode
                conn.disconnect()
            }
        }
    }
}
