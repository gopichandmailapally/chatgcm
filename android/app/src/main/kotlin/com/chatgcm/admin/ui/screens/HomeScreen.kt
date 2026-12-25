package com.chatgcm.admin.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AccountBalance
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Calculate
import androidx.compose.material.icons.rounded.Call
import androidx.compose.material.icons.rounded.ChatBubble
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Gavel
import androidx.compose.material.icons.rounded.Leaderboard
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.PriceChange
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chatgcm.admin.data.AdminStats
import com.chatgcm.admin.data.AiOverview
import com.chatgcm.admin.data.ApiResult
import com.chatgcm.admin.data.ApprovalItem
import com.chatgcm.admin.data.AuthSession
import com.chatgcm.admin.data.AutonomousImprovementItem
import com.chatgcm.admin.data.ChatGcmApiClient
import com.chatgcm.admin.data.VoiceBridgeStatus
import com.chatgcm.admin.data.WaConversation
import com.chatgcm.admin.ui.theme.EmptyStateCard
import com.chatgcm.admin.ui.theme.ErrorBanner
import com.chatgcm.admin.ui.theme.GcmCard
import com.chatgcm.admin.ui.theme.GcmColors
import com.chatgcm.admin.ui.theme.MetricCard
import com.chatgcm.admin.ui.theme.PillTone
import com.chatgcm.admin.ui.theme.PrimaryActionButton
import com.chatgcm.admin.ui.theme.SecondaryTonalButton
import com.chatgcm.admin.ui.theme.SectionHeader
import com.chatgcm.admin.ui.theme.SkeletonCard
import com.chatgcm.admin.ui.theme.StatusPill
import kotlinx.coroutines.async
import kotlinx.coroutines.launch

