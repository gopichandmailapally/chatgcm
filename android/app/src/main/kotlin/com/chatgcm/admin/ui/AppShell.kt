package com.chatgcm.admin.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Call
import androidx.compose.material.icons.rounded.ChatBubble
import androidx.compose.material.icons.rounded.GridView
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chatgcm.admin.data.AuthSession
import com.chatgcm.admin.data.ChatGcmApiClient
import com.chatgcm.admin.ui.screens.AiStudioScreen
import com.chatgcm.admin.ui.screens.CallsScreen
import com.chatgcm.admin.ui.screens.HomeScreen
import com.chatgcm.admin.ui.screens.InboxScreen
import com.chatgcm.admin.ui.screens.MoreScreen
import com.chatgcm.admin.ui.theme.GcmColors

@Composable
fun AppShell(
    api: ChatGcmApiClient,
    session: AuthSession,
    onUnauthorized: () -> Unit,
    onSignOut: () -> Unit
) {
    var selectedTab by remember { mutableIntStateOf(0) }
    var targetInboxPhone by remember { mutableStateOf<String?>(null) }
    var targetMorePage by remember { mutableStateOf<String?>(null) }

    BackHandler(enabled = selectedTab != 0) {
        selectedTab = 0
    }

    val tabs = listOf(
        Triple("Home", Icons.Rounded.Home, 0),
        Triple("Inbox", Icons.Rounded.ChatBubble, 1),
        Triple("AI", Icons.Rounded.AutoAwesome, 2),
        Triple("Calls", Icons.Rounded.Call, 3),
        Triple("More", Icons.Rounded.GridView, 4)
    )

    Scaffold(
        containerColor = GcmColors.Background,
        bottomBar = {
            NavigationBar(
                containerColor = GcmColors.Surface,
                tonalElevation = 6.dp
            ) {
                tabs.forEach { (label, icon, index) ->
                    val selected = selectedTab == index
                    NavigationBarItem(
                        selected = selected,
                        onClick = { selectedTab = index },
                        icon = { Icon(icon, contentDescription = label) },
                        label = {
                            Text(
                                text = label,
                                fontSize = 11.sp,
                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium
                            )
                        },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = GcmColors.Primary,
                            selectedTextColor = GcmColors.Primary,
                            indicatorColor = GcmColors.SurfaceTinted,
                            unselectedIconColor = GcmColors.TextMuted,
                            unselectedTextColor = GcmColors.TextMuted
                        )
                    )
                }
            }
        }
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            when (selectedTab) {
                0 -> HomeScreen(
                    api = api,
                    session = session,
                    onUnauthorized = onUnauthorized,
                    onNavigateTab = { selectedTab = it },
                    onOpenCustomerChat = { phone ->
                        targetInboxPhone = phone
                        selectedTab = 1
                    },
                    onOpenMoreTool = { page ->
                        targetMorePage = page
                        selectedTab = 4
                    }
                )
                1 -> InboxScreen(
                    api = api,
                    initialPhone = targetInboxPhone,
                    onConsumeInitialPhone = { targetInboxPhone = null },
                    onUnauthorized = onUnauthorized
                )
                2 -> AiStudioScreen(
                    api = api,
                    onUnauthorized = onUnauthorized
                )
                3 -> CallsScreen(
                    api = api,
                    onUnauthorized = onUnauthorized
                )
                4 -> MoreScreen(
                    api = api,
                    session = session,
                    initialSubPage = targetMorePage,
                    onConsumeSubPage = { targetMorePage = null },
                    onUnauthorized = onUnauthorized,
                    onSignOut = onSignOut
                )
            }
        }
    }
}
