package com.chatgcm.admin.ui.screens

import android.media.AudioAttributes
import android.media.MediaPlayer
import android.net.Uri
import androidx.activity.compose.BackHandler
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Call
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chatgcm.admin.data.ApiResult
import com.chatgcm.admin.data.AudioDiagnostics
import com.chatgcm.admin.data.CallAuditItem
import com.chatgcm.admin.data.CallTurn
import com.chatgcm.admin.data.ChatGcmApiClient
import com.chatgcm.admin.data.VoiceBridgeStatus
import com.chatgcm.admin.ui.theme.EmptyStateCard
import com.chatgcm.admin.ui.theme.ErrorBanner
import com.chatgcm.admin.ui.theme.GcmCard
import com.chatgcm.admin.ui.theme.GcmColors
import com.chatgcm.admin.ui.theme.PillTone
import com.chatgcm.admin.ui.theme.PrimaryActionButton
import com.chatgcm.admin.ui.theme.SectionHeader
import com.chatgcm.admin.ui.theme.SkeletonCard
import com.chatgcm.admin.ui.theme.StatusPill
import kotlinx.coroutines.async
import kotlinx.coroutines.launch

@Composable
fun CallsScreen(
    api: ChatGcmApiClient,
    onUnauthorized: () -> Unit
) {
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var bridge by remember { mutableStateOf(VoiceBridgeStatus()) }
    var audits by remember { mutableStateOf<List<CallAuditItem>>(emptyList()) }
    var activeFilter by remember { mutableStateOf("real") }
    var selectedAudit by remember { mutableStateOf<CallAuditItem?>(null) }
    val scope = rememberCoroutineScope()

    fun loadCalls(filter: String = activeFilter) {
        activeFilter = filter
        loading = true
        error = null
        scope.launch {
            val bDef = async { api.fetchVoiceBridgeStatus() }
            val aDef = async { api.fetchDetailedRecordingsFiltered(filter) }
            val bRes = bDef.await()
            val aRes = aDef.await()

            if ((bRes is ApiResult.Error && bRes.unauthorized) || (aRes is ApiResult.Error && aRes.unauthorized)) {
                onUnauthorized()
                return@launch
            }
            if (bRes is ApiResult.Success) bridge = bRes.data
            if (aRes is ApiResult.Success) {
                val arr = aRes.data.optJSONArray("recordings")
                audits = buildList {
                    if (arr != null) for (i in 0 until arr.length()) {
                        val o = arr.optJSONObject(i) ?: continue
                        val sid = o.optString("session_id", "$i")
                        val durSec = (o.optLong("duration_ms", 0L) / 1000L).toInt()
                        val rawPhone = o.optString("phone", "SIP-Inbound")
                        val cName = o.optString("caller_name", "").trim()
                        val cCount = o.optInt("caller_call_count", 0)
                        val displayCaller = buildString {
                            if (cName.isNotBlank()) append("$cName ($rawPhone)") else append(rawPhone)
                            if (cCount > 1) append(" • $cCount Calls")
                        }
                        add(
                            CallAuditItem(
                                id = sid,
                                sessionId = sid,
                                callerPhone = displayCaller,
                                language = o.optString("language", "te-IN"),
                                durationSec = durSec,
                                turnCount = o.optInt("turn_count", 0),
                                maxGapSec = o.optDouble("max_gap_s", 0.0),
                                summary = o.optString("preview_topic", o.optString("assigned_agent_name", "")),
                                createdAt = o.optString("started_utc", "")
                            )
                        )
                    }
                }
            } else if (aRes is ApiResult.Error) error = aRes.message
            loading = false
        }
    }

    LaunchedEffect(Unit) { loadCalls() }

    selectedAudit?.let { audit ->
        BackHandler { selectedAudit = null }
        CallDetailTimelineScreen(
            api = api,
            audit = audit,
            onBack = { selectedAudit = null },
            onUnauthorized = onUnauthorized
        )
        return
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(GcmColors.Background)
    ) {
        Surface(color = GcmColors.Surface, shadowElevation = 1.dp) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 14.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text("Calls & Voice Bridge", fontSize = 20.sp, fontWeight = FontWeight.Bold)
                    Text("Asterisk SIP • AudioSocket • Gemini Live", fontSize = 12.sp, color = GcmColors.TextMuted)
                }
                IconButton(onClick = { loadCalls() }) {
                    Icon(Icons.Rounded.Refresh, contentDescription = "Refresh", tint = GcmColors.Primary)
                }
            }
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            if (!error.isNullOrBlank()) {
                item { ErrorBanner(error!!, onRetry = { loadCalls() }) }
            }

            item {
                val filterList = listOf(
                    "real" to "Real Calls", "all" to "All", "incoming" to "Incoming", "outgoing" to "Outgoing",
                    "ai_handled" to "AI", "human_handled" to "Human", "transferred" to "Transferred",
                    "conference" to "Conference", "missed" to "Missed", "failed" to "Failed",
                    "incomplete" to "Incomplete", "pending_review" to "Pending", "reviewed" to "Reviewed",
                    "with_issues" to "Issues", "owner_attention" to "Owner", "repeat_callers" to "Repeat",
                    "test_calls" to "Test", "archived" to "Archived"
                )
                androidx.compose.foundation.lazy.LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    items(filterList.size) { idx ->
                        val (key, label) = filterList[idx]
                        androidx.compose.material3.FilterChip(
                            selected = activeFilter == key,
                            onClick = { loadCalls(key) },
                            label = { Text(label, fontSize = 11.sp) }
                        )
                    }
                }
            }

            item {
                GcmCard(
                    containerColor = if (bridge.online) GcmColors.EmeraldBg else GcmColors.AmberBg,
                    borderColor = (if (bridge.online) GcmColors.Emerald else GcmColors.Amber).copy(alpha = 0.35f)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(bridge.statusLabel, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                            Text(bridge.detail.ifBlank { "187.127.159.28 • Ports 9092/9093" }, fontSize = 12.sp, color = GcmColors.TextSecondary)
                        }
                        StatusPill(
                            text = if (bridge.online) "LIVE" else "OFFLINE",
                            tone = if (bridge.online) PillTone.SUCCESS else PillTone.WARNING,
                            showDot = true
                        )
                    }
                    Spacer(Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        StatusPill(
                            text = "SIP/Asterisk: ${if (bridge.asteriskReachable) "OK" else "Check"}",
                            tone = if (bridge.asteriskReachable) PillTone.INFO else PillTone.NEUTRAL
                        )
                        StatusPill(
                            text = "PSTN/GSM Gateway: External",
                            tone = PillTone.NEUTRAL
                        )
                    }
                }
            }

            item {
                SectionHeader("Recorded AI Call Audits", "Tap any call to play audio & inspect latency gaps")
            }

            if (loading) {
                items(3) { SkeletonCard(88.dp) }
            } else if (audits.isEmpty()) {
                item {
                    EmptyStateCard(
                        title = "No call recordings yet",
                        subtitle = "Make a Zoiper/SIP test call to extension 100 to audit latency & voice replies.",
                        icon = Icons.Rounded.Call
                    )
                }
            } else {
                items(audits, key = { it.id }) { audit ->
                    GcmCard(onClick = { selectedAudit = audit }) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Rounded.GraphicEq, contentDescription = null, tint = GcmColors.Primary)
                                Spacer(Modifier.width(8.dp))
                                Column {
                                    Text(audit.callerPhone, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                                    Text("${audit.language} • ${audit.durationSec}s • ${audit.turnCount} turns", fontSize = 12.sp, color = GcmColors.TextMuted)
                                }
                            }
                            val gapTone = when {
                                audit.maxGapSec > 8.0 -> PillTone.CRITICAL
                                audit.maxGapSec > 3.5 -> PillTone.WARNING
                                else -> PillTone.SUCCESS
                            }
                            StatusPill(text = "Max gap ${"%.1f".format(audit.maxGapSec)}s", tone = gapTone)
                        }
                        if (audit.summary.isNotBlank()) {
                            Spacer(Modifier.height(6.dp))
                            Text(audit.summary, fontSize = 13.sp, color = GcmColors.TextSecondary, maxLines = 2)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CallDetailTimelineScreen(
    api: ChatGcmApiClient,
    audit: CallAuditItem,
    onBack: () -> Unit,
    onUnauthorized: () -> Unit
) {
    val context = LocalContext.current
    var turns by remember { mutableStateOf<List<CallTurn>>(emptyList()) }
    var diagnostics by remember { mutableStateOf<AudioDiagnostics?>(null) }
    var showAllGaps by remember { mutableStateOf(true) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var isPlaying by remember { mutableStateOf(false) }
    var audioStatus by remember { mutableStateOf("Tap Play to stream call recording") }
    var feedbackInput by remember { mutableStateOf("") }
    var feedbackStatus by remember { mutableStateOf<String?>(null) }
    var journeySummary by remember { mutableStateOf<String?>(null) }
    val player = remember { MediaPlayer() }
    val scope = rememberCoroutineScope()

    DisposableEffect(Unit) {
        onDispose {
            runCatching {
                if (player.isPlaying) player.stop()
                player.release()
            }
        }
    }

    LaunchedEffect(audit.id) {
        scope.launch {
            when (val res = api.fetchCallAuditDetail(audit.id)) {
                is ApiResult.Success -> {
                    turns = res.data.turns
                    diagnostics = res.data.diagnostics
                }
                is ApiResult.Error -> if (res.unauthorized) onUnauthorized() else error = res.message
            }
            val jRes = api.fetchCustomerJourney(audit.callerPhone)
            if (jRes is ApiResult.Success) {
                val calls = jRes.data.optJSONArray("calls")?.length() ?: 0
                val chats = jRes.data.optInt("message_count", jRes.data.optJSONArray("whatsapp_conversations")?.length() ?: jRes.data.optJSONArray("messages")?.length() ?: 0)
                val leadObj = jRes.data.optJSONObject("lead") ?: jRes.data.optJSONArray("leads")?.optJSONObject(0)
                val stage = leadObj?.optString("stage") ?: "unknown"
                journeySummary = "Stage: $stage • Calls: $calls • WhatsApp Msgs: $chats"
            }
            loading = false
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(GcmColors.Background)
    ) {
        Surface(color = GcmColors.Surface, shadowElevation = 2.dp) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back")
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(audit.callerPhone, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                    Text("${audit.language} • ${audit.durationSec}s", fontSize = 12.sp, color = GcmColors.TextMuted)
                }
            }
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            item {
                GcmCard(containerColor = GcmColors.SurfaceTinted) {
                    Text("Call Audio Playback", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    Text(audioStatus, fontSize = 12.sp, color = GcmColors.TextSecondary)
                    Spacer(Modifier.height(10.dp))
                    PrimaryActionButton(
                        text = if (isPlaying) "Stop Audio" else "Play Call Recording",
                        icon = if (isPlaying) Icons.Rounded.Stop else Icons.Rounded.PlayArrow,
                        containerColor = if (isPlaying) GcmColors.Red else GcmColors.Primary,
                        modifier = Modifier.fillMaxWidth(),
                        onClick = {
                            if (isPlaying) {
                                runCatching { player.stop(); player.reset() }
                                isPlaying = false
                                audioStatus = "Stopped"
                            } else {
                                runCatching {
                                    player.reset()
                                    player.setAudioAttributes(
                                        AudioAttributes.Builder()
                                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                                            .setUsage(AudioAttributes.USAGE_MEDIA)
                                            .build()
                                    )
                                    val audioUrl = Uri.parse("${ChatGcmApiClient.BASE_URL}/api/admin/gcm-ai/call-audits/${audit.id}/audio")
                                    player.setDataSource(context, audioUrl, api.authHeaders())
                                    player.setOnPreparedListener { mp ->
                                        mp.start()
                                        isPlaying = true
                                        audioStatus = "Playing recording..."
                                    }
                                    player.setOnCompletionListener {
                                        isPlaying = false
                                        audioStatus = "Playback finished"
                                    }
                                    player.setOnErrorListener { _, _, _ ->
                                        isPlaying = false
                                        audioStatus = "Audio unavailable for this session"
                                        true
                                    }
                                    audioStatus = "Buffering audio..."
                                    player.prepareAsync()
                                }.onFailure {
                                    audioStatus = "Unable to stream audio: ${it.localizedMessage}"
                                }
                            }
                        }
                    )
                }
            }

            if (diagnostics != null) {
                val diag = diagnostics!!
                item {
                    GcmCard(
                        containerColor = GcmColors.SurfaceTinted,
                        borderColor = if (diag.longGapsCount > 0) GcmColors.Amber else GcmColors.Border
                    ) {
                        Text("Auto Audio Gap & Error Audit", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                        Spacer(Modifier.height(6.dp))
                        val mins = (diag.durationSec.toInt() / 60)
                        val secs = (diag.durationSec.toInt() % 60)
                        Text(
                            "Total: ${mins}m ${secs}s (${diag.durationSec}s) • Speech: ${diag.speechSec}s (${diag.speechPct}%) • Silence: ${diag.silenceSec}s (${diag.silencePct}%)",
                            fontSize = 12.sp,
                            color = GcmColors.TextSecondary
                        )
                        Text(
                            "Gaps ≥1.5s: ${diag.gapsCount} • Avg: ${diag.avgGapSec}s • Max: ${diag.maxGapSec}s",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = if (diag.maxGapSec >= 5.0) GcmColors.Red else GcmColors.TextPrimary
                        )
                        if (diag.detectedIssues.isNotEmpty()) {
                            Spacer(Modifier.height(6.dp))
                            diag.detectedIssues.forEach { issue ->
                                Text("• $issue", fontSize = 12.sp, color = GcmColors.Red, fontWeight = FontWeight.Medium)
                            }
                        }
                        if (diag.gaps.isNotEmpty()) {
                            Spacer(Modifier.height(8.dp))
                            Text(
                                text = if (showAllGaps) "Hide Top Silence Gaps (${diag.gaps.size})" else "Show Top Silence Gaps (${diag.gaps.size})",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                color = GcmColors.Primary,
                                modifier = Modifier.clickable { showAllGaps = !showAllGaps }
                            )
                            if (showAllGaps) {
                                Spacer(Modifier.height(6.dp))
                                diag.gaps.take(15).forEach { g ->
                                    Column(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(vertical = 4.dp)
                                            .background(GcmColors.Surface, RoundedCornerShape(8.dp))
                                            .padding(8.dp)
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween
                                        ) {
                                            Text("${g.startSec}s → ${g.endSec}s", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                            StatusPill(
                                                text = "${g.durationSec}s",
                                                tone = if (g.durationSec >= 5.0) PillTone.CRITICAL else if (g.durationSec >= 3.5) PillTone.WARNING else PillTone.SUCCESS
                                            )
                                        }
                                        if (g.reason.isNotBlank()) {
                                            Text(g.reason, fontSize = 11.sp, color = GcmColors.TextPrimary, fontWeight = FontWeight.Medium)
                                        }
                                        if (g.nearestTurn.isNotBlank()) {
                                            Text(g.nearestTurn, fontSize = 11.sp, color = GcmColors.TextMuted, maxLines = 2)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            if (!error.isNullOrBlank()) {
                item { ErrorBanner(error!!) }
            }

            item {
                GcmCard {
                    Text("Customer Journey & Owner Feedback", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    Text(journeySummary ?: "Loading customer journey...", fontSize = 12.sp, color = GcmColors.TextSecondary, modifier = Modifier.padding(vertical = 4.dp))
                    OutlinedTextField(
                        value = feedbackInput,
                        onValueChange = { feedbackInput = it },
                        label = { Text("Owner correction / follow-up note") },
                        modifier = Modifier.fillMaxWidth()
                    )
                    if (!feedbackStatus.isNullOrBlank()) {
                        Text(feedbackStatus!!, fontSize = 12.sp, color = GcmColors.EmeraldText, modifier = Modifier.padding(top = 4.dp))
                    }
                    Spacer(Modifier.height(6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = {
                                if (feedbackInput.isNotBlank()) {
                                    scope.launch {
                                        val r = api.saveCallOwnerFeedback(audit.id, feedbackInput)
                                        feedbackStatus = if (r is ApiResult.Success) "Feedback saved" else "Save failed"
                                    }
                                }
                            }
                        ) { Text("Save Feedback") }
                        OutlinedButton(
                            onClick = {
                                scope.launch {
                                    val dueIso = java.time.Instant.now().plusSeconds(3600).toString()
                                    val r = api.scheduleCallFollowUp(audit.callerPhone, feedbackInput.ifBlank { "Follow-up call scheduled from Android" }, dueIso)
                                    feedbackStatus = if (r is ApiResult.Success) "Follow-up scheduled (+1h)" else "Schedule failed"
                                }
                            }
                        ) { Text("Schedule Follow-up") }
                    }
                }
            }

            if (loading) {
                items(3) { SkeletonCard(76.dp) }
            } else if (turns.isEmpty()) {
                item {
                    EmptyStateCard(
                        title = "No turn-by-turn transcript",
                        subtitle = "Audio playback is available above if recorded."
                    )
                }
            } else {
                items(turns, key = { it.id }) { turn ->
                    GcmCard(
                        borderColor = if (turn.isError) GcmColors.Amber else GcmColors.Border
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                turn.speaker.uppercase(),
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                color = if (turn.speaker.contains("ai", true)) GcmColors.Primary else GcmColors.EmeraldText
                            )
                            if (turn.gapSec > 0.0) {
                                StatusPill(
                                    text = "Gap ${"%.1f".format(turn.gapSec)}s",
                                    tone = if (turn.gapSec > 8.0) PillTone.CRITICAL else if (turn.gapSec > 3.5) PillTone.WARNING else PillTone.SUCCESS
                                )
                            }
                        }
                        Spacer(Modifier.height(4.dp))
                        Text(turn.text, fontSize = 14.sp, color = GcmColors.TextPrimary)
                        if (turn.note.isNotBlank()) {
                            Spacer(Modifier.height(4.dp))
                            Text(turn.note, fontSize = 12.sp, color = GcmColors.AmberText)
                        }
                    }
                }
            }
        }
    }
}
