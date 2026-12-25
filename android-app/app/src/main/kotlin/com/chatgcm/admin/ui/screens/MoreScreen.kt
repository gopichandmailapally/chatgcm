package com.chatgcm.admin.ui.screens

import android.Manifest
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Settings
import android.provider.Telephony
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.ui.platform.LocalContext
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.AccountBalance
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.Storefront
import androidx.compose.material.icons.rounded.Calculate
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.Gavel
import androidx.compose.material.icons.rounded.Leaderboard
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.PriceChange
import androidx.compose.material.icons.rounded.Save
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chatgcm.admin.data.ApiResult
import com.chatgcm.admin.data.ApprovalItem
import com.chatgcm.admin.data.AuthSession
import com.chatgcm.admin.data.ChatGcmApiClient
import com.chatgcm.admin.data.CrmLead
import com.chatgcm.admin.data.AgentCallNoteItem
import com.chatgcm.admin.data.IndiaMartState
import com.chatgcm.admin.data.KnowledgeDoc
import com.chatgcm.admin.data.NegotiationRate
import com.chatgcm.admin.data.PaymentCreditItem
import com.chatgcm.admin.data.PaymentVerificationItem
import com.chatgcm.admin.data.QuoteResult
import com.chatgcm.admin.data.RegionalAgentItem
import com.chatgcm.admin.ui.theme.EmptyStateCard
import com.chatgcm.admin.ui.theme.ErrorBanner
import com.chatgcm.admin.ui.theme.GcmCard
import com.chatgcm.admin.ui.theme.GcmColors
import com.chatgcm.admin.ui.theme.PillTone
import com.chatgcm.admin.ui.theme.PrimaryActionButton
import com.chatgcm.admin.ui.theme.SecondaryTonalButton
import com.chatgcm.admin.ui.theme.SkeletonCard
import com.chatgcm.admin.ui.theme.StatusPill
import kotlinx.coroutines.launch

@Composable
fun MoreScreen(
    api: ChatGcmApiClient,
    session: AuthSession,
    initialSubPage: String? = null,
    onConsumeSubPage: () -> Unit = {},
    onUnauthorized: () -> Unit,
    onSignOut: () -> Unit
) {
    var activePage by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(initialSubPage) {
        if (!initialSubPage.isNullOrBlank()) {
            activePage = initialSubPage
            onConsumeSubPage()
        }
    }

    if (activePage != null) {
        BackHandler { activePage = null }
        when (activePage) {
            "pricing" -> PricingEditorSubScreen(api, { activePage = null }, onUnauthorized)
            "approvals" -> ApprovalsSubScreen(api, { activePage = null }, onUnauthorized)
            "crm" -> CrmLeadsSubScreen(api, { activePage = null }, onUnauthorized)
            "quote" -> QuoteCalculatorSubScreen(api, { activePage = null }, onUnauthorized)
            "knowledge" -> KnowledgeSubScreen(api, { activePage = null }, onUnauthorized)
            "payments" -> PaymentsVerifierSubScreen(api, { activePage = null }, onUnauthorized)
            "agents" -> RegionalAgentsSubScreen(api, { activePage = null }, onUnauthorized)
            "indiamart" -> IndiaMartSubScreen(api, { activePage = null }, onUnauthorized)
            "profile" -> ProfileSecuritySubScreen(api, session, { activePage = null })
            "sales_pipeline" -> SalesPipelineSubScreen(api) { activePage = null }
            "missed_opps" -> MissedOppsSubScreen(api) { activePage = null }
            "resource_requests" -> ResourceRequestsSubScreen(api) { activePage = null }
            "system_health" -> SystemHealthSubScreen(api) { activePage = null }
            "impl_status" -> ImplementationStatusSubScreen(api) { activePage = null }
            "notifications" -> NotificationsCenterSubScreen(api) { activePage = null }
            else -> activePage = null
        }
        return
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(GcmColors.Background)
    ) {
        Surface(color = GcmColors.Surface, shadowElevation = 1.dp) {
            Column(modifier = Modifier.fillMaxWidth().padding(16.dp)) {
                Text("Operations & Settings", fontSize = 20.sp, fontWeight = FontWeight.Bold)
                Text("Signed in as ${session.displayName} (${session.role})", fontSize = 12.sp, color = GcmColors.TextMuted)
            }
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            item {
                MoreMenuRow("Profile & Password", "Update your username or password directly", Icons.Rounded.Lock, GcmColors.Primary) {
                    activePage = "profile"
                }
            }
            item {
                MoreMenuRow("24-Agent Regional Team & Notes", "6 Languages × 4 Agents (2F + 2M) + Expandable Call Notes", Icons.Rounded.Groups, GcmColors.Indigo) {
                    activePage = "agents"
                }
            }
            item {
                MoreMenuRow("IndiaMART Leads (Standby)", "Configure CRM API Key & Outbound Dialer (Safe Standby)", Icons.Rounded.Storefront, GcmColors.Amber) {
                    activePage = "indiamart"
                }
            }
            item {
                MoreMenuRow("19-Stage Sales Pipeline", "Track leads across all 19 GCM sales stages", Icons.Rounded.Leaderboard, GcmColors.Primary) {
                    activePage = "sales_pipeline"
                }
            }
            item {
                MoreMenuRow("Missed Sales Opportunities", "Unclosed calls & detected closing mistakes", Icons.Rounded.NotificationsActive, GcmColors.Red) {
                    activePage = "missed_opps"
                }
            }
            item {
                MoreMenuRow("AI Resource Requests", "Missing policies & documents requested by agents", Icons.Rounded.Description, GcmColors.Amber) {
                    activePage = "resource_requests"
                }
            }
            item {
                MoreMenuRow("System Health & Worker Status", "Live VPS CPU/RAM/Disk & 15m Worker Heartbeat", Icons.Rounded.CheckCircle, GcmColors.Primary) {
                    activePage = "system_health"
                }
            }
            item {
                MoreMenuRow("Implementation & Status", "Live verified vs pending requirements tracker", Icons.Rounded.Gavel, GcmColors.Indigo) {
                    activePage = "impl_status"
                }
            }
            item {
                MoreMenuRow("Notification Center", "Persistent alerts (Read, Snooze, Resolve)", Icons.Rounded.NotificationsActive, GcmColors.Primary) {
                    activePage = "notifications"
                }
            }
            item {
                MoreMenuRow("Payments & UTR Verifier", "Auto-detect SBI/UPI credit alerts & match customer UTR", Icons.Rounded.AccountBalance, GcmColors.Emerald) {
                    activePage = "payments"
                }
            }
            item {
                MoreMenuRow("Customer Pricing & Rules", "Edit Max/Min/Bulk customer rates (excludes Khata Book)", Icons.Rounded.PriceChange, GcmColors.Emerald) {
                    activePage = "pricing"
                }
            }
            item {
                MoreMenuRow("Owner Approvals Queue", "Approve or reject special discount requests", Icons.Rounded.Gavel, GcmColors.Amber) {
                    activePage = "approvals"
                }
            }
            item {
                MoreMenuRow("CRM Leads & Pipeline", "View all site leads & update stages", Icons.Rounded.Leaderboard, GcmColors.Primary) {
                    activePage = "crm"
                }
            }
            item {
                MoreMenuRow("Quote & SFT Calculator", "Instant Supply / Supply+Install estimation", Icons.Rounded.Calculate, GcmColors.Indigo) {
                    activePage = "quote"
                }
            }
            item {
                MoreMenuRow("Knowledge Base & RAG", "View indexed product specs & rate docs", Icons.Rounded.Description, GcmColors.PrimaryDark) {
                    activePage = "knowledge"
                }
            }
            item {
                Spacer(Modifier.height(8.dp))
                SecondaryTonalButton(
                    text = "Sign Out",
                    icon = Icons.AutoMirrored.Rounded.Logout,
                    modifier = Modifier.fillMaxWidth(),
                    onClick = onSignOut
                )
            }
        }
    }
}

