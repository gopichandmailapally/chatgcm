package com.chatgcm.admin

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.compose.runtime.LaunchedEffect
import com.chatgcm.admin.data.ChatGcmApiClient
import com.chatgcm.admin.service.ApprovalNotificationService
import com.chatgcm.admin.ui.AppShell
import com.chatgcm.admin.ui.screens.LoginScreen
import com.chatgcm.admin.ui.screens.SplashScreen
import com.chatgcm.admin.ui.theme.ChatGcmTheme

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT))
        requestRuntimePermissions()

        val apiClient = ChatGcmApiClient(applicationContext)

        setContent {
            ChatGcmTheme {
                var showSplash by remember { mutableStateOf(true) }
                var session by remember { mutableStateOf(apiClient.getSavedSession()) }
                var authBanner by remember { mutableStateOf<String?>(null) }

                if (showSplash) {
                    SplashScreen(onFinished = { showSplash = false })
                } else if (session == null) {
                    LoginScreen(
                        api = apiClient,
                        initialBanner = authBanner,
                        onLoggedIn = { newSession ->
                            authBanner = null
                            session = newSession
                        }
                    )
                } else {
                    LaunchedEffect(session?.token) { ApprovalNotificationService.start(this@MainActivity) }
                    AppShell(
                        api = apiClient,
                        session = session!!,
                        onUnauthorized = {
                            apiClient.clearSession()
                            authBanner = "Session expired. Please sign in again."
                            session = null
                        },
                        onSignOut = {
                            apiClient.clearSession()
                            authBanner = null
                            session = null
                        }
                    )
                }
            }
        }
    }

    private fun requestRuntimePermissions() {
        val missing = mutableListOf<String>()
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            missing.add(Manifest.permission.RECORD_AUDIO)
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_SMS) != PackageManager.PERMISSION_GRANTED) {
            missing.add(Manifest.permission.READ_SMS)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            missing.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        if (missing.isNotEmpty()) {
            ActivityCompat.requestPermissions(this, missing.toTypedArray(), 101)
        }
    }
}