@Composable
fun HomeScreen(
    api: ChatGcmApiClient,
    session: AuthSession,
    onUnauthorized: () -> Unit,
    onNavigateTab: (Int) -> Unit,
    onOpenCustomerChat: (String) -> Unit,
    onOpenMoreTool: (String) -> Unit
) {
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var stats by remember { mutableStateOf(AdminStats()) }
    var bridge by remember { mutableStateOf(VoiceBridgeStatus()) }
    var approvals by remember { mutableStateOf<List<ApprovalItem>>(emptyList()) }
    var conversations by remember { mutableStateOf<List<WaConversation>>(emptyList()) }
    var aiOverview by remember { mutableStateOf(AiOverview()) }
    var improvements by remember { mutableStateOf<List<AutonomousImprovementItem>>(emptyList()) }
    var busyApprovalId by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    fun loadDashboard() {
        loading = true
        error = null
        scope.launch {
            val sDef = async { api.fetchStats() }
            val bDef = async { api.fetchVoiceBridgeStatus() }
            val aDef = async { api.fetchApprovals() }
            val cDef = async { api.fetchConversations() }
            val aiDef = async { api.fetchAiOverview() }
            val impDef = async { api.fetchAutonomousImprovements() }

            val sRes = sDef.await()
            val bRes = bDef.await()
            val aRes = aDef.await()
            val cRes = cDef.await()
            val aiRes = aiDef.await()
            val impRes = impDef.await()

            listOf(sRes, bRes, aRes, cRes, aiRes).forEach {
                if (it is ApiResult.Error && it.unauthorized) {
                    onUnauthorized()
                    return@launch
                }
            }

            if (sRes is ApiResult.Success) stats = sRes.data
            if (bRes is ApiResult.Success) bridge = bRes.data
            if (aRes is ApiResult.Success) approvals = aRes.data.filter { it.status.equals("PENDING", true) }
            if (cRes is ApiResult.Success) conversations = cRes.data
            if (aiRes is ApiResult.Success) aiOverview = aiRes.data
            if (impRes is ApiResult.Success) improvements = impRes.data

            if (sRes is ApiResult.Error && cRes is ApiResult.Error) {
                error = sRes.message
            }
            loading = false
        }
    }

    LaunchedEffect(Unit) { loadDashboard() }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(GcmColors.Background),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(22.dp))
                    .background(
                        Brush.linearGradient(listOf(GcmColors.Primary, GcmColors.Indigo))
                    )
                    .padding(18.dp)
            ) {
                Column {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Namaste, ${session.displayName}",
                                fontSize = 21.sp,
                                fontWeight = FontWeight.Bold,
                                color = Color.White
                            )
                            Text(
                                text = "GCM Enterprises • Command Center",
                                fontSize = 12.sp,
                                color = Color.White.copy(alpha = 0.85f)
                            )
                        }
                        IconButton(
                            onClick = { loadDashboard() },
                            modifier = Modifier
                                .clip(RoundedCornerShape(12.dp))
                                .background(Color.White.copy(alpha = 0.16f))
                        ) {
                            Icon(Icons.Rounded.Refresh, contentDescription = "Refresh", tint = Color.White)
                        }
                    }

                    Spacer(Modifier.height(14.dp))

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        StatusPill(
                            text = if (bridge.online) "Voice Bridge Ready" else "Bridge Offline",
                            tone = if (bridge.online) PillTone.SUCCESS else PillTone.WARNING,
                            showDot = true
                        )
                        StatusPill(
                            text = "Bundle ${aiOverview.activeBundleVersion}",
                            tone = PillTone.INFO
                        )
                    }
                }
            }
        }

        if (!error.isNullOrBlank()) {
            item { ErrorBanner(message = error!!, onRetry = { loadDashboard() }) }
        }

        if (loading) {
            item { SkeletonCard(104.dp) }
            item { SkeletonCard(120.dp) }
        } else {
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    MetricCard(
                        title = "Pending Approvals",
                        value = "${approvals.size}",
                        subtitle = if (approvals.isEmpty()) "All clear" else "Needs decision",
                        icon = Icons.Rounded.Gavel,
                        accent = if (approvals.isEmpty()) GcmColors.Emerald else GcmColors.Amber,
                        modifier = Modifier.weight(1f),
                        onClick = { onOpenMoreTool("approvals") }
                    )
                    MetricCard(
                        title = "WhatsApp Chats",
                        value = "${conversations.size}",
                        subtitle = "+91 99123 99334 Live",
                        icon = Icons.Rounded.ChatBubble,
                        accent = GcmColors.Emerald,
                        modifier = Modifier.weight(1f),
                        onClick = { onNavigateTab(1) }
                    )
                }
            }

            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    MetricCard(
                        title = "Total Leads",
                        value = "${stats.totalLeads}",
                        subtitle = "${stats.quotationsSent} quotes sent",
                        icon = Icons.Rounded.Leaderboard,
                        accent = GcmColors.Primary,
                        modifier = Modifier.weight(1f),
                        onClick = { onOpenMoreTool("crm") }
                    )
                    MetricCard(
                        title = "Call Audits",
                        value = "${aiOverview.callAudits.size}",
                        subtitle = "${aiOverview.lessons.count { it.status == "approved" }} AI lessons active",
                        icon = Icons.Rounded.Call,
                        accent = GcmColors.Indigo,
                        modifier = Modifier.weight(1f),
                        onClick = { onNavigateTab(3) }
                    )
                }
            }

            item {
                SectionHeader(title = "Quick Actions", subtitle = "Tap to launch workflow")
                Spacer(Modifier.height(10.dp))
                val actions = listOf(
                    QuickActionItem("Train AI", Icons.Rounded.AutoAwesome, GcmColors.Indigo) { onNavigateTab(2) },
                    QuickActionItem("Talk to AI", Icons.Rounded.Mic, GcmColors.Primary) { onNavigateTab(2) },
                    QuickActionItem("WhatsApp", Icons.Rounded.ChatBubble, GcmColors.Emerald) { onNavigateTab(1) },
                    QuickActionItem("Calls", Icons.Rounded.Call, GcmColors.PrimaryDark) { onNavigateTab(3) },
                    QuickActionItem("Approvals", Icons.Rounded.VerifiedUser, GcmColors.Amber) { onOpenMoreTool("approvals") },
                    QuickActionItem("Payments", Icons.Rounded.AccountBalance, GcmColors.Emerald) { onOpenMoreTool("payments") },
                    QuickActionItem("Estimate", Icons.Rounded.Calculate, GcmColors.Indigo) { onOpenMoreTool("quote") },
                    QuickActionItem("Pricing", Icons.Rounded.PriceChange, GcmColors.Emerald) { onOpenMoreTool("pricing") }
                )
                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(actions) { act ->
                        GcmCard(
                            modifier = Modifier.width(104.dp),
                            onClick = act.onClick,
                            contentPadding = PaddingValues(12.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(36.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(act.color.copy(alpha = 0.12f)),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(act.icon, contentDescription = null, tint = act.color, modifier = Modifier.size(20.dp))
                            }
                            Spacer(Modifier.height(8.dp))
                            Text(act.label, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = GcmColors.TextPrimary)
                        }
                    }
                }
            }

            item {
                SectionHeader(
                    title = "Owner Approvals",
                    subtitle = "Discount & special rate requests",
                    actionLabel = "View All",
                    onAction = { onOpenMoreTool("approvals") }
                )
            }

            if (improvements.isNotEmpty()) {
                item {
                    SectionHeader(
                        title = "Autonomous Agent Self-Fixes",
                        subtitle = "24-agent peer reviews & resource requests"
                    )
                }
                items(improvements.take(5), key = { it.id }) { imp ->
                    val tone = when (imp.status) {
                        "needs_owner_resource" -> PillTone.CRITICAL
                        "clean" -> PillTone.SUCCESS
                        else -> PillTone.INFO
                    }
                    val label = when (imp.status) {
                        "needs_owner_resource" -> "Needs Owner Resource"
                        "clean" -> "Clean Call"
                        else -> if (imp.appliedToAll24) "Applied to 24 Agents" else "Self-Fixed"
                    }
                    GcmCard(
                        borderColor = if (imp.status == "needs_owner_resource") GcmColors.Red else GcmColors.Border
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(imp.callAgentName, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                            StatusPill(text = label, tone = tone)
                        }
                        if (imp.peerDiscussion.isNotBlank()) {
                            Spacer(Modifier.height(6.dp))
                            Text(imp.peerDiscussion, fontSize = 12.sp, color = GcmColors.TextSecondary, maxLines = 4)
                        }
                        if (imp.selfLearnedRule.isNotBlank()) {
                            Spacer(Modifier.height(6.dp))
                            Text("Rule: ${imp.selfLearnedRule}", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = GcmColors.EmeraldText, maxLines = 3)
                        }
                        if (imp.resourceRequest.isNotBlank()) {
                            Spacer(Modifier.height(6.dp))
                            Text("Owner Action Needed: ${imp.resourceRequest}", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = GcmColors.Red)
                        }
                    }
                }
            }

            if (approvals.isEmpty()) {
                item {
                    EmptyStateCard(
                        title = "No pending approvals",
                        subtitle = "AI is quoting within approved customer rate floors.",
                        icon = Icons.Rounded.CheckCircle
                    )
                }
            } else {
                items(approvals.take(3), key = { it.id }) { item ->
                    GcmCard(borderColor = GcmColors.Amber.copy(alpha = 0.4f)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(item.customerName, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                                Text("${item.product} • ${item.sft.toInt()} SFT", fontSize = 12.sp, color = GcmColors.TextMuted)
                            }
                            StatusPill(text = "₹${item.requestedRate.toInt()}/sft", tone = PillTone.WARNING)
                        }
                        if (item.reason.isNotBlank()) {
                            Spacer(Modifier.height(6.dp))
                            Text(item.reason, fontSize = 13.sp, color = GcmColors.TextSecondary, maxLines = 2)
                        }
                        Spacer(Modifier.height(12.dp))
                        val isBusy = busyApprovalId == item.id
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            PrimaryActionButton(
                                text = if (isBusy) "Saving..." else "Approve",
                                enabled = !isBusy,
                                icon = Icons.Rounded.CheckCircle,
                                containerColor = GcmColors.Emerald,
                                modifier = Modifier.weight(1f),
                                onClick = {
                                    busyApprovalId = item.id
                                    scope.launch {
                                        api.decideApproval(item.id, "APPROVED", item.requestedRate, "Approved from mobile")
                                        busyApprovalId = null
                                        loadDashboard()
                                    }
                                }
                            )
                            SecondaryTonalButton(
                                text = "Reject",
                                enabled = !isBusy,
                                icon = Icons.Rounded.Close,
                                modifier = Modifier.weight(1f),
                                onClick = {
                                    busyApprovalId = item.id
                                    scope.launch {
                                        api.decideApproval(item.id, "REJECTED", null, "Rejected from mobile")
                                        busyApprovalId = null
                                        loadDashboard()
                                    }
                                }
                            )
                        }
                    }
                }
            }

            item {
                SectionHeader(
                    title = "Recent WhatsApp Inquiries",
                    subtitle = "Tap any customer to open native chat",
                    actionLabel = "Inbox",
                    onAction = { onNavigateTab(1) }
                )
            }

            items(conversations.take(4), key = { it.phone }) { conv ->
                GcmCard(onClick = { onOpenCustomerChat(conv.phone) }) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                conv.customerName.ifBlank { conv.phone },
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 15.sp,
                                color = GcmColors.TextPrimary
                            )
                            Text(
                                conv.lastMessage.ifBlank { conv.phone },
                                fontSize = 13.sp,
                                color = GcmColors.TextMuted,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        Spacer(Modifier.width(8.dp))
                        StatusPill(
                            text = if (conv.isHumanTakeover) "Human" else "AI",
                            tone = if (conv.isHumanTakeover) PillTone.WARNING else PillTone.SUCCESS
                        )
                    }
                }
            }

            item { Spacer(Modifier.height(12.dp)) }
        }
    }
}

private data class QuickActionItem(
    val label: String,
    val icon: ImageVector,
    val color: Color,
    val onClick: () -> Unit
)