@Composable
private fun MoreMenuRow(
    title: String,
    subtitle: String,
    icon: ImageVector,
    color: Color,
    onClick: () -> Unit
) {
    GcmCard(onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, contentDescription = null, tint = color, modifier = Modifier.size(26.dp))
            Spacer(Modifier.width(14.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(title, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                Text(subtitle, fontSize = 12.sp, color = GcmColors.TextMuted)
            }
        }
    }
}

@Composable
private fun SubHeader(title: String, subtitle: String, onBack: () -> Unit) {
    Surface(color = GcmColors.Surface, shadowElevation = 2.dp) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back")
            }
            Column {
                Text(title, fontWeight = FontWeight.Bold, fontSize = 17.sp)
                Text(subtitle, fontSize = 12.sp, color = GcmColors.TextMuted)
            }
        }
    }
}

@Composable
private fun PricingEditorSubScreen(
    api: ChatGcmApiClient,
    onBack: () -> Unit,
    onUnauthorized: () -> Unit
) {
    var rates by remember { mutableStateOf<List<NegotiationRate>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var savedMsg by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    fun load() {
        loading = true
        scope.launch {
            when (val res = api.fetchNegotiationRates()) {
                is ApiResult.Success -> rates = res.data
                is ApiResult.Error -> if (res.unauthorized) onUnauthorized() else error = res.message
            }
            loading = false
        }
    }
    LaunchedEffect(Unit) { load() }

    Column(modifier = Modifier.fillMaxSize().background(GcmColors.Background)) {
        SubHeader("Customer Pricing Rules", "Live sync to AI Voice & WhatsApp", onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (!error.isNullOrBlank()) item { ErrorBanner(error!!, onRetry = { load() }) }
            if (!savedMsg.isNullOrBlank()) item { StatusPill(savedMsg!!, PillTone.SUCCESS, showDot = true) }
            if (loading) {
                items(4) { SkeletonCard(120.dp) }
            } else {
                items(rates, key = { it.id }) { r ->
                    var maxStr by remember(r.id) { mutableStateOf(r.maxRate.toInt().toString()) }
                    var minStr by remember(r.id) { mutableStateOf(r.minRate.toInt().toString()) }
                    var bulkStr by remember(r.id) { mutableStateOf(r.bulkRate.toInt().toString()) }
                    GcmCard {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(r.productName, fontWeight = FontWeight.Bold, fontSize = 15.sp, modifier = Modifier.weight(1f))
                            StatusPill(r.category, PillTone.INFO)
                        }
                        Spacer(Modifier.height(10.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(
                                value = maxStr,
                                onValueChange = { maxStr = it },
                                label = { Text("Max ₹") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = minStr,
                                onValueChange = { minStr = it },
                                label = { Text("Min ₹") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = bulkStr,
                                onValueChange = { bulkStr = it },
                                label = { Text("Bulk ₹") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                modifier = Modifier.weight(1f)
                            )
                        }
                        Spacer(Modifier.height(10.dp))
                        PrimaryActionButton(
                            text = "Save ${r.productName}",
                            icon = Icons.Rounded.Save,
                            modifier = Modifier.fillMaxWidth(),
                            onClick = {
                                val mx = maxStr.toDoubleOrNull() ?: r.maxRate
                                val mn = minStr.toDoubleOrNull() ?: r.minRate
                                val bk = bulkStr.toDoubleOrNull() ?: r.bulkRate
                                scope.launch {
                                    api.updateNegotiationRate(r.id, mx, mn, r.bulkThreshold, bk)
                                    savedMsg = "Updated ${r.productName} live!"
                                }
                            }
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ApprovalsSubScreen(
    api: ChatGcmApiClient,
    onBack: () -> Unit,
    onUnauthorized: () -> Unit
) {
    var items by remember { mutableStateOf<List<ApprovalItem>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    fun load() {
        loading = true
        scope.launch {
            when (val res = api.fetchApprovals()) {
                is ApiResult.Success -> items = res.data
                is ApiResult.Error -> if (res.unauthorized) onUnauthorized() else error = res.message
            }
            loading = false
        }
    }
    LaunchedEffect(Unit) { load() }

    Column(modifier = Modifier.fillMaxSize().background(GcmColors.Background)) {
        SubHeader("Owner Approvals", "Special discounts & escalation queue", onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (!error.isNullOrBlank()) item { ErrorBanner(error!!, onRetry = { load() }) }
            if (loading) items(3) { SkeletonCard(100.dp) }
            else if (items.isEmpty()) item { EmptyStateCard("No approval requests", "All quotes are within floor rates.") }
            else items(items, key = { it.id }) { item ->
                GcmCard {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(item.customerName, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                        StatusPill(item.status, if (item.status == "APPROVED") PillTone.SUCCESS else if (item.status == "REJECTED") PillTone.CRITICAL else PillTone.WARNING)
                    }
                    Text("${item.product} • ${item.sft.toInt()} SFT • ₹${item.requestedRate.toInt()}/sft", fontSize = 13.sp, color = GcmColors.TextSecondary)
                    if (item.status.equals("PENDING", true)) {
                        Spacer(Modifier.height(10.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            PrimaryActionButton(
                                text = "Approve",
                                icon = Icons.Rounded.CheckCircle,
                                containerColor = GcmColors.Emerald,
                                modifier = Modifier.weight(1f),
                                onClick = {
                                    scope.launch {
                                        api.decideApproval(item.id, "APPROVED", item.requestedRate)
                                        load()
                                    }
                                }
                            )
                            SecondaryTonalButton(
                                text = "Reject",
                                icon = Icons.Rounded.Close,
                                modifier = Modifier.weight(1f),
                                onClick = {
                                    scope.launch {
                                        api.decideApproval(item.id, "REJECTED")
                                        load()
                                    }
                                }
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CrmLeadsSubScreen(
    api: ChatGcmApiClient,
    onBack: () -> Unit,
    onUnauthorized: () -> Unit
) {
    var leads by remember { mutableStateOf<List<CrmLead>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    fun load() {
        loading = true
        scope.launch {
            when (val res = api.fetchKanbanLeads()) {
                is ApiResult.Success -> leads = res.data
                is ApiResult.Error -> if (res.unauthorized) onUnauthorized() else error = res.message
            }
            loading = false
        }
    }
    LaunchedEffect(Unit) { load() }

    Column(modifier = Modifier.fillMaxSize().background(GcmColors.Background)) {
        SubHeader("CRM Leads", "All ingested site & call leads", onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (!error.isNullOrBlank()) item { ErrorBanner(error!!, onRetry = { load() }) }
            if (loading) items(4) { SkeletonCard(86.dp) }
            else if (leads.isEmpty()) item { EmptyStateCard("No CRM leads found", "Leads from calls and WhatsApp appear here.") }
            else items(leads, key = { it.id }) { lead ->
                GcmCard {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(lead.customerName, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                        StatusPill(lead.stage, PillTone.INFO)
                    }
                    Text("${lead.phone} • ${lead.product}", fontSize = 13.sp, color = GcmColors.TextSecondary)
                    if (lead.city.isNotBlank() || lead.sft.isNotBlank()) {
                        Text("${lead.city} ${lead.sft}", fontSize = 12.sp, color = GcmColors.TextMuted)
                    }
                }
            }
        }
    }
}

@Composable
private fun QuoteCalculatorSubScreen(
    api: ChatGcmApiClient,
    onBack: () -> Unit,
    onUnauthorized: () -> Unit
) {
    var product by remember { mutableStateOf("Balcony Safety Net") }
    var sftInput by remember { mutableStateOf("200") }
    var withInstall by remember { mutableStateOf(true) }
    var result by remember { mutableStateOf<QuoteResult?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    Column(modifier = Modifier.fillMaxSize().background(GcmColors.Background)) {
        SubHeader("Deterministic Quote Calculator", "Uses approved customer rates", onBack)
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            GcmCard {
                OutlinedTextField(
                    value = product,
                    onValueChange = { product = it },
                    label = { Text("Product Name") },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp)
                )
                Spacer(Modifier.height(10.dp))
                OutlinedTextField(
                    value = sftInput,
                    onValueChange = { sftInput = it },
                    label = { Text("Area (SFT)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp)
                )
                Spacer(Modifier.height(10.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Include Installation", fontWeight = FontWeight.SemiBold)
                    Switch(checked = withInstall, onCheckedChange = { withInstall = it })
                }
                Spacer(Modifier.height(10.dp))
                PrimaryActionButton(
                    text = "Calculate Estimate",
                    icon = Icons.Rounded.Calculate,
                    modifier = Modifier.fillMaxWidth(),
                    onClick = {
                        val sft = sftInput.toDoubleOrNull() ?: 0.0
                        if (sft <= 0) {
                            error = "Enter a valid SFT area"
                            return@PrimaryActionButton
                        }
                        error = null
                        scope.launch {
                            when (val res = api.calculateQuote(product, sft, withInstall)) {
                                is ApiResult.Success -> result = res.data
                                is ApiResult.Error -> if (res.unauthorized) onUnauthorized() else error = res.message
                            }
                        }
                    }
                )
            }

            if (!error.isNullOrBlank()) ErrorBanner(error!!)

            result?.let { q ->
                GcmCard(containerColor = GcmColors.EmeraldBg, borderColor = GcmColors.Emerald.copy(alpha = 0.35f)) {
                    Text("${q.productName} • ${q.sft.toInt()} SFT", fontWeight = FontWeight.Bold, fontSize = 16.sp)
                    Spacer(Modifier.height(6.dp))
                    Text("Rate: ₹${q.ratePerSft.toInt()}/SFT", fontSize = 14.sp)
                    Text("Subtotal: ₹${q.subtotal.toInt()} • GST: ₹${q.gst.toInt()}", fontSize = 13.sp, color = GcmColors.TextSecondary)
                    Spacer(Modifier.height(6.dp))
                    Text("Total: ₹${q.total.toInt()}", fontSize = 22.sp, fontWeight = FontWeight.Bold, color = GcmColors.EmeraldText)
                    if (q.summary.isNotBlank()) {
                        Spacer(Modifier.height(6.dp))
                        Text(q.summary, fontSize = 12.sp, color = GcmColors.TextSecondary)
                    }
                }
            }
        }
    }
}

@Composable
private fun KnowledgeSubScreen(
    api: ChatGcmApiClient,
    onBack: () -> Unit,
    onUnauthorized: () -> Unit
) {
    var docs by remember { mutableStateOf<List<KnowledgeDoc>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(Unit) {
        scope.launch {
            when (val res = api.fetchKnowledgeDocs()) {
                is ApiResult.Success -> docs = res.data
                is ApiResult.Error -> if (res.unauthorized) onUnauthorized() else error = res.message
            }
            loading = false
        }
    }

    Column(modifier = Modifier.fillMaxSize().background(GcmColors.Background)) {
        SubHeader("Knowledge Base & RAG", "Indexed product specs & rate sheets", onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (!error.isNullOrBlank()) item { ErrorBanner(error!!) }
            if (loading) items(3) { SkeletonCard(80.dp) }
            else if (docs.isEmpty()) item { EmptyStateCard("No documents indexed", "Upload rate cards in Knowledge Base.") }
            else items(docs, key = { it.id }) { d ->
                GcmCard {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(d.title, fontWeight = FontWeight.Bold, fontSize = 15.sp, modifier = Modifier.weight(1f))
                        StatusPill("${d.chunkCount} chunks", PillTone.INFO)
                    }
                    Text("${d.category} • ${d.status}", fontSize = 12.sp, color = GcmColors.TextMuted)
                }
            }
        }
    }
}

@Composable
private fun PaymentsVerifierSubScreen(
    api: ChatGcmApiClient,
    onBack: () -> Unit,
    onUnauthorized: () -> Unit
) {
    val context = LocalContext.current
    val listenerEnabled = remember {
        NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)
    }
    var credits by remember { mutableStateOf<List<PaymentCreditItem>>(emptyList()) }
    var verifications by remember { mutableStateOf<List<PaymentVerificationItem>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var utrInput by remember { mutableStateOf("") }
    var amtInput by remember { mutableStateOf("") }
    var phoneInput by remember { mutableStateOf("") }
    var checkResult by remember { mutableStateOf<String?>(null) }
    var scanningSms by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    fun load() {
        loading = true
        scope.launch {
            when (val res = api.fetchPaymentVerifications()) {
                is ApiResult.Success -> {
                    credits = res.data.first
                    verifications = res.data.second
                }
                is ApiResult.Error -> if (res.unauthorized) onUnauthorized() else error = res.message
            }
            loading = false
        }
    }

    fun scanLast10CreditSms() {
        scanningSms = true
        scope.launch {
            val found = mutableListOf<Pair<String, String>>()
            runCatching {
                context.contentResolver.query(
                    Telephony.Sms.Inbox.CONTENT_URI,
                    arrayOf(Telephony.Sms.ADDRESS, Telephony.Sms.BODY),
                    null,
                    null,
                    "${Telephony.Sms.DATE} DESC LIMIT 80"
                )?.use { cur ->
                    val addrIdx = cur.getColumnIndex(Telephony.Sms.ADDRESS)
                    val bodyIdx = cur.getColumnIndex(Telephony.Sms.BODY)
                    while (cur.moveToNext() && found.size < 10) {
                        val addr = if (addrIdx >= 0) cur.getString(addrIdx).orEmpty() else ""
                        val body = if (bodyIdx >= 0) cur.getString(bodyIdx).orEmpty() else ""
                        val lower = body.lowercase()
                        val isCredit = (lower.contains("credited") || lower.contains("received")) &&
                            (lower.contains("rs") || lower.contains("inr") || lower.contains("upi") || lower.contains("utr") || lower.contains("sbi")) &&
                            !lower.contains("debited")
                        if (isCredit) {
                            val src = if (lower.contains("sbi") || addr.contains("SBI", true)) "SBI SMS" else "Bank/UPI SMS"
                            found.add(src to body)
                        }
                    }
                }
            }
            for ((src, body) in found) {
                api.reportPaymentCredit(src, "sms.inbox", body, src)
            }
            checkResult = "Scanned last ${found.size} credit SMS"
            scanningSms = false
            load()
        }
    }

    val smsPermLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) scanLast10CreditSms()
        else error = "SMS permission needed to scan last 10 bank credit SMS."
    }
    LaunchedEffect(Unit) { load() }

    Column(modifier = Modifier.fillMaxSize().background(GcmColors.Background)) {
        SubHeader("Payments & UTR Verifier", "Phone credit listener + WhatsApp UTR match", onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                GcmCard(
                    containerColor = if (listenerEnabled) GcmColors.EmeraldBg else GcmColors.AmberBg,
                    borderColor = (if (listenerEnabled) GcmColors.Emerald else GcmColors.Amber).copy(alpha = 0.4f)
                ) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                if (listenerEnabled) "Auto Payment Listener Active" else "Enable Auto Payment Listener",
                                fontWeight = FontWeight.Bold,
                                fontSize = 15.sp
                            )
                            Text(
                                "Reads SBI SMS, YONO, PhonePe, GPay, Paytm & BHIM credit notifications automatically.",
                                fontSize = 12.sp,
                                color = GcmColors.TextSecondary
                            )
                        }
                        StatusPill(if (listenerEnabled) "ON" else "OFF", if (listenerEnabled) PillTone.SUCCESS else PillTone.WARNING, showDot = true)
                    }
                    if (!listenerEnabled) {
                        Spacer(Modifier.height(10.dp))
                        PrimaryActionButton(
                            text = "Grant Notification Access",
                            icon = Icons.Rounded.NotificationsActive,
                            modifier = Modifier.fillMaxWidth(),
                            onClick = {
                                val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
                                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                }
                                context.startActivity(intent)
                            }
                        )
                    }
                    Spacer(Modifier.height(8.dp))
                    SecondaryTonalButton(
                        text = if (scanningSms) "Scanning Last 10 Credit SMS..." else "Scan Last 10 Bank Credit SMS",
                        enabled = !scanningSms,
                        modifier = Modifier.fillMaxWidth(),
                        onClick = {
                            if (ContextCompat.checkSelfPermission(context, Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED) {
                                scanLast10CreditSms()
                            } else {
                                smsPermLauncher.launch(Manifest.permission.READ_SMS)
                            }
                        }
                    )
                }
            }

            item {
                GcmCard {
                    Text("Verify Customer UTR / Amount", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = phoneInput,
                        onValueChange = { phoneInput = it },
                        label = { Text("Customer Phone") },
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp)
                    )
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = utrInput,
                            onValueChange = { utrInput = it },
                            label = { Text("12-digit UTR") },
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(12.dp)
                        )
                        OutlinedTextField(
                            value = amtInput,
                            onValueChange = { amtInput = it },
                            label = { Text("Amount ₹") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(12.dp)
                        )
                    }
                    Spacer(Modifier.height(10.dp))
                    PrimaryActionButton(
                        text = "Check Against Phone Credits",
                        modifier = Modifier.fillMaxWidth(),
                        onClick = {
                            scope.launch {
                                when (val res = api.verifyPaymentUtr(phoneInput, utrInput, amtInput.toDoubleOrNull() ?: 0.0)) {
                                    is ApiResult.Success -> {
                                        checkResult = res.data
                                        load()
                                    }
                                    is ApiResult.Error -> error = res.message
                                }
                            }
                        }
                    )
                    if (!checkResult.isNullOrBlank()) {
                        Spacer(Modifier.height(8.dp))
                        StatusPill(
                            text = "Result: $checkResult",
                            tone = if (checkResult == "VERIFIED_CREDITED") PillTone.SUCCESS else PillTone.WARNING
                        )
                    }
                }
            }

            if (!error.isNullOrBlank()) item { ErrorBanner(error!!, onRetry = { load() }) }

            item {
                Text("Recent Phone Credits (${credits.size})", fontWeight = FontWeight.Bold, fontSize = 15.sp)
            }
            if (loading) {
                items(2) { SkeletonCard(80.dp) }
            } else if (credits.isEmpty()) {
                item { EmptyStateCard("No credit alerts yet", "Incoming UPI/SBI credit notifications will appear here automatically.") }
            } else {
                items(credits, key = { it.id }) { c ->
                    GcmCard {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("${c.sourceApp} • ₹${c.amountInr.toInt()}", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                            StatusPill(if (c.utr.isNotBlank()) "UTR ${c.utr}" else "NO UTR", PillTone.SUCCESS)
                        }
                        Spacer(Modifier.height(4.dp))
                        Text(c.rawText, fontSize = 12.sp, color = GcmColors.TextSecondary)
                    }
                }
            }
        }
    }
}

@Composable
private fun RegionalAgentsSubScreen(
    api: ChatGcmApiClient,
    onBack: () -> Unit,
    onUnauthorized: () -> Unit
) {
    var agents by remember { mutableStateOf<List<RegionalAgentItem>>(emptyList()) }
    var notes by remember { mutableStateOf<List<AgentCallNoteItem>>(emptyList()) }
    var expandedNoteId by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(Unit) {
        scope.launch {
            when (val res = api.fetchRegionalAgents()) {
                is ApiResult.Success -> agents = res.data
                is ApiResult.Error -> if (res.unauthorized) onUnauthorized() else error = res.message
            }
            val nRes = api.fetchAgentCallNotes()
            if (nRes is ApiResult.Success) notes = nRes.data
            loading = false
        }
    }

    val langNames = mapOf(
        "te" to "Telugu (4)",
        "en" to "Indian English (4)",
        "hi" to "Hindi (4)",
        "ta" to "Tamil (4)",
        "kn" to "Kannada (4)",
        "ml" to "Malayalam (4)"
    )

    Column(modifier = Modifier.fillMaxSize().background(GcmColors.Background)) {
        SubHeader("24-Agent Team & Call Notes", "6 Languages × 4 Agents • Tap note to expand", onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (!error.isNullOrBlank()) item { ErrorBanner(error!!) }
            if (notes.isNotEmpty()) {
                item {
                    Text("Expandable Call Specification Notes (${notes.size})", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = GcmColors.EmeraldText)
                }
                items(notes, key = { "note_${it.id}" }) { n ->
                    val expanded = expandedNoteId == n.id
                    GcmCard(
                        containerColor = GcmColors.EmeraldBg,
                        borderColor = GcmColors.Emerald.copy(alpha = 0.35f),
                        onClick = { expandedNoteId = if (expanded) null else n.id }
                    ) {
                        Text("${n.customerName.ifBlank { n.customerPhone }} • ${n.agentName}", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Text(n.specsRequested.ifBlank { "Tap to expand full note" }, fontSize = 12.sp, color = GcmColors.TextSecondary)
                        if (expanded) {
                            Spacer(Modifier.height(8.dp))
                            Text("Note-Taker: ${n.noteTakerName.ifBlank { "-" }}", fontSize = 12.sp)
                            Text("Given Measurements: ${n.measurementsGiven.ifBlank { "-" }}", fontSize = 12.sp)
                            Text("Adjusted Measurements: ${n.measurementsAdjusted.ifBlank { "No change" }}", fontSize = 12.sp)
                            Spacer(Modifier.height(4.dp))
                            Text("Important Points: ${n.importantPoints}", fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                }
            }
            if (loading) items(4) { SkeletonCard(80.dp) }
            else {
                val grouped = agents.groupBy { it.language }
                grouped.forEach { (lang, list) ->
                    item {
                        Text(langNames[lang] ?: lang.uppercase(), fontWeight = FontWeight.Bold, fontSize = 15.sp, color = GcmColors.PrimaryDark)
                    }
                    items(list, key = { it.id }) { a ->
                        GcmCard(contentPadding = PaddingValues(12.dp)) {
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(if (a.isLead) "${a.name} ★ Lead" else a.name, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                    Text("${a.gender} • ${a.roleMode}", fontSize = 12.sp, color = GcmColors.TextMuted)
                                }
                                StatusPill("${a.callsHandled} calls", if (a.roleMode == "Active Caller") PillTone.SUCCESS else PillTone.INFO)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun IndiaMartSubScreen(
    api: ChatGcmApiClient,
    onBack: () -> Unit,
    onUnauthorized: () -> Unit
) {
    var state by remember { mutableStateOf(IndiaMartState()) }
    var keyInput by remember { mutableStateOf("") }
    var autoSync by remember { mutableStateOf(false) }
    var autoWa by remember { mutableStateOf(false) }
    var autoCall by remember { mutableStateOf(false) }
    var statusMsg by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    fun load() {
        scope.launch {
            when (val res = api.fetchIndiaMartState()) {
                is ApiResult.Success -> {
                    state = res.data
                    autoSync = res.data.autoSync
                    autoWa = res.data.autoWhatsApp
                    autoCall = res.data.autoCall
                }
                is ApiResult.Error -> if (res.unauthorized) onUnauthorized() else error = res.message
            }
        }
    }
    LaunchedEffect(Unit) { load() }

    Column(modifier = Modifier.fillMaxSize().background(GcmColors.Background)) {
        SubHeader("IndiaMART Integration", "Safe Standby Mode until agents are 100% ready", onBack)
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                GcmCard(containerColor = GcmColors.AmberBg, borderColor = GcmColors.Amber.copy(alpha = 0.4f)) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text(state.statusText, fontWeight = FontWeight.Bold, fontSize = 14.sp, modifier = Modifier.weight(1f))
                        StatusPill("STANDBY", PillTone.WARNING, showDot = true)
                    }
                    Spacer(Modifier.height(4.dp))
                    Text("No messages or outbound calls will be sent until you link your CRM key and enable the switches.", fontSize = 12.sp, color = GcmColors.TextSecondary)
                }
            }
            item {
                GcmCard {
                    OutlinedTextField(
                        value = keyInput,
                        onValueChange = { keyInput = it },
                        label = { Text(if (state.hasKey) "IndiaMART CRM Key (Saved — enter to replace)" else "IndiaMART CRM API Key") },
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp)
                    )
                    Spacer(Modifier.height(8.dp))
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text("Auto-Pull Leads (5 min)", fontSize = 13.sp)
                        Switch(checked = autoSync, onCheckedChange = { autoSync = it })
                    }
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text("Auto WhatsApp Greeting", fontSize = 13.sp)
                        Switch(checked = autoWa, onCheckedChange = { autoWa = it })
                    }
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text("Auto Outbound AI Call", fontSize = 13.sp)
                        Switch(checked = autoCall, onCheckedChange = { autoCall = it })
                    }
                    Spacer(Modifier.height(8.dp))
                    PrimaryActionButton(
                        text = "Save IndiaMART Settings",
                        icon = Icons.Rounded.Save,
                        modifier = Modifier.fillMaxWidth(),
                        onClick = {
                            scope.launch {
                                when (val res = api.saveIndiaMartConfig(keyInput, autoSync, autoWa, autoCall)) {
                                    is ApiResult.Success -> {
                                        statusMsg = res.data
                                        load()
                                    }
                                    is ApiResult.Error -> error = res.message
                                }
                            }
                        }
                    )
                }
            }
            if (!statusMsg.isNullOrBlank()) item { StatusPill(statusMsg!!, PillTone.SUCCESS) }
            if (!error.isNullOrBlank()) item { ErrorBanner(error!!) }
            if (state.leads.isEmpty()) {
                item { EmptyStateCard("IndiaMART Standby Queue Empty", "Leads will appear here once you link your IndiaMART CRM Key.") }
            } else {
                items(state.leads, key = { it.id }) { l ->
                    GcmCard {
                        Text("${l.senderName} • ${l.senderMobile}", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Text("${l.productName} (${l.senderCity})", fontSize = 12.sp, color = GcmColors.TextSecondary)
                        Text("WA: ${l.whatsappStatus} • Call: ${l.callStatus}", fontSize = 11.sp, color = GcmColors.TextMuted)
                    }
                }
            }
        }
    }
}


@Composable
fun ProfileSecuritySubScreen(api: ChatGcmApiClient, session: AuthSession, onBack: () -> Unit) {
    var newUsername by remember { mutableStateOf("") }
    var newPassword by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var toastMsg by remember { mutableStateOf<String?>(null) }
    var toastIsErr by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    Column(modifier = Modifier.fillMaxSize().background(GcmColors.Background)) {
        SubHeader("Profile & Password", "Direct username & password update", onBack)
        Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (!toastMsg.isNullOrBlank()) {
                Surface(
                    color = if (toastIsErr) Color(0xFF7F1D1D) else Color(0xFF0F172A),
                    shape = RoundedCornerShape(14.dp),
                    shadowElevation = 6.dp
                ) {
                    Text(
                        text = toastMsg!!,
                        color = Color.White,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 13.5.sp,
                        modifier = Modifier.fillMaxWidth().padding(14.dp)
                    )
                }
            }
            Text("Current Username: ${session.username}", fontWeight = FontWeight.Bold, color = GcmColors.TextPrimary)
            OutlinedTextField(
                value = newUsername,
                onValueChange = { newUsername = it },
                label = { Text("New Username (optional)") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp)
            )
            OutlinedTextField(
                value = newPassword,
                onValueChange = { newPassword = it },
                label = { Text("New Password (min 6 characters)") },
                visualTransformation = androidx.compose.ui.text.input.PasswordVisualTransformation(),
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp)
            )
            PrimaryActionButton(
                text = if (busy) "Updating..." else "Update Username / Password",
                icon = Icons.Rounded.Check,
                enabled = !busy,
                onClick = {
                    if (newUsername.isBlank() && newPassword.isBlank()) {
                        toastMsg = "Enter a new username or password"; toastIsErr = true; return@PrimaryActionButton
                    }
                    busy = true
                    scope.launch {
                        when (val r = api.updateProfileCredentials(newUsername, newPassword)) {
                            is ApiResult.Success -> { toastMsg = r.data; toastIsErr = false; newUsername = ""; newPassword = "" }
                            is ApiResult.Error -> { toastMsg = r.message; toastIsErr = true }
                        }
                        busy = false
                    }
                }
            )
        }
    }
}

@Composable
private fun Phase6JsonListSubScreen(
    title: String,
    subtitle: String,
    onBack: () -> Unit,
    loader: suspend () -> ApiResult<org.json.JSONObject>,
    extractor: (org.json.JSONObject) -> List<Pair<String, String>>
) {
    var rows by remember { mutableStateOf<List<Pair<String, String>>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var err by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        when (val r = loader()) {
            is ApiResult.Success -> rows = extractor(r.data)
            is ApiResult.Error -> err = r.message
        }
        loading = false
    }

    Column(modifier = Modifier.fillMaxSize().background(GcmColors.Background)) {
        Surface(color = GcmColors.Surface, shadowElevation = 1.dp) {
            Row(modifier = Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back") }
                Column {
                    Text(title, fontWeight = FontWeight.Bold, fontSize = 17.sp)
                    Text(subtitle, fontSize = 12.sp, color = GcmColors.TextMuted)
                }
            }
        }
        LazyColumn(modifier = Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (loading) item { SkeletonCard() }
            if (err != null) item { ErrorBanner(err!!) {} }
            items(rows) { (head, body) ->
                GcmCard {
                    Text(head, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = GcmColors.TextPrimary)
                    if (body.isNotBlank()) Text(body, fontSize = 12.sp, color = GcmColors.TextSecondary, modifier = Modifier.padding(top = 4.dp))
                }
            }
        }
    }
}

@Composable
private fun SalesPipelineSubScreen(api: ChatGcmApiClient, onBack: () -> Unit) =
    Phase6JsonListSubScreen("19-Stage Sales Pipeline", "Live stage counts", onBack, { api.fetchSalesPipeline() }) { d ->
        val stages = d.optJSONArray("stages")
        val counts = d.optJSONObject("counts")
        buildList {
            if (stages != null) for (i in 0 until stages.length()) {
                val st = stages.optString(i)
                add("${i + 1}. ${st.replace('_', ' ').uppercase()}" to "Leads in stage: ${counts?.optInt(st, 0) ?: 0}")
            }
        }
    }

@Composable
private fun MissedOppsSubScreen(api: ChatGcmApiClient, onBack: () -> Unit) =
    Phase6JsonListSubScreen("Missed Sales Opportunities", "Unclosed calls & corrections", onBack, { api.fetchMissedOpportunities() }) { d ->
        val arr = d.optJSONArray("missed_opportunities")
        buildList {
            if (arr != null) for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                add((o.optString("phone").ifBlank { o.optString("session_id") }) to "Mistakes: ${o.optString("mistakes_found_json")}\nRule: ${o.optString("self_learned_rule")}")
            }
        }
    }

@Composable
private fun ResourceRequestsSubScreen(api: ChatGcmApiClient, onBack: () -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var items by remember { mutableStateOf<List<org.json.JSONObject>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var activeReqId by remember { mutableStateOf("") }
    var noteInput by remember { mutableStateOf("") }
    var statusMsg by remember { mutableStateOf<String?>(null) }
    var isRecording by remember { mutableStateOf(false) }
    var recorder by remember { mutableStateOf<android.media.MediaRecorder?>(null) }
    var audioOutPath by remember { mutableStateOf("") }

    fun reload() {
        loading = true
        scope.launch {
            when (val r = api.fetchResourceRequests()) {
                is ApiResult.Success -> {
                    val arr = r.data.optJSONArray("requests")
                    items = buildList { if (arr != null) for (i in 0 until arr.length()) arr.optJSONObject(i)?.let { add(it) } }
                }
                is ApiResult.Error -> statusMsg = r.message
            }
            loading = false
        }
    }

    val filePicker = androidx.activity.compose.rememberLauncherForActivityResult(
        contract = androidx.activity.result.contract.ActivityResultContracts.GetContent()
    ) { uri ->
        if (uri != null && activeReqId.isNotBlank()) {
            scope.launch {
                val bytes = ctx.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                if (bytes != null && bytes.isNotEmpty()) {
                    val b64 = android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP)
                    val mime = ctx.contentResolver.getType(uri) ?: ""
                    val ext = when {
                        mime.contains("pdf") -> "pdf"
                        mime.contains("png") -> "png"
                        mime.contains("audio") -> "m4a"
                        else -> "jpg"
                    }
                    when (val res = api.uploadResourceFile(activeReqId, "android-$activeReqId.$ext", b64, noteInput)) {
                        is ApiResult.Success -> { statusMsg = "Uploaded attachment cleanly"; reload() }
                        is ApiResult.Error -> statusMsg = res.message
                    }
                }
            }
        }
    }

    LaunchedEffect(Unit) { reload() }
    Column(modifier = Modifier.fillMaxSize().background(GcmColors.Background)) {
        Surface(color = GcmColors.Surface, shadowElevation = 1.dp) {
            Row(modifier = Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back") }
                Column {
                    Text("AI Resource Requests", fontWeight = FontWeight.Bold, fontSize = 17.sp)
                    Text("Upload PDF/Img/Voice, Assign, Approve or Reject", fontSize = 12.sp, color = GcmColors.TextMuted)
                }
            }
        }
        LazyColumn(modifier = Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (!statusMsg.isNullOrBlank()) item { StatusPill(text = statusMsg!!, tone = PillTone.INFO) }
            item {
                OutlinedTextField(
                    value = noteInput,
                    onValueChange = { noteInput = it },
                    label = { Text("Text explanation / Rejection reason / Assignee") },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = false
                )
            }
            if (loading) item { SkeletonCard() }
            items(items) { o ->
                val rid = o.optString("id")
                GcmCard {
                    Text("${o.optString("title")} [${o.optString("status")}]", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Text(
                        "Agent: ${o.optString("requesting_agent")} | Category: ${o.optString("category", "general")} | Assigned: ${o.optString("assigned_to", "owner")}\n${o.optString("missing_info")}",
                        fontSize = 12.sp, color = GcmColors.TextSecondary, modifier = Modifier.padding(vertical = 4.dp)
                    )
                    if (o.optString("owner_response").isNotBlank()) {
                        Text("Response: ${o.optString("owner_response")}", fontSize = 12.sp, color = GcmColors.Primary)
                    }
                    Spacer(Modifier.height(6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        SecondaryTonalButton(text = "Upload Doc/Img", onClick = { activeReqId = rid; filePicker.launch("*/*") })
                        SecondaryTonalButton(
                            text = if (isRecording && activeReqId == rid) "Stop & Send Voice" else "Record Voice",
                            onClick = {
                                if (isRecording && activeReqId == rid) {
                                    runCatching { recorder?.stop(); recorder?.release() }
                                    recorder = null; isRecording = false
                                    scope.launch {
                                        val f = java.io.File(audioOutPath)
                                        if (f.exists() && f.length() > 0) {
                                            val b64 = android.util.Base64.encodeToString(f.readBytes(), android.util.Base64.NO_WRAP)
                                            val r = api.uploadResourceFile(rid, "voice-$rid.m4a", b64, "Telugu voice explanation")
                                            statusMsg = if (r is ApiResult.Success) "Voice uploaded" else "Upload failed"
                                            reload()
                                        }
                                    }
                                } else {
                                    activeReqId = rid
                                    val path = java.io.File(ctx.cacheDir, "res_voice_${System.currentTimeMillis()}.m4a").absolutePath
                                    audioOutPath = path
                                    runCatching {
                                        @Suppress("DEPRECATION")
                                        val mr = android.media.MediaRecorder().apply {
                                            setAudioSource(android.media.MediaRecorder.AudioSource.MIC)
                                            setOutputFormat(android.media.MediaRecorder.OutputFormat.MPEG_4)
                                            setAudioEncoder(android.media.MediaRecorder.AudioEncoder.AAC)
                                            setOutputFile(path)
                                            prepare()
                                            start()
                                        }
                                        recorder = mr; isRecording = true; statusMsg = "Recording Telugu voice..."
                                    }.onFailure { statusMsg = "Mic permission required: ${it.message}" }
                                }
                            }
                        )
                    }
                    Spacer(Modifier.height(4.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        SecondaryTonalButton(text = "Provide Text", onClick = { scope.launch { api.sendResourceAction(rid, "provide_text", ownerResponse = noteInput.ifBlank { "Provided via Android" }); reload() } })
                        SecondaryTonalButton(text = "Approve Knowledge", onClick = { scope.launch { api.sendResourceAction(rid, "approve_knowledge", ownerResponse = noteInput.ifBlank { "Approved by owner" }); reload() } })
                    }
                    Spacer(Modifier.height(4.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        SecondaryTonalButton(text = "Clarify", onClick = { scope.launch { api.sendResourceAction(rid, "clarify", ownerResponse = noteInput); reload() } })
                        SecondaryTonalButton(text = "Reject", onClick = { scope.launch { api.sendResourceAction(rid, "reject", rejectionReason = noteInput.ifBlank { "Rejected by owner" }); reload() } })
                        SecondaryTonalButton(text = "Reopen", onClick = { scope.launch { api.sendResourceAction(rid, "reopen"); reload() } })
                    }
                }
            }
        }
    }
}

@Composable
private fun SystemHealthSubScreen(api: ChatGcmApiClient, onBack: () -> Unit) =
    Phase6JsonListSubScreen("System Health & Worker", "Live VPS & 15m scheduler", onBack, { api.fetchSystemHealth() }) { d ->
        val vps = d.optJSONObject("vps")
        val w = d.optJSONObject("worker")
        val c = d.optJSONObject("checks")
        listOf(
            "VPS Compute" to "CPUs: ${vps?.optInt("cpus")} | RAM Free: ${vps?.optInt("free_mem_mb")} MB / ${vps?.optInt("total_mem_mb")} MB | Load: ${vps?.optDouble("load_1m")}",
            "Worker Status" to "${w?.optString("name")} — ${w?.optString("status")} (Audited: ${w?.optInt("recordings_audited")}, Pending: ${w?.optInt("recordings_pending")})",
            "Components" to "SQLite: ${c?.optString("sqlite_db")} | Gemini Key: ${c?.optBoolean("gemini_api_key_configured")} | FFprobe: ${c?.optBoolean("ffprobe_installed")}"
        )
    }

@Composable
private fun ImplementationStatusSubScreen(api: ChatGcmApiClient, onBack: () -> Unit) =
    Phase6JsonListSubScreen("Implementation & Status", "Live requirements manifest", onBack, { api.fetchImplementationStatus() }) { d ->
        val counts = d.optJSONObject("counts")
        val reqs = d.optJSONArray("requirements")
        buildList {
            add("Summary (Total ${d.optInt("total")})" to (counts?.toString() ?: ""))
            if (reqs != null) for (i in 0 until minOf(reqs.length(), 40)) {
                val r = reqs.optJSONObject(i) ?: continue
                add("${r.optString("id")} [${r.optString("current_status")}]" to r.optString("description"))
            }
        }
    }

@Composable
private fun NotificationsCenterSubScreen(api: ChatGcmApiClient, onBack: () -> Unit) {
    var items by remember { mutableStateOf<List<org.json.JSONObject>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    val scope = rememberCoroutineScope()
    fun reload() {
        loading = true
        scope.launch {
            val r = api.fetchNotifications()
            if (r is ApiResult.Success) {
                val arr = r.data.optJSONArray("notifications")
                items = buildList { if (arr != null) for (i in 0 until arr.length()) arr.optJSONObject(i)?.let { add(it) } }
            }
            loading = false
        }
    }
    LaunchedEffect(Unit) { reload() }
    Column(modifier = Modifier.fillMaxSize().background(GcmColors.Background)) {
        Surface(color = GcmColors.Surface, shadowElevation = 1.dp) {
            Row(modifier = Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back") }
                Text("Notification Center", fontWeight = FontWeight.Bold, fontSize = 17.sp)
            }
        }
        LazyColumn(modifier = Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (loading) item { SkeletonCard() }
            items(items) { n ->
                val nid = n.optString("id")
                GcmCard {
                    Text("${n.optString("title")} [${n.optString("state")}]", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Text(n.optString("body"), fontSize = 12.sp, color = GcmColors.TextSecondary, modifier = Modifier.padding(vertical = 4.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        SecondaryTonalButton(text = "Read", onClick = { scope.launch { api.sendNotificationAction(nid, "read"); reload() } })
                        SecondaryTonalButton(text = "Snooze", onClick = { scope.launch { api.sendNotificationAction(nid, "snooze"); reload() } })
                        SecondaryTonalButton(text = "Resolve", onClick = { scope.launch { api.sendNotificationAction(nid, "resolve"); reload() } })
                    }
                }
            }
        }
    }
}
