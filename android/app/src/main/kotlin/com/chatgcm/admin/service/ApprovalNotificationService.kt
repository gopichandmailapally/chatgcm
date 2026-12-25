package com.chatgcm.admin.service

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import com.chatgcm.admin.MainActivity
import com.chatgcm.admin.R
import com.chatgcm.admin.data.ChatGcmApiClient
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL

class ApprovalNotificationService : Service() {

    companion object {
        const val CHANNEL_FG = "chatgcm_live_channel"
        const val CHANNEL_ALERTS = "chatgcm_owner_approvals"
        private const val FG_ID = 7001

        fun start(context: Context) {
            val intent = Intent(context, ApprovalNotificationService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, ApprovalNotificationService::class.java))
        }
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var streamJob: Job? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        createChannels()
        val notif = NotificationCompat.Builder(this, CHANNEL_FG)
            .setSmallIcon(R.drawable.gcm_app_icon)
            .setContentTitle("ChatGCM Owner Guard Active")
            .setContentText("Listening for instant Owner Approvals & Live Calls")
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(FG_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            startForeground(FG_ID, notif)
        }
        startSseLoop()
    }

    private fun createChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL_FG, "ChatGCM Live Listener", NotificationManager.IMPORTANCE_LOW)
            )
            val alertCh = NotificationChannel(
                CHANNEL_ALERTS,
                "Owner Approvals & Urgent Alerts",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                enableVibration(true)
                description = "Instant alerts when AI asks Owner Approval"
            }
            nm.createNotificationChannel(alertCh)
        }
    }

    private fun startSseLoop() {
        streamJob?.cancel()
        streamJob = scope.launch {
            val api = ChatGcmApiClient(applicationContext)
            while (isActive) {
                val session = api.getSavedSession()
                if (session == null) {
                    delay(5000)
                    continue
                }
                var conn: HttpURLConnection? = null
                try {
                    val url = URL("${ChatGcmApiClient.BASE_URL}/api/admin/gcm-ai/approvals/stream")
                    conn = (url.openConnection() as HttpURLConnection).apply {
                        requestMethod = "GET"
                        setRequestProperty("Authorization", "Bearer ${session.token}")
                        setRequestProperty("Accept", "text/event-stream")
                        connectTimeout = 10000
                        readTimeout = 65000
                    }
                    if (conn.responseCode == 200) {
                        val reader = BufferedReader(InputStreamReader(conn.inputStream))
                        var currentEvent = ""
                        while (isActive) {
                            val line = reader.readLine() ?: break
                            if (line.startsWith("event:")) {
                                currentEvent = line.removePrefix("event:").trim()
                            } else if (line.startsWith("data:") && currentEvent == "new_approval") {
                                val jsonStr = line.removePrefix("data:").trim()
                                runCatching {
                                    val obj = JSONObject(jsonStr)
                                    val reason = obj.optString("reason", "Customer requires your approval")
                                    showApprovalNotification(reason)
                                }
                            }
                        }
                    }
                } catch (_: Exception) {
                } finally {
                    runCatching { conn?.disconnect() }
                }
                delay(2000)
            }
        }
    }

    private fun showApprovalNotification(reason: String) {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pi = PendingIntent.getActivity(
            this, 0, openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notif = NotificationCompat.Builder(this, CHANNEL_ALERTS)
            .setSmallIcon(R.drawable.gcm_app_icon)
            .setContentTitle("Owner Approval Needed!")
            .setContentText(reason)
            .setStyle(NotificationCompat.BigTextStyle().bigText(reason))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()

        val nm = getSystemService(NotificationManager::class.java)
        nm.notify((System.currentTimeMillis() % 100000).toInt(), notif)
    }

    override fun onDestroy() {
        streamJob?.cancel()
        scope.cancel()
        super.onDestroy()
    }
}
